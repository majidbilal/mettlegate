#!/usr/bin/env node
// Build framework core (docs/FRAMEWORK.md). Global: installed in ~/.claude/fw, hooked from ~/.claude/settings.json,
// so it runs in every project. Stack-neutral: all stack knowledge sits in packs/<pack>/pack.json; the project
// adapter .claude/fw.json says which packs, where their code lives, and any stricter project checks.
//
//   fw init                                   detect the stack, write .claude/fw.json and an empty registry
//   fw install                                copy this core and its packs to ~/.claude/fw and register the global hooks
//   fw check [--ship|--push]                  registry valid; every status backed by what it needs
//   fw next                                   the most valuable open task and what each function still needs
//   fw trace [fn]                             function -> criteria -> tests -> code -> proof
//   fw map <fn> feature=<f> title="..."       add a function at "mapped"
//   fw plan <group> budget=300000 model=opus effort=medium tools=graphify,gistline skip="..."
//   fw start <task> | start adhoc "<reason>"  open a task (refused without a token plan); adhoc is logged
//   fw set <fn> <status> [code=a,b]           move a function (and record the files that implement it); refused unless it checks out
//   fw tests <pack> [since=<rev>]             test files to run first: the open task's, plus those changed since the last fw ship
//   fw merge <keep> <drop>                    join two tasks of a group (shared code/tests: one context load, one deploy)
//   fw budget <task> <tokens>                 a token budget for one task; the stop hook flags overruns (group budget still applies)
//   fw scaffold <fn>                          write failing test stubs for its criteria from the pack template
//   fw prove --pack <p> [--from <file>] [--run]   record evidence from real test output
//   fw ship | done | report
//   fw scan [--stage commit|ship]             run the packs' security scanners
//   fw qa <suite> pilot|full budget=N tool=a,b -- <cmd>   test-tool run: full refused until a pilot of the same tool code passed;
//                                             exit 3 from the tool = flaw in the method (logged, blocks full runs); step token budget enforced
//   fw hook pre-edit|pre-bash|stop|session    Claude Code hooks (hook JSON on stdin)
import { createHash } from 'node:crypto';
import { execSync, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, readdirSync, statSync, copyFileSync } from 'node:fs';
import { dirname, join, relative, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const FW = dirname(fileURLToPath(import.meta.url));
export const HOME_FW = join(process.env.FW_HOME || join(homedir(), '.claude'), 'fw');
export const VERSION = '0.7.1';
export const STATUSES = ['mapped', 'specced', 'designed', 'built', 'proven', 'shipped'];
const KINDS = ['happy', 'deny', 'scope', 'audit', 'validation', 'state'];
const DATA = ['none', 'money', 'personal', 'secret'];
const SEC = ['secrets', 'deps', 'static'];
const SKIP_DIRS = new Set(['node_modules', '__pycache__', '.git', 'dist', 'build', '.venv', 'venv', 'env', '.next', '.nuxt', 'vendor', '.ci', 'coverage', 'sites']);
const rank = (s) => STATUSES.indexOf(s);
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : d);
const writeJson = (p, v) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(v, null, 2) + '\n'); };
const norm = (p) => p.replace(/\\/g, '/');

// ---------- globs and files ----------
export function globRe(g) {
  let s = '', brace = 0;
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { i++; if (g[i + 1] === '/') { i++; s += '(?:.*/)?'; } else s += '.*'; }
    else if (c === '*') s += '[^/]*';
    else if (c === '?') s += '[^/]';
    else if (c === '{') { brace++; s += '(?:'; }
    else if (c === '}' && brace) { brace--; s += ')'; }
    else if (c === ',' && brace) s += '|';
    else s += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + s + '$');
}
export const matches = (rel, globs = []) => globs.some((g) => globRe(g).test(rel));

function listFiles(R, globs, ignore = [], depth = 12) {
  const out = new Set();
  const bases = [...new Set(globs.map((g) => { const pre = g.split(/[*?{]/)[0]; return pre.includes('/') ? pre.replace(/\/[^/]*$/, '') : ''; }))];
  for (const b of bases) {
    const abs = join(R, b);
    if (!existsSync(abs)) continue;
    const stack = [[abs, 0]];
    while (stack.length) {
      const [d, n] = stack.pop();
      for (const name of readdirSync(d)) {
        if (SKIP_DIRS.has(name)) continue;
        const p = join(d, name);
        let st; try { st = statSync(p); } catch { continue; }
        if (st.isDirectory()) { if (n < depth) stack.push([p, n + 1]); continue; }
        const rel = norm(relative(R, p));
        if (matches(rel, globs) && !matches(rel, ignore)) out.add(rel);
      }
    }
  }
  return [...out];
}

// ---------- packs, detection, adapter ----------
function packsDir() { return join(FW, 'packs'); }
export function allPacks() {
  const d = packsDir(); const out = {};
  for (const n of readdirSync(d)) if (!n.startsWith('_') && existsSync(join(d, n, 'pack.json'))) out[n] = readJson(join(d, n, 'pack.json'));
  return out;
}
export function detect(R) {
  const found = {};
  for (const [name, pack] of Object.entries(allPacks())) {
    for (const rule of pack.detect || []) {
      for (const f of listFiles(R, [rule.glob], [], 5)) {
        if (rule.match && !new RegExp(rule.match, 'm').test(readFileSync(join(R, f), 'utf8'))) continue;
        (found[name] = found[name] || new Set()).add(dirname(f) === '.' ? '.' : norm(dirname(f)));
      }
    }
  }
  return Object.fromEntries(Object.entries(found).map(([k, v]) => [k, [...v].sort()]));
}
function gitRoot(start) {
  let d = resolve(start);
  for (;;) { if (existsSync(join(d, '.git'))) return d; const up = dirname(d); if (up === d) return null; d = up; }
}
export function findRoot(start = process.cwd()) {
  let d = resolve(start);
  for (;;) { if (existsSync(join(d, '.claude', 'fw.json'))) return d; const up = dirname(d); if (up === d) return null; d = up; }
}
const under = (base, pats) => pats.map((p) => (base === '.' ? p : `${base}/${p}`));

export function load(R) {
  const adapter = readJson(join(R, '.claude', 'fw.json'));
  const avail = allPacks();
  const packs = {};
  for (const name of adapter.packs) {
    if (!avail[name]) throw new Error(`pack "${name}" is not installed (${packsDir()}); a new stack writes its pack first (copy packs/_template)`);
    const base = JSON.parse(JSON.stringify(avail[name]));
    const ov = (adapter.override || {})[name] || {};
    for (const k of ['code', 'tests', 'ignore', 'results', 'rules']) if (ov[k]) base[k] = ov[k];
    base.security = { ...(base.security || {}), ...(ov.security || {}) };
    const bases = (adapter.bases || {})[name] || ['.'];
    base.bases = bases;
    base.codeGlobs = bases.flatMap((b) => under(b, base.code || []));
    base.testGlobs = bases.flatMap((b) => under(b, base.tests || []));
    base.ignoreGlobs = bases.flatMap((b) => under(b, base.ignore || []));
    packs[name] = base;
  }
  const regPath = join(R, adapter.registry || 'docs/fw/registry.json');
  const evPath = join(R, adapter.evidence || 'docs/fw/evidence.json');
  const statePath = join(R, '.claude', 'fw', 'state.json');
  return { R, adapter, packs, regPath, evPath, statePath,
    reg: readJson(regPath, { version: 1, features: [], functions: {} }), ev: readJson(evPath, {}), state: readJson(statePath, {}) };
}

// ---------- tests and proof ----------
export function parseTest(t) { const m = /^([\w-]+):(.+?)::(.+)$/.exec(t || ''); return m ? { pack: m[1], file: m[2], name: m[3] } : null; }
const stem = (f) => basename(f).replace(/\.[^.]+$/, '').replace(/\.(test|spec)$/, '');
function testFile(ctx, t) {
  const pack = ctx.packs[t.pack]; if (!pack) return null;
  ctx._tests = ctx._tests || {};
  const files = (ctx._tests[t.pack] = ctx._tests[t.pack] || listFiles(ctx.R, pack.testGlobs, pack.ignoreGlobs));
  return files.find((f) => f === t.file || stem(f) === stem(t.file)) || null;
}
function testExists(ctx, t) { const f = testFile(ctx, t); return !!f && new RegExp(`\\b${t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(readFileSync(join(ctx.R, f), 'utf8')); }

export function fnHash(ctx, fn) {
  const h = createHash('sha1');
  const files = [...(fn.code || [])];
  for (const c of fn.criteria || []) { const t = parseTest(c.test); const f = t && testFile(ctx, t); if (f) files.push(f); }
  for (const f of [...new Set(files)].sort()) { const p = join(ctx.R, f); h.update(f + '\0' + (existsSync(p) ? readFileSync(p, 'utf8').replace(/\r\n/g, '\n') : 'MISSING') + '\0'); }
  return h.digest('hex').slice(0, 16);
}
export function proofState(ctx, id) {
  const fn = ctx.reg.functions[id]; const e = ctx.ev[id] || {}; const hash = fnHash(ctx, fn);
  return { hash, missing: (fn.criteria || []).filter((c) => !(e[c.id] && e[c.id].ok && e[c.id].hash === hash)) };
}

// ---------- actors gate ----------
// Every function names who uses it (an actor row of the project's actors file) and the workspace it lives in, before any
// work starts. Configure in .claude/fw.json: "actors": { "file": "docs/ACTORS.md", "extra": ["System"],
// "workspaces": { "json": "<file>", "key": "<object key whose keys are workspaces>", "extra": [...] } }.
export function actorBook(ctx) {
  if (ctx._actors) return ctx._actors;
  const a = ctx.adapter.actors || { file: 'docs/ACTORS.md' }; const out = { actors: new Set(), workspaces: null, problems: [] };
  const f = join(ctx.R, a.file || 'docs/ACTORS.md');
  if (!existsSync(f)) out.problems.push(`actors gate: ${a.file || 'docs/ACTORS.md'} is missing; list who uses the app (a table whose first column is "Actor") before building`);
  else for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\|\s*([^|]+?)\s*\|/); if (!m || /^-+$|^:?-+:?$/.test(m[1]) || /^actor$/i.test(m[1])) continue; out.actors.add(m[1].toLowerCase()); out.actors.add(m[1].replace(/\s*\(.*\)\s*$/, '').toLowerCase());
  }
  for (const x of a.extra || []) out.actors.add(String(x).toLowerCase());
  const w = a.workspaces;
  if (w) { out.workspaces = new Set((w.extra || []).map(String));
    if (w.json) { const j = readJson(join(ctx.R, w.json), null); if (!j) out.problems.push(`actors gate: workspaces file ${w.json} is missing`); else Object.keys(w.key ? j[w.key] || {} : j).forEach((k) => out.workspaces.add(k)); } }
  return (ctx._actors = out);
}
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
export function actorProblems(ctx, id, fn) {
  const b = actorBook(ctx); const p = [];
  const as = list(fn.actor); if (!as.length) p.push(`${id}: no "actor": name who uses it, exactly as a row of the actors file`);
  for (const x of as) if (!b.actors.has(String(x).toLowerCase())) p.push(`${id}: actor "${x}" is not a row of the actors file; use one of its names or add the actor there first`);
  const ws = list(fn.workspace); if (!ws.length) p.push(`${id}: no "workspace": name the workspace (or portal) where each actor does it`);
  if (b.workspaces) for (const x of ws) if (!b.workspaces.has(String(x))) p.push(`${id}: workspace "${x}" does not exist (${[...b.workspaces].sort().join(', ')})`);
  return p;
}

// ---------- check ----------
// strict: proof must match the current code (push). Commit and ship allow a stale proof, because a stack such as
// frappe can only run its tests after shipping; the deploy proves right after, and push refuses anything unproven.
export function checkFn(ctx, id, fn, status = fn.status, strict = false) {
  const p = []; const r = rank(status);
  if (r < 0) return [`${id}: unknown status "${status}" (${STATUSES.join(', ')})`];
  if (!ctx.reg.features.some((f) => f.id === fn.feature)) p.push(`${id}: feature "${fn.feature}" not in the registry`);
  if (!fn.title) p.push(`${id}: no title`);
  p.push(...actorProblems(ctx, id, fn));
  if (r >= rank('specced')) {
    for (const k of ['perm', 'scope', 'spec']) if (!fn[k]) p.push(`${id}: specced needs "${k}"`);
    if (!Array.isArray(fn.data) || !fn.data.length || fn.data.some((d) => !DATA.includes(d))) p.push(`${id}: "data" lists what it touches: ${DATA.join(', ')}`);
    if (!(fn.packs || []).length) p.push(`${id}: "packs" names the stacks it is built on`);
    for (const pk of fn.packs || []) if (!ctx.packs[pk]) p.push(`${id}: pack "${pk}" is not in .claude/fw.json`);
    const cr = fn.criteria || []; const ids = new Set();
    if (!cr.length) p.push(`${id}: no acceptance criteria`);
    for (const c of cr) {
      if (!c.id || ids.has(c.id)) p.push(`${id}: criterion without a unique id`); ids.add(c.id);
      if (!KINDS.includes(c.kind)) p.push(`${id}.${c.id}: kind must be one of ${KINDS.join(', ')}`);
      if (!/given .+ when .+ then /i.test(c.text || '')) p.push(`${id}.${c.id}: write it as Given ... When ... Then ...`);
      const t = parseTest(c.test);
      if (!t) p.push(`${id}.${c.id}: reserve a test id "<pack>:<test file>::<test name>"`);
      else if (!(fn.packs || []).includes(t.pack)) p.push(`${id}.${c.id}: test pack "${t.pack}" is not one of the function's packs`);
    }
    const kinds = new Set(cr.map((c) => c.kind));
    if (fn.perm !== 'public' && !kinds.has('deny')) p.push(`${id}: security baseline needs a "deny" criterion (someone without ${fn.perm} is refused)`);
    if (fn.scope && fn.scope !== 'none' && !kinds.has('scope')) p.push(`${id}: scope "${fn.scope}" needs a "scope" criterion (scoped and company-wide)`);
    if ((fn.data || []).some((d) => d === 'money' || d === 'personal' || d === 'secret') && !kinds.has('audit')) p.push(`${id}: money, personal or secret data needs an "audit" criterion`);
    if (fn.route && !(fn.states || []).length) p.push(`${id}: a screen lists its states (loading, empty, error, denied, ...)`);
    if (fn.route && !kinds.has('state')) p.push(`${id}: a screen needs a "state" criterion`);
  }
  if (r >= rank('designed') && fn.route && !(fn.design && existsSync(join(ctx.R, fn.design)))) p.push(`${id}: designed needs "design" pointing at its design file`);
  if (r >= rank('built')) {
    if (!(fn.code || []).length) p.push(`${id}: built needs "code" (the files that implement it)`);
    for (const f of fn.code || []) if (!existsSync(join(ctx.R, f))) p.push(`${id}: code file missing: ${f}`);
    for (const c of fn.criteria || []) { const t = parseTest(c.test); if (t && ctx.packs[t.pack] && !testExists(ctx, t)) p.push(`${id}.${c.id}: test ${c.test} not written yet (fw scaffold ${id})`); }
  }
  if (r >= rank('proven') && strict) {
    const { missing } = proofState(ctx, id);
    if (missing.length) p.push(`${id}: ${status} but not proven on this code: ${missing.map((c) => c.id).join(', ')} (run the tests, then fw prove)`);
  }
  return p;
}

function srcHash(dir) {
  const h = createHash('sha1');
  const files = [join(dir, 'fw.mjs'), ...(existsSync(join(dir, 'packs')) ? readdirSync(join(dir, 'packs')).sort().map((n) => join(dir, 'packs', n, 'pack.json')) : [])];
  for (const f of files) if (existsSync(f)) h.update(readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
  return h.digest('hex');
}

export function check(ctx, mode = '') {
  const p = []; const strict = mode === '--push';
  for (const [name, pack] of Object.entries(ctx.packs)) {
    for (const cat of SEC) if (!((pack.security || {})[cat] || []).length) p.push(`pack ${name}: security baseline needs a "${cat}" scanner`);
    if (!(pack.tests || []).length || !(pack.results || []).length) p.push(`pack ${name}: no way to prove what it builds (tests and results)`);
    for (const r of pack.results || []) if (!PARSERS[r.parser]) p.push(`pack ${name}: unknown results parser ${r.parser}`);
  }
  // the pilot repo's source and the installed global copy must be the same framework
  const src = join(ctx.R, 'fw');
  if (existsSync(join(src, 'fw.mjs')) && existsSync(join(HOME_FW, 'fw.mjs')) && srcHash(src) !== srcHash(HOME_FW)) p.push('framework: the installed copy (~/.claude/fw) differs from fw/ here; run node fw/fw.mjs install');
  p.push(...actorBook(ctx).problems);
  const fids = new Set();
  for (const f of ctx.reg.features) {
    if (fids.has(f.id)) p.push(`feature ${f.id} twice`); fids.add(f.id);
    for (const g of f.groups || []) {
      if (g.plan && (!g.plan.budget || !g.plan.model || !g.plan.effort || !(g.plan.tools || []).length)) p.push(`group ${g.id}: a token plan needs budget, model, effort and tools`);
      for (const t of g.tasks || []) for (const fn of t.functions || []) if (!ctx.reg.functions[fn]) p.push(`task ${t.id}: unknown function ${fn}`);
    }
  }
  for (const [id, fn] of Object.entries(ctx.reg.functions)) {
    p.push(...checkFn(ctx, id, fn, fn.status, strict));
    if (strict && fn.status === 'built') p.push(`${id}: built but not proven; push needs proof`);
  }
  return p;
}

// ---------- registry walking ----------
function tasks(reg) { const out = []; reg.features.forEach((f, fi) => (f.groups || []).forEach((g) => (g.tasks || []).forEach((t) => out.push({ f, g, t, fi })))); return out; }
const groupOf = (reg, id) => tasks(reg).find((x) => x.t.id === id) || null;
const VALUE = { high: 0, medium: 1, low: 2 };
// A task is done when marked so or when every function in it has shipped (v0.2: no stale 'next' after a ship).
export const taskDone = (ctx, t) => t.status === 'done' || ((t.functions || []).length > 0 && t.functions.every((id) => ctx.reg.functions[id]?.status === 'shipped'));
export function next(ctx) {
  const open = tasks(ctx.reg).filter((x) => !taskDone(ctx, x.t));
  const blocked = (x) => (x.t.after || []).some((a) => { const y = groupOf(ctx.reg, a); return y && !taskDone(ctx, y.t); });
  const ready = open.filter((x) => !blocked(x));
  ready.sort((a, b) => (VALUE[a.f.value] ?? 1) - (VALUE[b.f.value] ?? 1) || a.fi - b.fi || (a.g.order ?? 99) - (b.g.order ?? 99));
  return ready[0] || null;
}
function needs(ctx, id) {
  const fn = ctx.reg.functions[id]; const i = rank(fn.status);
  if (i >= rank('proven')) return fn.status === 'shipped' ? 'done' : 'ship it';
  let nxt = STATUSES[i + 1]; if (nxt === 'designed' && !fn.route) nxt = 'built';
  if (nxt === 'proven') return 'run the tests, then fw prove';
  const p = checkFn(ctx, id, fn, nxt);
  return `to reach ${nxt}: ` + (p.length ? p.map((x) => x.replace(new RegExp(`^${id}[:.] ?`), '')).join('; ') : `ready: fw set ${id} ${nxt}`);
}

// ---------- tokens ----------
// Batching (v0.2, owner 2026-12-02 "better and cheaper results"): tasks in one group that touch the same code or test
// file pay for the same context load, checks and deploy twice. Hints name them; fw merge joins them into one task.
function touches(ctx, t) {
  const out = new Set();
  for (const id of t.functions || []) { const f = ctx.reg.functions[id]; if (!f) continue;
    for (const c of f.code || []) out.add(c);
    for (const c of f.criteria || []) { const x = parseTest(c.test); if (x) out.add(x.file); } }
  return out;
}
export function batchHints(ctx) {
  const out = [];
  for (const f of ctx.reg.features) for (const g of f.groups || []) {
    // a task still waiting on its spec or mockup (a function only mapped) can't join one that is ready to build
    const ready = (t) => (t.functions || []).every((id) => rank(ctx.reg.functions[id]?.status) > 0);
    const open = (g.tasks || []).filter((t) => !taskDone(ctx, t) && ready(t));
    for (let i = 0; i < open.length; i++) for (let j = i + 1; j < open.length; j++) {
      const a = touches(ctx, open[i]); const shared = [...touches(ctx, open[j])].filter((x) => a.has(x));
      if (shared.length) out.push(`batch: ${open[i].id} and ${open[j].id} share ${shared.slice(0, 3).join(', ')}; build them as one task with one deploy (fw merge ${open[i].id} ${open[j].id})`);
    }
  }
  return out;
}
// Changed tests first (v0.2.1, owner 2026-12-02): the admin-p1-panel deploy failed after a full build and suite on a
// bug one test file would have shown in a minute. A deploy runs these files first and stops at the first failure.
// They are the open task's test files plus every test file changed since the last shipped commit (git, work tree too).
export function changedTests(ctx, packName, since) {
  const pack = ctx.packs[packName]; if (!pack) return [];
  const out = new Set();
  const a = ctx.state.active; const x = a && groupOf(ctx.reg, a.id);
  if (x) for (const id of x.t.functions || []) for (const c of ctx.reg.functions[id]?.criteria || []) {
    const t = parseTest(c.test); const f = t && t.pack === packName && testFile(ctx, t); if (f) out.add(f); }
  const rev = since || ctx.state.shipped?.[packName];
  let files = [];
  // no shell: cmd.exe would eat a ^ in the revision
  if (rev) try { files = execFileSync('git', ['diff', '--name-only', rev, '--'], { cwd: ctx.R, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n'); } catch { files = []; }
  for (const f of files.map((l) => l.trim()).filter(Boolean))
    if (matches(f, pack.testGlobs) && !matches(f, pack.ignoreGlobs || []) && existsSync(join(ctx.R, f))) out.add(f);
  return [...out].sort();
}

export function merge(ctx, keep, drop) {
  const a = groupOf(ctx.reg, keep); const b = groupOf(ctx.reg, drop);
  if (!a || !b || a.g !== b.g || keep === drop) return 'merge needs two different tasks in the same group';
  a.t.functions = [...new Set([...(a.t.functions || []), ...(b.t.functions || [])])];
  a.t.title = `${a.t.title} + ${b.t.title}`;
  if (b.t.budget) a.t.budget = (a.t.budget || 0) + b.t.budget;
  a.g.tasks = a.g.tasks.filter((t) => t !== b.t);
  for (const t of a.g.tasks) if (t.after) t.after = [...new Set(t.after.map((x) => (x === drop ? keep : x)))].filter((x) => x !== t.id);
  return null;
}

export function transcriptTokens(path, fromLine = 0, toLine = Infinity) {
  if (!path || !existsSync(path)) return { lines: fromLine, t: null };
  const lines = readFileSync(path, 'utf8').split('\n'); const seen = new Set();
  const t = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
  for (let i = Math.min(fromLine, lines.length); i < Math.min(toLine, lines.length); i++) {
    if (!lines[i]) continue; let o; try { o = JSON.parse(lines[i]); } catch { continue; }
    const m = o.message; if (o.type !== 'assistant' || !m || !m.usage) continue;
    if (m.id) { if (seen.has(m.id)) continue; seen.add(m.id); }
    t.input += m.usage.input_tokens || 0; t.cacheRead += m.usage.cache_read_input_tokens || 0;
    t.cacheWrite += m.usage.cache_creation_input_tokens || 0; t.output += m.usage.output_tokens || 0;
  }
  // a file ending in a newline splits into a trailing '': do not count it, or the next read skips a line
  return { lines: lines.length - (lines[lines.length - 1] === '' ? 1 : 0), t };
}
// what the work costs: fresh input, cache writes and output in full, cache reads at a tenth (their price)
export const cost = (t) => Math.round(t.input + t.cacheWrite + t.output + t.cacheRead / 10);
// how big the context is now: the last call's input (fresh + cache read + cache write); every call pays to re-read it
export function contextTokens(path) {
  if (!path || !existsSync(path)) return 0;
  const lines = readFileSync(path, 'utf8').split('\n');
  for (let i = lines.length - 1; i >= 0; i--) { if (!lines[i].includes('"usage"')) continue; let o; try { o = JSON.parse(lines[i]); } catch { continue; }
    const u = o.type === 'assistant' && o.message?.usage; if (u) return (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); }
  return 0;
}
export const AUTO_COMPACT = 100000; // owner trial 2026-12-03: compact at the 100k minimum; restore 200000 if work gets worse
const ledgerPath = (ctx) => join(ctx.R, '.claude', 'fw', 'ledger.jsonl');
function ledger(ctx) { const p = ledgerPath(ctx); return existsSync(p) ? readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; }

// ---------- live budget (checked on every edit and command, not only at turn end) ----------
export const ADHOC_BUDGET = 300000, HARD = 1; // owner 2026-12-09: stop at the budget itself, every call, not at 1.5x
export function taskBudget(ctx) {
  const a = ctx.state.active; if (!a) return null;
  if (a.id === 'adhoc') return { id: 'adhoc', budget: a.budget || ADHOC_BUDGET };
  const x = groupOf(ctx.reg, a.id); return x ? { id: a.id, budget: x.t.budget || 0 } : null;
}
// spent on the open task: its ledger rows plus this session's turn so far (read at most every 30 s)
export function liveSpend(ctx, input = {}, now = Date.now()) {
  const a = ctx.state.active; if (!a) return 0;
  const key = input.session_id || 'session'; const c = ctx.state.live;
  if (c && c.task === a.id && c.key === key && c.since === a.at && now - c.when < 30000) return c.v;
  const since = String(a.at || '').slice(0, 16);
  const past = ledger(ctx).filter((r) => r.task === a.id && (a.id !== 'adhoc' || r.at >= since)).reduce((n, r) => n + (r.cost || 0), 0);
  // count the transcript only from where this task started (set on the first gate call after fw start)
  a.line = a.line || {}; if (a.line[key] == null && input.transcript_path) a.line[key] = transcriptTokens(input.transcript_path, Infinity).lines;
  const { t } = transcriptTokens(input.transcript_path, Math.max((ctx.state.marks || {})[key] || 0, a.line[key] || 0));
  const v = past + (t ? cost(t) : 0); ctx.state.live = { task: a.id, key, since: a.at, when: now, v }; writeJson(ctx.statePath, ctx.state); return v;
}
// commands that only read, or run fw itself, stay allowed past the hard stop
const READ_ONLY = /^\s*(cd|pwd|echo|cat|head|tail|wc|ls|grep|rg|find|sed -n|git (status|diff|log|show|rev-parse|branch)|fw|node \S*fw\.mjs|sh scripts\/fw\.sh|npx( -y)? gistline|python3? \S*docsec\.py)\b/;
export const readOnly = (cmd) => !/[^2]>|>>/.test(cmd) && cmd.replace(/"[^"]*"|'[^']*'/g, '""').split(/&&|\|\||;|\||\n/).filter((s) => s.trim()).every((s) => READ_ONLY.test(s.replace(/^\s*\w+=("[^"]*"|'[^']*'|\S*)\s+/, '')));
const BUDGET_FILES = ['docs/fw/IMPROVEMENTS.md', 'docs/HANDOFF.md'];
// the context the last call carried: every call re-reads it, so a big one is the usual cause of an overrun
export function lastContext(path) {
  if (!path || !existsSync(path)) return 0; const lines = readFileSync(path, 'utf8').trimEnd().split('\n');
  for (let i = lines.length - 1; i >= 0 && i >= lines.length - 400; i--) { let o; try { o = JSON.parse(lines[i]); } catch { continue; }
    const u = o.type === 'assistant' && o.message?.usage; if (u) return (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); }
  return 0;
}
export const BIG_CONTEXT = 120000, CTX_STOP = 150000;
const contextHint = (input) => { const c = lastContext(input.transcript_path);
  return c > BIG_CONTEXT ? ` The context is ${Math.round(c / 1000)}k, so each call costs about ${Math.round(c / 10000)}k: compact it (/compact) or close finished work (fw done) before going on.` : ''; };
// the owner's summary of a closed task (owner rule 2026-12-03): numbered, each point says what, why, where and how
// in plain words, once. Kept in docs/fw/summaries/<task>-<date>.md and printed by fw done.
export const SUMMARY_FORMAT = 'Format: 1-7 lines, "1. What: <done>. Why: <reason>. Where: <screen or file>. How: <the way it works>." Plain words, each line under 320 characters, no point repeated.';
export const summaryPath = (ctx, a) => join(ctx.R, 'docs', 'fw', 'summaries', `${a.id === 'adhoc' ? 'adhoc-' + String(a.at || '').slice(0, 10) : a.id}.md`);
export function summaryCheck(text) {
  const L = String(text).split('\n').map((l) => l.trim()).filter(Boolean);
  if (!L.length) return 'it is missing.'; if (L.length > 7) return `it has ${L.length} lines; keep it to 7 or fewer.`;
  const seen = new Set();
  for (const [i, l] of L.entries()) {
    if (!l.startsWith(`${i + 1}. `)) return `line ${i + 1} must start with "${i + 1}. ".`;
    if (l.length > 320) return `line ${i + 1} is ${l.length} characters; keep it under 320.`;
    const m = l.match(/What:\s*(.+?)\s*Why:\s*(.+?)\s*Where:\s*(.+?)\s*How:\s*(.+)/i);
    if (!m) return `line ${i + 1} needs What:, Why:, Where: and How:, in that order.`;
    const k = m[1].toLowerCase().replace(/\W+/g, ' ').trim(); if (seen.has(k)) return `line ${i + 1} repeats an earlier point.`; seen.add(k);
  }
  return null;
}
// raising a budget: Claude may do it alone when the reason passes these checks (owner rule 2026-12-03)
export const RAISE_USAGE = 'fw budget <task> <tokens> cause=scope|estimate|flaw why="<what went over, 20+ chars>" [fix="<changed file>: <what now prevents it>"] (cause=flaw needs fix=).';
export const RAISE_CAUSES = ['scope', 'estimate', 'flaw'], RAISE_STEP = 2, RAISE_FREE = 3;
// null when the raise is approved, else why not. changed(path) says whether that file was changed in this work.
export function raiseCheck(t, n, o, changed) {
  if (!RAISE_CAUSES.includes(o.cause)) return 'say the cause: cause=scope (the work grew), estimate (it was sized too small) or flaw (a fault in the tools or process wasted tokens). ' + RAISE_USAGE;
  if (!o.why || o.why.trim().length < 20) return 'why= must say what went over in 20+ characters. ' + RAISE_USAGE;
  if (o.cause === 'flaw') { const f = String(o.fix || ''); const p = f.split(':')[0].trim();
    if (!p || f.length < p.length + 10) return 'a flaw must be fixed before the raise: fix="<changed file>: <what now prevents it>". ' + RAISE_USAGE;
    if (!changed(p)) return `fix= names ${p}, which has no change in this work; fix the flaw first, then raise.`; }
  if (n > RAISE_STEP * t.budget) return `one raise may at most double the budget (${t.budget} -> ${RAISE_STEP * t.budget}); finish a piece and close it instead.`;
  if ((t.raises || 0) >= RAISE_FREE && (!o.owner || o.owner.length < 4)) return `task already raised ${t.raises} times; a further raise needs the owner: owner="<their words>".`;
  return null;
}
// null, or the reason to refuse: once over budget (log why), always over HARD x budget until fw budget raises it
export function budgetGate(ctx, input, rel) {
  const b = taskBudget(ctx); if (!b || !b.budget) return null;
  const cmd = String(input.tool_input?.command || '');
  if (rel ? BUDGET_FILES.includes(rel) : readOnly(cmd)) return null;
  const spent = liveSpend(ctx, input); const s = ctx.state; s.asked = s.asked || {};
  const k = `over:${b.id}:${b.budget}`;
  const hint = contextHint(input);
  if (spent > b.budget) return `Token budget HARD STOP: task ${b.id} spent ${spent} of ${b.budget}.${hint} Stop and find the cause before spending more: close what is shipped (fw done), or raise it with the cause and its fix: ${RAISE_USAGE.replace('<task>', b.id)}`;
  // a long context makes every call dear: past CTX_STOP, nothing changes until the piece is closed or the chat compacted
  const c = lastContext(input.transcript_path), ck = `ctx:${b.id}:${Math.floor(c / 25000)}`;
  if (c > CTX_STOP && !s.asked[ck]) { s.asked[ck] = true; writeJson(ctx.statePath, s);
    return `Context STOP: ${Math.round(c / 1000)}k, so each call costs about ${Math.round(c / 10000)}k. Close the finished piece (fw done, commit) and ask the owner to /compact before the next piece. (Shows again every 25k.)`; }
  return null;
}
// what recent tasks really cost: the median of the last 10 closed tasks' ledger totals
export function medianSpend(ctx) {
  const by = new Map(); for (const r of ledger(ctx)) if (r.task && r.task !== 'adhoc' && r.task !== ctx.state.active?.id) by.set(r.task, (by.get(r.task) || 0) + (r.cost || 0));
  const v = [...by.values()].slice(-10).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0;
}

// ---------- prove ----------
export const PARSERS = {
  'fw-line': (text) => { const m = /FWRESULT (\{.*\})/.exec(text); if (!m) throw new Error('no FWRESULT line in the test output'); return JSON.parse(m[1]); },
  'vitest-json': (text) => {
    const j = JSON.parse(text); const passed = [], failed = [];
    for (const f of j.testResults || []) for (const a of f.assertionResults || []) (a.status === 'passed' ? passed : failed).push(`${stem(norm(f.name || ''))}::${a.title}`);
    return { passed, failed };
  },
  'playwright-json': (text) => {
    const j = JSON.parse(text.slice(text.indexOf('{'))); const passed = [], failed = [];
    const visit = (s, file) => { const fl = s.file || file;
      for (const sp of s.specs || []) { const ok = (sp.tests || []).length && sp.tests.every((t) => (t.results || []).some((r) => r.status === 'passed')); (ok ? passed : failed).push(`${stem(sp.file || fl || '')}::${sp.title}`); }
      for (const c of s.suites || []) visit(c, fl); };
    for (const s of j.suites || []) visit(s, s.file);
    return { passed, failed };
  },
};
const fill = (s, ctx, base = '.') => s.replace(/\{root\}/g, norm(ctx.R)).replace(/\{base\}/g, base);

export function prove(ctx, packName, from, run = false) {
  const pack = ctx.packs[packName]; if (!pack) throw new Error('unknown pack ' + packName);
  const passed = new Set(); let read = 0;
  for (const r of pack.results || []) {
    if (run && r.cmd) for (const b of pack.bases) {
      try { const out = execSync(fill(r.cmd, ctx, b), { cwd: join(ctx.R, b), stdio: 'pipe', shell: true, timeout: 1800000 }); if (r.stdout) writeFileSync(join(ctx.R, fill(r.file, ctx, b)), out); }
      catch (e) { if (r.stdout && e.stdout) writeFileSync(join(ctx.R, fill(r.file, ctx, b)), e.stdout); }
    }
    const file = from || fill(r.file, ctx);
    if (!existsSync(join(ctx.R, file))) continue;
    read++;
    const res = PARSERS[r.parser](readFileSync(join(ctx.R, file), 'utf8'));
    for (const x of res.passed) { const [f, n] = x.split('::'); passed.add(stem(f) + '::' + n); }
    if (from) break;
  }
  if (!read) throw new Error(`no test output for ${packName}; run its tests first (or fw prove --pack ${packName} --run)`);
  const at = new Date().toISOString(); const out = { proven: [], short: [] };
  for (const [id, fn] of Object.entries(ctx.reg.functions)) {
    if (rank(fn.status) < rank('built')) continue;
    const hash = fnHash(ctx, fn); let touched = false;
    for (const c of fn.criteria || []) {
      const t = parseTest(c.test); if (!t || t.pack !== packName) continue;
      touched = true;
      const ok = passed.has(stem(t.file) + '::' + t.name);
      (ctx.ev[id] = ctx.ev[id] || {})[c.id] = { ok, hash, at, pack: packName };
      if (!ok) out.short.push(`${id}.${c.id} (${c.test})`);
    }
    if (!touched) continue;
    const { missing } = proofState(ctx, id);
    if (!missing.length && rank(fn.status) < rank('proven')) { fn.status = 'proven'; out.proven.push(id); }
    if (missing.length && rank(fn.status) >= rank('proven')) fn.status = 'built';
  }
  writeJson(ctx.evPath, ctx.ev); writeJson(ctx.regPath, ctx.reg);
  return out;
}

// ---------- security scanners ----------
function rulesScan(ctx, pack) {
  const hits = [];
  for (const f of listFiles(ctx.R, pack.codeGlobs, pack.ignoreGlobs)) {
    const lines = readFileSync(join(ctx.R, f), 'utf8').split('\n');
    lines.forEach((l, i) => { if (l.includes('fw-ok:')) return; for (const r of pack.rules || []) if (new RegExp(r.re).test(l)) hits.push(`${f}:${i + 1} ${r.msg}`); });
  }
  return hits;
}
export function scan(ctx, stage = 'commit') {
  const fails = [];
  for (const [name, pack] of Object.entries(ctx.packs)) for (const cat of SEC) for (const s of (pack.security || {})[cat] || []) {
    if ((s.stage || 'commit') !== stage) continue;
    if (s.cmd === 'fw:rules') { const h = rulesScan(ctx, pack); if (h.length) fails.push(`${name} ${cat} rules:\n  ${h.join('\n  ')}`); continue; }
    for (const b of s.cmd.includes('{base}') ? pack.bases : ['.']) {
      try { execSync(fill(s.cmd, ctx, b), { cwd: ctx.R, stdio: 'pipe', shell: true, timeout: 600000 }); }
      catch (e) { fails.push(`${name} ${cat}: ${fill(s.cmd, ctx, b)}\n${String(e.stdout || '').slice(-800)}${String(e.stderr || '').slice(-400)}`); }
    }
  }
  return fails;
}

// ---------- hooks ----------
function excuse(ctx, kind, text) {
  const p = join(ctx.R, ctx.adapter.excuses || 'docs/fw/excuses.log'); mkdirSync(dirname(p), { recursive: true });
  appendFileSync(p, `${new Date().toISOString().slice(0, 16)} ${kind} ${text.replace(/\s+/g, ' ').slice(0, 200)}\n`);
}
const INIT = 'node "' + norm(join(HOME_FW, 'fw.mjs')) + '" init';
// a project with a stack this framework knows but no adapter is refused until it runs fw init
function unadopted(dir) {
  const g = gitRoot(dir); if (!g) return null;
  const cache = join(HOME_FW, '.detect-cache.json'); const c = readJson(cache, {});
  let d = c[g]; if (!d || Date.now() - d.at > 86400000) { try { d = { at: Date.now(), packs: detect(g) }; c[g] = d; writeJson(cache, c); } catch { return null; } }
  return Object.keys(d.packs).length ? { root: g, packs: d.packs } : null;
}

export function preEdit(ctx, input) {
  const file = input.tool_input?.file_path || input.tool_input?.notebook_path; if (!file) return null;
  const rel = norm(relative(ctx.R, resolve(input.cwd || ctx.R, file))); if (rel.startsWith('..')) return null;
  const over = budgetGate(ctx, input, rel); if (over) return over;
  if (!Object.values(ctx.packs).some((p) => matches(rel, p.codeGlobs) && !matches(rel, p.ignoreGlobs))) return null;
  const a = ctx.state.active;
  if (!a) return `Build framework: ${rel} is app code and no task is open. Run "fw next", then "fw start <task>" (or fw start adhoc "<reason>" for work outside the registry; it is logged).`;
  if (a.id === 'adhoc') return null;
  const x = groupOf(ctx.reg, a.id); if (!x) return `Build framework: the open task ${a.id} is gone from the registry; start another.`;
  const behind = x.t.functions.filter((n) => rank(ctx.reg.functions[n]?.status) < rank('specced'));
  if (behind.length) return `Build framework: spec first; not specced yet: ${behind.join(', ')} (fw trace <fn>).`;
  const isTest = Object.values(ctx.packs).some((p) => matches(rel, p.testGlobs));
  if (!isTest && matches(rel, ctx.adapter.screenCode || [])) {
    const und = x.t.functions.filter((n) => { const f = ctx.reg.functions[n]; return f.route && rank(f.status) < rank('designed'); });
    if (und.length) return `Build framework: screens come after design; not designed yet: ${und.join(', ')} (fw set <fn> designed once the design exists).`;
  }
  return null;
}

// app code changed or new but not committed (a deploy would ship without it)
export function uncommittedCode(ctx) {
  const r = spawnSync('git', ['ls-files', '-m', '-o', '--exclude-standard'], { cwd: ctx.R, encoding: 'utf8' });
  if (r.status !== 0) return [];
  return [...new Set(r.stdout.split('\n').map((l) => norm(l.trim())).filter(Boolean))]
    .filter((f) => Object.values(ctx.packs).some((p) => matches(f, p.codeGlobs) && !matches(f, p.ignoreGlobs)));
}
// cheap local checks that catch a failing deploy before it costs one: adapter "preflight" [{cmd, msg}], each must exit 0
export function preflight(ctx) {
  const out = [];
  for (const p of ctx.adapter.preflight || []) {
    const r = spawnSync(p.cmd, { cwd: ctx.R, encoding: 'utf8', shell: true, timeout: 120000 });
    if (r.status !== 0) out.push(`preflight: ${p.msg || p.cmd}\n    ${String((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-4).join('\n    ')}`);
  }
  return out;
}
// the mistakes each pack already paid for once, shown when a task opens so they are avoided, not rediscovered
export const traps = (ctx) => Object.entries(ctx.packs).flatMap(([n, p]) => (p.traps || []).map((t) => `${n}: ${t}`)).concat((ctx.adapter.traps || []).map((t) => 'project: ' + t));
// the verb must be git's subcommand (options like -C dir may sit between): "git stash push" or grep "git.*push" is no push (v0.4.2)
export const GIT = (verb) => new RegExp(`(?:^|[|;&(\\s])git(?:\\s+-[cC]\\s+\\S+|\\s+--?[\\w-]+(?:=\\S+)?)*\\s+${verb}\\b`);
export function preBash(ctx, input) {
  const cmd = String(input.tool_input?.command || '');
  const commit = GIT('commit').test(cmd), push = GIT('push').test(cmd);
  const deploy = !!ctx.adapter.deployMatch && new RegExp(ctx.adapter.deployMatch).test(cmd) && !readOnly(cmd); // reading the deploy script is not a deploy (v0.4.1)
  const ok = /\bFW_OK=("[^"]{8,}"|'[^']{8,}')/.exec(cmd);
  const over = budgetGate(ctx, input, null); if (over) return over; // FW_OK does not lift the budget; only fw budget why= does
  if (!commit && !push && !deploy) return null;
  if (ok) { excuse(ctx, 'gate', ok[1]); return null; }
  if (deploy) { const dirty = uncommittedCode(ctx); if (dirty.length) return `Build framework gate (deploy) refused: commit the app code first (a deploy ships commits): ${dirty.slice(0, 8).join(', ')}`;
    const pf = preflight(ctx); if (pf.length) return `Build framework gate (deploy) refused before spending a deploy:\n  ${pf.join('\n  ')}`; }
  const mode = push ? '--push' : deploy ? '--ship' : '';
  const p = check(ctx, mode);
  if (!p.length && (deploy || (commit && ctx.adapter.scanOnCommit !== false))) p.push(...scan(ctx, deploy ? 'ship' : 'commit'));
  return p.length ? `Build framework gate (${push ? 'push' : deploy ? 'deploy' : 'commit'}) refused:\n  ${p.slice(0, 25).join('\n  ')}\nFix these, or excuse once with FW_OK="<reason>" in the command (logged).` : null;
}

export function stopHook(ctx, input) {
  const s = ctx.state; s.marks = s.marks || {}; s.asked = s.asked || {};
  const key = input.session_id || 'session';
  const a = s.active; const msgs = []; const from = s.marks[key] || 0; const st = a?.line?.[key];
  // a task opened mid-turn is charged only from its start line; the part before goes to no task
  const parts = st > from ? [[from, st, null], [st, Infinity, a]] : [[from, Infinity, a]]; let lines = from;
  for (const [f, to, who] of parts) { const r = transcriptTokens(input.transcript_path, f, to); if (to === Infinity) lines = r.lines; const t = r.t;
    if (t && cost(t) > 0) { mkdirSync(dirname(ledgerPath(ctx)), { recursive: true });
      appendFileSync(ledgerPath(ctx), JSON.stringify({ at: new Date().toISOString().slice(0, 16), session: String(key).slice(0, 8), task: who?.id || null, group: who?.group || null, ...t, cost: cost(t) }) + '\n'); } }
  s.marks[key] = lines;
  if (!input.stop_hook_active) {
    const b = taskBudget(ctx); delete s.live;
    if (b?.budget) { const sp = ledger(ctx).filter((r) => r.task === b.id && (b.id !== 'adhoc' || r.at >= String(a.at || '').slice(0, 16))).reduce((n, r) => n + (r.cost || 0), 0);
      if (sp > 0.8 * b.budget && sp <= b.budget && !s.asked['80:' + b.id + ':' + b.budget]) { s.asked['80:' + b.id + ':' + b.budget] = true;
        msgs.push(`Token budget: task ${b.id} is at ${sp} of ${b.budget} (80%). Finish the smallest shippable piece now; edits stop at ${Math.round(HARD * b.budget)}.`); } }
    if (a?.group) {
      const x = tasks(ctx.reg).find((y) => y.g.id === a.group); const budget = x?.g.plan?.budget || 0;
      const spent = ledger(ctx).filter((r) => r.group === a.group).reduce((n, r) => n + (r.cost || 0), 0);
      const tb = x?.g.tasks.find((t) => t.id === a.id)?.budget || 0;
      const tspent = ledger(ctx).filter((r) => r.task === a.id).reduce((n, r) => n + (r.cost || 0), 0);
      if (tb && tspent > tb && !s.asked['task:' + a.id]) { s.asked['task:' + a.id] = true;
        msgs.push(`Token budget: task ${a.id} spent ${tspent} of ${tb}. Add one line to docs/fw/IMPROVEMENTS.md on why and what to do differently, then re-budget (fw budget ${a.id} <tokens>).`); }
      if (budget && spent > budget && !s.asked[a.group]) { s.asked[a.group] = true;
        msgs.push(`Token budget: group ${a.group} spent ${spent} of ${budget}. Add one line to docs/fw/IMPROVEMENTS.md on why and what to do differently, then re-plan the rest (fw plan ${a.group} budget=...).`); }
    }
    for (const f of ctx.reg.features) {
      const fns = Object.values(ctx.reg.functions).filter((v) => v.feature === f.id);
      if (fns.length && fns.every((v) => v.status === 'shipped') && !f.retro && !s.asked['retro:' + f.id]) { s.asked['retro:' + f.id] = true;
        msgs.push(`Retro due: feature ${f.id} shipped. Add what escaped, tokens against budget and hook misfires to docs/fw/IMPROVEMENTS.md, then set "retro" on the feature.`); }
    }
  }
  writeJson(ctx.statePath, s);
  return msgs.length ? msgs.join('\n') : null;
}

export function sessionText(ctx) {
  const a = ctx.state.active; const n = next(ctx);
  const L = [`=== BUILD FRAMEWORK v${VERSION} (global, docs/FRAMEWORK.md): app code needs an open task; status moves only on proof; commit, push and deploy are gated ===`];
  if (a) {
    L.push(`Open task: ${a.id}${a.reason ? ' (' + a.reason + ')' : ''}`);
    const x = a.id === 'adhoc' ? null : groupOf(ctx.reg, a.id);
    if (x?.g.plan) { const pl = x.g.plan; L.push(`Token plan ${x.g.id}: budget ${pl.budget}, model ${pl.model}, effort ${pl.effort}, tools ${pl.tools.join(', ')}${pl.skip ? '; skip: ' + pl.skip : ''}`); }
  } else if (n) L.push(`Next: ${n.t.id} (${n.t.title}), group ${n.g.id}.${n.g.plan ? '' : ' No token plan yet: decide budget, model, effort and tools (fw plan) before starting.'}`);
  else L.push('No open tasks in the registry.');
  L.push(...batchHints(ctx));
  return L.join('\n');
}

// ---------- install / init ----------
function copyDir(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const n of readdirSync(src)) { if (n === 'test' || n.startsWith('.')) continue; const s = join(src, n), d = join(dst, n);
    if (statSync(s).isDirectory()) copyDir(s, d); else copyFileSync(s, d); }
}
export function install(settingsPath = join(dirname(HOME_FW), 'settings.json')) {
  if (resolve(FW) !== resolve(HOME_FW)) copyDir(FW, HOME_FW);
  const node = `node "${norm(join(HOME_FW, 'fw.mjs'))}" hook`;
  const s = readJson(settingsPath, {}); s.hooks = s.hooks || {};
  const want = { PreToolUse: [['Write|Edit|MultiEdit|NotebookEdit', 'pre-edit'], ['Bash|PowerShell', 'pre-bash']], Stop: [[null, 'stop']], SessionStart: [[null, 'session']] };
  for (const [ev, list] of Object.entries(want)) {
    s.hooks[ev] = (s.hooks[ev] || []).filter((h) => !(h.hooks || []).some((x) => /fw.mjs" hook /.test(String(x.command))));
    for (const [matcher, name] of list) s.hooks[ev].push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: `${node} ${name}`, timeout: name === 'pre-bash' ? 900 : 30 }] });
  }
  // Claude Code compacts on its own once the context reaches this many tokens (docs: env-vars, CLAUDE_CODE_AUTO_COMPACT_WINDOW, min 100000)
  s.env = s.env || {}; if (!s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW || s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW === '200000') s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = String(AUTO_COMPACT);
  if (existsSync(settingsPath)) copyFileSync(settingsPath, settingsPath + '.bak-fw');
  writeJson(settingsPath, s);
  return settingsPath;
}
export function init(R) {
  const packs = detect(R);
  const p = join(R, '.claude', 'fw.json');
  if (existsSync(p)) return { exists: true, packs };
  writeJson(p, { version: 1, packs: Object.keys(packs), bases: packs, registry: 'docs/fw/registry.json', evidence: 'docs/fw/evidence.json', excuses: 'docs/fw/excuses.log', deployMatch: null, scanOnCommit: true, screenCode: [], actors: { file: 'docs/ACTORS.md', extra: [] }, override: {} });
  if (!existsSync(join(R, 'docs/fw/registry.json'))) writeJson(join(R, 'docs/fw/registry.json'), { version: 1, features: [], functions: {} });
  const gi = join(R, '.gitignore'); const cur = existsSync(gi) ? readFileSync(gi, 'utf8') : '';
  if (!cur.includes('.claude/fw/')) appendFileSync(gi, (cur.endsWith('\n') || !cur ? '' : '\n') + '# build framework local state and token ledger\n.claude/fw/\n');
  return { exists: false, packs };
}

// ---------- CLI ----------
function kv(args) { const o = {}; for (const a of args) { const i = a.indexOf('='); if (i > 0) o[a.slice(0, i)] = a.slice(i + 1); } return o; }
function readStdin() { try { return JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { return {}; } }

// ---------- QA runs (v0.6.0, owner 2026-12-09): pilot first, a token budget per step, a method flaw stops the work ----------
// A QA tool exits 0 (clean), 1 (it found app flaws: the report) or 3 (the tool itself is wrong: a flaw in the method).
// A full run is refused until a pilot of the same tool code passed; a flaw is logged in IMPROVEMENTS.md and needs a fixed
// tool (new hash) and a new pilot. Output goes to .ci/qa/<suite>.<mode>.log; only its last lines are printed.
export function currentTranscript(R) {
  const key = norm(R).replace(/[:\/]/g, '-'); const d = join(homedir(), '.claude', 'projects', key);
  if (!existsSync(d)) return null;
  const f = readdirSync(d).filter((n) => n.endsWith('.jsonl')).map((n) => join(d, n)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return f[0] || null;
}
export const qaHash = (R, files) => { const h = createHash('sha1'); for (const f of files) { const p = join(R, f); h.update(f + (existsSync(p) ? readFileSync(p) : 'missing')); } return h.digest('hex').slice(0, 12); };
export function qaGate(q, mode, hash, spent, why) {
  if (!q.budget) return 'set a token budget for this step: budget=N';
  const last2 = (q.runs || []).slice(-2); if (last2.length === 2 && last2.every((r) => r.code !== 0 && r.code !== 1) && !(why && why.length >= 15)) return 'two method flaws in a row: stop and write the cause first: why="<cause and what the fix changes>"';
  if (spent != null && spent > q.budget) return `step budget spent (${spent} of ${q.budget}); raise it with a reason: budget=N why="<cause and fix>"`;
  if (mode === 'full' && !(q.pilot && q.pilot.ok && q.pilot.hash === hash)) return q.pilot && q.pilot.hash === hash ? 'the last pilot of this tool failed; fix the tool and pilot again' : 'pilot first: no passing pilot for this tool code (it changed or never ran)';
  return '';
}
function qa(ctx, args) {
  const s = ctx.state; s.qa = s.qa || {}; const sep = args.indexOf('--'); const head = sep < 0 ? args : args.slice(0, sep); const cmd = sep < 0 ? '' : args.slice(sep + 1).join(' ');
  if (!head.length) { for (const [n, q] of Object.entries(s.qa)) console.log(`${n}: budget ${q.budget}, pilot ${q.pilot ? (q.pilot.ok ? 'ok' : 'failed') : 'none'}, runs ${(q.runs || []).length}, last ${JSON.stringify((q.runs || []).slice(-1)[0] || {})}`); return 0; }
  const [suite, mode] = head; const o = kv(head.slice(2));
  if (!s.active) { console.log('open a task first (fw start)'); return 1; }
  const tp = currentTranscript(ctx.R); const q = s.qa[suite] = s.qa[suite] || {};
  // one shared mark: tokens since the last qa call (any suite) go to this suite only, so interleaved suites never pay twice
  if (s.qaLine == null) s.qaLine = tp ? transcriptTokens(tp, Infinity).lines : 0;
  if (o.tool) q.tool = o.tool.split(',');
  if (o.budget) { const n = Number(o.budget); if (q.budget && n > q.budget) { if (!o.why || o.why.length < 15) { console.log('a raise needs why="<cause and fix>"'); return 1; }
      appendFileSync(join(ctx.R, 'docs', 'fw', 'IMPROVEMENTS.md'), `- ${new Date().toISOString().slice(0, 10)} qa ${suite}: budget ${q.budget} -> ${n}. ${o.why}\n`); } q.budget = n; }
  if (!['pilot', 'full'].includes(mode)) { writeJson(ctx.statePath, s); console.log(`qa ${suite}: budget ${q.budget || 'none'}, tool ${(q.tool || []).join(',') || 'none'}`); return 0; }
  if (!(q.tool || []).length) { console.log('name the tool files: tool=a,b (their hash decides whether a pilot still counts)'); return 1; }
  if (!cmd) { console.log('give the command after --'); return 1; }
  const hash = qaHash(ctx.R, q.tool); const tt = tp ? transcriptTokens(tp, s.qaLine) : null; // a new suite starts at zero: work since another suite's last call is building, already billed to the task budget
  const fresh0 = !(q.runs || []).length && q.spent == null; const spent = fresh0 ? (q.spent = 0) : tt?.t ? (q.spent = (q.spent || 0) + cost(tt.t)) : (q.spent ?? null); if (tt) s.qaLine = tt.lines; delete q.line;
  const why = qaGate(q, mode, hash, spent, o.why); if (why) { writeJson(ctx.statePath, s); console.log(`qa ${suite} ${mode} refused: ${why}`); return 1; }
  const dir = join(ctx.R, '.ci', 'qa'); mkdirSync(dir, { recursive: true }); const log = join(dir, `${suite}.${mode}.log`);
  const r = spawnSync(cmd, { cwd: ctx.R, shell: true, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || ''); writeFileSync(log, out); const code = r.status == null ? 3 : r.status;
  const ok = code === 0 || code === 1; const at = new Date().toISOString();
  if (mode === 'pilot') q.pilot = { hash, ok, at };
  if (!ok) { q.pilot = { hash, ok: false, at };
    appendFileSync(join(ctx.R, 'docs', 'fw', 'IMPROVEMENTS.md'), `- ${at.slice(0, 10)} qa ${suite} ${mode}: method flaw (exit ${code}); full runs blocked until the tool is fixed and a pilot passes. ${out.trim().split('\n').slice(-1)[0].slice(0, 200)}\n`); }
  (q.runs = q.runs || []).push({ mode, hash, code, at, spent });
  // a run can take an hour; other fw calls (budget raises, ledger) may have saved state meanwhile: merge only this suite back
  const fresh = readJson(ctx.statePath, {}); fresh.qa = fresh.qa || {}; fresh.qa[suite] = q; fresh.qaLine = s.qaLine; writeJson(ctx.statePath, fresh); ctx.state = fresh;
  console.log(out.trim().split('\n').slice(-Number(o.lines || 15)).join('\n'));
  console.log(`qa ${suite} ${mode}: exit ${code} (${code === 0 ? 'clean' : code === 1 ? 'app flaws found, see the report' : 'METHOD FLAW: fix the tool now, then pilot again'}); spent ${spent ?? '?'} of ${q.budget}; log ${norm(relative(ctx.R, log))}`);
  return ok ? 0 : 3;
}

export function main(argv) {
  const [cmd, ...args] = argv;
  if (cmd === 'hook') {
    const input = readStdin(); const which = args[0];
    const fp = input.tool_input?.file_path || input.tool_input?.notebook_path;
    const dir = fp ? dirname(resolve(input.cwd || '.', fp)) : input.cwd || process.cwd();
    const R = findRoot(dir);
    if (!R) {
      if (which === 'stop') return 0;
      const u = unadopted(dir); if (!u) return 0;
      if (which === 'session') { process.stdout.write(`=== BUILD FRAMEWORK: this project (${Object.keys(u.packs).join(' + ')}) is not set up yet. Code edits and commits are refused until you run: ${INIT} (from ${norm(u.root)}) ===\n`); return 0; }
      if (which === 'pre-bash' && !GIT('commit|push').test(String(input.tool_input?.command || ''))) return 0;
      if (which === 'pre-edit') { const rel = norm(relative(u.root, resolve(input.cwd || '.', fp || '')));
        const pk = allPacks(); const code = Object.entries(u.packs).flatMap(([n, bs]) => bs.flatMap((b) => under(b, pk[n].code || [])));
        if (!matches(rel, code)) return 0; }
      process.stderr.write(`Build framework: this project is not set up for the framework yet. Run ${INIT} in ${norm(u.root)} first (it detects ${Object.keys(u.packs).join(' + ')}).\n`); return 2;
    }
    let ctx; try { ctx = load(R); } catch (e) { process.stderr.write('Build framework: ' + e.message + '\n'); return which === 'pre-edit' || which === 'pre-bash' ? 2 : 0; }
    if (which === 'pre-edit') { const why = preEdit(ctx, input); if (why) { process.stderr.write(why + '\n'); return 2; } return 0; }
    if (which === 'pre-bash') { const why = preBash(ctx, input); if (why) { process.stderr.write(why + '\n'); return 2; } return 0; }
    if (which === 'stop') { const why = stopHook(ctx, input); if (why) process.stdout.write(JSON.stringify({ decision: 'block', reason: why })); return 0; }
    if (which === 'session') { process.stdout.write(sessionText(ctx) + '\n'); return 0; }
    return 0;
  }
  if (cmd === 'install') { const p = install(); console.log(`installed framework v${VERSION} to ${norm(HOME_FW)}; hooks registered in ${norm(p)}`); return 0; }
  if (cmd === 'init') {
    const R = gitRoot(process.cwd()) || process.cwd(); const r = init(R);
    console.log(r.exists ? '.claude/fw.json already exists' : `wrote .claude/fw.json: packs ${JSON.stringify(r.packs)}`);
    if (!Object.keys(r.packs).length) console.log('no known stack found; write a pack from packs/_template, then list it in .claude/fw.json');
    return 0;
  }
  const R = findRoot(); if (!R) { console.log('no .claude/fw.json here; run fw init'); return 1; }
  const ctx = load(R); const save = () => writeJson(ctx.regPath, ctx.reg);
  switch (cmd) {
    case 'preflight': { const p = preflight(ctx); p.forEach((x) => console.log('  ' + x)); console.log(`fw preflight: ${p.length} failing of ${(ctx.adapter.preflight || []).length}`); return p.length ? 1 : 0; }
    case 'traps': { traps(ctx).forEach((t) => console.log('- ' + t)); return 0; }
    case 'qa': return qa(ctx, args);
    case 'check': { const p = check(ctx, args[0] || ''); p.forEach((x) => console.log('  ' + x)); console.log(`fw check${args[0] ? ' ' + args[0] : ''}: ${p.length} problem(s), ${Object.keys(ctx.reg.functions).length} function(s)`); return p.length ? 1 : 0; }
    case 'next': {
      const n = next(ctx); if (!n) { console.log('nothing open'); return 0; }
      console.log(`${n.t.id}: ${n.t.title}  [group ${n.g.id}, feature ${n.f.id}]`);
      if (!n.g.plan) console.log(`  no token plan: fw plan ${n.g.id} budget=<tokens> model=<m> effort=<e> tools=<a,b>`);
      for (const id of n.t.functions) console.log(`  ${id} (${ctx.reg.functions[id].status}): ${needs(ctx, id)}`);
      batchHints(ctx).forEach((h) => console.log('  ' + h));
      return 0;
    }
    case 'trace': {
      for (const id of args[0] ? [args[0]] : Object.keys(ctx.reg.functions)) {
        const fn = ctx.reg.functions[id]; if (!fn) { console.log('unknown ' + id); return 1; }
        const ps = rank(fn.status) >= rank('built') ? proofState(ctx, id) : null;
        console.log(`${id} [${fn.status}] ${fn.title}\n  who: ${fn.actor} (${fn.perm}), scope ${fn.scope}, data ${(fn.data || []).join('/')}, route ${fn.route || '-'}`);
        for (const c of fn.criteria || []) console.log(`  ${c.id} ${c.kind}: ${c.test}${ps ? (ps.missing.includes(c) ? '  UNPROVEN' : '  proven') : ''}`);
        console.log(`  code: ${(fn.code || []).join(', ') || '-'}\n  next: ${needs(ctx, id)}`);
      }
      return 0;
    }
    case 'map': {
      const [id, ...rest] = args; const o = kv(rest);
      if (!id || !o.feature || !o.title) { console.log('fw map <fn> feature=<feature> title="..."'); return 1; }
      if (ctx.reg.functions[id]) { console.log(id + ' exists'); return 1; }
      if (!ctx.reg.features.some((f) => f.id === o.feature)) ctx.reg.features.push({ id: o.feature, title: o.feature, value: 'medium', groups: [] });
      ctx.reg.functions[id] = { feature: o.feature, title: o.title, status: 'mapped' }; save(); console.log('mapped ' + id); return 0;
    }
    case 'plan': {
      const x = tasks(ctx.reg).find((y) => y.g.id === args[0]); if (!x) { console.log('unknown group ' + args[0]); return 1; }
      const o = kv(args.slice(1)); const pl = { ...(x.g.plan || {}) };
      if (o.budget) pl.budget = Number(o.budget); for (const k of ['model', 'effort', 'skip']) if (o[k]) pl[k] = o[k]; if (o.tools) pl.tools = o.tools.split(',');
      if (!pl.budget || !pl.model || !pl.effort || !(pl.tools || []).length) { console.log('a token plan needs budget, model, effort and tools'); return 1; }
      x.g.plan = pl; save(); console.log(`plan ${args[0]}: ${JSON.stringify(pl)}`); return 0;
    }
    case 'merge': {
      const e = merge(ctx, args[0], args[1]); if (e) { console.log(e); return 1; }
      save(); console.log(`merged ${args[1]} into ${args[0]}`); return 0;
    }
    case 'budget': {
      const n = Number(args[1]); const o = kv(args.slice(2)); const adhoc = args[0] === 'adhoc';
      const x = adhoc ? null : groupOf(ctx.reg, args[0]); const t = adhoc ? ctx.state.active : x?.t;
      if (!t || (adhoc && t.id !== 'adhoc') || !(n > 0)) { console.log(RAISE_USAGE); return 1; }
      const first = t.budget0 || t.budget || (adhoc ? ADHOC_BUDGET : 0); const cur = t.budget || (adhoc ? ADHOC_BUDGET : 0);
      const raise = cur && n > cur;
      if (raise) { const since = adhoc ? t.at : null;
        const changed = (p) => { try { const st = execSync(`git status --porcelain -- "${p}"`, { cwd: ctx.R, encoding: 'utf8' }).trim();
          const lg = execSync(`git log -10 --name-only --format= ${since ? `--since="${since}"` : ''} -- "${p}"`, { cwd: ctx.R, encoding: 'utf8' }).trim(); return !!(st || lg); } catch { return false; } };
        const why = raiseCheck({ budget: cur, raises: t.raises || 0 }, n, o, changed); if (why) { console.log('raise refused: ' + why); return 1; }
        t.raises = (t.raises || 0) + 1; }
      if (first) t.budget0 = first; t.budget = n; if (o.why) t.budgetWhy = o.why;
      if (raise) { const p = join(ctx.R, 'docs', 'fw', 'IMPROVEMENTS.md'); mkdirSync(dirname(p), { recursive: true }); const c = (s) => String(s).replace(/\s+/g, ' ');
        appendFileSync(p, `- ${new Date().toISOString().slice(0, 10)} budget ${args[0]}: ${cur} -> ${n} (raise ${t.raises}, cause ${o.cause}). ${c(o.why)}${o.fix ? ' Fix: ' + c(o.fix) + '.' : ''} Approved by fw rule${o.owner ? ' and owner: ' + c(o.owner) : ''}.
`); }
      if (adhoc) writeJson(ctx.statePath, ctx.state); else save(); console.log(`budget ${args[0]}: ${n}`); return 0;
    }
    case 'start': {
      if (args[0] === 'adhoc') {
        const reason = args.slice(1).join(' ').trim(); if (reason.length < 8) { console.log('say why: fw start adhoc "<reason>"'); return 1; }
        const ab = Number(kv(args.slice(1)).budget) || ADHOC_BUDGET; const why = args.slice(1).filter((w) => !/^budget=/.test(w)).join(' ').trim();
        ctx.state.active = { id: 'adhoc', reason: why, budget: ab, at: new Date().toISOString() }; excuse(ctx, 'adhoc', why); console.log(`adhoc budget: ${ab} (fw start adhoc "<reason>" budget=N to change; edits stop at ${HARD}x)`);
      } else {
        const x = groupOf(ctx.reg, args[0]); if (!x) { console.log('unknown task ' + args[0]); return 1; }
        const ap = [...actorBook(ctx).problems, ...(x.t.functions || []).flatMap((n) => actorProblems(ctx, n, ctx.reg.functions[n] || {}))];
        if (ap.length) { console.log('actors gate: name who uses each function and where, from the actors file, before any work:'); ap.forEach((q) => console.log('  ' + q)); return 1; }
        if (!x.g.plan) { console.log(`group ${x.g.id} has no token plan; decide one first: fw plan ${x.g.id} budget=... model=... effort=... tools=...`); return 1; }
        const med = medianSpend(ctx);
        if (!x.t.budget) { console.log(`task ${x.t.id} has no token budget. Recent tasks cost a median of ${med || 'unknown'}; set one: fw budget ${x.t.id} <tokens>`); return 1; }
        if (med && x.t.budget < 0.5 * med && !x.t.budgetWhy) { console.log(`budget ${x.t.budget} is under half the recent median (${med}). Raise it, or keep it with a reason: fw budget ${x.t.id} ${x.t.budget} why="<why this one is smaller>"`); return 1; }
        console.log(`budget ${x.t.budget} (recent median ${med || 'unknown'}); edits stop at ${Math.round(HARD * x.t.budget)}`);
        x.t.status = 'active'; save(); ctx.state.active = { id: x.t.id, group: x.g.id, at: new Date().toISOString() };
      }
      writeJson(ctx.statePath, ctx.state); console.log('open: ' + ctx.state.active.id);
      const tr = traps(ctx); if (tr.length) { console.log('known traps (check before building; every new one goes here as a check, not a retry):'); tr.forEach((t) => console.log('  - ' + t)); }
      batchHints(ctx).filter((h) => h.includes(' ' + ctx.state.active.id + ' ')).forEach((h) => console.log('  ' + h)); return 0;
    }
    case 'set': {
      const [id, st] = args; const fn = ctx.reg.functions[id]; if (!fn) { console.log('unknown function ' + id); return 1; }
      const o = kv(args.slice(2)); if (o.code) fn.code = [...new Set([...(fn.code || []), ...o.code.split(',').map((c) => c.trim()).filter(Boolean)])];
      if (rank(st) >= rank('proven')) { console.log('proven comes only from fw prove, shipped only from fw ship after a deploy'); return 1; }
      const p = checkFn(ctx, id, fn, st); if (p.length) { p.forEach((x) => console.log('  ' + x)); return 1; }
      fn.status = st; save(); console.log(`${id}: ${st}`); return 0;
    }
    case 'scaffold': {
      const fn = ctx.reg.functions[args[0]]; if (!fn) { console.log('unknown function ' + args[0]); return 1; }
      const byFile = {};
      for (const c of fn.criteria || []) { const t = parseTest(c.test); if (t && ctx.packs[t.pack] && !testExists(ctx, t)) (byFile[t.pack + ':' + t.file] = byFile[t.pack + ':' + t.file] || []).push({ c, t }); }
      for (const [k, list] of Object.entries(byFile)) {
        const pack = ctx.packs[list[0].t.pack]; const tp = pack.templates || {}; const dir = join(FW, 'packs', list[0].t.pack);
        const found = testFile(ctx, list[0].t);
        const target = found || (list[0].t.file.includes('/') ? list[0].t.file : fill(tp.path || '{base}/tests/{file}', ctx, pack.bases[0]).replace('{file}', list[0].t.file));
        const abs = join(ctx.R, target);
        let body = existsSync(abs) ? readFileSync(abs, 'utf8') : readFileSync(join(dir, tp.file), 'utf8').replace(/\{fn\}/g, args[0]);
        const caseT = readFileSync(join(dir, tp.case), 'utf8');
        for (const { c, t } of list) body = body.replace(/\s*$/, '\n') + caseT.replace(/\{name\}/g, t.name).replace(/\{text\}/g, c.text).replace(/\{kind\}/g, c.kind);
        mkdirSync(dirname(abs), { recursive: true }); writeFileSync(abs, body); console.log(`wrote ${list.length} failing stub(s) to ${norm(target)} (${k})`);
      }
      return 0;
    }
    case 'prove': {
      const o = {}; for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) { const k = args[i].slice(2); o[k] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true; }
      const needed = Object.values(ctx.reg.functions).some((f) => rank(f.status) >= rank('built') && (f.criteria || []).some((c) => parseTest(c.test)?.pack === o.pack));
      if (!needed) { console.log(`fw prove ${o.pack}: no built function has ${o.pack} criteria`); return 0; }
      const out = prove(ctx, o.pack, typeof o.from === 'string' ? o.from : null, !!o.run);
      console.log(`fw prove ${o.pack}: ${out.proven.length} newly proven${out.proven.length ? ' (' + out.proven.join(', ') + ')' : ''}; ${out.short.length} unproven`);
      out.short.forEach((x) => console.log('  ' + x)); return out.short.length ? 1 : 0;
    }
    case 'ship': { let n = 0; for (const [id, fn] of Object.entries(ctx.reg.functions)) if (fn.status === 'proven' && !proofState(ctx, id).missing.length) { fn.status = 'shipped'; n++; } save();
      try { const head = execSync('git rev-parse HEAD', { cwd: ctx.R, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        ctx.state.shipped = Object.fromEntries(Object.keys(ctx.packs).map((k) => [k, head])); writeJson(ctx.statePath, ctx.state); } catch { /* not a git tree */ }
      console.log(`fw ship: ${n} function(s) shipped`); return 0; }
    case 'tests': {
      const o = kv(args.slice(1)); const list = changedTests(ctx, args[0], o.since);
      if (!ctx.packs[args[0]]) { console.log('fw tests <pack> [since=<rev>]'); return 1; }
      list.forEach((f) => console.log(f)); return 0;
    }
    case 'done': {
      const a = ctx.state.active; if (!a) { console.log('no open task'); return 1; }
      const sp = summaryPath(ctx, a); const bad = summaryCheck(existsSync(sp) ? readFileSync(sp, 'utf8') : '');
      if (bad) { console.log(`fw done needs the owner's summary in ${relative(ctx.R, sp).replace(/\\/g, '/')}: ${bad}\n${SUMMARY_FORMAT}`); return 1; }
      if (a.id !== 'adhoc') { const x = groupOf(ctx.reg, a.id); const short = x.t.functions.filter((n) => rank(ctx.reg.functions[n].status) < rank('proven'));
        if (short.length) { console.log('not proven yet: ' + short.join(', ')); return 1; } x.t.status = 'done'; save(); }
      delete ctx.state.active; writeJson(ctx.statePath, ctx.state); console.log('closed ' + a.id);
      console.log('Give the owner this summary as your closing message, as written, once:\n' + readFileSync(sp, 'utf8').trim()); return 0;
    }
    case 'scan': { const stage = args[0] === '--stage' ? args[1] : 'commit'; const f = scan(ctx, stage); f.forEach((x) => console.log(x)); console.log(`fw scan ${stage}: ${f.length} failing`); return f.length ? 1 : 0; }
    case 'report': {
      const c = {}; for (const fn of Object.values(ctx.reg.functions)) c[fn.status] = (c[fn.status] || 0) + 1;
      console.log('functions: ' + STATUSES.map((s) => `${s} ${c[s] || 0}`).join(', '));
      const L = ledger(ctx); const seen = new Set();
      for (const x of tasks(ctx.reg)) if (x.g.plan && !seen.has(x.g.id)) { seen.add(x.g.id); console.log(`group ${x.g.id}: spent ${L.filter((r) => r.group === x.g.id).reduce((n, r) => n + r.cost, 0)} of ${x.g.plan.budget}`); }
      const ex = join(ctx.R, ctx.adapter.excuses || 'docs/fw/excuses.log');
      console.log(`excuses: ${existsSync(ex) ? readFileSync(ex, 'utf8').split('\n').filter(Boolean).length : 0}; spend outside any group: ${L.filter((r) => !r.group).reduce((n, r) => n + r.cost, 0)}`);
      return 0;
    }
    default:
      console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 22).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
      return cmd ? 1 : 0;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
