#!/usr/bin/env node
// mettlegate core (docs/FRAMEWORK.md), command `gate`. Global: installed in ~/.claude/gate, hooked from ~/.claude/settings.json,
// so it runs in every project. Stack-neutral: all stack knowledge sits in packs/<pack>/pack.json; the project
// adapter .claude/gate.json says which packs, where their code lives, and any stricter project checks.
//
//   gate init                                   detect the stack, write .claude/gate.json and an empty registry
//   gate install                                copy this core and its packs to ~/.claude/gate and register the global hooks
//   gate install --agent=gemini,codex,antigravity,claude,all   hook other agents too (all: Claude Code plus each agent found)
//   gate agents                                 each agent, its hook file, and whether gate is in it
//   gate githooks [--remove]                    pre-commit and pre-push run gate's checks, for agents with no hooks
//   gate check [--ship|--push]                  registry valid; every status backed by what it needs
//   gate next                                   the most valuable open task and what each function still needs
//   gate trace [fn]                             function -> criteria -> tests -> code -> proof
//   gate map <fn> feature=<f> title="..."       add a function at "mapped"
//   gate spec <fn> actor=.. perm=.. data=a,b ..  fill a function's fields (unknown fields refused)
//   gate criterion <fn> kind=.. text=".." test=..  add a Given/When/Then criterion with its test
//   gate criterion <fn> <cN> text=.. | drop        change or remove one (it must be proven again)
//   gate compact                                drop superseded proof facts (default branch only)
//   gate status                                 mode (solo or team), branch, open task, function counts
//   gate team on|off                            team mode: protected branches refuse pushes, claims, shared spend
//   gate task <task> group=<group> fn=<fn,fn> title=".."  group functions into a task (refused if one is in another open task)
//   gate addon [on|off <name>] [--local|--user]  list the contrib add-ons, or turn one on or off
//   gate schema                                 rewrite schema/gate.schema.json from the code
//   gate plan <group> budget=300000 model=opus effort=medium tools=graphify,gistline skip="..."
//   gate goal <group> "<text>"                  a goal for a group, printed in gate next and gate start
//   gate routine add <name> "<cmd>" every=hour|day|week [at=HH:MM] [day=mon] | rm <name> | export cron|windows|actions [--write]
//   gate approve <fn> [cN] by=<name>            a person at a terminal signs the approve criteria on the current code
//   gate start <task> | start adhoc "<reason>"  open a task (refused without a token plan); adhoc is logged
//   gate set <fn> <status> [code=a,b]           move a function (and record the files that implement it); refused unless it checks out
//   gate tests <pack> [since=<rev>]             test files to run first: the open task's, plus those changed since the last gate ship
//   gate drop <task> why=".."                   retire a task with nothing proven or shipped (logged)
//   gate merge <keep> <drop>                    join two tasks of a group (shared code/tests: one context load, one deploy)
//   gate budget <task> <tokens>                 a token budget for one task; the stop hook flags overruns (group budget still applies)
//   gate scaffold <fn>                          write failing test stubs for its criteria from the pack template
//   gate prove --pack <p> [--from <file>] [--run]   record evidence from real test output
//   gate done simpler=".."                       close the open task; the note says what its design check made simpler
//   gate ship | report
//   gate scan [--stage commit|ship]             run the packs' security scanners
//   gate qa <suite> pilot|full budget=N tool=a,b -- <cmd>   test-tool run: full refused until a pilot of the same tool code passed;
//                                             exit 3 from the tool = flaw in the method (logged, blocks full runs); step token budget enforced
//   gate --version                              print the version
//   gate ci [--json]                            CI: run every pack's tests itself, ignore committed evidence, exit 1 on a gap (gate init --ci writes the workflow)
//   gate study <task> [add=<globs>]  shows the study, or widens it
//   gate study <task> files=<globs> notes="..." reuse="..."  record what a task touches and depends on (needed before its first code edit)
//   gate review tool=<t> findings=<n> fixed=<n> decay="<a>" record the review of HEAD (a push needs one)
//   gate retro <feature>                         record a shipped feature's retro (needs its dated 'Retro <feature>:' line in IMPROVEMENTS.md)
//   gate renew why="<what is left>"               keep a task open past 7 days or 48 idle hours (logged)
//   gate rules <rule>                            one rule: what it checks, its action, where gate.mjs applies it
//   gate allow <rule>                            owner, own terminal: lift one rule once for this repo and HEAD (30 min)
//   gate excuses [--seen]                        gates an agent lifted that the owner has not seen / mark them seen
//   gate finding add|fix|move|drop|reopen <id> ..  audit findings: owned by a task, closed on checked proof, dropped by the owner only
//   gate question <task> ask=".." rec=".."        a question to settle before the task starts (none="why" when there are none)
//   gate answer <task> <n> yes|".."              the owner's answer; yes takes the recommended one
//   gate names [--all]                           new names that are unclear, off the glossary or like another (all: old code too)
//   gate name [<new> unlike=<old> why=".."]      answer the question about a name like another; alone: the answers so far
//   gate comments [--all]                        new files, types and longer functions with no clear short comment (all: old code too)
//   gate simple [--all]                          new code that repeats a function or has overlong lines (all: every copy)
//   gate find <words>                             functions the project already has for this, by name and meaning
//   gate extra [--all]                           new code nothing uses, unused imports, commented-out code (all: old code too)
//   gate tidy [plan|<kind>]                      a project with older code: what is untidy, and the order to clean it in
//   gate tidy fix imports|names [write=yes]      fix the certain ones; without write=yes it only shows them
//   gate findings [--all]                        the open findings (all: closed ones too)
//   gate allow lines                             owner, own terminal: approve the gate-ok: marker lines a scan honours in owner mode
//   gate left ok why="<reason>"                  acknowledge review findings left over 30 days ago (logged)
//   gate deploy clear                           recheck the recorded deploy; clear it only if it was not one (logged)
//   gate preflight | traps                      run the adapter's preflight checks / list known traps
//   gate guide                                  every step from an empty repo to a finished task
//   gate rule <id> block|rewrite|warn|observe|off [key=value]   set one rule's action and its numbers
//   gate setup | profile <name> | config set <key> <value>   the setup questions, a profile, any other setting
//   gate run | out | squeeze | learn | stats    token tools: run and save output, search it, what the rules save
//   gate import guard [--write]                 map a Claude Guard config to gate rules
//   gate watch                                  run the adapter's production checks after a deploy
//   gate rollback                               try the way back to the last good version (adapter rollback.test)
//   gate speed                                  time requests and judge the slowest 5% (adapter speed.cmd, speed.limitMs)
//   gate timeouts [--all]                       new calls to an outside service with no time limit (all: every one)
//   gate hub [--all] [--json]                   what needs action: work, tokens, release, review, production, connectors
//   gate hook pre-edit|pre-bash|stop|session    Claude Code hooks (hook JSON on stdin)
import { createHash } from 'node:crypto';
import { execSync, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, readdirSync, statSync, copyFileSync, renameSync, openSync, readSync, closeSync, unlinkSync } from 'node:fs';
import { dirname, join, relative, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import * as T from './tokens.mjs';
import * as B from './budgets.mjs';
import * as L from './lifecycle.mjs';
import * as A from './agents.mjs';
import * as N from './names.mjs';
import * as S from './simple.mjs';
import * as U from './usual.mjs';
import * as declaredNames from './declared.mjs';
import * as projectStyles from './styles.mjs';
import { canHoldComments, missingComments } from './comments.mjs';
import * as X from './extra.mjs';
import * as Y from './tidy.mjs';
import { findReport, reuseProblem } from './reuse.mjs';
import { readCode } from './code.mjs';
import * as P from './planning.mjs';
import * as F from './proof.mjs';
import * as TF from './testfirst.mjs';
import * as C from './closing.mjs';
import * as O from './outside.mjs';
import * as Release from './release.mjs';
import * as Folders from './folders.mjs';
import * as Ponytail from './ponytail.mjs';
import { searchDocSections } from './docsec.mjs';
import { documentProblem, settingProblem } from './documented.mjs';
export { namesLeftOut } from './documented.mjs';

const FW = dirname(fileURLToPath(import.meta.url));
export const HOME_GATE = join(process.env.GATE_HOME || process.env.FW_HOME || join(homedir(), '.claude'), 'gate');
// project files: .claude/gate.json, docs/gate and .claude/gate. A project set up before the rename keeps
// .claude/fw.json, docs/fw and .claude/fw, and works unchanged.
export function layout(R) {
  const legacy = !existsSync(join(R, '.claude', 'gate.json')) && existsSync(join(R, '.claude', 'fw.json'));
  return legacy ? { adapter: 'fw.json', state: 'fw', docs: 'docs/fw' } : { adapter: 'gate.json', state: 'gate', docs: 'docs/gate' };
}
const LO = (ctx) => ctx.L || layout(ctx.R);
export const VERSION = '0.27.1';
const GIT_OUTPUT_LIMIT = 256 * 1024 * 1024; // the default 1 MB cuts a large diff short, and a cut diff reads as empty
// v0.9.0: the registry's format. A newer one is refused (an old gate would write it wrong); minVersion in the registry
// asks every clone for at least that gate and warns with the update command
export const SCHEMA = 1;
export const cmpVer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); } return 0; };
export function versionProblems(reg) { const p = { refuse: null, warn: null };
  if (Number(reg.schemaVersion) > SCHEMA) p.refuse = `the registry is schemaVersion ${reg.schemaVersion}, newer than this gate reads (${SCHEMA}); update: npm i -g mettlegate@latest`;
  if (reg.minVersion && cmpVer(reg.minVersion, VERSION) > 0) p.warn = `this project asks for mettlegate ${reg.minVersion} or newer (this is ${VERSION}); update: npm i -g mettlegate@${reg.minVersion}`;
  return p; }
export const STATUSES = ['mapped', 'specced', 'designed', 'built', 'proven', 'shipped'];
const KINDS = ['happy', 'deny', 'scope', 'audit', 'validation', 'state', 'repeat', 'outage', 'approve']; // repeat: sent twice, one result. outage: an outside service never answers. approve: signed by a person (gate approve, v0.13.0)
const DATA = ['none', 'money', 'personal', 'secret'];
const SEC = ['secrets', 'deps', 'static'];
const SKIP_DIRS = new Set(['node_modules', '__pycache__', '.git', 'dist', 'build', '.venv', 'venv', 'env', '.next', '.nuxt', 'vendor', '.ci', 'coverage', 'sites']);
const rank = (s) => STATUSES.indexOf(s);
// v0.16.0: a leading byte-order mark (Windows PowerShell 5.1 Set-Content -Encoding utf8 writes one) is not JSON
const jsonText = (p) => readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
const readJson = (p, d) => (existsSync(p) ? JSON.parse(jsonText(p)) : d);
const writeJson = (p, v) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(v, null, 2) + '\n'); };
const norm = (p) => p.replace(/\\/g, '/');

// ---------- globs and files ----------
const globPatterns = new Map(); // the same few globs are asked about every file
export function globRe(g) {
  if (!globPatterns.has(g)) globPatterns.set(g, readGlob(g));
  return globPatterns.get(g);
}
function readGlob(g) {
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
  for (;;) { if (existsSync(join(d, '.claude', 'gate.json')) || existsSync(join(d, '.claude', 'fw.json'))) return d; const up = dirname(d); if (up === d) return null; d = up; }
}
const under = (base, pats) => pats.map((p) => (base === '.' ? p : `${base}/${p}`));

// v0.10.0: settings come in layers, later wins: defaults < managed (the organisation's) < user (~/.claude/gate/config.json)
// < repo (.claude/gate.json, committed) < local (.claude/gate.local.json, not committed). "rules" and "override" merge
// key by key; any other key is replaced whole. ctx.sources names the layer each key (and each rule) came from.
export const managedPath = () => process.env.GATE_MANAGED || (process.platform === 'win32' ? 'C:/ProgramData/mettlegate/config.json'
  : process.platform === 'darwin' ? '/Library/Application Support/mettlegate/config.json' : '/etc/mettlegate/config.json');
export const LAYERS = ['defaults', 'managed', 'user', 'repo', 'local'];
export const DEFAULTS = { profile: 'solo' };
export function layerPaths(R, L = layout(R)) {
  return { managed: managedPath(), user: join(HOME_GATE, 'config.json'), repo: join(R, '.claude', L.adapter), local: join(R, '.claude', L.adapter.replace(/\.json$/, '.local.json')) };
}
export function mergeLayers(layers) {
  const out = {}, sources = {};
  for (const [name, v] of layers) for (const [k, x] of Object.entries(v || {})) {
    if (k === '$schema') continue;
    if ((k === 'rules' || k === 'override') && x && typeof x === 'object' && !Array.isArray(x)) { out[k] = { ...(out[k] || {}), ...x }; for (const r of Object.keys(x)) sources[`${k}.${r}`] = name; }
    else if (k === 'addons' && Array.isArray(x)) { out[k] = [...new Set([...(out[k] || []), ...x])]; for (const a of x) sources[`addons.${a}`] = name; }
    else out[k] = x;
    sources[k] = name;
  }
  return { adapter: out, sources };
}
export function load(R) {
  const L = layout(R); const lp = layerPaths(R, L);
  const repo = readJson(lp.repo); // the repo layer must exist: it is what makes a repo gated
  const opt = (p) => { try { return existsSync(p) ? JSON.parse(jsonText(p)) : null; } catch (e) { throw new Error(`${norm(p)} is not valid JSON: ${e.message}`); } };
  const { adapter, sources } = mergeLayers([['defaults', DEFAULTS], ['managed', opt(lp.managed)], ['user', opt(lp.user)], ['repo', repo], ['local', opt(lp.local)]]);
  applyAddons(adapter, sources);
  // v0.12.0: the managed layer is a floor; what a later layer loosened is undone and listed in ctx.floored
  const floored = B.applyFloor(adapter, sources, opt(lp.managed));
  const avail = allPacks();
  if (!Array.isArray(adapter.packs)) {
    throw new Error(`packs in ${norm(lp.repo)} must be a JSON array (got ${typeof adapter.packs}: ${JSON.stringify(adapter.packs)}); fix it in ${norm(lp.repo)}`);
  }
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
  const regPath = join(R, adapter.registry || `${L.docs}/registry.json`);
  const evBase = join(R, adapter.evidence || `${L.docs}/evidence.json`);
  const evPath = evBase.endsWith('.jsonl') ? evBase : evBase.replace(/\.json$/, '') + '.jsonl';
  const statePath = join(R, '.claude', L.state, 'state.json');
  const ctx = { R, L, adapter, sources, floored, packs, regPath, evPath, statePath,
    reg: readJson(regPath, { version: 1, features: [], functions: {} }), state: readJson(statePath, {}) };
  if (!ctx.reg.schemaVersion && !versionProblems(ctx.reg).refuse) ctx.reg.schemaVersion = SCHEMA;
  migrateEvidence(ctx, evPath.replace(/\.jsonl$/, '.json')); loadFacts(ctx); return ctx;
}

// ---------- shared facts (v0.9.0) ----------
// Facts two people both add (proofs, reviews, excuses) are append-only lines that git's union driver merges, so two clones
// never conflict on them. Readers drop repeated lines and skip broken ones. A proof fact has no time: the same proof made in
// two clones is the same line.
export const attrLines = (docs) => [`${docs}/*.jsonl merge=union`, `${docs}/*.log merge=union`];
export function ensureAttrs(R, docs, extra = []) { // extra: v0.13.0, the handoff file gate done appends to
  const p = join(R, '.gitattributes'); const cur = existsSync(p) ? readFileSync(p, 'utf8') : '';
  const add = [...attrLines(docs), ...extra].filter((l) => !cur.split(/\r?\n/).includes(l)); if (!add.length) return false;
  appendFileSync(p, (cur.endsWith('\n') || !cur ? '' : '\n') + '# mettlegate: shared facts merge line by line\n' + add.join('\n') + '\n'); return true;
}
export function readLines(p) {
  // A repeated line keeps its LAST place: facts are "latest wins", so pass, fail, pass must end on pass (a kept-first
  // duplicate let an older fail outrank a newer identical pass).
  if (!existsSync(p)) return []; const seen = new Map(); let i = 0;
  for (const l of readFileSync(p, 'utf8').split('\n')) { const t = l.trim(); if (t) { seen.delete(t); seen.set(t, i++); } }
  return [...seen.keys()];
}
// a log line starts with its time, so after a union merge the lines are put back in time order
export const readLog = (p) => readLines(p).map((l, i) => [l, i]).sort((a, b) => (a[0].slice(0, 16) < b[0].slice(0, 16) ? -1 : a[0].slice(0, 16) > b[0].slice(0, 16) ? 1 : a[1] - b[1])).map((x) => x[0]);
export function readFacts(p) {
  const out = []; for (const l of readLines(p)) { try { const r = JSON.parse(l); if (r && typeof r === 'object' && !Array.isArray(r)) out.push(r); } catch { /* skipped */ } }
  return out;
}
export const critHash = (c) => createHash('sha1').update(`${c.kind}\0${c.text}\0${c.test}`).digest('hex').slice(0, 8);
export const factKey = (f) => `${f.fn}|${f.c}|${f.ch}|${f.h}|${f.pack}`;
// ctx.evf: the latest fact per key (file order); ctx.ev: the latest fact per function and criterion, for reports
function loadFacts(ctx) {
  ctx.evf = new Map(); ctx.ev = {};
  for (const f of readFacts(ctx.evPath)) { if (!f.fn || !f.c) continue; ctx.evf.set(factKey(f), f); (ctx.ev[f.fn] = ctx.ev[f.fn] || {})[f.c] = { ok: !!f.ok, hash: f.h, pack: f.pack }; }
}
// once: evidence.json (one object, rewritten whole, so two clones conflict) becomes evidence.jsonl
function migrateEvidence(ctx, old) {
  if (!existsSync(old) || existsSync(ctx.evPath)) return false;
  const ev = readJson(old, {}); const lines = [];
  for (const [fn, cs] of Object.entries(ev)) for (const [c, e] of Object.entries(cs || {})) {
    const cr = (ctx.reg.functions[fn]?.criteria || []).find((x) => x.id === c); if (!cr || !e) continue;
    lines.push(JSON.stringify({ fn, c, ch: critHash(cr), h: e.hash, pack: e.pack, ok: !!e.ok }));
  }
  mkdirSync(dirname(ctx.evPath), { recursive: true }); writeFileSync(ctx.evPath, lines.length ? lines.join('\n') + '\n' : ''); unlinkSync(old);
  ensureAttrs(ctx.R, LO(ctx).docs); return true;
}
// the branch facts are folded on: gate.json "defaultBranch", else origin/HEAD, else main or master
export function defaultBranch(ctx) {
  if (ctx.adapter.defaultBranch) return ctx.adapter.defaultBranch;
  const o = gitOut(ctx.R, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'); if (o) return o.replace(/^origin\//, '');
  return gitOut(ctx.R, 'rev-parse', '--verify', '--quiet', 'refs/heads/main') ? 'main' : 'master';
}
// team mode (v0.9.0): off unless "team": true in .claude/gate.json (gate team on); solo keeps every rule it had
export const teamMode = (ctx) => ctx.adapter.team === true || (ctx.adapter.team === undefined && ctx.adapter.profile === 'team');
export const protectedBranches = (ctx) => (Array.isArray(ctx.adapter.protect) && ctx.adapter.protect.length ? ctx.adapter.protect : [defaultBranch(ctx)]);
// the branches a push sends to: each refspec's destination, else the current branch; --all and --mirror send every branch
export function pushTargets(ctx, cmd) {
  const seg = cmd.split(/&&|\|\||;|\||\n/).find((x) => GIT('push').test(x)) || '';
  const w = (seg.trim().match(/"[^"]*"|'[^']*'|\S+/g) || []).map((x) => x.replace(/^["']|["']$/g, ''));
  const rest = w.slice(w.indexOf('push') + 1); if (rest.some((x) => /^--(all|mirror)$/.test(x))) return protectedBranches(ctx);
  const cur = gitOut(ctx.R, 'rev-parse', '--abbrev-ref', 'HEAD') || '';
  const refs = rest.filter((x) => !x.startsWith('-')).slice(1).map((r) => { const d = r.replace(/^\+/, '').split(':').pop(); return (!d || d === 'HEAD' ? cur : d).replace(/^refs\/heads\//, ''); });
  return refs.length ? refs : [cur];
}
export function protectProblem(ctx, cmd) {
  if (!teamMode(ctx)) return null; const p = protectedBranches(ctx); const hit = pushTargets(ctx, cmd).filter((b) => p.includes(b));
  return hit.length ? `team mode: ${hit.join(', ')} is protected. Push a branch of your own and merge it through a pull request (protected: ${p.join(', ')}; "protect" in .claude/gate.json sets the list)` : null;
}
// claims (v0.9.0, team mode): docs/gate/claims/<task> says who works on a task. They are read from every local and
// remote branch too, so two people on different branches see each other; a claim on a done task is ignored
export const claimDir = (ctx) => join(ctx.R, LO(ctx).docs, 'claims');
export function claims(ctx) {
  const out = new Map(); const add = (task, raw, branch) => { try { const c = JSON.parse(raw);
    if (c?.who) { const k = task + '|' + c.who; if (!out.has(k) || String(out.get(k).at) < String(c.at)) out.set(k, { task, who: c.who, at: String(c.at || ''), branch: c.branch || branch }); } } catch {} };
  const cur = gitOut(ctx.R, 'rev-parse', '--abbrev-ref', 'HEAD'); const dir = claimDir(ctx);
  if (existsSync(dir)) for (const t of readdirSync(dir)) add(t, readFileSync(join(dir, t), 'utf8'), cur || 'here');
  const rel = relative(ctx.R, dir).replace(/\\/g, '/');
  for (const ref of gitOut(ctx.R, 'for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes').split('\n').filter((r) => r && !r.endsWith('/HEAD') && r !== 'refs/heads/' + cur))
    for (const p of gitOut(ctx.R, 'ls-tree', '--name-only', ref, rel + '/').split('\n').filter(Boolean)) add(basename(p), gitOut(ctx.R, 'show', `${ref}:${p}`), ref.replace(/^refs\/(heads|remotes)\//, ''));
  const done = new Set(tasks(ctx.reg).filter((x) => x.t.status === 'done').map((x) => x.t.id));
  return [...out.values()].filter((c) => !done.has(c.task)).sort((a, b) => a.task.localeCompare(b.task) || a.at.localeCompare(b.at));
}
// team spend (v0.9.0): in team mode gate done appends the task's tokens to spend.jsonl, which is committed and merged
// by union; budgets add the rows teammates committed (their own are already in the local ledger, so mine are skipped)
export const spendPath = (ctx) => join(ctx.R, LO(ctx).docs, 'spend.jsonl');
export function teamSpent(ctx, by) { if (!teamMode(ctx)) return 0; const me = whoSlug(excuseOwner(ctx));
  return readFacts(spendPath(ctx)).filter((r) => r.who !== me && by(r)).reduce((n, r) => n + (Number(r.tokens) || 0), 0); }
// keep only facts for criteria as they stand and code as it is now; a rewrite, so only on the default branch
export function compact(ctx) {
  const br = gitOut(ctx.R, 'rev-parse', '--abbrev-ref', 'HEAD'); const def = defaultBranch(ctx);
  if (br !== def) return { error: `gate compact rewrites ${basename(ctx.evPath)}; run it on ${def} only (this is ${br || 'not a branch'}), so branches never rewrite shared facts` };
  const keep = new Map();
  for (const [id, fn] of Object.entries(ctx.reg.functions)) { const h = fnHash(ctx, fn);
    for (const c of fn.criteria || []) { const t = parseTest(c.test); const k = factKey({ fn: id, c: c.id, ch: critHash(c), h, pack: t?.pack }); const f = ctx.evf.get(k); if (f) keep.set(k, f); } }
  const before = readLines(ctx.evPath).length;
  writeFileSync(ctx.evPath, [...keep.values()].map((f) => JSON.stringify(f)).join('\n') + (keep.size ? '\n' : '')); loadFacts(ctx);
  return { before, after: keep.size };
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
// A bare identifier (def test_x) matches on word edges; any other name must sit between matching quotes, so a name ending
// in punctuation is found and a name is not "written" just because a longer one starts with it.
function testExists(ctx, t) {
  const f = testFile(ctx, t); if (!f) return false;
  const src = readFileSync(join(ctx.R, f), 'utf8'); const e = t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (/^\w+$/.test(t.name)) return new RegExp(`\\b${e}\\b`).test(src);
  const q = t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/(['"`])/g, '\\\\?$1');
  return new RegExp(`(['"\`])${q}\\1`).test(src);
}

export function fnHash(ctx, fn) {
  const h = createHash('sha1');
  const files = [...(fn.code || [])];
  for (const c of fn.criteria || []) { const t = parseTest(c.test); const f = t && testFile(ctx, t); if (f) files.push(f); }
  for (const f of [...new Set(files)].sort()) { const p = join(ctx.R, f); h.update(f + '\0' + (existsSync(p) ? readFileSync(p, 'utf8').replace(/\r\n/g, '\n') : 'MISSING') + '\0'); }
  return h.digest('hex').slice(0, 16);
}
export function proofState(ctx, id) {
  const fn = ctx.reg.functions[id]; const hash = fnHash(ctx, fn); const evf = ctx.evf || new Map();
  return { hash, missing: (fn.criteria || []).filter((c) => !evf.get(factKey({ fn: id, c: c.id, ch: critHash(c), h: hash, pack: parseTest(c.test)?.pack }))?.ok) };
}

// ---------- actors gate ----------
// Every function names who uses it (an actor row of the project's actors file) and the workspace it lives in, before any
// work starts. Configure in .claude/gate.json: "actors": { "file": "docs/ACTORS.md", "extra": ["System"],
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
  if (!ctx.reg.features.some((f) => f.id === fn.feature)) p.push(fn.feature ? `${id}: feature "${fn.feature}" not in the registry` : `${id}: no "feature"; name the feature it belongs to`);
  if (!fn.title) p.push(`${id}: no title`);
  const out = outsideRepo(ctx.R, fnPaths(fn)); if (out.length) p.push(`${id}: outside this repo (one gate serves one repo): ${out.join(', ')}`);
  p.push(...actorProblems(ctx, id, fn));
  if (r >= rank('specced')) {
    for (const k of ['perm', 'scope', 'spec']) if (!fn[k]) p.push(`${id}: specced needs "${k}"`);
    if (!Array.isArray(fn.data) || !fn.data.length || fn.data.some((d) => !DATA.includes(d))) p.push(`${id}: "data" lists what it touches: ${DATA.join(', ')}`);
    if (!(fn.packs || []).length) p.push(`${id}: "packs" names the stacks it is built on`);
    for (const pk of fn.packs || []) if (!ctx.packs[pk]) p.push(`${id}: pack "${pk}" is not in .claude/gate.json`);
    const cr = fn.criteria || []; const ids = new Set();
    if (!cr.length) p.push(`${id}: no acceptance criteria`);
    for (const c of cr) {
      if (!c.id || ids.has(c.id)) p.push(`${id}: criterion without a unique id`); ids.add(c.id);
      if (!KINDS.includes(c.kind)) p.push(`${id}.${c.id}: kind must be one of ${KINDS.join(', ')}`);
      if (!/given .+ when .+ then /i.test(c.text || '')) p.push(`${id}.${c.id}: write it as Given ... When ... Then ...`);
      const t = parseTest(c.test);
      if (!t) p.push(`${id}.${c.id}: reserve a test id "<pack>:<test file>::<test name>"`);
      else if ((c.kind === 'approve') !== (t.pack === L.APPROVE_PACK)) p.push(`${id}.${c.id}: an approve criterion, and only one, uses test=approve:<role>::<name>`);
      else if (t.pack !== L.APPROVE_PACK && !(fn.packs || []).includes(t.pack)) p.push(`${id}.${c.id}: test pack "${t.pack}" is not one of the function's packs`);
    }
    const kinds = new Set(cr.map((c) => c.kind));
    if (fn.perm !== 'public' && !kinds.has('deny')) p.push(`${id}: security baseline needs a "deny" criterion (someone without ${fn.perm || 'the needed permission; set "perm" first'} is refused)`);
    if (fn.scope && fn.scope !== 'none' && !kinds.has('scope')) p.push(`${id}: scope "${fn.scope}" needs a "scope" criterion (scoped and company-wide)`);
    if ((fn.data || []).some((d) => d === 'money' || d === 'personal' || d === 'secret') && !kinds.has('audit')) p.push(`${id}: money, personal or secret data needs an "audit" criterion`);
    if (fn.route && !(fn.states || []).length) p.push(`${id}: a screen lists its states (loading, empty, error, denied, ...)`);
    if (fn.route && !kinds.has('state')) p.push(`${id}: a screen needs a "state" criterion`);
  }
  if (r >= rank('designed') && fn.route && !(fn.design && existsSync(join(ctx.R, fn.design)))) p.push(`${id}: designed needs "design" pointing at its design file`);
  if (r >= rank('built')) {
    if (!(fn.code || []).length) p.push(`${id}: built needs "code" (the files that implement it)`);
    for (const f of fn.code || []) if (!existsSync(join(ctx.R, f))) p.push(`${id}: code file missing: ${f}`);
    for (const c of fn.criteria || []) { const t = parseTest(c.test); if (t && ctx.packs[t.pack] && !testExists(ctx, t)) p.push(`${id}.${c.id}: test ${c.test} not written yet (gate scaffold ${id})`); }
  }
  if (r >= rank('proven') && strict) {
    const { missing } = proofState(ctx, id);
    if (missing.length) p.push(`${id}: ${status} but not proven on this code: ${missing.map((c) => c.id).join(', ')} (run the tests, then gate prove)`);
  }
  return p;
}

// The files install() copies and the hooks run: the modules beside gate.mjs and everything in the packs.
function shippedFiles(source, folder = '') {
  return readdirSync(join(source, folder), { withFileTypes: true }).flatMap((entry) => {
    const file = folder ? `${folder}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return folder || entry.name === 'packs' ? shippedFiles(source, file) : [];
    return folder || file.endsWith('.mjs') ? [file] : [];
  });
}

// v0.26.0: true when a shipped file is missing or older in the installed copy. A pack added there for another stack is not a difference.
export function differsFromInstalled(source, installed) {
  const read = (folder, file) => readFileSync(join(folder, file), 'utf8').replace(/\r\n/g, '\n');
  return shippedFiles(source).some((file) => !existsSync(join(installed, file)) || read(source, file) !== read(installed, file));
}

export function check(ctx, mode = '') {
  const p = [...rulesProblems(ctx), ...addonProblems(ctx)]; const strict = mode === '--push';
  if (strict) for (const l of openFlaws(ctx)) p.push(`open flaw (fix it, then add Fixed: to the entry): ${l.slice(2, 160)}`);
  for (const [name, pack] of Object.entries(ctx.packs)) {
    for (const cat of SEC) if (!((pack.security || {})[cat] || []).length) p.push(`pack ${name}: security baseline needs a "${cat}" scanner`);
    if (!(pack.tests || []).length || !(pack.results || []).length) p.push(`pack ${name}: no way to prove what it builds (tests and results)`);
    for (const r of pack.results || []) if (!PARSERS[r.parser]) p.push(`pack ${name}: unknown results parser ${r.parser}`);
  }
  // the pilot repo's source and the installed global copy must be the same framework
  const src = ctx.R;
  if (existsSync(join(src, 'gate.mjs')) && existsSync(join(HOME_GATE, 'gate.mjs')) && differsFromInstalled(src, HOME_GATE)) p.push('framework: the installed copy (~/.claude/gate) differs from gate.mjs here; run node gate.mjs install');
  p.push(...actorBook(ctx).problems);
  p.push(...standardsProblems(ctx, false));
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
  if (nxt === 'proven') return 'run the tests, then gate prove';
  const p = checkFn(ctx, id, fn, nxt);
  return `to reach ${nxt}: ` + (p.length ? p.map((x) => x.replace(new RegExp(`^${id}[:.] ?`), '')).join('; ') : `ready: gate set ${id} ${nxt}`);
}

// ---------- tokens ----------
// Batching (v0.2, owner 2026-12-02 "better and cheaper results"): tasks in one group that touch the same code or test
// file pay for the same context load, checks and deploy twice. Hints name them; gate merge joins them into one task.
function touches(ctx, t) {
  const out = new Set();
  for (const id of t.functions || []) { const f = ctx.reg.functions[id]; if (!f) continue;
    for (const c of f.code || []) out.add(c);
    for (const c of f.criteria || []) { const x = parseTest(c.test); if (x) out.add(x.file); } }
  return out;
}
export function batchHints(ctx) {
  const out = []; const all = tasks(ctx.reg).map((x) => touches(ctx, x.t)).filter((t) => t.size);
  const everywhere = new Set(all.length >= 3 ? [...all[0]].filter((f) => all.every((t) => t.has(f))) : []);
  for (const f of ctx.reg.features) for (const g of f.groups || []) {
    // a task still waiting on its spec or mockup (a function only mapped) can't join one that is ready to build
    const ready = (t) => (t.functions || []).every((id) => rank(ctx.reg.functions[id]?.status) > 0);
    const open = (g.tasks || []).filter((t) => !taskDone(ctx, t) && ready(t));
    for (let i = 0; i < open.length; i++) for (let j = i + 1; j < open.length; j++) {
      const a = touches(ctx, open[i]); const shared = [...touches(ctx, open[j])].filter((x) => a.has(x) && !everywhere.has(x));
      if (shared.length) out.push(`batch: ${open[i].id} and ${open[j].id} share ${shared.slice(0, 3).join(', ')}; build them as one task with one deploy (gate merge ${open[i].id} ${open[j].id})`);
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

// a session log grows past what one text can hold (512 MB), so it is read in blocks and handed out line by line;
// next is the place after the line, null while the last line has no end yet; a line past the limit comes out empty
export function* logLines(path, { from = 0, block = 8 * 1024 * 1024, longest = 64 * 1024 * 1024 } = {}) {
  const file = openSync(path, 'r'), room = Buffer.alloc(block); let place = from, held = [], heldBytes = 0;
  const lineWith = (end) => (heldBytes + end.length > longest ? '' : Buffer.concat([...held, end]).toString('utf8'));
  try {
    for (let got; (got = readSync(file, room, 0, block, place)) > 0; place += got) {
      const bytes = room.subarray(0, got); let start = 0;
      for (let end; (end = bytes.indexOf(10, start)) >= 0; start = end + 1) {
        yield { text: lineWith(bytes.subarray(start, end)), next: place + end + 1 }; held = []; heldBytes = 0;
      }
      heldBytes += got - start;
      if (heldBytes > longest) held = []; else if (start < got) held.push(Buffer.from(bytes.subarray(start)));
    }
    if (heldBytes) yield { text: lineWith(Buffer.alloc(0)), next: null };
  } finally { closeSync(file); }
}
const TCACHE = () => join(HOME_GATE, 'tcache.json');
export function transcriptTokens(path, fromLine = 0, toLine = Infinity) {
  if (!path || !existsSync(path)) return { lines: fromLine, t: null };
  // v0.8.4: a transcript grows to 100 MB+ and was read whole at every stop. It only grows, so remember the last newline
  // seen (its line number and byte offset) and read from there when the caller starts at or past it.
  const size = statSync(path).size, key = norm(resolve(path)), cache = readJson(TCACHE(), {});
  let c = cache[key]; if (!c || c.size > size || c.byte > size || c.line > fromLine) c = { line: 0, byte: 0 };
  const t = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }, models = {}, seen = new Set(); let line = c.line, known = null;
  for (const { text, next } of logLines(path, { from: c.byte })) {
    const at = line++; if (next) known = { line, byte: next };
    if (at < fromLine || at >= toLine || !text.includes('"usage"')) continue; let o; try { o = JSON.parse(text); } catch { continue; }
    const m = o.message; if (o.type !== 'assistant' || !m || !m.usage) continue;
    if (m.id) { if (seen.has(m.id)) continue; seen.add(m.id); }
    t.input += m.usage.input_tokens || 0; t.cacheRead += m.usage.cache_read_input_tokens || 0;
    t.cacheWrite += m.usage.cache_creation_input_tokens || 0; t.output += m.usage.output_tokens || 0;
    // v0.12.0: tokens per model, so a turn is priced model by model
    const id = String(m.model || 'unknown'); const x = models[id] = models[id] || { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
    x.input += m.usage.input_tokens || 0; x.cacheRead += m.usage.cache_read_input_tokens || 0; x.cacheWrite += m.usage.cache_creation_input_tokens || 0; x.output += m.usage.output_tokens || 0;
  }
  if (known) { cache[key] = { ...known, size, at: new Date().toISOString().slice(0, 16) };
    const newestFirst = Object.keys(cache).sort((x, y) => (cache[x].at < cache[y].at ? 1 : -1)); for (const old of newestFirst.slice(50)) delete cache[old];
    try { writeJson(TCACHE(), cache); } catch { /* read-only home */ } }
  return { lines: line, t, models };
}
// what the work costs: fresh input, cache writes and output in full, cache reads at a tenth (their price)
export const cost = (t) => Math.round(t.input + t.cacheWrite + t.output + t.cacheRead / 10);
export const AUTO_COMPACT = 100000; // owner trial 2026-12-03: compact at the 100k minimum; restore 200000 if work gets worse
const ledgerPath = (ctx) => join(ctx.R, '.claude', LO(ctx).state, 'ledger.jsonl');
// v0.8.0: a bad line (a crash mid-write) is skipped instead of breaking every hook; rollLedger keeps the file short
export function ledger(ctx) {
  const p = ledgerPath(ctx); const out = [];
  if (existsSync(p)) for (const l of readFileSync(p, 'utf8').split('\n')) { if (!l.trim()) continue; try { const r = JSON.parse(l); if (r && typeof r === 'object') out.push(r); } catch { /* skipped */ } }
  return out;
}
// v0.8.0: past LEDGER_KEEP lines, rows older than 30 days (not the open task's) fold into one total per task and group,
// so budgets and the median stay right while the file stops growing; the raw rows move to ledger.old.jsonl, which nothing reads
export const LEDGER_KEEP = 2000;
export function rollLedger(ctx, now = Date.now()) {
  const p = ledgerPath(ctx); if (!existsSync(p)) return 0;
  const raw = readFileSync(p, 'utf8').split('\n').filter((l) => l.trim()); if (raw.length <= LEDGER_KEEP) return 0;
  const cut = new Date(now - 30 * 86400000).toISOString().slice(0, 16); const act = ctx.state.active?.id;
  const keep = [], old = [], sums = new Map();
  for (const l of raw) { let r; try { r = JSON.parse(l); } catch { old.push(l); continue; }
    if (!(String(r.at) < cut) || (act && r.task === act)) { keep.push(l); continue; }
    if (!r.rolled) old.push(l);
    const k = `${r.task || ''}|${r.group || ''}`; const t = sums.get(k) || { at: r.at, task: r.task || null, group: r.group || null, cost: 0, rolled: 0 };
    t.cost += r.cost || 0; t.rolled += r.rolled || 1; if (r.at > t.at) t.at = r.at; sums.set(k, t); }
  if (!sums.size) return 0;
  if (old.length) appendFileSync(join(dirname(p), 'ledger.old.jsonl'), old.join('\n') + '\n');
  writeFileSync(p + '.tmp', [...[...sums.values()].map((x) => JSON.stringify(x)), ...keep].join('\n') + '\n'); renameSync(p + '.tmp', p);
  return old.length;
}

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
  const past = ledger(ctx).filter((r) => r.task === a.id && (a.id !== 'adhoc' || r.at >= since)).reduce((n, r) => n + (r.cost || 0), 0) + (a.id !== 'adhoc' ? teamSpent(ctx, (r) => r.task === a.id) : 0);
  // count the transcript only from where this task started (set on the first gate call after gate start)
  a.line = a.line || {}; if (a.line[key] == null && input.transcript_path) a.line[key] = transcriptTokens(input.transcript_path, Infinity).lines;
  const { t } = transcriptTokens(input.transcript_path, Math.max((ctx.state.marks || {})[key] || 0, a.line[key] || 0));
  const v = past + (t ? cost(t) : 0); ctx.state.live = { task: a.id, key, since: a.at, when: now, v }; writeJson(ctx.statePath, ctx.state); return v;
}
// commands that only read, or run gate itself, stay allowed past the hard stop
const READ_ONLY = /^\s*(cd|pwd|echo|cat|head|tail|wc|ls|grep|rg|find|sed -n|git (status|diff|log|show|rev-parse|branch)|gate|mettlegate|fw|node \S*(?:gate|fw)\.mjs|sh scripts\/fw\.sh|(?:npx(?: -y)? )?gistline(?!\s+run\b)|Select-Object|python3? \S*docsec\.py)\b/;
export const readOnly = (cmd) => !/[^2]>|>>/.test(cmd) && cmd.replace(/"[^"]*"|'[^']*'/g, '""').split(/&&|\|\||;|\||\n/).filter((s) => s.trim()).every((s) => READ_ONLY.test(s.replace(/^\s*\w+=("[^"]*"|'[^']*'|\S*)\s+/, '')));
const BUDGET_FILES = ['docs/gate/IMPROVEMENTS.md', 'docs/HANDOFF.md'];
// past the hard stop the open task can still close: its summary and gate done (or a raise) pass
// v0.15.0: quoted arguments are one unit (a ; or | inside why= no longer cuts the command) and 2>&1 is output only; a second command is still refused
export const closing = (cmd) => cmd.replace(/\s2>&1\b/g, ' ').replace(/(?:node\s+"?[^\s"]*gate\.mjs"?|\bgate)\s+(?:done|budget)\b(?:"[^"]*"|'[^']*'|[^;&|<>\n"'])*/g, 'ls');
// the context the last call carried: every call re-reads it, so a big one is the usual cause of an overrun
export function lastContext(path) {
  if (!path || !existsSync(path)) return 0; let size = 0; // only the end of the log is read: the last call is there
  for (const { text } of logLines(path, { from: Math.max(statSync(path).size - 16 * 1024 * 1024, 0) })) {
    if (!text.includes('"usage"')) continue; let entry; try { entry = JSON.parse(text); } catch { continue; }
    const used = entry.type === 'assistant' && entry.message?.usage;
    if (used) size = (used.input_tokens || 0) + (used.cache_read_input_tokens || 0) + (used.cache_creation_input_tokens || 0);
  }
  return size;
}
export const BIG_CONTEXT = 120000, CTX_STOP = 150000;
const contextHint = (input) => { const c = lastContext(input.transcript_path);
  return c > BIG_CONTEXT ? ` The context is ${Math.round(c / 1000)}k, so each call costs about ${Math.round(c / 10000)}k: compact it (/compact) or close finished work (gate done) before going on.` : ''; };
// the owner's summary of a closed task (owner rule 2026-12-03): numbered, each point says what, why, where and how
// in plain words, once. Kept in docs/gate/summaries/<task>-<date>.md and printed by gate done.
export const SUMMARY_FORMAT = 'Format: 1-7 lines, "1. What: <done>. Why: <reason>. Where: <screen or file>. How: <the way it works>." Plain words, each line under 320 characters, no point repeated.';
// adhoc summaries carry who (v0.9.0): two people's adhoc work on one day no longer shares a file; the old adhoc-<date>.md still counts
export const whoSlug = (name) => String(name || 'unknown').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'unknown';
// an adhoc task's file is picked when it starts (adhoc-<date>-<who>.md, then -2, -3 when that day already has one),
// so a second adhoc never reuses the first one's summary; tasks opened before 0.9.0 fall back to the old names
export function adhocFile(ctx, at, who) { const day = String(at).slice(0, 10); const dir = join(ctx.R, LO(ctx).docs, 'summaries');
  for (let i = 1; ; i++) { const f = `adhoc-${day}-${who}${i > 1 ? '-' + i : ''}.md`; if (!existsSync(join(dir, f))) return f; } }
export function summaryPath(ctx, a) {
  const dir = join(ctx.R, LO(ctx).docs, 'summaries'); if (a.id !== 'adhoc') return join(dir, `${a.id}.md`);
  if (a.file) return join(dir, a.file);
  const day = String(a.at || '').slice(0, 10); const named = join(dir, `adhoc-${day}-${a.who || whoSlug(excuseOwner(ctx))}.md`);
  const old = join(dir, `adhoc-${day}.md`); return !existsSync(named) && existsSync(old) && statSync(old).mtimeMs >= Date.parse(a.at) - 1000 ? old : named;
}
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
export const RAISE_USAGE = 'gate budget <task> <tokens> cause=scope|estimate|flaw why="<what went over, 20+ chars>" [fix="<changed file>: <what now prevents it>"] (cause=flaw needs fix=).';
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
// null, or the reason to refuse: once over budget (log why), always over HARD x budget until gate budget raises it
export function budgetGate(ctx, input, rel) {
  const b = taskBudget(ctx); if (!b || !b.budget) return null;
  const cmd = String(input.tool_input?.command || '');
  if (rel ? BUDGET_FILES.includes(rel) || rel === `docs/gate/summaries/${b.id}.md` : readOnly(closing(cmd))) return null;
  const spent = liveSpend(ctx, input);
  const hint = contextHint(input);
  if (spent > b.budget) return `Token budget HARD STOP: task ${b.id} spent ${spent} of ${b.budget}.${hint} Stop and find the cause before spending more: close what is shipped (gate done), or raise it with the cause and its fix: ${RAISE_USAGE.replace('<task>', b.id)}`;
  return null;
}
// v0.10.0: a long context makes every call dear. This was a hard stop that left the owner to /compact and tell the agent
// to go on (a flaw: a human round trip for no safety gain), so it is its own rule, warn by default: the agent is told once
// per 25k and keeps working. A project that wants the old stop sets rules.context to block.
export function contextGate(ctx, input) {
  const b = taskBudget(ctx); if (!b || !b.budget) return null;
  const s = ctx.state; s.asked = s.asked || {};
  const c = lastContext(input.transcript_path), ck = `ctx:${b.id}:${Math.floor(c / 25000)}`;
  // v0.12.0: budgets.context is a percent of budgets.window; past it a fresh session is due, handoff first
  const pc = Number(ctx.adapter.budgets?.context) || 0, win = Number(ctx.adapter.budgets?.window) || 200000;
  if (pc > 0 && c > (pc / 100) * win && !s.asked[ck]) { s.asked[ck] = true; writeJson(ctx.statePath, s);
    return `Context ${Math.round(c / 1000)}k is over your ${pc}% budget of a ${Math.round(win / 1000)}k window. Write the handoff (docs/HANDOFF.md), close what is shipped, then start a fresh session. (Again every 25k.)`; }
  if (!pc && c > CTX_STOP && !s.asked[ck]) { s.asked[ck] = true; writeJson(ctx.statePath, s);
    return `Context ${Math.round(c / 1000)}k, so each call costs about ${Math.round(c / 10000)}k. Finish the current piece and close it (gate done); suggest /compact to the owner at that natural break, not mid-piece. (Again every 25k.)`; }
  return null;
}
// v0.12.0: the spend budgets (budgets.mjs). Notes for marks crossed; past stop% the call is refused, except read-only
// commands and gate itself. Spend is what the Stop hooks logged, so it lags the turn in progress.
export function spendGate(ctx, input, cmd = null) {
  const bud = ctx.adapter.budgets; if (!bud || typeof bud !== 'object') return null;
  const s = ctx.state; s.asked = s.asked || {};
  const who = { project: ctx.R, session: String(input.session_id || ''), agent: B.agentOf(input) };
  const r = B.spendCheck(bud, B.budgetLines(bud, B.readSpend(), who), s.asked, who);
  if (r.notes.length) { (ctx.notes = ctx.notes || []).push(...r.notes); try { writeJson(ctx.statePath, s); } catch { /* read-only */ } }
  if (!r.stop || (cmd !== null && readOnly(closing(cmd)))) return null;
  return r.stop;
}
// gate budget set <scope> <amount> [per=] [warn=] [stop=] [layer=user|repo|local]; gate budget show
const BUDGET_USAGE = `usage: gate budget set <${B.SCOPE_HELP}> <2M|300k|$5|70%|off> [per=day|week|session|project] [warn=50,80] [stop=150%] [layer=user|repo|local]
       gate budget show`;
export function budgetCmd(args) {
  const R = findRoot(); const managed = (() => { try { return JSON.parse(jsonText(managedPath())); } catch { return null; } })();
  const merged = T.tokenAdapter(); const floored = B.applyFloor(merged.adapter, merged.sources, managed);
  if (args[0] === 'show') { console.log(B.showText(merged.adapter.budgets, B.readSpend(), { project: R, session: '', agent: B.agentOf() }));
    if (floored.length) console.log(`managed floor kept: ${floored.join(', ')}`); return 0; }
  const o = kv(args.slice(3)); const layer = o.layer || 'user';
  const p = layer === 'user' ? join(HOME_GATE, 'config.json') : R && layer === 'repo' ? join(R, '.claude', 'gate.json') : R && layer === 'local' ? join(R, '.claude', 'gate.local.json') : null;
  if (!p || !args[1]) { console.log(p ? BUDGET_USAGE : `layer=${layer} needs a gated repo (or use layer=user)`); return 1; }
  const c = readJson(p, {}); const r = B.setBudget(c.budgets, args[1], args[2], o);
  if (r.bad) { console.log(r.bad); console.log(BUDGET_USAGE); return 1; }
  c.budgets = r.budgets; writeJson(p, c);
  console.log(`budget ${args[1]} ${args[2]} written to the ${layer} layer (${norm(p)})`);
  if (managed?.budgets) { const chk = { budgets: c.budgets }; const f = B.applyFloor(chk, {}, { budgets: managed.budgets }); if (f.length) console.log(`note: the managed layer caps this: ${f.join(', ')}`); }
  return 0;
}
// what recent tasks really cost: the median of the last 10 closed tasks' ledger totals
export function medianSpend(ctx) {
  const by = new Map(); for (const r of ledger(ctx)) if (r.task && r.task !== 'adhoc' && r.task !== ctx.state.active?.id) by.set(r.task, (by.get(r.task) || 0) + (r.cost || 0));
  const v = [...by.values()].slice(-10).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0;
}

// ---------- prove ----------
export const PARSERS = {
  'gate-line': (text) => {
    const result = /(?:GATE|FW)RESULT (\{.*\})/.exec(text); if (!result) throw new Error('no GATERESULT line in the test output');
    return TF.trustFailures(JSON.parse(result[1]), text);
  },
  'fw-line': (text) => PARSERS['gate-line'](text),
  'vitest-json': (text) => {
    const j = JSON.parse(text); const passed = [], failed = [], skipped = [];
    for (const f of j.testResults || []) for (const a of f.assertionResults || []) {
      const id = `${stem(norm(f.name || ''))}::${a.title}`;
      (a.status === 'passed' ? passed : failed).push(id); if (!/^(passed|failed)$/.test(a.status)) skipped.push(id);
    }
    return { passed, failed, skipped };
  },
  'playwright-json': (text) => {
    const j = JSON.parse(text.slice(text.indexOf('{'))); const passed = [], failed = [], skipped = [];
    const visit = (s, file) => { const fl = s.file || file;
      for (const sp of s.specs || []) { const ok = (sp.tests || []).length && sp.tests.every((t) => (t.results || []).some((r) => r.status === 'passed')); const id = `${stem(sp.file || fl || '')}::${sp.title}`; (ok ? passed : failed).push(id);
        if (!(sp.tests || []).some((t) => (t.results || []).some((r) => !/^(passed|skipped)$/.test(r.status)))) skipped.push(id); }
      for (const c of s.suites || []) visit(c, fl); };
    for (const s of j.suites || []) visit(s, s.file);
    return { passed, failed, skipped };
  },
  // node --test --test-reporter=junit: one <testcase name file> per test; node double-escapes entities, so decode until stable.
  'junit-xml': (text) => {
    const ent = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
    const dec = (s) => { let p; do { p = s; s = s.replace(/&(amp|quot|apos|lt|gt|#\d+);/g, (_, n) => ent[n] ?? String.fromCharCode(+n.slice(1))); } while (s !== p); return s; };
    const attr = (tag, a) => { const m = tag.match(new RegExp(`\\s${a}="([^"]*)"`)); return m ? dec(m[1]) : ''; };
    const passed = [], failed = [], skipped = []; let seen = 0;
    for (const m of text.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
      seen++; let file = attr(m[1], 'file');
      // pytest and Gradle write no file: the class name stands in (tests.test_cart.TestCart -> test_cart, com.shop.CartTest -> CartTest)
      if (!file) { const seg = attr(m[1], 'classname').split('.'); file = [...seg].reverse().find((s) => /^test_|_test$/.test(s)) || seg.pop(); }
      const id = `${stem(file.split(/[\\/]/).pop())}::${attr(m[1], 'name')}`;
      (/<(failure|error|skipped)\b/.test(m[3] || '') ? failed : passed).push(id); if (/<skipped\b/.test(m[3] || '')) skipped.push(id);
    }
    if (!seen) throw new Error('junit-xml: no <testcase> found');
    return { passed, failed, skipped };
  },
  // go test -json: one event per line; Go names no test file, so results match by test name alone (file "*")
  'go-json': (text) => {
    const end = new Map();
    for (const l of text.split(/\r?\n/)) { let e; try { e = JSON.parse(l); } catch { continue; } if (e && e.Test && /^(pass|fail|skip)$/.test(e.Action)) end.set(e.Test, e.Action); }
    if (!end.size) throw new Error('go-json: no test results found');
    const passed = [], failed = [], skipped = [];
    for (const [t, a] of end) { (a === 'pass' ? passed : failed).push('*::' + t); if (a === 'skip') skipped.push('*::' + t); }
    return { passed, failed, skipped };
  },
};
// a results file may be a glob (Gradle writes one XML per class); build dirs are searched here, unlike code
function resultFiles(R, pattern) {
  if (!/[*?{]/.test(pattern)) return existsSync(join(R, pattern)) ? [pattern] : [];
  const pre = pattern.split(/[*?{]/)[0]; const base = pre.includes('/') ? pre.replace(/\/[^/]*$/, '') : ''; const out = [];
  const walk = (d, n) => { if (!existsSync(d)) return; for (const name of readdirSync(d)) { if (name === 'node_modules' || name === '.git') continue;
    const p = join(d, name); let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) { if (n < 12) walk(p, n + 1); } else { const rel = norm(relative(R, p)); if (matches(rel, [pattern])) out.push(rel); } } };
  walk(join(R, base), 0); return out.sort();
}
const fill = (s, ctx, base = '.') => s.replace(/\{root\}/g, norm(ctx.R)).replace(/\{base\}/g, base);

// v0.20.0: remembers each test that failed while its function was not built yet; names the ones seen for the first time
function recordFailedFirst(ctx, id, fn, packName, failed) {
  const seen = [];
  for (const criterion of fn.criteria || []) {
    const target = parseTest(criterion.test); const hash = critHash(criterion);
    if (target?.pack !== packName || (fn.failedFirst || []).includes(hash)) continue;
    if (!failed.has(`${stem(target.file)}::${target.name}`) && !failed.has(`*::${target.name}`)) continue;
    const file = testFile(ctx, target);
    if (file && TF.isStub(readFileSync(join(ctx.R, file), 'utf8'), target.name)) continue;
    fn.failedFirst = [...(fn.failedFirst || []), hash];
    seen.push(`${id}.${criterion.id}`);
  }
  return seen;
}
// runs one test command of a pack in one base folder; gives the end of its error text, or null when it passed
function runTestCommand(context, result, base) {
  const resultPath = fill(result.file, context, base);
  if (!/[*?{]/.test(result.file)) mkdirSync(dirname(join(context.R, resultPath)), { recursive: true });
  const command = fill(result.cmd, context, base).replace(/^\.\//, process.platform === 'win32' ? '.\\' : './');
  const keepOutput = (output) => { if (result.stdout && output) writeFileSync(join(context.R, resultPath), output); };
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; // set by a surrounding node test, it would silence this one
  try {
    keepOutput(execSync(command, { cwd: join(context.R, base), stdio: 'pipe', shell: true, timeout: 1800000, env }));
    return null;
  } catch (error) {
    keepOutput(error.stdout);
    return `${base}: ${String(error.stderr || error.message).trim().split('\n').slice(-3).join(' | ')}`;
  }
}
// "file::test name" as the results are kept; "*" is a report that names no file
const resultKey = (test) => { const [file, name] = test.split('::'); return (file === '*' ? '*' : stem(file)) + '::' + name; };
const isListed = (keys, test) => keys.has(`${stem(test.file)}::${test.name}`) || keys.has(`*::${test.name}`);
// reads a pack's test results (running its tests first when asked): which tests passed, failed or were skipped
function readTestResults(context, packName, from, run) {
  const pack = context.packs[packName]; if (!pack) throw new Error('unknown pack ' + packName);
  const results = { passed: new Set(), failed: new Set(), skipped: new Set() }; const runErrors = []; let filesRead = 0;
  for (const result of pack.results || []) {
    if (run && result.cmd) runErrors.push(...pack.bases.map((base) => runTestCommand(context, result, base)).filter(Boolean));
    const files = from ? [from].filter((file) => existsSync(join(context.R, file))) : resultFiles(context.R, fill(result.file, context));
    for (const file of files) {
      filesRead++;
      const report = PARSERS[result.parser](readFileSync(join(context.R, file), 'utf8')); const skipped = new Set(report.skipped || []);
      for (const test of report.passed) results.passed.add(resultKey(test));
      for (const test of report.failed || []) results[skipped.has(test) ? 'skipped' : 'failed'].add(resultKey(test));
    }
    if (from && files.length) break;
  }
  if (filesRead) return results;
  const why = runErrors.length ? '\n  the test command failed: ' + runErrors.join('\n  ') : '';
  throw new Error(`no test output for ${packName}; run its tests first (or gate prove --pack ${packName} --run)${why}`);
}
// writes one criterion's result as a fact, only when it is new or changed, so proving again adds nothing
function judgeCriterion(context, id, criterion, hash, packName, results, from, out, factLines) {
  const test = parseTest(criterion.test); const ok = isListed(results.passed, test); const hasFailed = isListed(results.failed, test);
  const fact = { fn: id, c: criterion.id, ch: critHash(criterion), h: hash, pack: packName, ok }; const key = factKey(fact);
  // v0.26.0: a file of results says nothing about a test that is not in it, so that test keeps its proof of this same code
  const isInRun = ok || hasFailed || isListed(results.skipped, test);
  if (from && !isInRun && context.evf.get(key)?.ok) { out.kept++; return; }
  if (context.evf.get(key)?.ok !== ok) { factLines.push(JSON.stringify(fact)); context.evf.set(key, fact); }
  (context.ev[id] = context.ev[id] || {})[criterion.id] = { ok, hash, pack: packName };
  if (ok) return;
  if (!hasFailed) out.notRun++;
  out.short.push(`${id}.${criterion.id} (${criterion.test})${hasFailed ? '' : ' did not run'}`);
}
// saves the facts, then the statuses decided here. v0.15.0: a run can take minutes, so the registry is read again
// and only those statuses are set, which keeps a raise made meanwhile
function saveProof(context, factLines) {
  if (factLines.length) {
    mkdirSync(dirname(context.evPath), { recursive: true }); appendFileSync(context.evPath, factLines.join('\n') + '\n');
    ensureAttrs(context.R, LO(context).docs);
  }
  const fresh = readJson(context.regPath, null);
  if (fresh) {
    for (const [id, fn] of Object.entries(context.reg.functions || {})) {
      if (!fresh.functions?.[id]) continue;
      fresh.functions[id].status = fn.status;
      if (fn.failedFirst) fresh.functions[id].failedFirst = fn.failedFirst;
    }
    context.reg = fresh;
  }
  writeJson(context.regPath, context.reg);
}
// matches a pack's test results to the criteria of every function; a built function with all of them passing is proven
export function prove(ctx, packName, from, run = false, write = true) {
  const results = readTestResults(ctx, packName, from, run); const factLines = [];
  const out = { proven: [], short: [], notRun: 0, kept: 0, waiting: [], failedFirst: [] };
  ctx.evf = ctx.evf || new Map(); ctx.ev = ctx.ev || {};
  for (const [id, fn] of Object.entries(ctx.reg.functions)) {
    const criteria = (fn.criteria || []).filter((criterion) => parseTest(criterion.test)?.pack === packName);
    if (rank(fn.status) !== rank('built')) out.failedFirst.push(...recordFailedFirst(ctx, id, fn, packName, results.failed));
    if (!criteria.length) continue;
    if (rank(fn.status) < rank('built')) {
      // v0.10.0: a function whose tests pass but is not marked built is named, so "0 newly proven" is never silent
      if (criteria.every((criterion) => isListed(results.passed, parseTest(criterion.test)))) out.waiting.push(id);
      continue;
    }
    const hash = fnHash(ctx, fn);
    for (const criterion of criteria) judgeCriterion(ctx, id, criterion, hash, packName, results, from, out, factLines);
    const { missing } = proofState(ctx, id);
    if (!missing.length && rank(fn.status) < rank('proven')) { fn.status = 'proven'; out.proven.push(id); }
    if (missing.length && rank(fn.status) >= rank('proven')) fn.status = 'built';
  }
  if (write) saveProof(ctx, factLines);
  return out;
}
// gate ci (v0.9.0): runs every pack's tests itself and checks each criterion of every built function against that fresh
// output only. Committed evidence is never read and nothing is written, so a clone cannot claim a pass it did not earn
// v0.13.0: a person signs a function's approve criteria on its current code hash (tty: a terminal; an agent's shell has none)
export function approve(ctx, id, which, by, tty) {
  const fn = ctx.reg.functions[id]; const crit = fn ? (fn.criteria || []).filter((c) => c.kind === 'approve' && (!which || c.id === which)) : [];
  const bad = L.approveProblem({ fn, id, by, tty, crit }); if (bad) return { error: bad };
  const hash = fnHash(ctx, fn); const at = new Date().toISOString().slice(0, 16); const add = []; ctx.evf = ctx.evf || new Map();
  for (const c of crit) { const f = { fn: id, c: c.id, ch: critHash(c), h: hash, pack: L.APPROVE_PACK, ok: true, by: String(by).trim().slice(0, 60), at }; ctx.evf.set(factKey(f), f); add.push(JSON.stringify(f)); }
  mkdirSync(dirname(ctx.evPath), { recursive: true }); appendFileSync(ctx.evPath, add.join('\n') + '\n');
  const { missing } = proofState(ctx, id); if (!missing.length && rank(fn.status) < rank('proven')) fn.status = 'proven';
  return { text: `approved ${id} ${crit.map((c) => c.id).join(', ')} by ${by}${missing.length ? `; still unproven: ${missing.map((c) => c.id).join(', ')}` : `; ${id} is ${fn.status}`}` };
}
export function ci(ctx) {
  // a person's approval cannot be rerun, so CI keeps the approve facts and checks everything else afresh
  const c = { ...ctx, reg: JSON.parse(JSON.stringify(ctx.reg)), evf: new Map([...(ctx.evf || new Map())].filter(([, f]) => f.pack === L.APPROVE_PACK)), ev: {} };
  const fns = Object.entries(c.reg.functions).filter(([, f]) => rank(f.status) >= rank('built'));
  const packs = [...new Set(fns.flatMap(([, f]) => (f.criteria || []).map((x) => parseTest(x.test)?.pack).filter(Boolean)))].sort();
  const out = { version: VERSION, ok: true, packs: {}, functions: {}, gaps: [] };
  for (const p of packs) { try { if (!c.packs[p]) throw new Error(`pack "${p}" is not listed in .claude/gate.json`); prove(c, p, null, true, false); out.packs[p] = 'ran'; }
    catch (e) { out.packs[p] = String(e.message).split('\n').map((x) => x.trim()).join(' | '); out.ok = false; } }
  for (const [id] of fns) { const missing = proofState(c, id).missing.map((x) => x.id); out.functions[id] = missing.length ? { ok: false, missing } : { ok: true };
    if (missing.length) { out.ok = false; out.gaps.push(`${id}: ${missing.join(', ')} not passing in this run`); } }
  return out;
}
// gate init --ci: a GitHub workflow that runs gate ci pinned to this version, so CI does not change under the team
export function ciWorkflow() {
  return `# written by gate init --ci (mettlegate ${VERSION}). Add your stack's setup steps above the gate step.
name: gate
on: [push, pull_request]
jobs:
  gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: if [ -f package-lock.json ]; then npm ci; fi
      - run: npx -y mettlegate@${VERSION} ci
`;
}

// ---------- security scanners ----------
export function rulesScan(ctx, pack) {
  const hits = [];
  for (const f of listFiles(ctx.R, pack.codeGlobs, pack.ignoreGlobs)) {
    const lines = readFileSync(join(ctx.R, f), 'utf8').split('\n');
    lines.forEach((l, i) => { const mark = l.includes('gate-ok:') || l.includes('fw-ok:'); if (mark && lineApproved(ctx, f, l)) return;
      for (const r of pack.rules || []) if (new RegExp(r.re).test(l)) hits.push(`${f}:${i + 1} ${r.msg}${mark ? ' (its marker is not approved: the owner runs gate allow lines)' : ''}`); });
  }
  return hits;
}
export function scan(ctx, stage = 'commit') {
  const fails = [];
  for (const [name, pack] of Object.entries(ctx.packs)) for (const cat of SEC) for (const s of (pack.security || {})[cat] || []) {
    if ((s.stage || 'commit') !== stage) continue;
    if (s.cmd === 'gate:rules' || s.cmd === 'fw:rules') { const h = rulesScan(ctx, pack); if (h.length) fails.push(`${name} ${cat} rules:\n  ${h.join('\n  ')}`); continue; }
    for (const b of s.cmd.includes('{base}') ? pack.bases : ['.']) {
      // v0.16.0: "unless": a proof check (same validator as excuses); when it holds there is nothing to scan
      const un = [].concat(s.unless || []); if (un.length && un.every((u) => !checkProof(resolve(ctx.R, b), u))) { (ctx.notes = ctx.notes || []).push(`[ship.scan] ${name} ${cat} skipped in ${b}: ${un.join('; ')}`); continue; }
      try { execSync(fill(s.cmd, ctx, b), { cwd: ctx.R, stdio: 'pipe', shell: true, timeout: 600000 }); }
      catch (e) { fails.push(`${name} ${cat}: ${fill(s.cmd, ctx, b)}\n${String(e.stdout || '').slice(-800)}${String(e.stderr || '').slice(-400)}`); }
    }
  }
  return fails;
}

// ---------- release security (folded in from the guard) ----------
// A deploy or publish needs a current security audit; a commit must not carry a secret or a .env file.
// Settings: "audit" in the adapter: { deploys, secrets, doc, maxDays, deployExtra }. Excuse once: SECURITY_OK="<why>" (logged).
// Patterns split their trigger words so this file does not match itself.
export const DEPLOY = [
  /\bvercel(\.cmd)?\b[^|;&\n]*(--prod\b|\bdeploy\b[^|;&\n]*--prod)/, /\bnetlify(\.cmd)?\s+deploy\b[^|;&\n]*--prod/,
  /\bfirebase(\.cmd)?\s+deploy\b/, /\beas(-cli)?(\.cmd)?\s+(submit|update)\b/, /\b(fly|flyctl)\s+deploy\b/,
  /\bwrangler(\.cmd)?\s+(deploy|publish|pages\s+deploy)\b/, /\bgcloud\s+(run|app|functions)\s+deploy\b/,
  /\b(npm|pnpm|yarn)(\.cmd)?\s+publish\b/, /\bgit\s+push\s+heroku\b/, /\brailway\s+up\b/, /\b(serverless|sls)\s+deploy\b/,
  /\bsupabase\s+(functions\s+deploy|db\s+push)\b/, /\bshopify\s+(app|theme)\s+(deploy|push)\b/,
];
export const AUDIT_CHECKS = [
  [/secret/i, '1 secrets (env vars, .gitignore, client prefixes, logs)'],
  [/personal|privacy|\bpii\b/i, '2 personal data flow (logs, third parties, hashing, cookies, response fields, deletion)'],
  [/production/i, '3 production (env checks, debug code, errors, headers, rate limits, CORS, DB TLS)'],
  [/\bauth|payment|input/i, '4 auth, payments, input (ownership, reset tokens, JWT, server-side prices, webhooks, SQL, XSS, uploads)'],
  [/attacker|abuse/i, '5 attacker review (IDOR, auth bypass, privilege escalation, abuse, injection, exposed internals, business logic)'],
];
export const SECRET_RULES = [
  [/\b(AKIA|ASIA)[0-9A-Z]{16}\b/, 'AWS access key'],
  [/-----BEGIN ([A-Z]+ )?PRIVATE KEY( BLOCK)?-----/, 'private key'],
  [/\b(sk|rk)_live_[0-9a-zA-Z]{20,}/, 'Stripe live secret key'],
  [/\bsk-(ant-|proj-)?[A-Za-z0-9_-]{32,}/, 'OpenAI/Anthropic API key'],
  [/\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}/, 'GitHub token'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/, 'SendGrid key'],
  [/\bEAA[A-Za-z0-9]{60,}/, 'Facebook access token'],
  [/service_?role[^\n]{0,60}["'`]eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/i, 'Supabase service-role key'],
  [/\b(mongodb(\+srv)?|postgres(ql)?|mysql|mariadb|redis|rediss|amqps?|mssql):\/\/[^\s:@/'"`]+:(?!\$\{|\$[A-Z_]|<|\*{3})[^\s@/'"`]{3,}@(?!localhost|127\.0\.0\.1|host\.docker\.internal|\[::1\])/i, 'database URL with a password'],
  [/\bjwt\.(sign|verify)\([^\n]*,\s*["'`][^"'`\s]{6,}["'`]/, 'hardcoded JWT secret'],
];
const GENERIC_SECRET = /(?<![-.\w])(password|passwd|secret|client_?secret|api_?key|apikey|access_?token|auth_?token|private_?key)\b["']?\s*[:=]\s*["'`]([^"'`\s]{8,})["'`]/i;
const PLACEHOLDER = /^(AIza|\$\{|\$[A-Z_]|<|%|\{\{|process\.env|os\.environ|env\(|your|xxx|\*{3}|changeme|change_me|example|placeholder|dummy|test|fake|sample|redacted|todo|none|null|undefined|secret|password)/i;
const TEST_PATH = /(^|\/)(tests?|__tests__|spec|specs|fixtures?|mocks?|e2e|testdata)\/|\.(test|spec)\.[a-z]+$|_test\.(go|py|dart)$/i;
const ENV_FILE = /(^|\/)\.env(\.[^/]*)?$/i, ENV_EXAMPLE = /(^|\/)\.env\.(example|sample|template|dist|defaults)$/i;
const auditCfg = (ctx) => ({ deploys: true, secrets: true, doc: 'docs/SECURITY_AUDIT.md', maxDays: 30, deployExtra: [], ...(ctx.adapter.audit || {}) });

// v0.16.0: the command as run, with quoted text and heredoc bodies blanked, so a sed, echo or note that mentions a deploy is not one
export const bareCmd = (cmd) => String(cmd || '').replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2[ \t]*(?=\r?\n|$)/g, '<<heredoc').replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
// v0.16.0: the one test of "is this command a deploy", used by the hook and rechecked by gate deploy clear
export const deployCmd = (ctx, cmd) => ((!!ctx.adapter.deployMatch && new RegExp(ctx.adapter.deployMatch).test(bareCmd(cmd))) || isDeploy(ctx, cmd)) && !readOnly(cmd);
const DEPLOY_REC = 4000;
// gate deploy clear: the mark goes only when the whole recorded command, rechecked now, is not a deploy; each clear is logged
export function deployClear(ctx, env = process.env) {
  const d = ctx.state.deploy;
  if (!d) return { code: 0, out: 'no deploy mark: nothing to clear' };
  const head = `deploy mark ${d.at}: ${d.cmd}`;
  if (d.whole !== true) return { code: 1, out: `${head}\nrefused: the record was cut short (marks before 0.16.0 keep 120 characters), so it cannot be rechecked. Check production (gate watch) or ask the owner.` };
  if (deployCmd(ctx, d.cmd)) return { code: 1, out: `${head}\nrefused: rechecked now, this is a real deploy. Check production (gate watch).` };
  delete ctx.state.deploy; writeJson(ctx.statePath, ctx.state);
  ctx.byAgent = !!agentRuntime(env); excuse(ctx, 'deploy-clear', `rechecked ${d.at}: not a deploy: ${d.cmd}`);
  return { code: 0, out: `${head}\ncleared: rechecked now, it only mentions a deploy (quoted text or a heredoc). Logged in excuses.log.` };
}
export function isDeploy(ctx, cmd) {
  const a = auditCfg(ctx), bare = bareCmd(cmd);
  return a.deploys !== false && DEPLOY.concat(a.deployExtra.map((r) => new RegExp(r))).some((r) => r.test(bare));
}
export function secretsIn(text, file = '') {
  const found = [];
  String(text || '').split(/\r?\n/).forEach((l, i) => {
    if (/SECURITY_OK=\S/.test(l) || l.length > 2000) return;
    for (const [re, what] of SECRET_RULES) if (re.test(l)) return void found.push({ line: i + 1, what });
    const g = !TEST_PATH.test(file) && GENERIC_SECRET.exec(l);
    if (g && !PLACEHOLDER.test(g[2]) && !/^[A-Z0-9_]+$/.test(g[2])) found.push({ line: i + 1, what: `hardcoded ${g[1]}` });
  });
  return found;
}
// the staged added lines (or the whole working diff for commit -a) scanned for secrets, and staged .env files
export function stagedSecrets(ctx, all = false) {
  const g = (...a) => { const r = spawnSync('git', a, { cwd: ctx.R, encoding: 'utf8', maxBuffer: GIT_OUTPUT_LIMIT }); return r.status === 0 ? r.stdout : ''; };
  const range = all ? 'HEAD' : '--cached';
  const out = g('diff', range, '--name-only', '--diff-filter=AM').split('\n').map((f) => f.trim()).filter((f) => ENV_FILE.test(f) && !ENV_EXAMPLE.test(f)).map((f) => `${f}: a .env file holds secrets; unstage it (git rm --cached) and gitignore it`);
  let file = '', ln = 0;
  for (const l of g('diff', range, '-U0', '--no-color', '--diff-filter=AM').split(/\r?\n/)) {
    if (l.startsWith('+++ ')) { file = l.replace(/^\+\+\+ (b\/)?/, ''); continue; }
    const h = /^@@ -\S+ \+(\d+)/.exec(l); if (h) { ln = Number(h[1]); continue; }
    if (!l.startsWith('+')) continue;
    if (!/\.(md|markdown|txt|rst|lock)$/i.test(file)) for (const f of secretsIn(l.slice(1), file)) out.push(`${file}:${ln}: ${f.what}`);
    ln++;
  }
  return out;
}
// v0.8.0: files whose change needs a fresh audit: dependency manifests and lockfiles, env and container files, security rules, and auth-ish names
export const SEC_FILE = /(^|\/)(package(-lock)?\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|requirements[^/]*\.txt|Pipfile(\.lock)?|poetry\.lock|pyproject\.toml|uv\.lock|go\.(mod|sum)|Cargo\.(toml|lock)|Gemfile(\.lock)?|composer\.(json|lock)|build\.gradle(\.kts)?|gradle\.lockfile|libs\.versions\.toml|pom\.xml|Podfile(\.lock)?|Package\.resolved|pubspec\.(yaml|lock)|\.env[^/]*|Dockerfile[^/]*|[^/]*\.rules|AndroidManifest\.xml)$|auth|login|session|token|secret|passw|crypt|permission|payment|billing|webhook/i;
// v0.8.0: security-relevant files changed since the audit doc was last committed (committed or not); null when git cannot tell
// a stylesheet or image named login.css or auth.svg is not a security change
export const STYLE_FILE = /\.(css|scss|sass|less|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|md)$/i;
export function auditDrift(ctx, doc) {
  const g = (...x) => spawnSync('git', x, { cwd: ctx.R, encoding: 'utf8' });
  const st = g('status', '--porcelain', '--', doc); if (st.status !== 0) return null;
  if (st.stdout.trim()) return []; // the audit is being written now
  const c = g('log', '-1', '--format=%H', '--', doc).stdout.trim(); if (!c) return null;
  const files = new Set([...g('diff', '--name-only', c, 'HEAD').stdout.split('\n'), ...g('diff', '--name-only', 'HEAD').stdout.split('\n')].map((f) => f.trim()).filter(Boolean));
  return [...files].filter((f) => f !== doc && SEC_FILE.test(f) && !STYLE_FILE.test(f));
}
// null when the audit is current: dated within maxDays (by its newest dated entry, not the file's saved time), no security-relevant
// file changed since it was committed (v0.8.0; outside git: newer than the last commit), all five checks named, no open failure
export function auditProblem(ctx, now = Date.now()) {
  const a = auditCfg(ctx); const p = join(ctx.R, a.doc);
  if (!existsSync(p)) return `${a.doc} is missing`;
  const text = readFileSync(p, 'utf8');
  const drift = auditDrift(ctx, a.doc);
  if (drift === null) { const r = spawnSync('git', ['log', '-1', '--format=%ct'], { cwd: ctx.R, encoding: 'utf8' });
    const last = r.status === 0 ? Number(r.stdout.trim() || 0) * 1000 : 0; if (statSync(p).mtimeMs < last) return `${a.doc} is older than the last commit`; }
  else if (drift.length) return `${a.doc} predates security-relevant changes: ${drift.slice(0, 5).join(', ')}${drift.length > 5 ? ` and ${drift.length - 5} more` : ''}`;
  const dates = [...text.matchAll(/\d{4}-\d{2}-\d{2}/g)].map((m) => Date.parse(m[0] + 'T23:59:59Z')).filter((x) => x <= now + 86400000);
  const t = dates.length ? Math.max(...dates) : statSync(p).mtimeMs;
  if (now - t > a.maxDays * 86400000) return `${a.doc} is older than ${a.maxDays} days`;
  // the newest dated entry: a heading with a date; with no dated heading, the whole file
  const heads = [...text.matchAll(/^#+ .*?(\d{4}-\d{2}-\d{2}).*$/gm)];
  if (!heads.length && !/\d{4}-\d{2}-\d{2}/.test(text)) return `${a.doc} has no dated entry`;
  let entry = text;
  // two entries on the newest date: the later one in a file that grows downward, the earlier one in a file that grows upward
  const down = heads.length > 1 && heads.at(-1)[1] >= heads[0][1];
  if (heads.length) { const i = heads.reduce((b, h, k) => (h[1] > heads[b][1] || (down && h[1] === heads[b][1]) ? k : b), 0); entry = text.slice(heads[i].index, heads[i + 1]?.index ?? text.length); }
  const missing = AUDIT_CHECKS.filter(([re]) => !re.test(entry)).map(([, name]) => name);
  if (missing.length) return `the newest entry in ${a.doc} skips: ${missing.join('; ')}`;
  const open = entry.split('\n').filter((l) => /\bfail(ed|s)?\b/i.test(l) && !/\bfixed\b/i.test(l));
  if (open.length) return `the newest entry in ${a.doc} still has a failure: ${open[0].trim().slice(0, 120)}`;
  return null;
}
const AUDIT_HELP = (doc) => `Run the five checks on the code being shipped and fix what fails: ${AUDIT_CHECKS.map(([, n]) => n).join('; ')}. ` +
  `Then write a dated entry in ${doc} (a heading with the date), each check pass, fixed or n/a with where. ` +
  'Only if this ships no code (e.g. a rules-only deploy already audited): SECURITY_OK="<why>" in the command (logged).';

// ---------- hooks ----------
// every excuse names an owner: GATE_OWNER="<name>" in the command, else git user.name, else "unknown" (v0.7.2)
function excuseOwner(ctx, cmd = '') {
  const m = /\bGATE_OWNER=("[^"]+"|'[^']+'|\S+)/.exec(cmd);
  return (m ? m[1].replace(/^["']|["']$/g, '') : gitOut(ctx.R, 'config', 'user.name') || 'unknown').replace(/\s+/g, ' ').slice(0, 60);
}
function excuse(ctx, kind, text, cmd = '', refused = null) {
  const p = join(ctx.R, ctx.adapter.excuses || `${LO(ctx).docs}/excuses.log`); mkdirSync(dirname(p), { recursive: true });
  appendFileSync(p, `${new Date().toISOString().slice(0, 16)} ${kind} ${text.replace(/\s+/g, ' ').slice(0, 200)} task=${ctx.state.active?.id || 'none'}${refused ? ` refused=${refused.join(',')}` : ''} owner=${excuseOwner(ctx, cmd)}${ctx.byAgent ? ' by=agent' : ''}${ctx.proofs?.length ? ` proofs=${ctx.proofs.map((x) => x.replace(/\s+/g, '_')).join('|').slice(0, 300)}` : ''}\n`);
}
// ---------- proof (v0.16.0) ----------
// An agent's excuse hands over checks; the gate verifies each one itself on facts it can read (files, JSON, git, the
// session log). Nothing the agent writes is run: paths must stay in the repo, a git ref is checked before use.
export const PROOF_KINDS = {
  exists: 'exists <path>: the file or folder is in the repo',
  missing: 'missing <path>: it is not',
  has: 'has <path> <text>: the file contains the text',
  lacks: 'lacks <path> <text>: the file does not contain it',
  json: 'json <path> <key.path> empty | json <path> <key.path> = <value>: the value is absent or empty, or equals the value',
  unchanged: 'unchanged <ref> <path> [<path> ...]: git shows no change to those paths between ref and HEAD',
  output: 'output <text>: the text (8+ characters) is in a tool result of this session, from a command that did not contain it',
};
const unq = (s) => String(s).trim().replace(/^(["'])(.*)\1$/, '$2');
const inRepo = (R, p) => { const abs = resolve(R, unq(p)), rel = relative(R, abs); return p && !rel.startsWith('..') && !/^[a-z]:|^[\\/]/i.test(rel) ? abs : null; };
// v0.17.0: one gate serves one repo. A path a command stores must be inside the repo gate runs from
export const outsideRepo = (R, paths) => (paths || []).map((p) => String(p).trim()).filter((p) => p && !inRepo(R, p));
const testFiles = (crits) => (crits || []).map((c) => parseTest(c.test)).filter((t) => t && t.pack !== L.APPROVE_PACK).map((t) => t.file);
export const fnPaths = (fn) => [...new Set([...(fn.code || []), ...(fn.design ? [fn.design] : []), ...testFiles(fn.criteria)])];
const oneRepo = (R, bad) => `Refused by rule one-repo: ${bad.join(', ')} ${bad.length > 1 ? 'are' : 'is'} outside this repo (${norm(R)}). One gate serves one repo: run gate from the project that owns the file (gate init there first).\n  lift: none; use that project's own gate`;
// gate drop (v0.17.0): a task with nothing proven or shipped leaves the registry with its own functions; the drop is logged
export function dropTask(ctx, id, why, env = process.env) {
  const x = groupOf(ctx.reg, id); if (!x) return { code: 1, out: 'unknown task ' + id };
  if (taskDone(ctx, x.t)) return { code: 1, out: `Refused by rule drop: ${id} is done.\n  lift: none; a done task stays in the record` };
  const fns = x.t.functions || []; const kept = fns.filter((n) => rank(ctx.reg.functions[n]?.status) >= rank('proven'));
  if (kept.length) return { code: 1, out: `Refused by rule drop: ${kept.join(', ')} ${kept.length > 1 ? 'are' : 'is'} proven or shipped; only a task with nothing proven or shipped can be dropped.\n  lift: none; close it with gate done` };
  const gone = fns.filter((n) => ctx.reg.functions[n] && !tasks(ctx.reg).some((y) => y.t.id !== id && (y.t.functions || []).includes(n)));
  ctx.byAgent = !!agentRuntime(env); excuse(ctx, 'drop', `${id} (${gone.join(', ') || 'no functions'}): ${why}`);
  gone.forEach((n) => delete ctx.reg.functions[n]); x.g.tasks = x.g.tasks.filter((t) => t.id !== id); writeJson(ctx.regPath, ctx.reg);
  if (ctx.state.active?.id === id) { delete ctx.state.active; writeJson(ctx.statePath, ctx.state); }
  return { code: 0, out: `dropped ${id}${gone.length ? ' and ' + gone.join(', ') : ''}; logged in excuses.log` };
}
// the cause and the proof items of an excuse text: "<rule>: <cause> proof: <check>; <check>"
export function splitProof(text) {
  const i = String(text).search(/\bproofs?:\s*/i); if (i < 0) return { cause: String(text), items: [] };
  return { cause: text.slice(0, i), items: text.slice(i).replace(/^proofs?:\s*/i, '').split(/\s*;\s*/).map((x) => x.trim()).filter(Boolean) };
}
// tool results of a session log, each with the input of the call that produced it
function sessionResults(path) {
  const calls = new Map(), out = [];
  if (!path || !existsSync(path)) return out;
  for (const { text } of logLines(path)) { if (!text.includes('"tool_')) continue; let o; try { o = JSON.parse(text); } catch { continue; }
    for (const c of (Array.isArray(o.message?.content) ? o.message.content : [])) {
      if (c?.type === 'tool_use') calls.set(c.id, JSON.stringify(c.input || {}));
      if (c?.type === 'tool_result') out.push({ input: calls.get(c.tool_use_id) || '', error: !!c.is_error, text: typeof c.content === 'string' ? c.content : (Array.isArray(c.content) ? c.content.map((x) => x?.text || '').join('\n') : '') });
    } }
  return out;
}
// the rule refused a call in this session: its "Refused by rule <id>:" line is in an error result
// a command that itself contains the line (echo "Refused by rule x:"; exit 1) does not count
export const refusedInSession = (path, id) => sessionResults(path).some((r) => r.error && r.text.includes(`Refused by rule ${id}:`) && !r.input.includes('Refused by rule'));
// one check; returns null when it holds, else why not
export function checkProof(R, item, transcriptPath) {
  const m = /^(\w+)\s+([\s\S]+)$/.exec(item.trim()); if (!m || !PROOF_KINDS[m[1]]) return `unknown check (gate rules proof lists them)`;
  const [, kind, rest] = m;
  if (kind === 'output') { const t = unq(rest); if (t.length < 8) return 'quote 8 or more characters';
    const hits = sessionResults(transcriptPath).filter((r) => r.text.includes(t));
    if (!hits.length) return 'that text is in no tool result of this session';
    return hits.some((r) => !r.input.includes(JSON.stringify(t).slice(1, -1)) && !r.input.includes(t)) ? null : 'that text only came from a command that contained it (printed by the agent itself)'; }
  if (kind === 'unchanged') { const [ref, ...ps] = rest.trim().split(/\s+/); if (!ps.length) return 'name the paths';
    if (!/^[\w][\w./^~-]*$/.test(ref) || spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: R }).status !== 0) return `${ref} is not a commit here`;
    const abs = ps.map((p) => inRepo(R, p)); if (abs.some((a) => !a)) return 'a path is outside the repo';
    const s = spawnSync('git', ['diff', '--quiet', ref, 'HEAD', '--', ...abs.map((a) => relative(R, a) || '.')], { cwd: R }).status;
    return s === 0 ? null : s === 1 ? `those paths changed since ${ref}` : 'git could not compare them'; }
  const pm = /^("[^"]+"|'[^']+'|\S+)\s*([\s\S]*)$/.exec(rest.trim()), abs = inRepo(R, pm[1]), arg = pm[2].trim();
  if (!abs) return 'the path is outside the repo';
  if (kind === 'exists') return existsSync(abs) ? null : 'it does not exist';
  if (kind === 'missing') return existsSync(abs) ? 'it exists' : null;
  if (!existsSync(abs)) return 'the file does not exist';
  const body = readFileSync(abs, 'utf8');
  if (kind === 'has' || kind === 'lacks') { const t = unq(arg); if (!t) return 'give the text';
    return body.includes(t) === (kind === 'has') ? null : kind === 'has' ? 'the file does not contain it' : 'the file contains it'; }
  const jm = /^([\w$.-]+)\s+(empty|=\s*([\s\S]+))$/.exec(arg); if (!jm) return 'use: json <path> <key.path> empty | = <value>';
  let v; try { v = JSON.parse(body); } catch { return 'the file is not JSON'; }
  for (const k of jm[1].split('.')) v = v == null ? undefined : v[k];
  if (jm[2] === 'empty') return v == null || v === '' || (typeof v === 'object' && !Object.keys(v).length) ? null : `${jm[1]} is not empty`;
  return String(typeof v === 'object' ? JSON.stringify(v) : v) === unq(jm[3]) ? null : `${jm[1]} is ${JSON.stringify(v)}`;
}
export const checkProofs = (R, items, transcriptPath) => items.map((it) => ({ it, why: checkProof(R, it, transcriptPath) }));
// ---------- consent (v0.15.0) ----------
// who may lift a gate: agent (the default; only with evidence) or owner (only gate allow, typed by the owner)
// owner mode wins from any layer, so a repo or local file (which an agent can write) never turns it back to agent
export const excuseMode = (ctx) => (ctx.adapter.excuseMode === 'owner' || [managedPath(), join(HOME_GATE, 'config.json')].some((p) => readJson(p, {}).excuseMode === 'owner') ? 'owner' : 'agent');
// the session log shows the agent looked at the rule: gate rules <id> run, or a search or read that names it
export function readRule(path, id) {
  if (!path || !existsSync(path)) return false;
  const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), rules = new RegExp(`\\brules\\s+${esc}\\b`);
  for (const { text } of logLines(path)) {
    if (!text.includes(id)) continue; let o; try { o = JSON.parse(text); } catch { continue; }
    for (const c of (Array.isArray(o.message?.content) ? o.message.content : [])) {
      if (c?.type !== 'tool_use' || !c.input) continue; const cmd = String(c.input.command || '');
      if (cmd && !/\b(?:GATE|FW)_OK=/.test(cmd) && rules.test(cmd)) return true;
      if (/^(?:Grep|Read)$/.test(c.name) && JSON.stringify(c.input).includes(id)) return true;
    }
  }
  return false;
}
// null when an agent's GATE_OK may stand, else the push-back naming exactly what is missing
export function consentProblem(ctx, input, text) {
  const n = namedExcuse(text, allRuleIds(ctx));
  if (n?.bad) return `GATE_OK refused: ${n.bad}.`;
  if (excuseMode(ctx) === 'owner') return `GATE_OK refused: this setup lets only the owner lift a gate. Explain the block to the owner (which rule fired, what it caught, why it is wrong here) and ask them to run: gate allow ${n?.id || '<rule>'}`;
  const sp = splitProof(n?.id ? text.replace(/^["']?[\w-]+(?:\.[\w-]+)?:\s*/, '') : text), miss = [], cause = sp.cause.trim();
  if (!n?.id) miss.push('name the rule it lifts: GATE_OK="<rule>: <cause>" (gate rules lists them)');
  if (cause.length < 20 || cause.split(/\s+/).length < 4) miss.push('give the cause in a full sentence (20+ characters, 4+ words): what the rule caught and why it does not apply here');
  if (n?.id && !readRule(input.transcript_path, n.id)) miss.push(`read the rule's code first: gate rules ${n.id} (this session has not looked at it)`);
  // v0.16.0: excuse a refusal you got, and hand over proof the gate checks itself
  if (n?.id && !refusedInSession(input.transcript_path, n.id)) miss.push(`${n.id} has not refused anything in this session: excuse a refusal you got, not one you expect`);
  if (!sp.items.length) miss.push(`hand over proof the gate can check: GATE_OK="${n?.id || '<rule>'}: <cause> proof: <check>; <check>" (checks: ${Object.keys(PROOF_KINDS).join(', ')}; gate rules proof explains them)`);
  const res = checkProofs(ctx.R, sp.items, input.transcript_path);
  for (const r of res) if (r.why) miss.push(`proof "${r.it}" does not hold: ${r.why}`);
  if (!miss.length) ctx.proofs = res.map((r) => r.it);
  return miss.length ? `GATE_OK pushed back: an agent excuse needs evidence.\n  ${miss.join('\n  ')}` : null;
}
// agent excuses the owner has not seen yet (gate excuses --seen clears them)
const excusesPath = (ctx) => join(ctx.R, ctx.adapter.excuses || `${LO(ctx).docs}/excuses.log`);
export const unseenExcuses = (ctx) => readLines(excusesPath(ctx)).slice(ctx.state.excusesSeen || 0).filter((l) => / by=agent(?: proofs=\S*)?\s*$/.test(l));
// gate allow <rule>: the owner, at their own terminal, lifts one rule once for this repo and HEAD for 30 minutes
export const GRANTS = () => join(HOME_GATE, 'grants.json');
export const GRANT_MS = 30 * 60000;
// a coding agent's runtime leaves one of these in the environment of every shell it starts
const AGENT_ENV = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CODEX_SANDBOX', 'CODEX_THREAD_ID', 'GEMINI_CLI', 'ANTIGRAVITY_AGENT'];
export const agentRuntime = (env = process.env) => AGENT_ENV.find((k) => env[k]) || null;
export function allow(ctx, id, { tty = !!process.stdin.isTTY, env = process.env, typed = null, now = Date.now() } = {}) {
  if (!id || !allRuleIds(ctx).includes(id)) return { error: `gate allow <rule>: unknown rule ${id || ''} (gate rules lists them)` };
  if (NO_EXCUSE.has(id)) return { error: `${id} is not lifted by a grant: ${RULES.find((r) => r.id === id).title}` };
  if (!tty) return { error: 'gate allow needs the owner at an interactive terminal; nothing was written' };
  const ag = agentRuntime(env); if (ag) return { error: `gate allow refused: it is running inside a coding agent (${ag} is set); the owner runs it in their own terminal` };
  const t = typed ?? askLine(`Type the rule id to lift ${id} once for this repo and HEAD (30 minutes):`, '');
  if (String(t).trim() !== id) return { error: 'the typed rule id does not match; nothing was written' };
  const head = gitOut(ctx.R, 'rev-parse', 'HEAD'), g = readJson(GRANTS(), []).filter((x) => now - Date.parse(x.at) < GRANT_MS);
  g.push({ repo: norm(ctx.R), rule: id, head, at: new Date(now).toISOString() }); mkdirSync(HOME_GATE, { recursive: true }); writeJson(GRANTS(), g);
  return { ok: `${id} lifted once for ${basename(ctx.R)} at ${String(head).slice(0, 7)}, until ${new Date(now + GRANT_MS).toISOString().slice(11, 16)} UTC` };
}
// the first check of that rule in that repo at that HEAD uses the grant up; an old or other-HEAD grant does nothing
export function useGrant(ctx, id, now = Date.now()) {
  if (!existsSync(GRANTS())) return false; const g = readJson(GRANTS(), []);
  const mine = (x) => x.repo === norm(ctx.R) && x.rule === id && now >= Date.parse(x.at) && now - Date.parse(x.at) < GRANT_MS;
  if (!g.some(mine)) return false; const head = gitOut(ctx.R, 'rev-parse', 'HEAD'), i = g.findIndex((x) => mine(x) && x.head === head);
  if (i < 0) return false; g.splice(i, 1); writeJson(GRANTS(), g); return true;
}
// ---------- self-guard (v0.15.0) ----------
// an agent may not write gate's state or the owner's grants, take gate's hooks out of an agent's settings, or uninstall gate
const GUARDED = /\/\.claude\/(?:gate|fw)\/(?!packs\/)|\/findings\.jsonl$/i;
const HOOK_FILE = /\/(?:\.claude\/settings(?:\.local)?\.json|\.gemini\/settings\.json|\.gemini\/config\/hooks\.json|\.codex\/hooks\.json)$/i;
const hookCount = (s) => (String(s || '').match(/(?:fw|gate)\.mjs\\?"? hook /g) || []).length;
function removesHooks(which, abs, ti) {
  const before = existsSync(abs) ? readFileSync(abs, 'utf8') : ''; if (!hookCount(before)) return false;
  if (which === 'pre-bash') return true; // a shell write cannot be read line by line
  if (ti.content !== undefined) return hookCount(ti.content) < hookCount(before);
  return (ti.edits || [{ old_string: ti.old_string, new_string: ti.new_string }]).some((e) => hookCount(e.new_string) < hookCount(e.old_string));
}
export function selfGuard(which, input) {
  const ti = input.tool_input || {}, base = input.cwd || process.cwd(), cmd = String(ti.command || '');
  if (which === 'pre-bash') {
    if (/\bgate(?:\.mjs"?)?\s+(?:uninstall\b|githooks\s+--remove\b)/.test(cmd)) return 'Self-guard: an agent may not uninstall gate or remove its git hooks; the owner does that in their own terminal.';
    if (/\b(?:rm|del|rmdir|Remove-Item|mv|move|Move-Item|unlink)\b[^|;&\n]*(?:\.claude[\\/](?:gate|fw)\b|grants\.json|\.(?:claude|gemini|codex)[\\/](?:config[\\/])?(?:settings(?:\.local)?|hooks)\.json)/i.test(cmd)) return 'Self-guard: an agent may not delete or move gate\'s files or an agent\'s hook settings.';
  }
  const files = which === 'pre-edit' ? [ti.file_path || ti.notebook_path].filter(Boolean) : shellWrites(cmd);
  for (const f of files) { const abs = norm(resolve(base, f));
    const hg = norm(HOME_GATE).toLowerCase() + '/', inHome = abs.toLowerCase().startsWith(hg) && !abs.toLowerCase().startsWith(hg + 'packs/');
    if (GUARDED.test(abs) || inHome) return `Self-guard: ${abs} is gate's own state or the owner's grants; an agent may not write it (gate's commands change it).`;
    if (HOOK_FILE.test(abs) && removesHooks(which, abs, ti)) return `Self-guard: this takes gate's hooks out of ${abs}; an agent may not switch gate off. Change the rest of the file, or ask the owner.`; }
  return null;
}
// the agents gate was installed for, and the settings file each was written to; a push checks they are still hooked
export const HOOKED = () => join(HOME_GATE, 'hooked.json');
function noteHooked(agent, path) { try { const h = readJson(HOOKED(), {}); h[agent] = norm(path); mkdirSync(HOME_GATE, { recursive: true }); writeJson(HOOKED(), h); } catch { /* read-only home */ } }
export const missingHooks = () => Object.entries(readJson(HOOKED(), {})).filter(([a, p]) => A.AGENTS.includes(a) && !A.hooked(a, readJson(p, null))).map(([a, p]) => `${A.NAMES[a]} (${p})`);
const INIT = 'node "' + norm(join(HOME_GATE, 'gate.mjs')) + '" init';
const GATE = 'node "' + norm(join(HOME_GATE, 'gate.mjs')) + '"';

// ---------- token rules (v0.11.0; the checks live in tokens.mjs) ----------
export const TOKEN_RULES = [
  ['tokens.shell.heavy', 'test, build, install, git log/diff/show, logcat, gh api and curl output is squeezed (errors kept, full copy saved)'],
  ['tokens.read.size', 'a file read over 20k tokens gets an outline (code) or a slice (logs, data); cat of it becomes head or tail'],
  ['tokens.image.size', 'an image over 1600 px wide is refused with its size'],
  ['tokens.browser.read', 'browser page text and page trees are capped at 4000 characters'],
  ['tokens.browser.shot', 'browser screenshots are taken at scale 0.5 or less'],
  ['tokens.browser.cap', 'interactive browser calls are capped per session so multi-step flows are scripted'],
  ['tokens.doc.sections', 'markdown docs over 120 lines are read by section (gate docsec) instead of whole'],
  ['tokens.binary.read', 'binary documents and large HTML files are compressed or extracted instead of dumped raw'],
  ['tokens.phone.shot', 'phone screenshots and screen recordings need SCREENSHOT_OK'],
  ['tokens.session.reuse', 'check linked sessions (list_sessions) before starting a new session'],
  ['tokens.graphify', 'when graphify-out/graph.json exists, query graphify before recursive grep or whole source reads'],
  ['tokens.web', 'WebFetch and WebSearch point to curl | gate squeeze (off by default)'],
  ['tokens.agents', 'subagents are refused: do the work in this session (off by default)'],
];
// rules whose fix changes the call; the others can only warn or refuse
export const REWRITABLE = new Set(['tokens.shell.heavy', 'tokens.read.size', 'tokens.browser.read', 'tokens.browser.shot']);
export const TOKEN_DEFAULTS = { 'tokens.shell.heavy': 'rewrite', 'tokens.read.size': 'rewrite', 'tokens.image.size': 'block',
  'tokens.browser.read': 'rewrite', 'tokens.browser.shot': 'rewrite', 'tokens.browser.cap': 'block',
  'tokens.doc.sections': 'block', 'tokens.binary.read': 'block', 'tokens.phone.shot': 'block',
  'tokens.session.reuse': 'block', 'tokens.graphify': 'block', 'tokens.web': 'off', 'tokens.agents': 'off' };
export const TOKEN_PARAMS = { 'tokens.shell.heavy': { budget: 2000 }, 'tokens.read.size': { fileTokensOver: 20000, sliceLines: 400 },
  'tokens.image.size': { maxWidth: 1600 }, 'tokens.browser.read': { maxChars: 4000 }, 'tokens.browser.shot': { maxScale: 0.5 },
  'tokens.browser.cap': { maxCalls: 30 }, 'tokens.doc.sections': { maxLines: 120 }, 'tokens.binary.read': { maxHtmlLines: 200 },
  'tokens.graphify': { recencyMinutes: 30 } };
export function paramsProblem(id, params) {
  if (params === undefined) return null;
  if (!params || typeof params !== 'object' || Array.isArray(params)) return 'params is an object';
  const known = TOKEN_PARAMS[id] || {};
  for (const [k, v] of Object.entries(params)) {
    if (!(k in known)) return `unknown param ${k}${Object.keys(known).length ? ` (${Object.keys(known).join(', ')})` : ' (this rule has none)'}`;
    if (typeof v !== 'number' || !(v > 0)) return `param ${k} is a number above 0`;
  }
  return null;
}
// ---------- rules (v0.10.0) ----------
// Every gate has a rule id and an action. block is the gate as it always was; warn lets the call through and hands the
// agent the gate's message as a note; observe lets it through and logs one line; off skips it. A profile sets every
// action at once and a rule named in config wins over the profile. Only the actions are configurable: the checks are code.
export const ACTIONS = ['off', 'observe', 'warn', 'rewrite', 'block']; // rewrite: the token rules that can fix a call (tokens.mjs)
export const RULES = [
  ['budget', 'edit, shell and tool calls stop at the task token budget (gate budget why= lifts it, GATE_OK does not)'],
  ['spend', 'day, week, session, project, agent and model budgets warn at their marks and stop calls at the stop mark'],
  ['context', 'a long context is flagged once per 25k (warn by default)'],
  ['edit.task', 'app code needs an open task'], ['edit.stale', 'a task open 7 days or idle 48 hours is renewed or closed'],
  ['edit.spec', 'the open task\'s functions are specced before code'], ['edit.study', 'a task is studied before its first code edit'],
  ['study.reuse', 'a study says what the task reuses'], ['edit.design', 'screens come after design'], ['commit.secrets', 'no secrets in a commit (SECURITY_OK only)'],
  ['commit.handoff', 'a commit updates the handoff file'],
  ['commit.services', 'a commit changing manifests or service configs updates the services doc'],
  ['commit.author', 'commits stay under the configured owner with no Co-Authored-By trailers'],
  ['stop.handoff', 'ending a turn after code edits updates the handoff file'],
  ['stop.services', 'ending a turn after manifest changes updates the services doc'],
  ['edit.names', 'every new name says what it holds, and one like an existing name is questioned (gate name)'],
  ['commit.names', 'the same check on every name a commit brings in, however it was written'],
  ['edit.folders', 'every new folder is justified against existing folders or the stack layout (gate folder approve)'],
  ['commit.folders', 'the same folder check on every new directory a commit brings in'],
  ['edit.files', 'no second source file is created for a responsibility an existing file already handles'],
  ['commit.files', 'the same duplicate-responsibility file check on every new file a commit brings in'],
  ['edit.deps', 'a new dependency is justified against stdlib and existing code (gate dep approve)'],
  ['commit.deps', 'the same dependency check on every new dependency a commit brings in'],
  ['edit.styles', 'style code has clear names, and styles nothing that is styled already'],
  ['commit.styles', 'the same check on every style a commit brings in'],
  ['edit.comments', 'new files, types and longer functions carry one short comment'],
  ['commit.comments', 'the same check on all code a commit brings in'],
  ['commit.simple', 'new code repeats no function that exists and keeps lines readable'],
  ['commit.extra', 'new code is used, and nothing is left commented out'],
  ['commit.timeout', 'a new call to an outside service sets a time limit'],
  ['commit.documented', 'a document names everything the setting "documented" asks of it'],
  ['commit.study', 'a commit changes only the files its task studied'],
  ['start.criteria', 'every function of a task has criteria before work starts'],
  ['start.questions', 'a task starts with its questions answered'], ['start.size', 'a task has at most three functions'],
  ['spec.screen', 'what people use is proven on a screen'], ['spec.expected', 'a money figure is checked against a worked example'],
  ['spec.repeat', 'a money function sent twice gives one result'], ['spec.outage', 'an outside service that never answers is tested'],
  ['close.design', 'a task closes with its design check recorded'], ['test.first', 'a test is seen failing before its code counts as built'],
  ['ship.registry', 'the registry checks out'], ['ship.proof', 'statuses are backed by proof'],
  ['push.review', 'a push needs a review of HEAD'], ['push.findings', 'every open finding has an open task to fix it'], ['ship.findings', 'a deploy has no open high finding and none without a task'], ['push.hooks', 'a push needs gate\'s hooks still in every agent it was installed for'], ['push.protect', 'team mode: no push to a protected branch'], ['push.open-task', 'a push closes the open task first'],
  ['ship.standards', 'project standards pass before a push or deploy'], ['ship.scan', 'the packs\' security scanners pass'],
  ['deploy.uncommitted', 'a deploy ships committed code only'], ['deploy.preflight', 'the adapter\'s preflight checks pass before a deploy'],
  ['deploy.audit', 'the five security checks are current before a deploy (SECURITY_OK only)'],
  ['deploy.rollback', 'a way back to the last good version was tried'], ['deploy.checks', 'production has a health check and one key page check'],
  ['deploy.speed', 'the slowest 5% of requests stay inside the limit'],
  ['stop.watch', 'after a deploy, check production'], ['stop.budget80', 'a task at 80% of its budget is told once'], ['stop.task-over', 'a task over budget logs why'],
  ['build.paid', 'a paid build (EAS, Actions, Cloud Build, Codemagic) names what was checked locally: GATE_OK="build: ..."'],
  ['docs.services', 'a command using an external service the services doc does not list gets a note'],
  ['stop.group-over', 'a group over budget logs why'], ['stop.retro', 'a shipped feature gets a retro'], ['stop.close', 'a finished task is closed'],
  ...TOKEN_RULES,
].map(([id, title]) => ({ id, title }));
export const RULE_IDS = RULES.map((r) => r.id);
const PRINCIPLES = { // v0.19.0: new rules warn until a project blocks them
  'commit.simple': 'warn', 'start.questions': 'warn', 'start.size': 'warn', 'spec.screen': 'warn', 'spec.expected': 'warn',
  'close.design': 'warn',
  'spec.repeat': 'warn', 'spec.outage': 'warn', 'commit.timeout': 'warn', 'deploy.rollback': 'warn', 'deploy.checks': 'warn', 'deploy.speed': 'warn', // v0.21.0
  'commit.extra': 'warn', 'study.reuse': 'warn', // v0.22.0
  'start.criteria': 'warn', // v0.26.0
};
export const RULE_DEFAULT = { context: 'warn', 'docs.services': 'warn', ...PRINCIPLES, ...TOKEN_DEFAULTS }; // a rule whose own default is not block
const NO_EXCUSE = new Set(['budget', 'commit.secrets', 'deploy.audit']); // GATE_OK never lifts these (their own excuse is above)
export const PROFILES = {
  solo: { about: 'every gate blocks (the default)', rules: {} },
  team: { about: 'solo plus team mode: protected branches, claims, shared spend', rules: {}, team: true },
  strict: { about: 'solo, and GATE_OK must name the rule it lifts', rules: {}, namedExcuse: true },
  light: { about: 'proof, secrets and security block; workflow gates only warn',
    rules: { 'edit.names': 'warn', 'commit.names': 'warn', 'edit.folders': 'warn', 'commit.folders': 'warn', 'edit.files': 'warn', 'commit.files': 'warn', 'edit.deps': 'warn', 'commit.deps': 'warn', 'edit.styles': 'warn', 'commit.styles': 'warn',
      'edit.comments': 'warn', 'commit.comments': 'warn',
      'edit.task': 'warn', 'edit.stale': 'warn', 'edit.spec': 'warn', 'edit.study': 'warn', 'edit.design': 'warn',
      'commit.handoff': 'warn', 'commit.services': 'warn', 'commit.author': 'warn', 'docs.services': 'warn', 'test.first': 'warn', 'commit.documented': 'warn', 'commit.study': 'warn',
      'push.review': 'warn', 'ship.standards': 'warn', 'stop.*': 'warn', spend: 'warn' } },
  ci: { about: 'no edit or stop gates (no agent at the keyboard); commit, push and deploy gates block', rules: { 'edit.*': 'off', 'stop.*': 'off', budget: 'off', spend: 'off', 'tokens.*': 'off' } },
  observe: { about: 'nothing blocks except secrets; every gate logs what it would have done', rules: { '*': 'observe', 'commit.secrets': 'block' } },
};
export const profileOf = (ctx) => (PROFILES[ctx.adapter.profile] ? ctx.adapter.profile : 'solo');
export function ruleAction(ctx, id) {
  const pick = (m) => { if (!m) return null; const v = m[id] ?? m[id.split('.')[0] + '.*'] ?? m['*']; const a = typeof v === 'object' && v ? v.action : v; return ACTIONS.includes(a) ? a : null; };
  return pick(ctx.adapter.rules) || pick(PROFILES[profileOf(ctx)].rules) || RULE_DEFAULT[id] || 'block';
}
export const rulesLogPath = (ctx) => join(dirname(ctx.statePath), 'rules.jsonl');
// the one door every gate's refusal goes through: returns the refusal only when the rule blocks and is not excused
// v0.16.0: every refusal names the rule, what it is for, and the one way it may be lifted
export const SELF_GUARD_LINE = 'Refused by self-guard: agents may not switch gate off or write its state. Not a rule: GATE_OK cannot lift it; the owner acts in their own terminal.';
export const ruleTitle = (ctx, id) => RULES.find((r) => r.id === id)?.title || customRules(ctx).find((r) => r.id === id)?.message || '';
export function liftLine(ctx, id) {
  if (id === 'budget') return 'lift: gate budget <task> <tokens> why="<true reason>" (GATE_OK cannot)';
  if (NO_EXCUSE.has(id)) return 'lift: fix it, or SECURITY_OK="<why>" for a real false positive (GATE_OK cannot)';
  if (excuseMode(ctx) === 'owner') return `lift: only the owner, by typing gate allow ${id} in their own terminal`;
  return `lift: read it (gate rules ${id}), then GATE_OK="${id}: <cause> proof: <check>; <check>" with checks the gate verifies (gate rules proof lists them)`;
}
export const refusedBy = (ctx, id) => `Refused by rule ${id}: ${ruleTitle(ctx, id)}.\n  ${liftLine(ctx, id)}`;
export function rule(ctx, id, msg) {
  if (!msg) return null;
  const act = ruleAction(ctx, id);
  if (act === 'block' && !(ctx.excused && ctx.excused.has(id))) {
    // v0.15.0: an owner grant (gate allow) lifts this one check and is used up; its log line is the owner's, not an agent's
    if (!useGrant(ctx, id)) return `${msg}\n${refusedBy(ctx, id)}`; const b = ctx.byAgent; ctx.byAgent = false; excuse(ctx, 'grant', `owner grant (gate allow ${id})`, '', [id]); ctx.byAgent = b; return null;
  }
  if (act === 'off') return null;
  try { mkdirSync(dirname(rulesLogPath(ctx)), { recursive: true });
    appendFileSync(rulesLogPath(ctx), JSON.stringify({ at: new Date().toISOString().slice(0, 16), rule: id, action: act === 'block' ? 'excused' : act, msg: String(msg).slice(0, 200) }) + '\n'); } catch { /* a log must never break a gate */ }
  if (act === 'warn') (ctx.notes = ctx.notes || []).push(`[${id}, warn] ${msg}`);
  return null;
}
// GATE_OK="<rule>: why" names the rule it lifts; returns { id } for a known rule, { bad } for an unknown one, null for a whole-command excuse
export const EXCUSE_ALIAS = { build: 'build.paid', services: 'docs.services' };
export function namedExcuse(text, ids = RULE_IDS) {
  const m = /^["']?([\w-]+(?:\.[\w-]+)?):\s*/.exec(text || ''); if (!m) return null;
  m[1] = EXCUSE_ALIAS[m[1]] || m[1]; // v0.13.0: the short excuse words
  return ids.includes(m[1]) ? (NO_EXCUSE.has(m[1]) ? { bad: m[1] + ' cannot be lifted by GATE_OK' } : { id: m[1] }) : { bad: `unknown rule ${m[1]} (gate rules lists them)` };
}

// ---------- repo rules (v0.10.0) ----------
// A repo declares its own rules in the same "rules" key, as objects:
//   "no-force-push": { "on": "Bash", "when": { "command": "push .*--force" }, "action": "block", "message": "...",
//                      "fixtures": { "block": ["git push --force"], "pass": ["git push"] } }
// "when" holds regular expressions (command for Bash; path and pathNot for edits). Nothing from the repo runs: a rule only
// matches text. A broken rule is reported by gate check and never applied.
export const RULE_TOOLS = ['Bash', 'Edit', '*'];
const isBuiltinKey = (id) => RULE_IDS.includes(id) || id === '*' || /^[\w-]+\.\*$/.test(id);
const reOk = (x) => { try { new RegExp(x); return true; } catch { return false; } };
export function ruleProblem(id, v) {
  if (!/^[a-z0-9][\w.-]*$/i.test(id)) return 'a rule name is letters, digits, dot, dash or underscore';
  if (!v || typeof v !== 'object' || Array.isArray(v)) return `unknown rule (gate rules lists the built-in ones); a repo rule is an object with when and message`;
  if (v.on !== undefined && !RULE_TOOLS.includes(v.on)) return `on must be one of ${RULE_TOOLS.join(', ')}`;
  const w = v.when; if (!w || typeof w !== 'object' || (!w.command && !w.path)) return 'needs when.command (shell) or when.path (edits)';
  for (const k of ['command', 'commandNot', 'path', 'pathNot']) if (w[k] !== undefined && (typeof w[k] !== 'string' || !reOk(w[k]))) return `when.${k} is not a valid regular expression`;
  if (w.exists !== undefined && (typeof w.exists !== 'string' || !w.exists || w.exists.startsWith('/') || w.exists.includes('..'))) return 'when.exists is a file path inside the repo';
  // a repo rule has no fix to apply, so rewrite is not one of its actions
  if (v.action !== undefined && (!ACTIONS.includes(v.action) || v.action === 'rewrite')) return `action must be one of ${ACTIONS.filter((x) => x !== 'rewrite').join(', ')}`;
  if (typeof v.message !== 'string' || v.message.trim().length < 8) return 'needs a message of 8+ characters (what to do instead)';
  const f = v.fixtures; if (f !== undefined && (typeof f !== 'object' || ['block', 'pass'].some((k) => f[k] !== undefined && !(Array.isArray(f[k]) && f[k].every((x) => typeof x === 'string'))))) return 'fixtures is { "block": [text], "pass": [text] }';
  return null;
}
export const customRules = (ctx) => Object.entries(ctx.adapter.rules || {}).filter(([id]) => !isBuiltinKey(id)).map(([id, v]) => ({ ...(v && typeof v === 'object' ? v : {}), id, bad: ruleProblem(id, v) }));
export const allRuleIds = (ctx) => [...RULE_IDS, ...customRules(ctx).filter((r) => !r.bad).map((r) => r.id)];
export function rulesProblems(ctx) {
  const p = [];
  if (ctx.adapter.profile !== undefined && !PROFILES[ctx.adapter.profile]) p.push(`config: unknown profile ${ctx.adapter.profile} (${Object.keys(PROFILES).join(', ')})`);
  for (const [id, v] of Object.entries(ctx.adapter.rules || {})) {
    if (isBuiltinKey(id)) {
      const a = v && typeof v === 'object' ? v.action : v;
      if (!ACTIONS.includes(a)) p.push(`config: rule ${id} has unknown action ${JSON.stringify(a)} (${ACTIONS.join(', ')})`);
      else if (a === 'rewrite' && !(REWRITABLE.has(id) || id === 'tokens.*')) p.push(`config: rule ${id} cannot rewrite (only ${[...REWRITABLE].join(', ')} have a fix); use warn or block`);
      const pp = v && typeof v === 'object' ? paramsProblem(id, v.params) : null; if (pp) p.push(`config: rule ${id}: ${pp}`);
      continue;
    }
    const b = ruleProblem(id, v); if (b) p.push(`config: repo rule ${id}: ${b}; it is not applied`);
  }
  return p;
}
export function ruleHits(r, tool, text, R = null) {
  const on = r.on || '*'; if (on !== '*' && on !== tool) return false; const w = r.when || {};
  if (R && w.exists && !existsSync(join(R, w.exists))) return false;
  if (tool === 'Bash') return !!w.command && new RegExp(w.command).test(text) && !(w.commandNot && new RegExp(w.commandNot).test(text));
  return !!w.path && new RegExp(w.path).test(text) && !(w.pathNot && new RegExp(w.pathNot).test(text));
}
// the first repo rule a call meets, through the same door as every gate
export function repoRules(ctx, tool, text) {
  for (const r of customRules(ctx)) if (!r.bad && ruleHits(r, tool, text, ctx.R)) { const m = rule(ctx, r.id, `Repo rule ${r.id}: ${r.message}`); if (m) return m; }
  return null;
}
// gate rules test: each rule's block fixtures must match and its pass fixtures must not
export function rulesTest(ctx) {
  const fails = [], none = [], ran = [];
  for (const r of customRules(ctx)) {
    if (r.bad) { fails.push(`${r.id}: broken, not tested: ${r.bad}`); continue; }
    const f = r.fixtures || {}; if (!(f.block || []).length && !(f.pass || []).length) { none.push(r.id); continue; }
    const tool = r.when.command ? 'Bash' : 'Edit'; ran.push(r.id);
    for (const t of f.block || []) if (!ruleHits(r, tool, t)) fails.push(`${r.id}: should match but does not: ${t}`);
    for (const t of f.pass || []) if (ruleHits(r, tool, t)) fails.push(`${r.id}: should pass but matches: ${t}`);
  }
  return { ran, none, fails };
}

// ---------- schema (v0.10.0) ----------
// schema/gate.schema.json is built from the code; gate schema writes it and a test fails when it is stale
export function buildSchema() {
  const act = { enum: ACTIONS }; const addons = addonList(); const builtin = {};
  for (const r of RULES) builtin[r.id] = { description: r.title, oneOf: [act, { type: 'object', properties: { action: act }, required: ['action'] }] };
  for (const id of Object.values(addons).flatMap((a) => Object.keys(a.rules || {}))) builtin[id] = { oneOf: [act, { type: 'object' }] };
  const repo = { type: 'object', required: ['when', 'message'], properties: { on: { enum: RULE_TOOLS },
    when: { type: 'object', properties: { command: { type: 'string' }, commandNot: { type: 'string', description: 'v0.12.0: a command that also matches this is let through' }, path: { type: 'string' }, pathNot: { type: 'string' }, exists: { type: 'string', description: 'the rule applies only in repos that have this file' } } },
    action: act, message: { type: 'string', minLength: 8 },
    fixtures: { type: 'object', properties: { block: { type: 'array', items: { type: 'string' } }, pass: { type: 'array', items: { type: 'string' } } } } } };
  return { $schema: 'https://json-schema.org/draft/2020-12/schema', $id: SCHEMA_URL,
    title: 'mettlegate settings (.claude/gate.json, gate.local.json, user and managed config.json)', type: 'object',
    properties: { $schema: { type: 'string' },
      profile: { enum: Object.keys(PROFILES), description: Object.entries(PROFILES).map(([k, v]) => k + ': ' + v.about).join('; ') },
      rules: { type: 'object', description: 'built-in rule actions, prefix.* or *, and repo rules (objects with when and message)',
        properties: builtin, patternProperties: { '^(\\*|[\\w-]+\\.\\*)$': { oneOf: [act, { type: 'object', properties: { action: act } }] } }, additionalProperties: repo },
      addons: { type: 'array', uniqueItems: true, items: { enum: Object.keys(addons) }, description: Object.entries(addons).map(([k, v]) => k + ': ' + v.about).join('; ') } },
    propertyNames: { enum: [...CONFIG_KEYS, '$schema'] } };
}

// ---------- study shapes (v0.10.0) ----------
// the definition line of each name the notes mention, so a task reads a data shape instead of guessing it
export function studyShapes(R, files, notes) {
  const names = [...new Set(String(notes).match(/\b[A-Za-z_]\w{2,}\b/g) || [])]; const out = [];
  for (const f of files.filter((x) => !/[*?{]/.test(x) && existsSync(join(R, x)))) {
    const lines = readFileSync(join(R, f), 'utf8').split('\n');
    for (const n of names) { const re = new RegExp(`^\\s*(?:export\\s+)?(?:const|let|var|function\\*?|async function|class)\\s+${n}\\b`);
      const i = lines.findIndex((l) => re.test(l)); if (i >= 0 && out.length < 12) out.push(`${f}:${i + 1} ${lines[i].trim().slice(0, 160)}`); }
  }
  return out;
}

// ---------- open flaws (v0.10.0) ----------
// an entry ("- " line) of the flaw log is open when a marker (the word Open, capitalised, or "(open") comes after its last "fixed"
export function openFlaws(ctx) {
  const p = join(ctx.R, LO(ctx).docs, 'IMPROVEMENTS.md'); if (!existsSync(p)) return [];
  return readFileSync(p, 'utf8').split('\n').filter((l) => l.startsWith('- ')).filter((l) => {
    const o = [...l.matchAll(/\(open\b|\bOpen\b/g)].pop(); if (!o) return false; const f = [...l.matchAll(/\bfixed\b/gi)].pop(); return !f || o.index > f.index; });
}

// ---------- add-ons (v0.10.0) ----------
// contrib/<name>.json ships with the package, off by default: { about, requires: { bin, install }, rules: { <id>: repo rule } }.
// "addons": ["gistline"] in any layer turns one on; its rules sit under any layer's own setting for the same id.
export const contribDir = () => join(FW, 'contrib');
export function addonList() {
  const d = contribDir(); if (!existsSync(d)) return {};
  const out = {}; for (const f of readdirSync(d).filter((x) => x.endsWith('.json')).sort()) {
    try { out[f.slice(0, -5)] = JSON.parse(jsonText(join(d, f))); } catch { out[f.slice(0, -5)] = { about: 'not valid JSON', rules: {}, broken: true }; } }
  return out;
}
export function applyAddons(adapter, sources) {
  const on = adapter.addons || []; if (!on.length) return;
  const all = addonList(); adapter.rules = { ...(adapter.rules || {}) };
  for (const name of on) for (const [id, def] of Object.entries(all[name]?.rules || {})) {
    const cur = adapter.rules[id];
    adapter.rules[id] = cur === undefined ? def : typeof cur === 'string' ? { ...def, action: cur } : { ...def, ...cur };
    if (cur === undefined) sources['rules.' + id] = 'addon ' + name;
  }
}
export function onPath(bin) {
  const exts = process.platform === 'win32' ? ['', '.cmd', '.exe', '.bat', '.ps1'] : [''];
  return String(process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean).some((d) => exts.some((e) => existsSync(join(d, bin + e))));
}
export function addonProblems(ctx) {
  const all = addonList(); const p = [];
  for (const name of ctx.adapter.addons || []) {
    const a = all[name]; if (!a) { p.push(`addon ${name} is on but unknown (gate addon lists them: ${Object.keys(all).join(', ')})`); continue; }
    if (a.broken) { p.push(`addon ${name}: contrib/${name}.json is not valid JSON`); continue; }
    if (a.requires?.bin && !onPath(a.requires.bin)) p.push(`addon ${name} is on but ${a.requires.bin} is not installed: ${a.requires.install || 'install ' + a.requires.bin}`);
  }
  return p;
}

// ---------- settings commands (v0.10.0) ----------
// the keys the code reads; gate config set refuses anything else, so a typo is caught where it is made
export const CONFIG_KEYS = ['profile', 'rules', 'addons', 'version', 'packs', 'bases', 'override', 'registry', 'evidence', 'excuses',
  'excuseMode', 'deployMatch', 'scanOnCommit', 'screenCode', 'screenTests',
  'study', 'review', 'staleTask', 'actors', 'audit', 'defaultBranch', 'designDoc', 'documented',
  'glossary', 'handoff', 'handoffDays', 'services', 'author', 'layout', 'ponytail', 'hub', 'preflight', 'protect', 'standards', 'team', 'traps', 'watch', 'rollback', 'speed',
  'budgets', 'prices', 'stack', 'outMaxMB'];
export const SCHEMA_URL = 'https://unpkg.com/mettlegate/schema/gate.schema.json';
// a command writes one layer's own file, read fresh, so values from other layers never leak into it
const ARRAY_CONFIG_KEYS = new Set(['packs', 'addons', 'screenCode', 'screenTests', 'documented', 'preflight', 'standards', 'traps', 'watch']);
const OBJECT_CONFIG_KEYS = new Set(['bases', 'override', 'rules', 'actors', 'audit', 'hub', 'layout', 'budgets', 'prices', 'rollback', 'speed', 'staleTask']);
// Validates a config set value before writing so malformed shell-stripped strings cannot corrupt gate.json.
function configValueProblem(settingKey, settingValue) {
  if (settingKey === 'profile' && !PROFILES[settingValue]) return `unknown profile ${settingValue}: one of ${Object.keys(PROFILES).join(', ')}`;
  if (settingKey === 'ponytail' && !Ponytail.PONYTAIL_LEVELS.includes(settingValue)) return `unknown ponytail level ${settingValue}: one of ${Ponytail.PONYTAIL_LEVELS.join(', ')}`;
  if (ARRAY_CONFIG_KEYS.has(settingKey)) {
    if (!Array.isArray(settingValue)) return `${settingKey} must be a JSON array (got ${typeof settingValue}: ${JSON.stringify(settingValue)}). In PowerShell, escape inner quotes: gate config set ${settingKey} '[\\"node-test\\"]'`;
    if (settingKey === 'packs') {
      const installedPacks = allPacks();
      const invalidPack = settingValue.find((entry) => typeof entry !== 'string' || !installedPacks[entry]);
      if (invalidPack !== undefined) return `pack ${JSON.stringify(invalidPack)} is not installed (available: ${Object.keys(installedPacks).join(', ')})`;
    }
  }
  if (OBJECT_CONFIG_KEYS.has(settingKey) && (!settingValue || typeof settingValue !== 'object' || Array.isArray(settingValue))) {
    return `${settingKey} must be a JSON object (got ${Array.isArray(settingValue) ? 'array' : typeof settingValue})`;
  }
  return null;
}

export function writeLayer(R, layer, change) {
  const p = layerPaths(R)[layer]; const cur = existsSync(p) ? JSON.parse(jsonText(p)) : {};
  change(cur); mkdirSync(dirname(p), { recursive: true }); writeJson(p, cur);
  if (layer === 'local') { const gi = join(R, '.gitignore'); const name = '.claude/' + basename(p); const g = existsSync(gi) ? readFileSync(gi, 'utf8') : '';
    if (!g.split(/\r?\n/).includes(name)) appendFileSync(gi, (g.endsWith('\n') || !g ? '' : '\n') + name + '\n'); }
  return p;
}
const layerFlag = (args) => (args.includes('--local') ? 'local' : args.includes('--user') ? 'user' : 'repo');
export function ruleSource(ctx, id) {
  if (ctx.sources?.['rules.' + id]) return ctx.sources['rules.' + id];
  const pr = PROFILES[profileOf(ctx)].rules; if (pr[id] ?? pr[id.split('.')[0] + '.*'] ?? pr['*']) return 'profile ' + profileOf(ctx);
  return 'default';
}
// The whole road from an empty repo to a finished task, for an agent that has never seen gate. Shown by gate guide,
// after init, and pointed to by the session banner and the no-task refusal.
export function guide() {
  return [
    'How to work under gate (run each command from the project root; "gate" means ' + GATE + '):',
    ' 1. gate init                         done for you on a known stack; writes .claude/gate.json, docs/gate/registry.json, docs/ACTORS.md',
    ' 2. docs/ACTORS.md                    fill the table: who uses the product (one row each)',
    ' 3. gate map <fn> feature=<f> title="..."   one entry per function you will build or change',
    ' 4. gate spec <fn> actor=<a> workspace=<w> perm=<p> scope=<s> data=<d,d> packs=<p> spec="what it does"',
    '    gate criterion <fn> kind=happy text="Given .. When .. Then .." test=<pack>:<file>::<test name>   (one per behaviour)',
    '      non-public perm needs a deny criterion; personal, money or secret data needs an audit one (README: "Describe the work")',
    ' 5. gate task <task> group=<group> fn=<fn,fn> title="..."   groups the functions into a task',
    ' 6. gate plan <group> budget=<tokens> model=<m> effort=<e> tools=<t,t>   then gate budget <task> <tokens>',
    ' 7. gate start <task>                 opens it; gate start adhoc "<reason>" for small work outside the registry (logged)',
    ' 8. gate study <task> files="a,b" notes="what calls them and what could break" reuse="what it uses that exists (gate find <words>)"   before the first edit',
    ' 9. gate scaffold <fn>                writes failing test stubs; make them pass, then gate set <fn> built code=<files>',
    '10. gate prove --pack <pack> --run    runs the tests; statuses move only on real output',
    '11. docs/gate/summaries/<task>.md     "1. What: .. Why: .. Where: .. How: .."  then gate done <task>',
    'Names: every new name is checked as you write it. Say what it holds in whole words; when one looks like a name that exists, '
      + 'use that one or answer with gate name <new> unlike=<old> why="<what differs>".',
    'Stuck: gate check lists what is missing; gate next names the next task; GATE_OK="<reason>" skips one gate once (logged).',
  ].join('\n');
}
// a project with a stack this framework knows but no adapter is refused until it runs gate init
function unadopted(dir) {
  const g = gitRoot(dir); if (!g) return null;
  const cache = join(HOME_GATE, '.detect-cache.json'); const c = readJson(cache, {});
  // v0.8.2: the cache also keys on the installed pack names, so a new pack is seen at once rather than a day later
  const sig = Object.keys(allPacks()).sort().join(',');
  let d = c[g]; if (!d || d.sig !== sig || Date.now() - d.at > 86400000) { try { d = { at: Date.now(), sig, packs: detect(g) }; c[g] = d; writeJson(cache, c); } catch { return null; } }
  return Object.keys(d.packs).length ? { root: g, packs: d.packs } : null;
}

// v0.8.0: a task left open owns the budget and the edits, so the ledger lies; past openDays since start or renewal, or idleHours
// since its last ledger row, app-code edits wait for "gate renew why=..." or "gate done". Adapter: "staleTask": { openDays, idleHours }
const iso = (t) => Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(t) ? t : t + 'Z');
export function staleTask(ctx, now = Date.now()) {
  const a = ctx.state.active; if (!a || !a.at) return null;
  const c = { openDays: 7, idleHours: 48, ...(ctx.adapter.staleTask || {}) }; if (c.openDays === 0) return null;
  const from = iso(a.renewed || a.at); if (!Number.isFinite(from)) return null;
  const last = ledger(ctx).filter((r) => r.task === a.id && r.at).reduce((m, r) => Math.max(m, iso(r.at)), from);
  const open = (now - from) / 86400000, idle = (now - last) / 3600000;
  const why = open > c.openDays ? `open ${Math.floor(open)} days` : idle > c.idleHours ? `idle ${Math.floor(idle)} hours` : null;
  return why ? `Build framework: task ${a.id} has been ${why}, so its budget and ledger may be catching unrelated work. Still the same work: gate renew why="<what is left>". Finished: gate done. Other work: gate done, then gate start.` : null;
}
// What stops an edit whatever the file is: the task's budget, a full context, the spend limit and the project's own rules.
const limitGate = (context, input, rel) => rule(context, 'budget', budgetGate(context, input, rel))
  || rule(context, 'context', contextGate(context, input)) || rule(context, 'spend', spendGate(context, input)) || repoRules(context, 'Edit', rel);
export function preEdit(ctx, input) {
  const file = input.tool_input?.file_path || input.tool_input?.notebook_path; if (!file) return null;
  const rel = norm(relative(ctx.R, resolve(input.cwd || ctx.R, file))); if (rel.startsWith('..')) return null;
  const limit = limitGate(ctx, input, rel); if (limit) return limit;
  const folderRefusal = rule(ctx, 'edit.folders', Folders.folderProblem(ctx.R, rel, ctx.adapter, ctx.packs)); if (folderRefusal) return folderRefusal;
  const fileRefusal = rule(ctx, 'edit.files', Folders.duplicateFileProblem(ctx.R, rel, nameAnswers(ctx))); if (fileRefusal) return fileRefusal;
  if (/(^|\/)(package\.json|requirements[^/]*\.txt)$/i.test(rel)) {
    const absPath = join(ctx.R, rel);
    const beforeManifest = existsSync(absPath) ? readFileSync(absPath, 'utf8') : '';
    const afterManifest = input.tool_input?.content !== undefined ? String(input.tool_input.content)
      : input.tool_input?.old_string !== undefined ? beforeManifest.replace(String(input.tool_input.old_string), String(input.tool_input.new_string ?? '')) : '';
    const activeTask = ctx.state.active?.id && ctx.state.active.id !== 'adhoc' ? groupOf(ctx.reg, ctx.state.active.id)?.t : null;
    const studyNote = activeTask?.study ? `${activeTask.study.notes || ''} ${activeTask.study.reuse || ''}` : '';
    const depRefusal = rule(ctx, 'edit.deps', afterManifest ? Ponytail.dependencyProblem(ctx.R, rel, beforeManifest, afterManifest, studyNote, ctx.adapter) : null);
    if (depRefusal) return depRefusal;
  }
  // a style file needs no task of its own, but its names and rules are checked
  if (!isAppCode(ctx)(rel)) return styleGate(ctx, input, rel) || commentGate(ctx, input, rel);
  const a = ctx.state.active;
  // with no task the later checks have nothing to check, so a warn, observe or off here ends the path
  if (!a) return rule(ctx, 'edit.task', `Build framework: ${rel} is app code and no task is open. Run "gate next", then "gate start <task>" (or gate start adhoc "<reason>" for work outside the registry; it is logged). New here: gate guide.`);
  const stale = rule(ctx, 'edit.stale', staleTask(ctx)); if (stale) return stale;
  const unclear = nameGate(ctx, input, rel) || styleGate(ctx, input, rel) || commentGate(ctx, input, rel); if (unclear) return unclear;
  if (a.id === 'adhoc') return null;
  const x = groupOf(ctx.reg, a.id); if (!x) return rule(ctx, 'edit.task', `Build framework: the open task ${a.id} is gone from the registry; start another.`);
  const behind = x.t.functions.filter((n) => rank(ctx.reg.functions[n]?.status) < rank('specced'));
  const sp = behind.length ? rule(ctx, 'edit.spec', `Build framework: spec first; not specced yet: ${behind.join(', ')} (gate trace <fn>).`) : null; if (sp) return sp;
  const isTest = Object.values(ctx.packs).some((p) => matches(rel, p.testGlobs));
  const st = rule(ctx, 'edit.study', studyProblem(ctx, x.t, rel, isTest)); if (st) return st;
  if (!isTest && matches(rel, ctx.adapter.screenCode || [])) {
    const und = x.t.functions.filter((n) => { const f = ctx.reg.functions[n]; return f.route && rank(f.status) < rank('designed'); });
    const ds = und.length ? rule(ctx, 'edit.design', `Build framework: screens come after design; not designed yet: ${und.join(', ')} (gate set <fn> designed once the design exists).`) : null; if (ds) return ds;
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
// which checks a GATE_OK overrode, so overrides are counted per check (v0.7.3). Same order as the normal path;
// the deploy preflight is not run (it can spend a build). "none": the override was not needed.
function overridden(ctx, cmd, commit, push, deploy) {
  try {
    const c = []; if (deploy && uncommittedCode(ctx).length) c.push('uncommitted');
    const p = check(ctx, push ? '--push' : deploy ? '--ship' : '');
    if (p.some((x) => /not proven/.test(x))) c.push('proof');
    if (p.some((x) => !/not proven/.test(x))) c.push('registry');
    if (commit && handoffProblem(ctx, /\bcommit\b[^|;&\n]*\s-(a\w*|-all)\b/.test(cmd))) c.push('handoff');
    if (push && reviewProblem(ctx)) c.push('review');
    if (push && protectProblem(ctx, cmd)) c.push('protect');
    if (!c.length && (push || deploy) && standardsProblems(ctx, true).length) c.push('standards');
    if (!c.length && (deploy || (commit && ctx.adapter.scanOnCommit !== false)) && scan(ctx, deploy ? 'ship' : 'commit').length) c.push('scan');
    return c.length ? c : ['none'];
  } catch { return ['unknown']; }
}
// per-check override counts from excuses.log lines: gate lines by refused=, others by kind; old lines without refused= are "unknown"
export function excuseCounts(lines) {
  const n = {};
  for (const l of lines) { const kind = l.slice(17).split(' ')[0]; const m = / refused=(\S+)/.exec(l);
    for (const k of kind === 'gate' ? (m ? m[1].split(',') : ['unknown']) : [kind]) n[k] = (n[k] || 0) + 1; }
  return n;
}
// v0.8.2: the shell writes app code too (sed -i, a redirect, tee, cp/mv, a one-line script); each file it names meets the edit gate.
// A script file that writes (node fix.mjs) is not seen; that stays a known limit.
export function shellWrites(cmd) {
  const out = new Set(); const unq = (s) => s.replace(/^(['"])(.*)\1$/, '$2');
  const bare = cmd.replace(/(>>?\s*)?("[^"]*"|'[^']*')/g, (m, r) => (r ? m : '""'));
  for (const m of bare.matchAll(/(?:^|[^0-9&>])>>?\s*("[^"]+"|'[^']+'|[^\s;&|)<>]+)/g)) out.add(unq(m[1]));
  for (const seg of cmd.split(/&&|\|\||;|\||\n/)) {
    const w = (seg.trim().match(/"[^"]*"|'[^']*'|\S+/g) || []).map(unq); const [v, ...rest] = w; const files = rest.filter((x) => !x.startsWith('-'));
    if ((v === 'sed' || v === 'perl') && rest.some((x) => /^-\w*i|^--in-place/.test(x))) files.forEach((x) => out.add(x));
    else if (v === 'tee') files.forEach((x) => out.add(x));
    else if (/^(cp|mv|install|Copy-Item|Move-Item)$/.test(v || '') && files.length > 1) out.add(files[files.length - 1]);
    else if (/^(Set-Content|Add-Content|Out-File)$/.test(v || '') && files.length) out.add(files[0]);
  }
  for (const m of cmd.matchAll(/\b(?:writeFileSync|appendFileSync|writeFile|appendFile|createWriteStream)\(\s*(['"`])([^'"`]+)\1/g)) out.add(m[2]);
  for (const m of cmd.matchAll(/\bopen\(\s*(['"])([^'"]+)\1\s*,\s*(['"])[wax]/g)) out.add(m[2]);
  return [...out].filter((f) => f && f !== '/dev/null' && !/^\$|^&/.test(f));
}
// v0.9.0: git words inside quotes (a grep pattern, a message) are text; a shell or interpreter given that text still runs it
export const gitSeen = (cmd) => (/\b(?:bash|sh|zsh|pwsh|powershell|cmd)(?:\.exe)?\b[^|;&\n]*\s[-/][cC](?:ommand)?\b|\b(?:node|python3?|deno|bun)(?:\.exe)?\b[^|;&\n]*\s-(?:e|c|p|-eval)\b|\beval\b/.test(cmd) ? cmd.replace(/["'`]/g, " ") : cmd.replace(/"[^"]*"|'[^']*'/g, '""'));
export function preBash(ctx, input) {
  const cmd = String(input.tool_input?.command || '');
  const commit = GIT('commit').test(gitSeen(cmd)), push = GIT('push').test(gitSeen(cmd));
  // reading the deploy script is not a deploy (v0.4.1); a known deploy or publish command always is
  const deploy = deployCmd(ctx, cmd);
  const ok = /\b(?:GATE|FW)_OK=("[^"]{8,}"|'[^']{8,}')/.exec(cmd);
  const over = rule(ctx, 'budget', budgetGate(ctx, input, null)); if (over) return over;
  if (!readOnly(String(input.tool_input?.command || ''))) { const cx = rule(ctx, 'context', contextGate(ctx, input)); if (cx) return cx; }
  { const sp = rule(ctx, 'spend', spendGate(ctx, input, String(input.tool_input?.command || ''))); if (sp) return sp; }
  // v0.15.0: a call with a session log is an agent's; its GATE_OK needs evidence, or the owner when setup says so
  if (ok && input.transcript_path !== undefined) { ctx.byAgent = true; const why = consentProblem(ctx, input, ok[1].slice(1, -1)); if (why) return why; }
  // a repo rule may be lifted by naming it: GATE_OK="<rule>: why"
  const named = ok && namedExcuse(ok[1].slice(1, -1), allRuleIds(ctx));
  if (named?.id && !RULE_IDS.includes(named.id)) { ctx.excused = new Set([named.id]); excuse(ctx, 'gate', ok[1], cmd, [named.id]); }
  const rb = repoRules(ctx, 'Bash', cmd); if (rb) return rb; // GATE_OK does not lift the budget; only gate budget why= does
  // v0.13.0: a paid build names what was checked locally (only GATE_OK="build: ..." lifts it); an unlisted service is noted
  { const pb = L.paidBuild(cmd); if (pb) { if (named?.id === 'build.paid') excuse(ctx, 'gate', ok[1], cmd, ['build.paid']); else { const r = rule(ctx, 'build.paid', L.paidBuildMsg(pb)); if (r) return r; } } }
  { const serviceRefusal = rule(ctx, 'docs.services', L.servicesProblem(ctx.R, ctx.adapter, cmd)); if (serviceRefusal) return serviceRefusal; }
  for (const f of shellWrites(cmd)) { const why = preEdit(ctx, { ...input, tool_input: { file_path: f } }); if (why) return why + ' (written through the shell)'; }
  for (const target of Folders.mkdirTargets(cmd)) {
    const relFolder = norm(relative(ctx.R, resolve(input.cwd || ctx.R, target)));
    if (!relFolder.startsWith('..')) {
      const why = rule(ctx, 'edit.folders', Folders.folderProblem(ctx.R, `${relFolder}/.keep`, ctx.adapter, ctx.packs));
      if (why) return why + ' (mkdir in shell)';
    }
  }
  if (!commit && !push && !deploy) return null;
  // security is excused only by SECURITY_OK, never by GATE_OK
  const secOk = /\bSECURITY_OK=("[^"]{8,}"|'[^']{8,}')/.exec(cmd); if (secOk) excuse(ctx, 'security', secOk[1], cmd);
  if (commit && !secOk && auditCfg(ctx).secrets !== false) {
    const s = stagedSecrets(ctx, /\bcommit\b[^|;&\n]*\s-(a\w*|-all)\b/.test(cmd));
    if (s.length && ruleAction(ctx, 'commit.secrets') !== 'block') rule(ctx, 'commit.secrets', 'staged secrets: ' + s.slice(0, 3).join('; '));
    else if (s.length) return `Security gate (commit) refused:\n  ${s.slice(0, 8).join('\n  ')}\nMove secrets to env vars (value in a gitignored .env, name in .env.example); if one was ever pushed, rotate it. A real false positive: SECURITY_OK="<why>" on that line or in the command.\n${refusedBy(ctx, 'commit.secrets')}`;
  }
  const audit = () => { if (!deploy || secOk) return null; const a = auditProblem(ctx); return rule(ctx, 'deploy.audit', a ? `Security gate (deploy) refused: ${a}.\n${AUDIT_HELP(auditCfg(ctx).doc)}` : null); };
  const shipped = (r) => { if (!r && deploy) { ctx.state.deploy = { at: new Date().toISOString(), cmd: cmd.slice(0, DEPLOY_REC), whole: cmd.length <= DEPLOY_REC }; writeJson(ctx.statePath, ctx.state); } return r; };
  // v0.10.0: GATE_OK="<rule>: why" lifts that rule alone; a bare GATE_OK still lifts the whole command, except under strict
  if (ok) { const n = named;
    if (n?.bad) return `GATE_OK refused: ${n.bad}.`;
    if (n?.id) { if (RULE_IDS.includes(n.id)) { ctx.excused = new Set([n.id]); excuse(ctx, 'gate', ok[1], cmd, [n.id]); } }
    else if (PROFILES[profileOf(ctx)].namedExcuse) return `GATE_OK refused: profile ${profileOf(ctx)} needs the rule named: GATE_OK="<rule>: <why>" (gate rules lists them).`;
    else { excuse(ctx, 'gate', ok[1], cmd, overridden(ctx, cmd, commit, push, deploy)); return shipped(audit()); } }
  // a list of problems is one rule: kept when it blocks, logged or noted otherwise
  const refusing = []; // v0.16.0: each rule in a combined refusal is named on its own lines and in the footer
  const keep = (id, arr) => (arr.length && rule(ctx, id, arr.join('\n  ')) ? (refusing.push(id), arr.map((x) => `[${id}] ${x}`)) : []);
  if (deploy) { const dirty = uncommittedCode(ctx); const u = dirty.length ? rule(ctx, 'deploy.uncommitted', `Build framework gate (deploy) refused: commit the app code first (a deploy ships commits): ${dirty.slice(0, 8).join(', ')}`) : null; if (u) return u;
    const pf = preflight(ctx); const f = pf.length ? rule(ctx, 'deploy.preflight', `Build framework gate (deploy) refused before spending a deploy:\n  ${pf.join('\n  ')}`) : null; if (f) return f;
    const unsafe = releaseProblems(ctx).map(([id, problem]) => rule(ctx, id, problem)).filter(Boolean);
    if (unsafe.length) return `Build framework gate (deploy) refused:\n  ${unsafe.join('\n  ')}`;
    const a = audit(); if (a) return a; }
  const mode = push ? '--push' : deploy ? '--ship' : '';
  const c = check(ctx, mode);
  const p = [...keep('ship.registry', c.filter((x) => !/not proven/.test(x))), ...keep('ship.proof', c.filter((x) => /not proven/.test(x)))];
  const commitsAll = /\bcommit\b[^|;&\n]*\s-(a\w*|-all)\b/.test(cmd);
  if (commit) { const h = handoffProblem(ctx, commitsAll); if (h) p.push(...keep('commit.handoff', [h])); }
  if (commit) {
    const stagedList = gitOut(ctx.R, 'diff', commitsAll ? 'HEAD' : '--cached', '--name-only').split('\n').map((line) => line.trim()).filter(Boolean);
    const serviceMiss = L.manifestServicesProblem(ctx.R, ctx.adapter, stagedList);
    if (serviceMiss) p.push(...keep('commit.services', [serviceMiss]));
    const authorMiss = L.authorProblem(cmd, ctx.adapter.author, gitOut(ctx.R, 'config', 'user.name'));
    if (authorMiss) p.push(...keep('commit.author', [authorMiss]));
  }
  if (commit) {
    p.push(...keep('commit.names', readOrSay(() => nameProblems(ctx, commitsAll))));
    p.push(...keep('commit.folders', readOrSay(() => {
      const added = gitOut(ctx.R, 'diff', '--cached', '--name-only', '--diff-filter=A').split('\n').map((line) => line.trim()).filter(Boolean);
      return [...new Set(added.map((filePath) => Folders.folderProblem(ctx.R, filePath, ctx.adapter, ctx.packs)).filter(Boolean))];
    })));
    p.push(...keep('commit.files', readOrSay(() => {
      const added = gitOut(ctx.R, 'diff', '--cached', '--name-only', '--diff-filter=A').split('\n').map((line) => line.trim()).filter(Boolean);
      return added.map((filePath) => Folders.duplicateFileProblem(ctx.R, filePath, nameAnswers(ctx))).filter(Boolean);
    })));
    p.push(...keep('commit.deps', readOrSay(() => {
      const changed = gitOut(ctx.R, 'diff', commitsAll ? 'HEAD' : '--cached', '--name-only').split('\n').map((line) => line.trim()).filter(Boolean);
      const activeTask = ctx.state.active?.id && ctx.state.active.id !== 'adhoc' ? groupOf(ctx.reg, ctx.state.active.id)?.t : null;
      const studyNote = activeTask?.study ? `${activeTask.study.notes || ''} ${activeTask.study.reuse || ''}` : '';
      return changed.filter((filePath) => /(^|\/)(package\.json|requirements[^/]*\.txt)$/i.test(filePath)).map((filePath) => {
        const beforeText = gitOut(ctx.R, 'show', `HEAD:${filePath}`);
        const afterText = commitsAll ? (existsSync(join(ctx.R, filePath)) ? readFileSync(join(ctx.R, filePath), 'utf8') : '') : gitOut(ctx.R, 'show', `:${filePath}`);
        return Ponytail.dependencyProblem(ctx.R, filePath, beforeText, afterText, studyNote, ctx.adapter);
      }).filter(Boolean);
    })));
    p.push(...keep('commit.styles', readOrSay(() => styleProblems(ctx, commitsAll))));
    p.push(...keep('commit.comments', readOrSay(() => commentProblems(ctx, commitsAll))));
    p.push(...keep('commit.simple', readOrSay(() => simpleProblems(ctx, commitsAll))));
    p.push(...keep('commit.extra', readOrSay(() => extraProblems(ctx, commitsAll))));
    p.push(...keep('commit.timeout', readOrSay(() => timeoutProblems(ctx, commitsAll))));
    p.push(...keep('commit.documented', documentedProblems(ctx, commitsAll)));
    p.push(...keep('commit.study', readOrSay(() => studyCommitProblems(ctx, commitsAll))));
  }
  if (push) { const r = reviewProblem(ctx); if (r) p.push(...keep('push.review', [r]));
    // v0.15.0: a push with gate's hooks gone from an agent it was installed for means gate was switched off
    const mh = missingHooks(); if (mh.length) p.push(...keep('push.hooks', [`gate's hooks are missing for ${mh.join(', ')}: the owner runs gate install --agent=<agent> again, or says why they were removed`])); const pr = protectProblem(ctx, cmd); if (pr) p.push(...keep('push.protect', [pr]));
    // v0.8.3: a push ships closed work; an open task would keep charging its budget after the work is out
    const o = ctx.state.active; if (o) p.push(...keep('push.open-task', [`task ${o.id} is still open: close it first (summary in ${LO(ctx).docs}/summaries/, then gate done)`])); }
  if (push || deploy) { const fp = findingProblems(ctx, deploy); if (fp.length) p.push(...keep(deploy ? 'ship.findings' : 'push.findings', fp)); }
  if (!p.length && (push || deploy)) p.push(...keep('ship.standards', standardsProblems(ctx, true)));
  if (!p.length && (deploy || (commit && ctx.adapter.scanOnCommit !== false))) p.push(...keep('ship.scan', scan(ctx, deploy ? 'ship' : 'commit')));
  if (!p.length) return shipped(null);
  return p.length ? `Build framework gate (${push ? 'push' : deploy ? 'deploy' : 'commit'}) refused:\n  ${p.slice(0, 25).join('\n  ')}\n${[...new Set(refusing)].map((id) => refusedBy(ctx, id)).join('\n')}` : null;
}

export function stopHook(ctx, input) {
  const s = ctx.state; s.marks = s.marks || {}; s.asked = s.asked || {};
  const key = input.session_id || 'session';
  const a = s.active; const msgs = []; const say = (id, m) => { const r = rule(ctx, id, m); if (r) msgs.push(r); }; const from = s.marks[key] || 0; const st = a?.line?.[key];
  // a task opened mid-turn is charged only from its start line; the part before goes to no task
  const parts = st > from ? [[from, st, null], [st, Infinity, a]] : [[from, Infinity, a]]; let lines = from;
  for (const [f, to, who] of parts) { const r = transcriptTokens(input.transcript_path, f, to); if (to === Infinity) lines = r.lines; const t = r.t;
    if (t && cost(t) > 0) try { B.logSpend(B.spendRow({ t, models: r.models, project: ctx.R, session: input.session_id, agent: B.agentOf(input), prices: ctx.adapter.prices })); } catch { /* read-only home */ }
    if (t && cost(t) > 0) { mkdirSync(dirname(ledgerPath(ctx)), { recursive: true });
      appendFileSync(ledgerPath(ctx), JSON.stringify({ at: new Date().toISOString().slice(0, 16), session: String(key).slice(0, 8), task: who?.id || null, group: who?.group || null, ...t, cost: cost(t) }) + '\n'); } }
  try { rollLedger(ctx); } catch { /* never block a stop on housekeeping */ }
  s.marks[key] = lines;
  if (!input.stop_hook_active) {
    const d = s.deploy; if (d && (!s.watch || s.watch.at < d.at) && !s.asked['watch:' + d.at]) { s.asked['watch:' + d.at] = true;
      say('stop.watch', `Production: a deploy ran at ${d.at.slice(0, 16)}. Check it is healthy now: gate watch${(ctx.adapter.watch || []).length ? '' : ' (add "watch": [{cmd, msg}] smoke checks to the adapter first)'}.`); }
    const b = taskBudget(ctx); delete s.live;
    if (b?.budget) { const sp = ledger(ctx).filter((r) => r.task === b.id && (b.id !== 'adhoc' || r.at >= String(a.at || '').slice(0, 16))).reduce((n, r) => n + (r.cost || 0), 0);
      if (sp > 0.8 * b.budget && sp <= b.budget && !s.asked['80:' + b.id + ':' + b.budget]) { s.asked['80:' + b.id + ':' + b.budget] = true;
        say('stop.budget80', `Token budget: task ${b.id} is at ${sp} of ${b.budget} (80%). Finish the smallest shippable piece now; edits stop at ${Math.round(HARD * b.budget)}.`); } }
    if (a?.group) {
      const x = tasks(ctx.reg).find((y) => y.g.id === a.group); const budget = x?.g.plan?.budget || 0;
      const spent = ledger(ctx).filter((r) => r.group === a.group).reduce((n, r) => n + (r.cost || 0), 0) + teamSpent(ctx, (r) => r.group === a.group);
      const tb = x?.g.tasks.find((t) => t.id === a.id)?.budget || 0;
      const tspent = ledger(ctx).filter((r) => r.task === a.id).reduce((n, r) => n + (r.cost || 0), 0) + (a.id !== 'adhoc' ? teamSpent(ctx, (r) => r.task === a.id) : 0);
      if (tb && tspent > tb && !s.asked['task:' + a.id]) { s.asked['task:' + a.id] = true;
        say('stop.task-over', `Token budget: task ${a.id} spent ${tspent} of ${tb}. Add one line to ${LO(ctx).docs}/IMPROVEMENTS.md on why and what to do differently, then re-budget (gate budget ${a.id} <tokens>).`); }
      if (budget && spent > budget && !s.asked[a.group]) { s.asked[a.group] = true;
        say('stop.group-over', `Token budget: group ${a.group} spent ${spent} of ${budget}. Add one line to ${LO(ctx).docs}/IMPROVEMENTS.md on why and what to do differently, then re-plan the rest (gate plan ${a.group} budget=...).`); }
    }
    for (const f of ctx.reg.features) {
      const fns = Object.values(ctx.reg.functions).filter((v) => v.feature === f.id);
      if (fns.length && fns.every((v) => v.status === 'shipped') && !f.retro && !s.asked['retro:' + f.id]) { s.asked['retro:' + f.id] = true;
        say('stop.retro', `Retro due: feature ${f.id} shipped. Add what escaped, tokens against budget and hook misfires to ${LO(ctx).docs}/IMPROVEMENTS.md, then: gate retro ${f.id}`); }
    }
    // v0.8.3: a finished task left open keeps charging its budget with unrelated work; ask once to close it
    const fin = a && a.id !== 'adhoc' && tasks(ctx.reg).find((x) => x.t.id === a.id)?.t.functions;
    if (fin?.length && fin.every((n) => /^(proven|shipped)$/.test(ctx.reg.functions[n]?.status || '')) && !s.asked['close:' + a.id]) { s.asked['close:' + a.id] = true;
      say('stop.close', `Task ${a.id}: all its functions are proven. Close it now: write ${relative(ctx.R, summaryPath(ctx, a)).replace(/\\/g, '/')}, then gate done (a push is refused while a task is open).`); }
    const dirtyFiles = gitOut(ctx.R, 'status', '--porcelain').split('\n').map((line) => line.slice(3).trim()).filter(Boolean);
    const stopServiceKey = 'services:' + dirtyFiles.filter((filePath) => /package\.json|pyproject\.toml|requirements|firebase|wrangler|vercel|workflows/i.test(filePath)).join(',');
    const stopServiceProblem = L.manifestServicesProblem(ctx.R, ctx.adapter, dirtyFiles);
    if (stopServiceProblem && !s.asked[stopServiceKey]) { s.asked[stopServiceKey] = true; say('stop.services', stopServiceProblem); }
    const handoffPath = L.handoffFile(ctx.R, ctx.adapter);
    const dirtyCode = dirtyFiles.filter((filePath) => isAppCode(ctx)(filePath));
    if (handoffPath && dirtyCode.length && !dirtyFiles.includes(handoffPath) && !s.asked['handoff:' + key]) {
      s.asked['handoff:' + key] = true;
      say('stop.handoff', `Code changed (${dirtyCode.slice(0, 3).join(', ')}) without updating ${handoffPath}. Update ${handoffPath} before ending the session.`);
    }
  }
  writeJson(ctx.statePath, s);
  return msgs.length ? msgs.join('\n') : null;
}

export function sessionText(ctx) {
  const a = ctx.state.active; const n = next(ctx);
  const L = [`=== METTLEGATE v${VERSION}: app code needs an open task; status moves only on proof; commit, push and deploy are gated ===`];
  if (a) {
    L.push(`Open task: ${a.id}${a.reason ? ' (' + a.reason + ')' : ''}`);
    const x = a.id === 'adhoc' ? null : groupOf(ctx.reg, a.id);
    if (x?.g.plan) { const pl = x.g.plan; L.push(`Token plan ${x.g.id}: budget ${pl.budget}, model ${pl.model}, effort ${pl.effort}, tools ${pl.tools.join(', ')}${pl.skip ? '; skip: ' + pl.skip : ''}`); }
  } else if (n) L.push(`Next: ${n.t.id} (${n.t.title}), group ${n.g.id}.${n.g.plan ? '' : ' No token plan yet: decide budget, model, effort and tools (gate plan) before starting.'}`);
  else L.push('No open tasks in the registry.');
  L.push('Before writing a function, look for one that does it: gate find <words>.');
  L.push(existsSync(join(ctx.R, 'graphify-out', 'graph.json'))
    ? 'Graphify active: use `graphify query "<question>"` or `graphify explain "<name>"` first for cheap resource search.'
    : 'Graphify recommended: run `graphify` to build a knowledge graph so codebase and resource searches stay cheap.');
  const pony = Ponytail.ponytailBanner(Ponytail.ponytailLevel(ctx.adapter));
  if (pony) L.push(pony);
  L.push(...batchHints(ctx));
  // v0.15.0: the owner sees every gate an agent lifted, until they mark them seen
  const ux = unseenExcuses(ctx); if (ux.length) L.push(`Gates an agent lifted since you last looked (${ux.length}; gate excuses --seen clears):`, ...ux.slice(-10).map((l) => '  ' + l));
  try { const act = projectStatus(ctx).action.filter((i) => !i.source); if (act.length) L.push('Needs action (gate hub): ' + act.map((i) => i.title).join('; ')); } catch { /* the hub never blocks a session */ }
  try { L.syncServicesCatalog(ctx.R, ctx.adapter, join(HOME_GATE, 'services-catalog.md')); } catch { /* read-only home */ }
  return L.join('\n');
}

// ---------- method steps 2, 3, 6, 7 (standards, study, review, handoff and watch) ----------
const gitOut = (R, ...a) => { const r = spawnSync('git', a, { cwd: R, encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : ''; };
const DESIGN_DOCS = ['DESIGN.md', 'docs/DESIGN.md', 'design/DESIGN.md'];
// step 2: the project's standards docs exist; with screens, a design system exists; at push or ship their sweep commands pass
export function standardsProblems(ctx, run = false) {
  const p = [];
  if ((ctx.adapter.screenCode || []).length && !(ctx.adapter.designDoc ? [ctx.adapter.designDoc] : DESIGN_DOCS).some((d) => existsSync(join(ctx.R, d))))
    p.push(`standards: this project has screens but no design system (${ctx.adapter.designDoc || DESIGN_DOCS.join(' or ')}); write its tokens and rules first`);
  for (const s of ctx.adapter.standards || []) {
    if (s.doc && !existsSync(join(ctx.R, s.doc))) p.push(`standards: ${s.doc} is missing${s.msg ? ' (' + s.msg + ')' : ''}`);
    if (run && s.cmd) { const r = spawnSync(s.cmd, { cwd: ctx.R, encoding: 'utf8', shell: true, timeout: 300000 });
      if (r.status !== 0) p.push(`standards: ${s.msg || s.cmd}\n    ${String((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-4).join('\n    ')}`); }
  }
  return p;
}
// step 3: a registry task records what it touches and what depends on it before its first code edit
export function studyProblem(ctx, t, rel, isTest) {
  if (ctx.adapter.study !== true) return null;
  const hint = existsSync(join(ctx.R, 'graphify-out', 'graph.json')) ? ' (graphify query/path/explain answers this fastest)' : '';
  if (!t.study) return `Build framework: understand before changing. Read the code ${t.id} touches, who calls it and what data it moves${hint}, then record it: gate study ${t.id} files=<globs> notes="<callers, data, what could break>"`;
  if (!isTest && !matches(rel, t.study.files))
    return `Build framework: ${rel} is outside what task ${t.id} studied (${t.study.files.join(', ')}). Study it, then widen: gate study ${t.id} add=<globs>`;
  return null;
}
// v0.26.0: the same check when the files are committed, because a script can write a file without the edit hook seeing it
function studyCommitProblems(context, all) {
  const task = groupOf(context.reg, context.state.active?.id)?.t;
  if (!task || context.adapter.study !== true) return [];
  const changed = [...new Set(commitChanges(context, all).filter(({ added }) => added).map(({ file }) => file))];
  return changed.filter((file) => isAppCode(context)(file) && !isTestFile(context, file))
    .map((file) => studyProblem(context, task, file, false)).filter(Boolean);
}
// step 6: a push needs a recorded review of exactly the commit being pushed, and the review answers the decay question (v0.8.0):
// a review looks at the change today; this asks how it behaves after months of use, which is where gaps hide
export const DECAY_Q = 'After months of use, what does this change pile up, let go stale, or let quietly become permanent, and who or what notices?';
export function reviewProblem(ctx) {
  if (ctx.adapter.review !== true || teamMode(ctx)) return null;
  const head = gitOut(ctx.R, 'rev-parse', 'HEAD'); if (!head) return null;
  const r = ctx.state.review;
  if (!r || (r.head !== head && !onlyReviewLogSince(ctx, r.head))) return `review: HEAD ${head.slice(0, 7)} has no recorded review. Review the commits being pushed (e.g. /code-review), fix what it finds, answer the decay question (${DECAY_Q}), then: gate review tool=<what reviewed it> findings=<n> fixed=<n> decay="<answer>"`;
  return null;
}
// v0.15.0: recording a review is itself a commit; a HEAD whose only change since the reviewed commit is the review log keeps that review,
// so releases do not need an excuse (excuses that become routine train agents to reach for them)
function onlyReviewLogSince(ctx, reviewed) {
  if (!reviewed || spawnSync('git', ['merge-base', '--is-ancestor', reviewed, 'HEAD'], { cwd: ctx.R }).status !== 0) return false;
  const names = gitOut(ctx.R, 'diff', '--name-only', reviewed, 'HEAD').split('\n').map((f) => norm(f.trim())).filter(Boolean);
  return names.length > 0 && names.every((f) => f === norm(join(LO(ctx).docs, 'reviews.log')));
}
// v0.19.0: the lines a commit changes, for the rules that look at new code only (names.mjs, simple.mjs)
const isAppCode = (ctx) => (file) => Object.values(ctx.packs).some((pack) => matches(file, pack.codeGlobs) && !matches(file, pack.ignoreGlobs));
const appCodeFiles = (ctx) => gitOutput(ctx, 'ls-files').split('\n').filter(isAppCode(ctx));
function gitOutput(ctx, ...args) {
  const run = spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: ctx.R, encoding: 'utf8', maxBuffer: GIT_OUTPUT_LIMIT });
  if (run.status !== 0) throw new Error(`git ${args[0]} could not be read: ${run.error?.message || run.stderr}`);
  return run.stdout;
}
const readOrSay = (findProblems) => { try { return findProblems(); } catch (error) { return [`not checked: ${error.message}`]; } };
// A worktree has a .git file; a real repository has a HEAD in its .git folder.
function hasGit(context) {
  const root = gitRoot(context.R);
  return !!root && (statSync(join(root, '.git')).isFile() || existsSync(join(root, '.git', 'HEAD')));
}
function commitChanges(ctx, all) {
  if (!hasGit(ctx)) return []; // nothing can be committed here
  const options = ['-U0', '--no-color', '--no-renames', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/'];
  return N.changedLines(gitOutput(ctx, 'diff', all ? 'HEAD' : '--cached', ...options));
}
function projectGlossary(ctx) {
  const path = join(ctx.R, ctx.adapter.glossary || 'docs/GLOSSARY.md');
  return existsSync(path) ? N.readGlossary(readFileSync(path, 'utf8')) : [];
}
export function nameProblems(ctx, all = false) {
  const changes = commitChanges(ctx, all);
  const inCode = changes.filter((change) => isAppCode(ctx)(change.file));
  if (!inCode.length) return [];
  const files = projectCode(ctx), changed = [...new Set(inCode.map(({ file }) => file))];
  const before = codeBefore(ctx, changed);
  const { unclear, questions } = declaredProblems(ctx, files.filter(({ file }) => changed.includes(file)), before);
  const answers = nameAnswers(ctx);
  const said = [...unclear, ...questions.map(({ text }) => text)];
  const isSaid = (text) => said.some((line) => line.startsWith(text.split('" ')[0]));
  return [...said, ...U.newUnusualNames(inCode, files, (pair) => declaredNames.isAnswered(pair, answers)).filter((text) => !isSaid(text))];
}
// ---------- v0.24.0: style code and short comments ----------
const isIgnored = (context, file) => Object.values(context.packs).some((pack) => matches(file, pack.ignoreGlobs));
// Style files belong to the folders the packs look after; pictures of a design beside them do not.
const isInPackFolder = (context, file) => Object.values(context.packs).some(({ bases }) => bases.some((base) => base === '.' || file.startsWith(`${base}/`)));
const isStyleFile = (context) => (file) => projectStyles.canHoldStyles(file) && isInPackFolder(context, file) && !isIgnored(context, file);
const isStyleCode = (context, { file, text }) => isStyleFile(context)(file) && projectStyles.holdsStyles(file, text);
const isTestFile = (context, file) => Object.values(context.packs).some((pack) => matches(file, pack.testGlobs));
const isCommented = (context) => (file) => canHoldComments(file) && (isAppCode(context)(file) || isStyleFile(context)(file)) && !isTestFile(context, file);
const onDisk = (context, file) => ({ file, text: readFileSync(join(context.R, file), 'utf8') });
const isOnDisk = (context, file) => existsSync(join(context.R, file)) && statSync(join(context.R, file)).isFile();

// Every style the project holds, but not those in the named files.
function otherStyles(context, own) {
  if (!hasGit(context)) return [];
  return gitOutput(context, 'ls-files', '--cached', '--others', '--exclude-standard').split('\n')
    .filter((file) => isStyleFile(context)(file) && !own.includes(file) && isOnDisk(context, file))
    .map((file) => onDisk(context, file)).filter((each) => isStyleCode(context, each)).map(projectStyles.readStyles);
}
function styleFindings(context, after, before) {
  const [now, was] = [after, before].map((files) => files.filter((each) => isStyleCode(context, each)).map(projectStyles.readStyles));
  if (!now.length) return { unclear: [], repeats: [], questions: [] };
  const others = otherStyles(context, after.map(({ file }) => file));
  return projectStyles.newStyleProblems({ after: now, before: was, others, glossary: projectGlossary(context), answers: nameAnswers(context) });
}
// The files a commit changes, as they are now and as the last commit has them.
function changedFiles(context, all, isWanted) {
  const files = [...new Set(commitChanges(context, all).map(({ file }) => file))].filter((file) => isWanted(file));
  return { after: files.filter((file) => isOnDisk(context, file)).map((file) => onDisk(context, file)), before: textsBefore(context, files) };
}
export function styleProblems(context, all = false) {
  const { after, before } = changedFiles(context, all, isStyleFile(context));
  const { unclear, repeats, questions } = styleFindings(context, after, before);
  return [...unclear, ...repeats, ...questions.map(({ text }) => text)];
}
export function commentProblems(context, all = false) {
  const { after, before } = changedFiles(context, all, isCommented(context));
  return missingComments(after, before);
}
// The changed file before and after an edit, as lists; null when the rule is off or the edit can't be worked out.
function filesOfEdit(context, input, rel, ruleId) {
  if (ruleAction(context, ruleId) === 'off') return null;
  const texts = textsOfEdit(context, input, rel);
  return texts && { after: [{ file: rel, text: texts.after }], before: texts.before === null ? [] : [{ file: rel, text: texts.before }] };
}
// Refuses an edit whose styles are unclear or written already; only .vue and other code also needs an open task.
export function styleGate(context, input, rel) {
  const files = isStyleFile(context)(rel) && filesOfEdit(context, input, rel, 'edit.styles');
  if (!files) return null;
  const { unclear, repeats, questions } = styleFindings(context, files.after, files.before);
  if (!unclear.length && !repeats.length && !questions.length) return null;
  return rule(context, 'edit.styles', ['Styles:', ...unclear, ...repeats, ...questions.map(({ text }) => text), ...askAbout(questions)].join('\n'));
}
export function commentGate(context, input, rel) {
  const files = isCommented(context)(rel) && filesOfEdit(context, input, rel, 'edit.comments');
  const missing = files ? missingComments(files.after, files.before) : [];
  return missing.length ? rule(context, 'edit.comments', ['Comments:', ...missing].join('\n')) : null;
}
// Without --all it reads the change that is about to be committed.
function commentsCommand(context, args) {
  const files = args.includes('--all') ? gitOutput(context, 'ls-files').split('\n') : null;
  const found = files
    ? missingComments(files.filter((file) => isCommented(context)(file) && isOnDisk(context, file)).map((file) => onDisk(context, file)), [])
    : commentProblems(context);
  console.log([...found, `${found.length} place(s) with no clear comment`].join('\n'));
  return found.length ? 1 : 0;
}
const askAbout = (questions) => (questions.length ? ['Use the name that exists. If the new one is really something else, say how, then edit again:',
  ...questions.map(({ name, unlike }) => `  gate name ${name} unlike=${unlike} why="<what differs>"`)] : []);
const nameAnswersPath = (context) => join(context.R, LO(context).docs, 'names.json');
const nameAnswers = (context) => readJson(nameAnswersPath(context), { answers: [] }).answers;
// What is wrong with the names a change brings in: unclear ones, and questions about the ones like another.
function declaredProblems(context, after, before) {
  const fresh = declaredNames.newDeclarations(after, before);
  const newFiles = after.filter(({ file }) => !before.some((old) => old.file === file)).map(({ file }) => declaredNames.newFileName(file));
  const unclear = declaredNames.unclearNames([...newFiles, ...fresh], projectGlossary(context));
  if (!fresh.length) return { fresh, unclear, questions: [], others: [] };
  const own = new Set(after.map(({ file }) => file));
  const known = hasGit(context) ? gitOutput(context, 'ls-files', '--cached', '--others', '--exclude-standard').split('\n') : [];
  const others = known
    .filter((file) => isAppCode(context)(file) && !own.has(file) && existsSync(join(context.R, file)))
    .map((file) => ({ file, text: readFileSync(join(context.R, file), 'utf8') }));
  const shared = [...others, ...after].flatMap(declaredNames.sharedNames);
  return { fresh, unclear, questions: declaredNames.lookalikes(fresh, shared, nameAnswers(context)), others };
}
// The file as it is and as the edit would leave it; null when the edit can't be worked out here.
function textsOfEdit(context, input, rel) {
  const path = join(context.R, rel), toolInput = input.tool_input;
  const before = existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : null;
  if (typeof toolInput.content === 'string') return { before, after: toolInput.content };
  const edits = toolInput.edits || (typeof toolInput.new_string === 'string' ? [toolInput] : []);
  if (!edits.length) return null;
  let after = before || '';
  for (const edit of edits) {
    const [from, into] = [edit.old_string, edit.new_string].map((text) => String(text ?? '').replace(/\r\n/g, '\n'));
    if (from && !after.includes(from)) return null;
    after = edit.replace_all && from ? after.replaceAll(from, () => into) : after.replace(from, () => into);
  }
  return { before, after };
}
// v0.23.0: names are judged before they are written down, while changing one is still a single word
export function nameGate(context, input, rel) {
  if (!isAppCode(context)(rel) || !N.languageOf(rel) || ['off', undefined].includes(ruleAction(context, 'edit.names'))) return null;
  const texts = textsOfEdit(context, input, rel);
  if (!texts) return null;
  const after = [readCode({ file: rel, text: texts.after })];
  const before = texts.before === null ? [] : [readCode({ file: rel, text: texts.before })];
  const { fresh, unclear, questions, others } = declaredProblems(context, after, before);
  const newLines = new Set(fresh.map(({ line }) => line));
  const loaded = U.loadedNames(after[0]).filter(({ line }) => newLines.has(line));
  const known = loaded.length ? [...declaredNames.filesAbout(loaded, others).map(readOnce), ...before] : [];
  const unusual = U.unusualNames(after, known).filter(({ line }) => newLines.has(line)).map(U.describeUnusual);
  if (!unclear.length && !questions.length && !unusual.length) return null;
  return rule(context, 'edit.names', ['Names:', ...unclear, ...unusual, ...questions.map(({ text }) => text), ...askAbout(questions)].join('\n'));
}
function nameCommand(context, args) {
  const answers = nameAnswers(context);
  if (!args.length) {
    console.log([...answers.map(({ name, unlike, why }) => `${name} is not ${unlike}: ${why}`), `${answers.length} answered name(s)`].join('\n'));
    return 0;
  }
  const { unlike, why } = kv(args.slice(1)), answer = { name: args[0], unlike, why };
  const problem = declaredNames.answerProblem(answer);
  if (problem) { console.log(problem); return 1; }
  const kept = answers.filter((each) => !(each.name === answer.name && each.unlike === unlike));
  mkdirSync(join(context.R, LO(context).docs), { recursive: true });
  writeJson(nameAnswersPath(context), { version: 1, answers: [...kept, { ...answer, at: dayOf(Date.now()) }] });
  console.log(`noted: ${answer.name} is not ${unlike}`);
  return 0;
}
const appCode = (ctx) => appCodeFiles(ctx).filter((file) => existsSync(join(ctx.R, file)))
  .map((file) => ({ file, text: readFileSync(join(ctx.R, file), 'utf8') }));
// Three rules read the whole project at one commit, so a file with the same text is taken apart once.
const alreadyRead = new Map();
function readOnce({ file, text }) {
  if (alreadyRead.get(file)?.text !== text) alreadyRead.set(file, readCode({ file, text }));
  return alreadyRead.get(file);
}
const projectCode = (ctx) => appCode(ctx).map(readOnce);
// The changed files as the last commit has them; a file or a project with no commit yet has no earlier text.
function textsBefore(context, files) {
  return files.flatMap((file) => {
    const shown = spawnSync('git', ['show', `HEAD:./${file}`], { cwd: context.R, encoding: 'utf8', maxBuffer: GIT_OUTPUT_LIMIT });
    return shown.status === 0 ? [{ file, text: shown.stdout }] : [];
  });
}
const codeBefore = (context, files) => textsBefore(context, files).map(readCode);
export function simpleProblems(ctx, all = false) {
  const changes = commitChanges(ctx, all).filter((change) => isAppCode(ctx)(change.file));
  if (!changes.length) return [];
  const changed = new Set(changes.map((change) => change.file));
  return S.newCodeProblems(changes, projectCode(ctx), codeBefore(ctx, [...changed]));
}
// Every tracked text file but the docs: a name used in a settings file or a template counts as used.
const NOT_CODE = /\.(md|txt|lock|log|jsonl|svg|png|jpe?g|gif|webp|ico|pdf|woff2?|ttf|zip|gz|mp[34]|m4a|map)$|(^|\/)package-lock\.json$/i;
function everyText(ctx) {
  const own = norm(LO(ctx).docs) + '/';
  const known = new Map(appCode(ctx).map((each) => [each.file, each]));
  return gitOutput(ctx, 'ls-files', '--cached', '--others', '--exclude-standard').split('\n')
    .filter((file) => file && !NOT_CODE.test(file) && !file.startsWith(own) && existsSync(join(ctx.R, file)) && statSync(join(ctx.R, file)).isFile())
    .map((file) => known.get(file) || { file, text: readFileSync(join(ctx.R, file), 'utf8') });
}
export function extraProblems(ctx, all = false) {
  const changes = commitChanges(ctx, all).filter((change) => isAppCode(ctx)(change.file));
  return changes.length ? X.newExtraCode(changes, projectCode(ctx), everyText(ctx)) : [];
}
export function timeoutProblems(ctx, all = false) {
  const changes = commitChanges(ctx, all);
  const changed = new Set(changes.map((change) => change.file));
  return O.newUnlimitedCalls(changes, appCode(ctx).filter(({ file }) => changed.has(file)));
}
function timeoutsCommand(ctx, args) {
  const found = args.includes('--all') ? O.everyUnlimitedCall(appCode(ctx)) : timeoutProblems(ctx);
  console.log([...found, `${found.length} outside call(s) with no time limit`].join('\n'));
  return found.length ? 1 : 0;
}
function simpleCommand(ctx, args) {
  const found = args.includes('--all') ? Object.values(S.everyProblem(projectCode(ctx))).flat() : simpleProblems(ctx);
  console.log([...found, `${found.length} place(s) to simplify`].join('\n'));
  return found.length ? 1 : 0;
}
function findCommand(ctx, args) {
  if (!args.length) { console.log('gate find <words>, for example: gate find booking total'); return 1; }
  console.log(findReport(args.join(' '), projectCode(ctx).filter(({ file }) => !isTestFile(ctx, file))).join('\n'));
  return 0;
}
function extraCommand(ctx, args) {
  const found = args.includes('--all') ? Object.values(X.everyExtraCode(projectCode(ctx), everyText(ctx))).flat() : extraProblems(ctx);
  console.log([...found, `${found.length} place(s) with extra code`].join('\n'));
  return found.length ? 1 : 0;
}
function everyNameProblem(ctx) {
  const lines = appCode(ctx).flatMap(({ file, text }) => text.split(/\r?\n/).map((line, i) => ({ file, line: i + 1, text: line, added: true })));
  const functions = N.newNameProblems(lines, projectGlossary(ctx), isAppCode(ctx));
  const everyName = declaredNames.newDeclarations(projectCode(ctx), []);
  const unclear = declaredNames.unclearNames(everyName, projectGlossary(ctx)).filter((line) => !functions.includes(line));
  const agreements = { glossary: projectGlossary(ctx), answers: nameAnswers(ctx) };
  const styles = projectStyles.newStyleProblems({ after: otherStyles(ctx, []), before: [], others: [], ...agreements });
  return [...functions, ...unclear, ...U.everyUnusualName(projectCode(ctx)),
    ...styles.unclear, ...styles.repeats, ...styles.questions.map(({ text }) => text)];
}
// ---------- gate tidy: the way in for a project that already had code ----------
const dayOf = (time) => new Date(time).toISOString().slice(0, 10);
const tidyRecordPath = (ctx) => join(LO(ctx).docs, 'tidy.json');
// true or false in a git repository; null outside one, where the files can't be listed
function hasAppCode(ctx) {
  try { return gitOutput(ctx, 'ls-files', '--cached', '--others', '--exclude-standard').split('\n').some(isAppCode(ctx)); } catch { return null; }
}
const isLateInstall = (ctx) => !existsSync(join(ctx.R, tidyRecordPath(ctx))) && hasAppCode(ctx) === true;
const saveTidyRecord = (R, file, counts) => writeJson(join(R, file), { version: 1, planned: dayOf(Date.now()), counts });
function tidyCommand(ctx, args) {
  if (args[0] === 'fix') return tidyFix(ctx, args.slice(1));
  const places = Y.untidyPlaces(projectCode(ctx), everyText(ctx), everyNameProblem(ctx));
  if (args[0] === 'plan') {
    const plan = norm(join(LO(ctx).docs, 'TIDY.md'));
    writeFileSync(join(ctx.R, plan), Y.tidyPlan(places, dayOf(Date.now())));
    saveTidyRecord(ctx.R, tidyRecordPath(ctx), Y.countsOf(places));
    console.log(`wrote ${plan}: safest first; make each step a task (gate plan) and commit it alone`);
    return 0;
  }
  if (args[0] && !places[args[0]]) { console.log(`gate tidy [plan | ${Y.KINDS.map(({ key }) => key).join(' | ')} | fix imports|names [write=yes]]`); return 1; }
  if (args[0]) console.log([...places[args[0]], `${places[args[0]].length} place(s)`].join('\n'));
  else console.log(Y.tidyReport(places, readJson(join(ctx.R, tidyRecordPath(ctx)), null)).join('\n'));
  return 0;
}
function tidyFix(ctx, [kind, ...options]) {
  if (!['imports', 'names'].includes(kind)) { console.log('gate tidy fix imports|names [write=yes]; the other kinds need a person to decide'); return 1; }
  const isWrite = options.includes('write=yes');
  if (isWrite && !ctx.state.active) {
    console.log('no task is open, so nothing was changed: gate start <task>, or gate start adhoc "clean the imports"');
    return 1;
  }
  const { files, done, left } = kind === 'imports' ? Y.importFixes(projectCode(ctx), everyText(ctx)) : Y.nameFixes(projectCode(ctx));
  const refused = files.flatMap(({ file, text }) => {
    const refusal = isWrite ? preEdit(ctx, { tool_input: { file_path: join(ctx.R, file) } }) : null;
    if (isWrite && !refusal) writeFileSync(join(ctx.R, file), text);
    return refusal ? [`${file} not changed: ${refusal}`] : [];
  });
  const isRefused = (line) => refused.some((each) => line.startsWith(`${each.split(' not changed: ')[0]}:`));
  const changed = done.filter((line) => !isRefused(line));
  console.log([...changed, ...left, ...refused, isWrite
    ? `${changed.length} fixed, ${left.length} left for you, ${refused.length} file(s) refused; now run the tests`
    : `${changed.length} can be fixed, ${left.length} left for you; nothing was changed. Add write=yes to change them`].join('\n'));
  return refused.length ? 1 : 0;
}
function namesCommand(ctx, args) {
  const found = args.includes('--all') ? everyNameProblem(ctx) : [...nameProblems(ctx), ...styleProblems(ctx)];
  console.log([`${projectGlossary(ctx).length} agreed word(s) in ${ctx.adapter.glossary || 'docs/GLOSSARY.md'}`, ...found, `${found.length} name(s) to change`].join('\n'));
  return found.length ? 1 : 0;
}
// step 7: a commit with app code also updates the handoff
export function handoffProblem(ctx, all = false) {
  const doc = ctx.adapter.handoff; if (!doc) return null;
  const names = gitOut(ctx.R, 'diff', all ? 'HEAD' : '--cached', '--name-only').split('\n').map((f) => norm(f.trim())).filter(Boolean);
  const code = names.filter((f) => Object.values(ctx.packs).some((p) => matches(f, p.codeGlobs) && !matches(f, p.ignoreGlobs)));
  if (!code.length || names.includes(doc)) return null;
  return `handoff: this commit changes app code (${code.slice(0, 4).join(', ')}) but not ${doc}. Add a line: what changed, why, and anything the next session must know, then stage it.`;
}
// v0.25.0: a document as this commit will have it: the staged text, or the file itself with commit -a; null when there is none
function committedText(context, file, all) {
  if (all && existsSync(join(context.R, file))) return readFileSync(join(context.R, file), 'utf8');
  const staged = spawnSync('git', ['show', `:./${norm(file)}`], { cwd: context.R, encoding: 'utf8', maxBuffer: GIT_OUTPUT_LIMIT });
  return staged.status === 0 ? staged.stdout : null;
}
const LIST_TIME_LIMIT = 60000;
// The setting "documented": each document names every line its command prints.
export function documentedProblems(context, all = false) {
  if (ruleAction(context, 'commit.documented') === 'off') return []; // a rule that is off must not cost a command
  const entries = context.adapter.documented ?? [];
  const wrong = settingProblem(entries);
  if (wrong) return [wrong];
  return entries.map((entry) => documentProblem(entry, committedText(context, entry.doc, all),
    spawnSync(entry.cmd, { cwd: context.R, encoding: 'utf8', shell: true, timeout: LIST_TIME_LIMIT }))).filter(Boolean);
}
// step 7: after a deploy, production is checked with the adapter's "watch" commands
export function watch(ctx) {
  const list = ctx.adapter.watch || []; const fails = [];
  for (const w of list) { const r = spawnSync(w.cmd, { cwd: ctx.R, encoding: 'utf8', shell: true, timeout: 120000 });
    if (r.status !== 0) fails.push(`${w.msg || w.cmd}: ${String((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-2).join(' / ').slice(0, 200)}`); }
  ctx.state.watch = { at: new Date().toISOString(), ok: !fails.length, fails, n: list.length }; writeJson(ctx.statePath, ctx.state);
  const p = join(ctx.R, LO(ctx).docs, 'watch.log'); mkdirSync(dirname(p), { recursive: true });
  appendFileSync(p, `${ctx.state.watch.at.slice(0, 16)} ${fails.length ? 'FAIL ' + fails.join(' | ') : `ok (${list.length} checks)`}\n`);
  return fails;
}

// v0.21.0: what a deploy should have in place; each problem is a rule of its own
const releaseProblems = (ctx) => [
  ['deploy.rollback', Release.rollbackProblem(ctx.adapter.rollback, ctx.state.rollback, Date.now())],
  ['deploy.checks', Release.checksProblem(ctx.adapter.watch || [])],
  ['deploy.speed', Release.speedProblem(ctx.adapter.speed, ctx.state.speed, ctx.state.deploy)],
];
const RELEASE_RUN = { encoding: 'utf8', shell: true, timeout: 600000, maxBuffer: GIT_OUTPUT_LIMIT };
const lastLines = (run) => `${run.stdout || ''}${run.stderr || ''}${run.error?.message || ''}`.trim().split('\n').slice(-3).join(' / ').slice(0, 300);
function recordRelease(ctx, name, ok, fails) {
  ctx.state = readJson(ctx.statePath, {}); // the command took a while: keep what others saved meanwhile
  ctx.state[name] = { at: new Date().toISOString(), ok, fails };
  writeJson(ctx.statePath, ctx.state);
  const log = join(ctx.R, LO(ctx).docs, 'watch.log');
  mkdirSync(dirname(log), { recursive: true });
  appendFileSync(log, `${ctx.state[name].at.slice(0, 16)} ${name} ${ok ? 'ok' : `FAIL ${fails.join(' | ')}`}\n`);
  return ok ? 0 : 1;
}
function rollbackCommand(ctx) {
  const settings = ctx.adapter.rollback || {};
  if (!settings.cmd || !settings.test) { console.log(`rollback.cmd and rollback.test are needed: ${Release.ROLLBACK_HELP}`); return 1; }
  const run = spawnSync(settings.test, { ...RELEASE_RUN, cwd: ctx.R });
  const ok = run.status === 0;
  console.log(ok ? 'gate rollback: the way back works' : `gate rollback: the way back did not work\n  ${lastLines(run)}`);
  return recordRelease(ctx, 'rollback', ok, ok ? [] : [lastLines(run)]);
}
function speedCommand(ctx) {
  const { cmd, limitMs } = ctx.adapter.speed || {};
  if (!cmd || !(limitMs > 0)) { console.log(`speed.cmd and speed.limitMs are needed: ${Release.SPEED_HELP}`); return 1; }
  const run = spawnSync(cmd, { ...RELEASE_RUN, cwd: ctx.R });
  const results = run.status === 0 ? Release.judgeSpeed(Release.readTimings(run.stdout), limitMs) : [{ ok: false, text: `the speed command did not finish: ${lastLines(run)}` }];
  if (!results.length) results.push({ ok: false, text: 'no timings: speed.cmd prints one "<request> <ms>" line per request' });
  results.forEach(({ text }) => console.log(`  ${text}`));
  const fails = results.filter((result) => !result.ok).map((result) => result.text);
  console.log(`gate speed: ${fails.length} of ${results.length} to fix`);
  return recordRelease(ctx, 'speed', !fails.length, fails);
}

// ---------- hub: what needs action, built only from what gate records, plus optional connectors ----------
const PROJECTS = () => join(HOME_GATE, 'projects.json');
export function remember(R) {
  const all = readJson(PROJECTS(), {}); const k = norm(resolve(R)); const day = new Date().toISOString().slice(0, 10);
  if (all[k]?.seen === day) return; all[k] = { name: basename(k), seen: day }; try { writeJson(PROJECTS(), all); } catch { /* read-only home */ }
}
// v0.8.3: a session started outside any gated repo (it cd's or git -C's into one) still has its turns charged to the repo it
// worked in: each hook that resolves a repo records it per session, and the stop hook falls back to it. Kept to the newest 200.
const SESSIONS = () => join(HOME_GATE, 'sessions.json');
export function sessionRepo(key, R) {
  const all = readJson(SESSIONS(), {});
  if (R === undefined) return all[key]?.R || null;
  const k = norm(resolve(R)); if (all[key]?.R === k) return k;
  all[key] = { R: k, at: new Date().toISOString().slice(0, 16) };
  const ks = Object.keys(all).sort((x, y) => (all[x].at < all[y].at ? 1 : -1)); for (const old of ks.slice(200)) delete all[old];
  try { writeJson(SESSIONS(), all); } catch { /* read-only home */ } return k;
}
// a connector is a command that prints JSON: [{title, project?, severity?: "high"|"normal", url?}]
function connectorItems(list, R) {
  const out = [];
  for (const c of list || []) {
    const r = spawnSync(c.cmd, { cwd: R, encoding: 'utf8', shell: true, timeout: 60000 });
    let items; try { items = JSON.parse(r.stdout || '[]'); } catch { items = null; }
    if (r.status !== 0 || !Array.isArray(items)) { out.push({ source: c.name, title: `connector ${c.name} failed`, severity: 'high' }); continue; }
    for (const i of items) out.push({ source: c.name, severity: i.severity || 'normal', title: String(i.title || '').slice(0, 200), url: i.url, project: i.project });
  }
  return out;
}
// v0.8.0: findings a review kept (left=) more than 30 days ago and not looked at since "gate left ok", so "left" is not a graveyard
export function leftFindings(ctx, now = Date.now()) {
  const p = join(ctx.R, LO(ctx).docs, 'reviews.log'); if (!existsSync(p)) return [];
  const cut = new Date(now - 30 * 86400000).toISOString().slice(0, 16); const seen = ctx.state.leftSeen || '';
  return readLog(p).filter((l) => l.slice(0, 16) < cut && l.slice(0, 16) > seen && l.includes('; left: ')).map((l) => l.split('; left: ')[1].split('; decay: ')[0]);
}
// ---------- audit findings (v0.18.0, owner 2026-12-17) ----------
// What an audit, QA run or review turns up is a finding the gate tracks, not a line in a document: it belongs to a task,
// gate done refuses while that task has one open, a push or deploy refuses one with no open task to fix it, and it closes
// only on proof the gate checks itself (a test's output in this session, a file that changed). Dropping one as not a flaw
// is the owner's call at their own terminal. The log is append-only lines (merge=union), folded in order.
export const FINDING_SEV = ['high', 'normal', 'low'];
export const findingsPath = (ctx) => join(ctx.R, LO(ctx).docs, 'findings.jsonl');
export function findings(ctx) {
  const out = {};
  for (const l of readLines(findingsPath(ctx))) { let e; try { e = JSON.parse(l); } catch { continue; } if (!e?.id) continue;
    if (e.op === 'add' && !out[e.id]) out[e.id] = { id: e.id, sev: e.sev, src: e.src, text: e.text, task: e.task, at: e.at, status: 'open' };
    else if (out[e.id] && e.op === 'move') out[e.id].task = e.task;
    else if (out[e.id] && (e.op === 'fix' || e.op === 'drop')) Object.assign(out[e.id], { status: e.op === 'fix' ? 'fixed' : 'dropped', closedAt: e.at, proof: e.proof, why: e.why, by: e.by });
    else if (out[e.id] && e.op === 'reopen') Object.assign(out[e.id], { status: 'open', why: e.why }); }
  return out;
}
export const openFindings = (ctx) => Object.values(findings(ctx)).filter((f) => f.status === 'open');
// the task a new finding belongs to: the open task (an ad hoc one by its start time, so the next ad hoc task is not it)
export const taskKey = (a) => (a ? (a.id === 'adhoc' ? `adhoc@${a.at}` : a.id) : null);
function logFinding(ctx, e) { const p = findingsPath(ctx); mkdirSync(dirname(p), { recursive: true });
  appendFileSync(p, JSON.stringify({ at: new Date().toISOString().slice(0, 16), ...e }) + '\n'); ensureAttrs(ctx.R, LO(ctx).docs); }
// a finding is owned while its task is the open one or a registry task not done yet
export function findingOwned(ctx, f) {
  if (f.task && f.task === taskKey(ctx.state.active)) return true;
  const x = f.task && !f.task.startsWith('adhoc@') ? groupOf(ctx.reg, f.task) : null; return !!(x && !taskDone(ctx, x.t));
}
// push: every open finding has a task that will fix it; deploy: and no high one is open
export function findingProblems(ctx, deploy = false) {
  const p = [];
  for (const f of openFindings(ctx)) {
    if (!findingOwned(ctx, f)) p.push(`finding ${f.id} (${f.sev}) is open with no open task to fix it (its task ${f.task || 'none'} is closed): gate finding move ${f.id} task=<planned task>, or fix it`);
    else if (deploy && f.sev === 'high') p.push(`finding ${f.id} (high) is open: fix it before a deploy (gate finding fix ${f.id} proof="<check>")`);
  }
  return p;
}
// the owner, at their own terminal (never inside a coding agent): the same test gate allow uses
export function ownerAtTerminal({ tty = !!process.stdin.isTTY, env = process.env } = {}) {
  if (!tty) return 'needs the owner at an interactive terminal; nothing was written';
  const ag = agentRuntime(env); return ag ? `refused: it is running inside a coding agent (${ag} is set); the owner runs it in their own terminal` : null;
}
export function findingCmd(ctx, args, { tty = !!process.stdin.isTTY, env = process.env, typed = null, transcript = undefined } = {}) {
  const [op, id, ...rest] = args; const o = kv(rest); const all = findings(ctx); const f = all[id]; const by = whoSlug(excuseOwner(ctx));
  const use = 'gate finding add <id> sev=high|normal|low src="<audit or run>" text="<what is wrong>" [task=<task>]\n  gate finding fix <id> proof="<check>; <check>"   (checks: ' + Object.keys(PROOF_KINDS).join(', ') + ')\n  gate finding move <id> task=<task>\n  gate finding drop <id> why="<why it is not a flaw>"   (owner, own terminal)\n  gate finding reopen <id> why="<what came back>"\n  gate findings [--all]';
  if (op === 'add') {
    if (!id || !/^[\w.-]{2,60}$/.test(id)) return { code: 1, out: 'a finding id is 2-60 letters, digits, dot, dash or underscore\n' + use };
    if (f) return { code: 1, out: `finding ${id} exists (${f.status})` };
    if (!FINDING_SEV.includes(o.sev)) return { code: 1, out: `sev= is one of ${FINDING_SEV.join(', ')}` };
    if (String(o.text || '').trim().length < 12 || !String(o.src || '').trim()) return { code: 1, out: 'give src= (which audit or run found it) and text= (what is wrong, 12+ characters)' };
    const task = o.task || taskKey(ctx.state.active);
    if (!task) return { code: 1, out: 'no open task: open the task doing the audit first (gate start), or name one with task=<task>' };
    if (o.task && !groupOf(ctx.reg, o.task)) return { code: 1, out: `task ${o.task} is not in the registry` };
    logFinding(ctx, { op: 'add', id, sev: o.sev, src: String(o.src).slice(0, 120), text: String(o.text).replace(/\s+/g, ' ').slice(0, 300), task, by });
    return { code: 0, out: `finding ${id} (${o.sev}) open, owned by ${task}` };
  }
  if (!['fix', 'move', 'drop', 'reopen'].includes(op)) return { code: 1, out: use };
  if (!f) return { code: 1, out: `no finding ${id || ''} (gate findings lists them)` };
  if (op === 'reopen') { if (f.status === 'open') return { code: 1, out: `finding ${id} is open` };
    if (String(o.why || '').trim().length < 8) return { code: 1, out: 'gate finding reopen <id> why="<what came back>"' };
    logFinding(ctx, { op: 'reopen', id, why: o.why, by }); return { code: 0, out: `finding ${id} open again` }; }
  if (f.status !== 'open') return { code: 1, out: `finding ${id} is ${f.status}` };
  if (op === 'move') { if (!o.task || !groupOf(ctx.reg, o.task)) return { code: 1, out: 'gate finding move <id> task=<a task in the registry>' };
    const x = groupOf(ctx.reg, o.task); if (taskDone(ctx, x.t)) return { code: 1, out: `task ${o.task} is done; give the finding to a task still open` };
    logFinding(ctx, { op: 'move', id, task: o.task, by }); return { code: 0, out: `finding ${id} now owned by ${o.task}` }; }
  if (op === 'fix') {
    const items = splitProof('proof: ' + String(o.proof || '')).items;
    if (!items.length) return { code: 1, out: `gate finding fix ${id} proof="<check>; <check>": what shows it is fixed, checked by the gate (${Object.keys(PROOF_KINDS).join(', ')}); a test's output is the usual one: output "<a line the passing run printed>"` };
    const res = checkProofs(ctx.R, items, transcript === undefined ? currentTranscript(ctx.R) : transcript), bad = res.filter((r) => r.why);
    if (bad.length) return { code: 1, out: `finding ${id} not closed: ${bad.map((r) => `"${r.it}" does not hold: ${r.why}`).join('; ')}` };
    logFinding(ctx, { op: 'fix', id, proof: items.join('; ').slice(0, 300), by }); return { code: 0, out: `finding ${id} fixed (proof checked: ${items.length})` };
  }
  // drop: calling a finding no flaw is a skip, so only the owner may do it
  const no = ownerAtTerminal({ tty, env }); if (no) return { code: 1, out: `gate finding drop ${no}. Explain to the owner why ${id} is not a flaw and ask them to run: gate finding drop ${id} why="<reason>"` };
  if (String(o.why || '').trim().length < 12) return { code: 1, out: 'gate finding drop <id> why="<why it is not a flaw, 12+ characters>"' };
  const t = typed ?? askLine(`Type the finding id to drop ${id} as not a flaw:`, '');
  if (String(t).trim() !== id) return { code: 1, out: 'the typed id does not match; nothing was written' };
  logFinding(ctx, { op: 'drop', id, why: String(o.why).slice(0, 300), by: 'owner' }); return { code: 0, out: `finding ${id} dropped by the owner` };
}
export function findingsList(ctx, all = false) {
  const list = Object.values(findings(ctx)).filter((f) => all || f.status === 'open');
  list.sort((a, b) => FINDING_SEV.indexOf(a.sev) - FINDING_SEV.indexOf(b.sev) || String(a.at).localeCompare(String(b.at)));
  return list.map((f) => `${f.id} [${f.sev}${f.status === 'open' ? '' : ', ' + f.status}] ${f.text} (src ${f.src}; task ${f.task}${f.status === 'open' && !findingOwned(ctx, f) ? ', unowned' : ''})`);
}
// v0.18.0: in owner mode a scan marker (gate-ok:, fw-ok:) on a line lifts a rule only when the owner approved that line
export const LINE_GRANTS = () => join(HOME_GATE, 'approved-lines.json');
// A pre-commit hook may scan a snapshot of the index in a temp folder (GIT_WORK_TREE=<snapshot>, GIT_DIR=<repo>/.git):
// key the grant to the real repo then, or no approved line would ever match inside the hook.
export const grantRepo = (R, env = process.env) => {
  const gd = env.GIT_DIR, wt = env.GIT_WORK_TREE;
  if (gd && wt && basename(gd) === '.git' && norm(resolve(wt)).toLowerCase() === norm(resolve(R)).toLowerCase()) return dirname(resolve(gd));
  return R;
};
export const lineKey = (R, file, text, env = process.env) => createHash('sha1').update(`${norm(grantRepo(R, env))}|${file}|${String(text).trim()}`).digest('hex').slice(0, 16);
export const lineApproved = (ctx, file, text) => excuseMode(ctx) !== 'owner' || readJson(LINE_GRANTS(), []).some((g) => g.key === lineKey(ctx.R, file, text));
export function markerLines(ctx) {
  const out = []; for (const pack of Object.values(ctx.packs)) for (const f of listFiles(ctx.R, pack.codeGlobs, pack.ignoreGlobs)) {
    readFileSync(join(ctx.R, f), 'utf8').split('\n').forEach((l, i) => { if (l.includes('gate-ok:') || l.includes('fw-ok:')) out.push({ file: f, line: i + 1, text: l }); }); }
  return out;
}
export function allowLines(ctx, { tty = !!process.stdin.isTTY, env = process.env, typed = null } = {}) {
  const no = ownerAtTerminal({ tty, env }); if (no) return { error: `gate allow lines ${no}` };
  const g = readJson(LINE_GRANTS(), []), have = new Set(g.map((x) => x.key));
  const todo = markerLines(ctx).filter((m) => !have.has(lineKey(ctx.R, m.file, m.text)));
  if (!todo.length) return { ok: 'every marker line here is approved' };
  const t = typed ?? askLine(`${todo.map((m) => `${m.file}:${m.line} ${m.text.trim().slice(0, 140)}`).join('\n')}\nType "approve ${todo.length}" to let these ${todo.length} line(s) lift the scan rules they name:`, '');
  if (String(t).trim() !== `approve ${todo.length}`) return { error: 'the typed words do not match; nothing was written' };
  for (const m of todo) g.push({ repo: norm(ctx.R), file: m.file, key: lineKey(ctx.R, m.file, m.text), at: new Date().toISOString().slice(0, 16) });
  mkdirSync(HOME_GATE, { recursive: true }); writeJson(LINE_GRANTS(), g); return { ok: `${todo.length} marker line(s) approved for ${basename(ctx.R)}` };
}
export function projectStatus(ctx, now = Date.now()) {
  const fns = Object.values(ctx.reg.functions); const counts = Object.fromEntries(STATUSES.map((s) => [s, fns.filter((f) => f.status === s).length]));
  const a = ctx.state.active; const n = next(ctx); const L = ledger(ctx);
  const week = new Date(now - 7 * 86400000).toISOString().slice(0, 16);
  const b = taskBudget(ctx); const spent = b ? L.filter((r) => r.task === b.id).reduce((s, r) => s + (r.cost || 0), 0) + teamSpent(ctx, (r) => r.task === b.id) : 0;
  const ex = join(ctx.R, ctx.adapter.excuses || `${LO(ctx).docs}/excuses.log`);
  const month = new Date(now - 30 * 86400000).toISOString().slice(0, 16);
  const excuses30 = readLog(ex).filter((l) => l.slice(0, 16) >= month);
  const excuses = excuses30.filter((l) => l.slice(0, 16) >= week);
  const head = gitOut(ctx.R, 'rev-parse', 'HEAD'); const rv = ctx.state.review;
  const unreviewed = ctx.adapter.review === true && head ? (rv?.head ? Number(gitOut(ctx.R, 'rev-list', '--count', `${rv.head}..HEAD`) || 0) : -1) : 0;
  // an older fw.json adapter has no handoff key: the hub still watches docs/HANDOFF.md if it exists
  const hfile = ctx.adapter.handoff || (existsSync(join(ctx.R, 'docs/HANDOFF.md')) ? 'docs/HANDOFF.md' : null);
  const hp = hfile && join(ctx.R, hfile);
  const s = {
    name: basename(ctx.R), path: norm(ctx.R), open: a ? a.id : null, next: n ? `${n.t.id} (${n.t.title})` : null, functions: counts,
    budget: b?.budget ? { task: b.id, spent, budget: b.budget } : null, spendWeek: L.filter((r) => r.at >= week).reduce((x, r) => x + (r.cost || 0), 0),
    audit: auditProblem(ctx, now) || 'current', excusesWeek: excuses.length, excusesByCheck: excuseCounts(excuses), excusesByCheck30: excuseCounts(excuses30), lastExcuse: excuses.at(-1) || null,
    mode: teamMode(ctx) ? 'team' : 'solo', claims: teamMode(ctx) ? claims(ctx) : [], unreviewed, handoffFile: hfile, handoffDays: hp && existsSync(hp) ? Math.floor((now - statSync(hp).mtimeMs) / 86400000) : null,
    deploy: ctx.state.deploy || null, watch: ctx.state.watch || null, leftOld: leftFindings(ctx, now),
    findings: (() => { const o = openFindings(ctx); return { open: o.length, high: o.filter((f) => f.sev === 'high').length, unowned: o.filter((f) => !findingOwned(ctx, f)).length }; })(),
  };
  const act = [];
  if (s.budget && s.spent > 0.8 * s.budget.budget) act.push({ severity: 'high', title: `task ${s.budget.task} spent ${spent} of ${s.budget.budget} tokens` });
  if (s.deploy && (!s.watch || s.watch.at < s.deploy.at)) act.push({ severity: 'high', title: `deployed ${s.deploy.at.slice(0, 16)} and production not checked since (gate watch)` });
  if (s.watch && !s.watch.ok) act.push({ severity: 'high', title: `production check failing: ${s.watch.fails[0]}` });
  if (s.audit !== 'current' && (s.deploy || ctx.adapter.deployMatch)) act.push({ severity: 'normal', title: `security audit: ${s.audit}` });
  if (unreviewed) act.push({ severity: 'normal', title: unreviewed < 0 ? 'no review recorded yet' : `${unreviewed} commit(s) not reviewed` });
  { const ux = unseenExcuses(ctx); if (ux.length) act.push({ severity: 'high', title: `${ux.length} gate(s) lifted by an agent, not yet seen: gate excuses, then gate excuses --seen` }); }
  if (s.handoffDays === null && ctx.adapter.handoff) act.push({ severity: 'normal', title: `${ctx.adapter.handoff} is missing` });
  // v0.8.0: a stale handoff misleads the next session as much as a missing one
  else if (s.handoffDays > (ctx.adapter.handoffDays || 7)) act.push({ severity: 'normal', title: `${s.handoffFile} is ${s.handoffDays} days old; bring it up to date` });
  if (s.findings?.unowned) act.push({ severity: 'high', title: `${s.findings.unowned} open finding(s) have no open task to fix them: gate findings, then gate finding move <id> task=<task>` });
  if (s.findings?.open) act.push({ severity: s.findings.high ? 'high' : 'normal', title: `${s.findings.open} audit finding(s) open${s.findings.high ? ` (${s.findings.high} high)` : ''}: gate findings` });
  if (s.leftOld.length) act.push({ severity: 'normal', title: `${s.leftOld.length} review finding(s) left over 30 days ago, e.g. "${s.leftOld[0].slice(0, 80)}": fix them, or keep them with gate left ok why="<reason>"` });
  // flagged per check, not repo-wide, so the check that keeps getting overridden names itself (v0.7.3)
  // v0.8.0: also over a rolling 30 days, so a check overridden twice every week still names itself, and per task
  // "unknown" is a GATE_OK line from before 0.7.3 (no refused=): there is no check to name, so it raises no flag
  for (const [k, c30] of Object.entries(s.excusesByCheck30)) { if (k === 'none' || k === 'unknown') continue; const c = s.excusesByCheck[k] || 0;
    const n = c >= 3 ? c : c30 >= 4 ? c30 : 0; if (!n) continue; const when = c >= 3 ? 'this week' : 'in 30 days';
    act.push({ severity: 'normal', title: k === 'adhoc' ? `${n} ad hoc tasks ${when}; plan recurring work as real tasks with a budget`
      : `${k} overridden ${n} times ${when}; fix the check or its test` }); }
  if (a) { const n = excuses30.filter((l) => / gate /.test(l.slice(16, 22)) && l.includes(` task=${a.id} `)).length;
    if (n >= 3) act.push({ severity: 'high', title: `task ${a.id} has needed ${n} overrides; re-plan it or fix what keeps refusing it` }); }
  if (isLateInstall(ctx)) act.push({ severity: 'normal',
    title: 'this project had code before the gate: gate tidy shows what to clean, gate tidy plan writes the order' });
  s.action = act.concat(connectorItems(ctx.adapter.hub?.connectors, ctx.R));
  return s;
}
export function hub({ all = false, R = findRoot(), now = Date.now() } = {}) {
  const roots = all ? Object.keys(readJson(PROJECTS(), {})) : R ? [R] : [];
  const projects = [];
  for (const r of roots) { if (!findRoot(r)) continue; try { projects.push(projectStatus(load(r), now)); } catch (e) { projects.push({ name: basename(r), path: norm(r), error: e.message, action: [{ severity: 'high', title: 'gate cannot load this project: ' + e.message }] }); } }
  const global = connectorItems(readJson(join(HOME_GATE, 'hub.json'), {}).connectors, process.cwd());
  for (const g of global) { const p = projects.find((x) => g.project && x.name.toLowerCase() === String(g.project).toLowerCase()); (p ? p.action : (projects.shared = projects.shared || [])).push(g); }
  return { at: new Date(now).toISOString().slice(0, 16), projects, shared: projects.shared || [] };
}
export function hubText(h) {
  const L = [`gate hub ${h.at}`]; const mark = (i) => `  ${i.severity === 'high' ? '!' : '-'} ${i.title}${i.source ? ` [${i.source}]` : ''}${i.url ? ' ' + i.url : ''}`;
  const sorted = [...h.projects].sort((x, y) => y.action.filter((i) => i.severity === 'high').length - x.action.filter((i) => i.severity === 'high').length || y.action.length - x.action.length);
  for (const p of sorted) {
    L.push('', `${p.name}  ${p.path}`);
    if (p.error) { L.push(...p.action.map(mark)); continue; }
    L.push(`  ${p.mode === 'team' ? 'team mode; ' : ''}work: ${p.open ? 'open ' + p.open : 'nothing open'}${p.next ? '; next ' + p.next : ''}; functions ${STATUSES.map((s) => `${s} ${p.functions[s]}`).filter((x) => !x.endsWith(' 0')).join(', ') || 'none'}`);
    if (p.claims?.length) L.push(`  claims: ${p.claims.map((c) => `${c.task} by ${c.who} (${c.branch}, ${c.at.slice(0, 10)})`).join('; ')}`);
    L.push(`  tokens: ${p.budget ? `${p.budget.task} ${p.budget.spent}/${p.budget.budget}, ` : ''}${p.spendWeek} this week; excuses this week ${p.excusesWeek}${p.excusesWeek ? ` (${Object.entries(p.excusesByCheck || {}).map(([k, c]) => `${k} ${c}`).join(', ')})` : ''}`);
    L.push(`  release: audit ${p.audit === 'current' ? 'current' : 'not current'}; deploy ${p.deploy ? p.deploy.at.slice(0, 16) : 'none'}; production ${p.watch ? (p.watch.ok ? 'ok ' : 'FAILING ') + p.watch.at.slice(0, 16) : 'not checked'}; handoff ${p.handoffDays === null ? 'none' : p.handoffDays + 'd old'}`);
    L.push(p.action.length ? '  needs action:' : '  needs action: nothing', ...p.action.map(mark));
  }
  if (h.shared.length) L.push('', 'not tied to a project:', ...h.shared.map(mark));
  if (!h.projects.length) L.push('no projects yet: run gate init in one (gate hub --all lists every project gate has seen)');
  return L.join('\n');
}

// ---------- install / init ----------
function copyDir(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const n of readdirSync(src)) { if (n === 'test' || n.startsWith('.')) continue; const s = join(src, n), d = join(dst, n);
    if (statSync(s).isDirectory()) copyDir(s, d); else copyFileSync(s, d); }
}
export function install(settingsPath = join(dirname(HOME_GATE), 'settings.json')) {
  if (resolve(FW) !== resolve(HOME_GATE)) copyDir(FW, HOME_GATE);
  const node = `node "${norm(join(HOME_GATE, 'gate.mjs'))}" hook`;
  const s = readJson(settingsPath, {}); s.hooks = s.hooks || {};
  const want = { PreToolUse: [['Write|Edit|MultiEdit|NotebookEdit', 'pre-edit'], ['Bash|PowerShell', 'pre-bash'], [TOKENS_MATCHER, 'tokens']], PostToolUse: [['mcp__.*__list_sessions', 'tokens']], Stop: [[null, 'stop']], SubagentStop: [[null, 'subagent-stop']], SessionStart: [[null, 'session']] };
  for (const [ev, list] of Object.entries(want)) {
    s.hooks[ev] = (s.hooks[ev] || []).filter((h) => !(h.hooks || []).some((x) => /(?:fw|gate)\.mjs" hook /.test(String(x.command))));
    for (const [matcher, name] of list) s.hooks[ev].push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: `${node} ${name}`, timeout: name === 'pre-bash' ? 900 : name === 'tokens' ? 10 : 30 }] });
  }
  // Claude Code compacts on its own once the context reaches this many tokens (docs: env-vars, CLAUDE_CODE_AUTO_COMPACT_WINDOW, min 100000)
  s.env = s.env || {}; if (!s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW || s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW === '200000') s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = String(AUTO_COMPACT);
  if (existsSync(settingsPath)) copyFileSync(settingsPath, settingsPath + '.bak-gate');
  writeJson(settingsPath, s); noteHooked('claude', settingsPath);
  return settingsPath;
}
// v0.11.0: the token rules see reads, shell calls, web, subagents and browser reads and screenshots
export const TOKENS_MATCHER = 'Read|Grep|Bash|PowerShell|WebFetch|WebSearch|Agent|Task|mcp__.*__(get_page_text|read_page|computer|browser_batch|start_session|list_sessions)';
// v0.11.0 setup: a few questions (or flags) that write the user layer, or the managed layer for an admin. It never copies
// files or touches settings.json: install does that. Questions are asked only at a terminal; anywhere else the defaults stand.
export function parseBudget(v) {
  const m = /^day=(\d+(?:\.\d+)?)([kKmM]?)$/.exec(String(v || '')); if (!m) return null;
  return Math.round(Number(m[1]) * ({ k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1));
}
function askLine(q, def) {
  process.stdout.write(`${q} [${def}] `); const b = Buffer.alloc(256); let line = '';
  try { for (;;) { const n = readSync(0, b, 0, 1, null); if (!n) break; const ch = b.toString('utf8', 0, n); if (ch === '\n') break; line += ch; } } catch { return def; }
  return line.trim() || def;
}
export function setup(args, { install: inst = false } = {}) {
  const f = {}; for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '--yes' || a === '-y') f.yes = true; else if (a.startsWith('--')) { const e = a.indexOf('='); if (e > 0) f[a.slice(2, e)] = a.slice(e + 1); else f[a.slice(2)] = args[++i]; } }
  const ask = !f.yes && process.stdin.isTTY;
  const q = (k, text, def) => (f[k] !== undefined ? String(f[k]) : ask ? askLine(text, def) : def);
  const role = q('role', 'Who is this for: solo, team or admin (writes the organisation layer)?', 'solo');
  if (!['solo', 'team', 'admin'].includes(role)) { console.log(`gate setup: role ${role} is not solo, team or admin`); return 1; }
  // a rerun keeps earlier answers: the defaults come from the file it writes
  const target = role === 'admin' ? managedPath() : join(HOME_GATE, 'config.json'); const c = readJson(target, {});
  const profile = q('profile', `Profile (${Object.keys(PROFILES).join(', ')})?`, c.profile || (role === 'team' ? 'team' : 'solo'));
  if (!PROFILES[profile]) { console.log(`gate setup: unknown profile ${profile}; pick one of ${Object.entries(PROFILES).map(([k, v]) => `${k} (${v.about})`).join('; ')}`); return 1; }
  const tokens = q('tokens', 'Token rules: on (fix calls) or watch (log only, then gate learn)?', c.rules?.['tokens.*'] === 'observe' ? 'watch' : 'on');
  if (!['on', 'watch'].includes(tokens)) { console.log(`gate setup: --tokens is on or watch, not ${tokens}`); return 1; }
  const budgetRaw = q('budget', 'Daily token budget, e.g. day=3M (none to skip)?', c.budgets?.day ? `day=${c.budgets.day}` : 'none');
  const day = budgetRaw === 'none' ? null : parseBudget(budgetRaw);
  if (budgetRaw !== 'none' && !day) { console.log(`gate setup: budget is day=<number>[k|M], e.g. day=3M, not ${budgetRaw}`); return 1; }
  const excuses = q('excuses', 'Who may lift a gate: agent (only with evidence, you see each one next session) or owner (only you, with gate allow)?', c.excuseMode || 'agent');
  if (!['agent', 'owner'].includes(excuses)) { console.log(`gate setup: --excuses is agent or owner, not ${excuses}`); return 1; }
  const stack = f.stack !== undefined ? String(f.stack) : null;
  c.profile = profile; c.excuseMode = excuses;
  if (day) c.budgets = { ...(c.budgets || {}), day };
  if (stack) c.stack = stack;
  c.rules = { ...(c.rules || {}) };
  if (tokens === 'watch') c.rules['tokens.*'] = 'observe'; else if (c.rules['tokens.*'] === 'observe') delete c.rules['tokens.*'];
  if (!Object.keys(c.rules).length) delete c.rules;
  try { mkdirSync(dirname(target), { recursive: true }); writeJson(target, c); } catch (e) { console.log(`gate setup: could not write ${norm(target)}: ${e.message}${role === 'admin' ? ' (the organisation layer needs an administrator)' : ''}`); return 1; }
  console.log(`gate setup: profile ${profile}, excuses ${excuses}, token rules ${tokens === 'watch' ? 'watch (log only; gate learn after 5 sessions)' : 'on'}${day ? `, daily budget ${day.toLocaleString('en-US')} tokens` : ''}${stack ? `, stack ${stack}` : ''}; written to ${norm(target)}${inst ? '' : ' (hooks unchanged; gate install registers them)'}`);
  return 0;
}
export function init(R) {
  const packs = detect(R);
  if (existsSync(join(R, '.claude', 'fw.json'))) return { exists: true, packs };
  const p = join(R, '.claude', 'gate.json');
  if (existsSync(p)) return { exists: true, packs };
  writeJson(p, { $schema: SCHEMA_URL, version: 1, packs: Object.keys(packs), bases: packs, registry: 'docs/gate/registry.json', evidence: 'docs/gate/evidence.jsonl', excuses: 'docs/gate/excuses.log', deployMatch: null, scanOnCommit: true, screenCode: [], study: true, review: true, handoff: 'docs/HANDOFF.md', standards: [], watch: [], audit: {}, hub: { connectors: [] }, actors: { file: 'docs/ACTORS.md', extra: [] }, override: {} });
  ensureAttrs(R, 'docs/gate');
  if (!existsSync(join(R, 'docs/gate/registry.json'))) writeJson(join(R, 'docs/gate/registry.json'), { version: 1, features: [], functions: {} });
  // v0.8.2: local state and test output stay out of git; gate's own logs stay in even where *.log is ignored
  const gi = join(R, '.gitignore'); let cur = existsSync(gi) ? readFileSync(gi, 'utf8') : ''; const has = (l) => cur.split(/\r?\n/).includes(l);
  const add = ['.claude/gate/', '.claude/gate.local.json', '.ci/', ...(/^\*\.log$/m.test(cur) ? ['!docs/gate/*.log'] : [])].filter((l) => !has(l));
  if (add.length) appendFileSync(gi, (cur.endsWith('\n') || !cur ? '' : '\n') + '# mettlegate: local state, test output, own logs\n' + add.join('\n') + '\n');
  const af = join(R, 'docs/ACTORS.md');
  if (!existsSync(af)) { mkdirSync(dirname(af), { recursive: true }); writeFileSync(af, '# Who uses this project\n\nWritten by gate init. One row per kind of user (people, agents or other systems). A task whose functions name an actor not listed here is refused.\n\n| Actor | What they do |\n|-------|--------------|\n'); }
  // a project with no code yet has nothing to clean later: new code is checked as it is written
  const ctx = load(R);
  const hasCode = hasAppCode(ctx);
  if (hasCode === false) saveTidyRecord(R, tidyRecordPath(ctx), Object.fromEntries(Y.KINDS.map(({ key }) => [key, 0])));
  return { exists: false, packs, hasCode };
}

// ---------- CLI ----------
// v0.19.0: rules a command checks itself; prints what they say and returns true when one refuses
function refusedByRules(ctx, findings) {
  ctx.notes = [];
  const refusals = findings.map(([id, message]) => rule(ctx, id, message)).filter(Boolean);
  [...ctx.notes, ...refusals].forEach((text) => console.log(text));
  return refusals.length > 0;
}
function taskProofProblems(ctx, task) {
  const globs = [...F.SCREEN_TESTS, ...(ctx.adapter.screenTests || [])];
  const isScreenTest = (ctx.adapter.screenCode || []).length ? (file) => matches(file, globs) : null;
  const codeOf = (fn) => (fn.code || []).map((file) => ({ file, path: join(ctx.R, file) })).filter(({ path }) => existsSync(path) && statSync(path).isFile())
    .map(({ file, path }) => ({ file, text: readFileSync(path, 'utf8') }));
  return (task.functions || []).flatMap((id) => {
    const fn = ctx.reg.functions[id] || {};
    return [...F.proofProblems(id, fn, isScreenTest), ['spec.outage', O.outageProblem(id, fn, codeOf(fn))]];
  });
}
function testFirstFinding(ctx, id) {
  const fn = ctx.reg.functions[id] || {};
  const tests = (fn.criteria || []).filter((c) => ctx.packs[parseTest(c.test)?.pack]).map((c) => ({ id: c.id, hash: critHash(c) }));
  return ['test.first', TF.testFirstProblem(id, fn, tests)];
}
function questionCommand(ctx, [taskId, ...fields], save) {
  const found = groupOf(ctx.reg, taskId);
  if (!found) { console.log('gate question <task> [ask="..." rec="..." | none="<why none>"]'); return 1; }
  const problem = fields.length ? P.addQuestion(found.t, kv(fields)) : null;
  if (problem) { console.log(problem); return 1; }
  save();
  console.log([`${taskId}: ${P.listQuestions(found.t).length} question(s)`, ...P.listQuestions(found.t)].join('\n'));
  return 0;
}
function answerCommand(ctx, [taskId, number, ...answer], save) {
  const found = groupOf(ctx.reg, taskId);
  const problem = found && Number(number) ? P.answerQuestion(found.t, Number(number), answer.join(' ')) : 'gate answer <task> <n> yes|"<answer>"';
  if (problem) { console.log(problem); return 1; }
  save();
  console.log(P.listQuestions(found.t)[number - 1]);
  return 0;
}
function kv(args) { const o = {}; for (const a of args) { const i = a.indexOf('='); if (i > 0) o[a.slice(0, i)] = a.slice(i + 1); } return o; }
// text that cannot be read is named, never taken for an empty call
function readStdin() {
  try { return JSON.parse(readFileSync(0, 'utf8') || '{}') || { unreadable: 'it is empty' }; }
  catch (error) { return { unreadable: error.message }; }
}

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
  if (!s.active) { console.log('open a task first (gate start)'); return 1; }
  const tp = currentTranscript(ctx.R); const q = s.qa[suite] = s.qa[suite] || {};
  // one shared mark: tokens since the last qa call (any suite) go to this suite only, so interleaved suites never pay twice
  if (s.qaLine == null) s.qaLine = tp ? transcriptTokens(tp, Infinity).lines : 0;
  if (o.tool) q.tool = o.tool.split(',');
  if (o.budget) { const n = Number(o.budget); if (q.budget && n > q.budget) { if (!o.why || o.why.length < 15) { console.log('a raise needs why="<cause and fix>"'); return 1; }
      appendFileSync(join(ctx.R, LO(ctx).docs, 'IMPROVEMENTS.md'), `- ${new Date().toISOString().slice(0, 10)} qa ${suite}: budget ${q.budget} -> ${n}. ${o.why}\n`); } q.budget = n; }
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
    appendFileSync(join(ctx.R, LO(ctx).docs, 'IMPROVEMENTS.md'), `- ${at.slice(0, 10)} qa ${suite} ${mode}: method flaw (exit ${code}); full runs blocked until the tool is fixed and a pilot passes. ${out.trim().split('\n').slice(-1)[0].slice(0, 200)}\n`); }
  (q.runs = q.runs || []).push({ mode, hash, code, at, spent });
  // a run can take an hour; other gate calls (budget raises, ledger) may have saved state meanwhile: merge only this suite back
  const fresh = readJson(ctx.statePath, {}); fresh.qa = fresh.qa || {}; fresh.qa[suite] = q; fresh.qaLine = s.qaLine; writeJson(ctx.statePath, fresh); ctx.state = fresh;
  console.log(out.trim().split('\n').slice(-Number(o.lines || 15)).join('\n'));
  console.log(`qa ${suite} ${mode}: exit ${code} (${code === 0 ? 'clean' : code === 1 ? 'app flaws found, see the report' : 'METHOD FLAW: fix the tool now, then pilot again'}); spent ${spent ?? '?'} of ${q.budget}; log ${norm(relative(ctx.R, log))}`);
  return ok ? 0 : 3;
}

// v0.8.2: agents run "cd <repo> && ..." or "git -C <repo> ..." from another folder; the gates follow them into that repo
export function cmdCwd(cwd, cmd) {
  const m = cmd.match(/^\s*(?:cd|pushd|Set-Location)\s+(?:\/d\s+)?("[^"]+"|'[^']+'|[^\s;&|]+)\s*(?:&&|;|\n)/) || cmd.match(/\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)/);
  if (!m) return null; const d = resolve(cwd, m[1].replace(/^(['"])(.*)\1$/, '$2'));
  try { return statSync(d).isDirectory() ? d : null; } catch { return null; }
}
// v0.14.0: other agents. install --agent=gemini|codex|antigravity|claude|all writes each agent's hook file (a .bak-gate copy first).
// all = Claude Code plus every other agent whose config folder exists. Returns [{ agent, path }].
const agentHome = () => process.env.GATE_AGENT_HOME || homedir();
export function installAgents(list) {
  if (resolve(FW) !== resolve(HOME_GATE)) copyDir(FW, HOME_GATE);
  const node = `node "${norm(join(HOME_GATE, 'gate.mjs'))}" hook`, home = agentHome(), done = [];
  const want = list.includes('all') ? ['claude', ...A.OTHER.filter((a) => existsSync(A.agentDir(a, home)))] : list;
  for (const a of want) {
    if (a === 'claude') { done.push({ agent: a, path: norm(install(process.env.GATE_AGENT_HOME ? A.agentPath('claude', home) : undefined)) }); continue; }
    const p = A.agentPath(a, home); mkdirSync(dirname(p), { recursive: true });
    if (existsSync(p)) copyFileSync(p, p + '.bak-gate');
    writeJson(p, A.withHooks(a, readJson(p, {}), node)); noteHooked(a, p); done.push({ agent: a, path: p });
  }
  return done;
}
// gate agents: each agent, its hook file, and whether gate is in it
export function agentsReport() {
  const home = agentHome();
  return A.AGENTS.map((a) => { const p = A.agentPath(a, home), there = existsSync(p);
    return `${A.NAMES[a].padEnd(12)} ${there ? (A.hooked(a, readJson(p, {})) ? 'hooked    ' : 'not hooked') : 'no config '} ${p}`; }).join('\n');
}
// gate githooks [--remove]: pre-commit and pre-push run gate's commit and push checks, for an agent with no hooks or a human at a terminal.
// A hook gate did not write is left alone and named. Returns { dir, wrote, kept, removed }.
export function githooks(R, { remove = false } = {}) {
  const hp = gitOut(R, 'config', '--get', 'core.hooksPath'), dir = hp ? resolve(R, hp) : join(R, '.git', 'hooks');
  const gate = norm(existsSync(join(HOME_GATE, 'gate.mjs')) ? join(HOME_GATE, 'gate.mjs') : join(FW, 'gate.mjs')), r = { dir: norm(dir), wrote: [], kept: [], removed: [] };
  mkdirSync(dir, { recursive: true });
  for (const w of ['pre-commit', 'pre-push']) {
    const f = join(dir, w), mine = existsSync(f) && readFileSync(f, 'utf8').includes(A.GITHOOK_MARK);
    if (existsSync(f) && !mine) { r.kept.push(w); continue; }
    if (remove) { if (mine) { unlinkSync(f); r.removed.push(w); } continue; }
    writeFileSync(f, A.githookText(gate, w), { mode: 0o755 }); r.wrote.push(w);
  }
  return r;
}
// gate githook pre-commit|pre-push: the check a git hook runs; a refusal stops git
export function githookRun(which, cwd = process.cwd(), env = process.env) {
  return hookCore('pre-bash', { cwd, tool_input: { command: A.githookCommand(which, env) } });
}
// v0.14.0: the hook checks answer in Claude Code's form { code, out, err }; agents.mjs turns that into another agent's form
export function hookCore(which, input) {
  const io = { out: '', err: '', o(t) { this.out += t; }, e(t) { this.err += t; } };
  let code;
  try { if (input.unreadable) throw new Error(`the call could not be read: ${input.unreadable}`); code = hookRun(which, input, io); }
  catch (error) { code = hookFault(which, input, error, io); }
  return { code: code || 0, out: io.out, err: io.err };
}
// v0.26.1: gate itself failed. An agent takes any exit code but 2 for "go ahead", so a call that was not checked is refused;
// reading and closing commands pass, so the fault can be looked at. The end of a turn is shown the error, never held.
function hookFault(which, input, error, io) {
  if (which === 'pre-edit' || which === 'pre-bash') {
    const command = String(input.tool_input?.command || '');
    if (command && readOnly(closing(command))) return 0;
    io.e(`Build framework: gate could not check this call: ${error.message}\n`);
    io.e('Nothing ran. Reading commands still work. Fix the cause, or install a working gate again (gate install).\n');
    return 2;
  }
  if (which === 'stop') io.o(JSON.stringify({ systemMessage: `gate could not finish its stop check: ${error.message}` }));
  else io.e(`gate could not finish its ${which} check: ${error.message}\n`);
  return 0;
}
function hookRun(which, input, io) {
  if (which === 'tokens') { const r = T.tokensHook(input); if (r.out) io.o(r.out); if (r.err) io.e(r.err); return r.code; }
  if (which === 'pre-edit' || which === 'pre-bash') { const g = selfGuard(which, input); if (g) { io.e(g + '\n' + SELF_GUARD_LINE + '\n'); return 2; } }
  if (which === 'pre-bash') { const moved = cmdCwd(input.cwd || process.cwd(), String(input.tool_input?.command || '')); if (moved) input.cwd = moved;
    // v0.8.2: a shell write by absolute path lands in the repo that owns the file, not the one the command runs from
    const base = input.cwd || process.cwd(), here = findRoot(base);
    for (const f of shellWrites(String(input.tool_input?.command || ''))) {
      const abs = resolve(base, f), r = findRoot(dirname(abs)); if (!r || r === here) continue;
      let c; try { c = load(r); } catch { continue; }
      const why = preEdit(c, { ...input, cwd: r, tool_input: { file_path: abs } });
      if (why) { io.e(why + ' (written through the shell)\n'); return 2; } } }
  // v0.12.0: a subagent's own tokens go to the spend log under its type, once per agent id
  if (which === 'subagent-stop') { try {
    const p = input.agent_transcript_path, id = String(input.agent_id || p || ''); if (!p || !id) return 0;
    if (B.readSpend(B.since('week')).some((r) => r.sub === id)) return 0;
    const r = transcriptTokens(p); if (!r.t || cost(r.t) <= 0) return 0; const root = findRoot(input.cwd || process.cwd());
    let prices; try { prices = root ? load(root).adapter.prices : undefined; } catch { /* default prices */ }
    B.logSpend({ ...B.spendRow({ t: r.t, models: r.models, project: root || input.cwd, session: input.session_id, agent: B.agentOf(input), prices }), sub: id });
  } catch { /* never block a subagent on the log */ } return 0; }
  const fp = input.tool_input?.file_path || input.tool_input?.notebook_path;
  const dir = fp ? dirname(resolve(input.cwd || '.', fp)) : input.cwd || process.cwd();
  let R = findRoot(dir), setUp = '';
  if (!R && which === 'stop' && input.session_id) { const m = sessionRepo(String(input.session_id)); if (m && existsSync(join(m, '.claude'))) R = findRoot(m); }
  if (!R) {
    if (which === 'stop') return 0;
    const u = unadopted(dir);
    if (!u) { const g = which === 'session' && gitRoot(dir); if (g) io.o(`=== BUILD FRAMEWORK: gate has no pack for this stack, so it is not gating this project (${norm(g)}). To gate it, copy ${norm(join(HOME_GATE, 'packs/_template'))} to a new pack, then run ${INIT}. ===\n`); return 0; }
    // v0.8.2: a known stack is set up on the spot (session start, a code edit, a shell write to code, a commit or push), so nobody has to know gate init
    const cmd0 = String(input.tool_input?.command || '');
    if (which === 'pre-bash' && !GIT('commit|push').test(cmd0) && !shellWrites(cmd0).length) return 0;
    if (which === 'pre-edit') { const rel = norm(relative(u.root, resolve(input.cwd || '.', fp || '')));
      const pk = allPacks(); const code = Object.entries(u.packs).flatMap(([n, bs]) => bs.flatMap((b) => under(b, pk[n].code || [])));
      if (!matches(rel, code)) return 0; }
    try { init(u.root); } catch (e) { io.e(`Build framework: could not set up ${norm(u.root)}: ${e.message}\n`); return which === 'session' ? 0 : 2; }
    R = u.root; setUp = `=== BUILD FRAMEWORK: gate set this project up (${Object.keys(u.packs).join(' + ')}): wrote .claude/gate.json, docs/gate/registry.json and a starter docs/ACTORS.md. Commit them with the code. Steps: ===\n${guide()}\nFull steps any time: gate guide (${GATE} guide). A small fix outside the plan: gate start adhoc "<reason>".\n`;
    if (which === 'session') io.o(setUp);
  }
  remember(R); if (input.session_id && which !== 'stop') sessionRepo(String(input.session_id), R);
  let ctx; try { ctx = load(R); } catch (e) { io.e('Build framework: ' + e.message + '\n'); return which === 'pre-edit' || which === 'pre-bash' ? 2 : 0; }
  // v0.10.0: a rule set to warn lets the call through and hands the agent its message as context (never a permission decision)
  const noted = () => { if (ctx.notes?.length) io.o(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: ctx.notes.join('\n') } })); return 0; };
  if (which === 'pre-edit') { const why = preEdit(ctx, input); if (why) { io.e(why + '\n'); return 2; } return noted(); }
  if (which === 'pre-bash') { const why = preBash(ctx, input); if (why) { io.e(why + '\n'); return 2; } return noted(); }
  // a Stop hook has no context channel: a warned stop message is shown, not fed back
  if (which === 'stop') { const why = stopHook(ctx, input); if (why) io.o(JSON.stringify({ decision: 'block', reason: why }));
    else if (ctx.notes?.length) io.o(JSON.stringify({ systemMessage: ctx.notes.join('\n') })); return 0; }
  if (which === 'session') { io.o(sessionText(ctx) + '\n'); return 0; }
  return 0;
}
// gate hook <stage>: reads the agent's call, checks it and answers in that agent's own form
function hookCommand(args) {
  const which = args[0], from = (args.find((a) => a.startsWith('--from=')) || '').slice(7) || 'claude';
  const put = (r) => { if (r.out) process.stdout.write(r.out); if (r.err) process.stderr.write(r.err); return r.code; };
  const input = readStdin();
  if (from === 'claude') return put(hookCore(which, input));
  if (!A.AGENTS.includes(from)) { process.stderr.write(`gate hook: unknown agent ${from} (${A.AGENTS.join(', ')})\n`); return 0; }
  let r = { code: 0, out: '', err: '' };
  if (input.unreadable) r = hookCore(which, input);
  else if (which === 'pre-edit' || which === 'pre-bash') { const call = A.readCall(from, input);
    if (call) r = A.firstAnswer(A.claudeInputs(call).map((i) => hookCore(call.kind === 'shell' ? 'pre-bash' : 'pre-edit', i))); }
  else if (which === 'stop' || which === 'session') r = hookCore(which, A.claudeEvent(from, input));
  return put(A.answer(from, which, r, input));
}
export function main(argv) {
  const [cmd, ...args] = argv;
  if (cmd === '--version' || cmd === '-v' || cmd === 'version') { console.log(VERSION); return 0; }
  if (cmd === 'hook') return hookCommand(args);
  if (cmd === 'install' && args.some((a) => a.startsWith('--agent='))) {
    const list = args.filter((a) => a.startsWith('--agent=')).flatMap((a) => a.slice(8).split(',')).filter(Boolean), bad = list.filter((a) => a !== 'all' && !A.AGENTS.includes(a));
    if (bad.length) { console.log(`gate install: unknown agent ${bad.join(', ')} (${A.AGENTS.join(', ')}, all)`); return 1; }
    const rest = args.filter((a) => !a.startsWith('--agent='));
    if (rest.length || process.stdin.isTTY) { const code = setup(rest, { install: true }); if (code) return code; }
    for (const d of installAgents(list)) console.log(`${A.NAMES[d.agent]}: hooks registered in ${d.path}`);
    if (list.includes('codex') || list.includes('all')) console.log('Codex runs a hook only once trusted: open /hooks in Codex and trust the mettlegate entries.');
    return 0;
  }
  if (cmd === 'agents') { console.log(agentsReport()); return 0; }
  if (cmd === 'githooks') { const R = gitRoot(process.cwd()) || process.cwd(), r = githooks(R, { remove: args.includes('--remove') });
    if (r.wrote.length) console.log(`wrote ${r.wrote.join(' and ')} in ${r.dir}: commits and pushes run gate's checks, from any agent or terminal`);
    if (r.removed.length) console.log(`removed ${r.removed.join(' and ')} from ${r.dir}`);
    for (const k of r.kept) console.log(`left ${k} alone: ${r.dir}/${k} is not gate's. Add this line to it: node "${norm(join(HOME_GATE, 'gate.mjs'))}" githook ${k} || exit 1`);
    return 0; }
  if (cmd === 'githook') { const r = githookRun(args[0] === 'pre-push' ? 'pre-push' : 'pre-commit'); if (r.err) process.stderr.write(r.err); return r.code ? 1 : 0; }
  if (cmd === 'install') {
    // the questions come first, so a bad answer changes nothing
    if (args.length || process.stdin.isTTY) { const code = setup(args.length ? args : [], { install: true }); if (code) return code; }
    const p = install(); console.log(`installed mettlegate v${VERSION} to ${norm(HOME_GATE)}; hooks registered in ${norm(p)}`); return 0;
  }
  if (cmd === 'init') {
    const R = gitRoot(process.cwd()) || process.cwd(); const r = init(R);
    console.log(r.exists ? '.claude/gate.json already exists' : `wrote .claude/gate.json: packs ${JSON.stringify(r.packs)}`);
    if (r.hasCode) console.log('this project has code already: gate tidy shows unused code, copies and mixed names; '
      + 'gate tidy plan writes the order to clean them in');
    if (args.includes('--ci')) { const w = join(R, '.github/workflows/gate.yml');
      if (existsSync(w)) console.log('.github/workflows/gate.yml already exists; left as it is');
      else { mkdirSync(dirname(w), { recursive: true }); writeFileSync(w, ciWorkflow()); console.log(`wrote .github/workflows/gate.yml: gate ci on every push and pull request, pinned to mettlegate ${VERSION}`); } }
    if (!Object.keys(r.packs).length) console.log('no known stack found; write a pack from packs/_template, then list it in .claude/gate.json');
    else console.log('\n' + guide());
    return 0;
  }
  if (cmd === 'guide') { console.log(guide()); return 0; }
  // v0.11.0 token commands: they work in any folder, gated or not
  if (cmd === 'squeeze') return T.squeezeCmd(args);
  if (cmd === 'run') return T.runCmd(args);
  if (cmd === 'out') return T.outCmd(args);
  if (cmd === 'docsec') {
    const rootDir = findRoot() || process.cwd();
    const files = []; let maxSections = 3, maxChars = 3000, listOnly = false; const queryParts = [];
    for (let index = 0; index < args.length; index++) {
      const arg = args[index];
      if (arg === '--list') listOnly = true;
      else if (arg === '-f' && args[index + 1]) { while (args[index + 1] && !args[index + 1].startsWith('-')) files.push(args[++index]); }
      else if (arg === '-n' && args[index + 1]) maxSections = Number(args[++index]) || 3;
      else if (arg === '-c' && args[index + 1]) maxChars = Number(args[++index]) || 3000;
      else queryParts.push(arg);
    }
    console.log(searchDocSections(rootDir, queryParts.join(' '), { files, maxSections, maxChars, listOnly }));
    return 0;
  }
  if (cmd === 'learn') { console.log(T.learnReport().text); return 0; }
  // v0.12.0: spend budgets (any folder) and the Claude Guard import
  if (cmd === 'budget' && (args[0] === 'set' || args[0] === 'show')) return budgetCmd(args);
  if (cmd === 'import') { if (args[0] === 'guard') return B.importGuardCmd(args.slice(1)); console.log('usage: gate import guard [--write]'); return 1; }
  if (cmd === 'stats') { console.log(T.statsReport()); return 0; }
  if (cmd === 'setup') return setup(args, { install: false });
  if (cmd === 'hub') { try { T.pruneOut(); } catch { /* the store is tidied next time */ } const h = hub({ all: args.includes('--all') }); console.log(args.includes('--json') ? JSON.stringify(h, null, 2) : hubText(h)); return 0; }
  const R = findRoot(); if (!R) { console.log('no .claude/gate.json here; run gate init'); return 1; }
  const ctx = load(R); const save = () => writeJson(ctx.regPath, ctx.reg);
  const vp = versionProblems(ctx.reg); if (vp.refuse) { console.log('gate refused: ' + vp.refuse); return 1; } if (vp.warn) console.log('warning: ' + vp.warn);
  switch (cmd) {
    case 'preflight': { const p = preflight(ctx); p.forEach((x) => console.log('  ' + x)); console.log(`gate preflight: ${p.length} failing of ${(ctx.adapter.preflight || []).length}`); return p.length ? 1 : 0; }
    case 'study': {
      const x = groupOf(ctx.reg, args[0]); const o = kv(args.slice(1));
      if (x && args.length === 1) { console.log(P.describeStudy(x.t)); return 0; }
      if (x?.t.study && o.add) { o.files = [...new Set([...x.t.study.files, ...o.add.split(',')])].join(','); o.notes ||= x.t.study.notes; }
      if (!x || !o.files || String(o.notes || '').trim().length < 20) { console.log(P.STUDY_USAGE); return 1; }
      { const bad = outsideRepo(ctx.R, o.files.split(',')); if (bad.length) { console.log(oneRepo(ctx.R, bad)); return 1; } }
      const reuse = o.reuse || x.t.study?.reuse; // widening a study keeps its note
      if (refusedByRules(ctx, [['study.reuse', reuseProblem(x.t.id, reuse)]])) return 1;
      x.t.study = { files: o.files.split(',').map((g) => g.trim()).filter(Boolean), notes: o.notes, ...(reuse ? { reuse } : {}), at: new Date().toISOString().slice(0, 16) }; save();
      console.log(`studied ${x.t.id}: edits allowed in ${x.t.study.files.join(', ')}`);
      studyShapes(ctx.R, x.t.study.files, o.notes).forEach((l) => console.log('  shape: ' + l)); return 0;
    }
    case 'review': {
      const o = kv(args); const head = gitOut(ctx.R, 'rev-parse', 'HEAD');
      if (!head || !o.tool || !(Number(o.findings) >= 0) || !(Number(o.fixed) >= 0)) { console.log('gate review tool=<what reviewed it> findings=<n> fixed=<n> decay="<answer>" [left="<why the rest stay>"]'); return 1; }
      if (Number(o.fixed) < Number(o.findings) && String(o.left || '').length < 8) { console.log(`${Number(o.findings) - Number(o.fixed)} finding(s) not fixed: fix them, or say why they stay: left="<why>"`); return 1; }
      if (String(o.decay || '').trim().length < 8) { console.log(`answer the decay question: ${DECAY_Q}\n  decay="<answer>" ("nothing: <why>" is an answer)`); return 1; }
      // v0.8.0: what this review covers: since the last reviewed HEAD, else the last commit
      const prev = ctx.state.review?.head && ctx.state.review.head !== head && spawnSync('git', ['merge-base', '--is-ancestor', ctx.state.review.head, 'HEAD'], { cwd: ctx.R }).status === 0 ? ctx.state.review.head : gitOut(ctx.R, 'rev-parse', 'HEAD~1');
      const added = prev ? (gitOut(ctx.R, 'diff', '--name-only', '--diff-filter=A', prev, 'HEAD') || '').split('\n').filter(Boolean) : [];
      const size = prev ? (gitOut(ctx.R, 'diff', '--shortstat', prev, 'HEAD') || '').replace(/ files? changed|insertions?|deletions?|[(),]/g, '').trim().replace(/\s+/g, ' ') : '';
      // a "nothing" answer to a change that adds files must name what it checked among them, so the answer cannot be a stock line
      if (added.length && /^\s*(nothing|none|no\b|n\/a)/i.test(o.decay) && !added.some((f) => String(o.decay).includes(basename(f)))) {
        console.log(`decay="${o.decay}" but this change adds ${added.length} file(s): ${added.slice(0, 5).map((f) => basename(f)).join(', ')}${added.length > 5 ? ' ...' : ''}\n  name what each adds over time, or why it adds nothing (mention the file)`); return 1; }
      ctx.state.review = { head, at: new Date().toISOString().slice(0, 16), tool: o.tool, findings: Number(o.findings), fixed: Number(o.fixed), left: o.left || null, decay: String(o.decay).replace(/\s+/g, ' ').slice(0, 300) }; writeJson(ctx.statePath, ctx.state);
      const p = join(ctx.R, LO(ctx).docs, 'reviews.log'); mkdirSync(dirname(p), { recursive: true });
      appendFileSync(p, `${ctx.state.review.at} ${head.slice(0, 7)}${size ? ` [${size}]` : ''} ${o.tool}: ${o.findings} found, ${o.fixed} fixed${o.left ? '; left: ' + String(o.left).replace(/\s+/g, ' ') : ''}; decay: ${ctx.state.review.decay}\n`);
      console.log(`review recorded for ${head.slice(0, 7)}`); return 0;
    }
    case 'deploy': {
      if (args[0] !== 'clear') { console.log('gate deploy clear   recheck the recorded deploy and clear it only if it was not one'); return 1; }
      const r = deployClear(ctx); console.log(r.out); return r.code;
    }
    case 'watch': {
      if (!(ctx.adapter.watch || []).length) { console.log('no production checks: add "watch": [{"cmd": "curl -fsS https://<site>/health", "msg": "site up"}] to .claude/gate.json'); return 1; }
      const f = watch(ctx); f.forEach((x) => console.log('  ' + x)); console.log(`gate watch: ${f.length} failing of ${ctx.adapter.watch.length}`); return f.length ? 1 : 0;
    }
    case 'rollback': return rollbackCommand(ctx);
    case 'speed': return speedCommand(ctx);
    case 'timeouts': return timeoutsCommand(ctx, args);
    case 'traps': { traps(ctx).forEach((t) => console.log('- ' + t)); return 0; }
    case 'qa': return qa(ctx, args);
    case 'team': {
      if (!['on', 'off'].includes(args[0])) { console.log('gate team on|off   team mode: protected branches, claims, shared spend (solo is the default)'); return 1; }
      const p = join(ctx.R, '.claude', LO(ctx).adapter); const a = JSON.parse(jsonText(p));
      if (args[0] === 'on') a.team = true; else delete a.team; writeJson(p, a); ctx.adapter = { ...ctx.adapter, team: a.team };
      console.log(`mode: ${teamMode(ctx) ? 'team; protected: ' + protectedBranches(ctx).join(', ') + ' (a push there is refused; work on a branch and merge by pull request)' : 'solo'}. Commit .claude/gate.json so every clone uses it.`); return 0;
    }
    case 'rules': {
      if (args[0] === 'test') { const t = rulesTest(ctx); t.fails.forEach((x) => console.log('  FAIL ' + x));
        if (t.none.length) console.log(`  no fixtures: ${t.none.join(', ')}`);
        console.log(`gate rules test: ${t.ran.length} rule(s) tested, ${t.fails.length} failure(s)`); return t.fails.length ? 1 : 0; }
      // v0.15.0: gate rules <id> shows one rule and the code that checks it, the evidence an agent reads before an excuse
      if (args[0] && allRuleIds(ctx).includes(args[0])) { const id = args[0], r = RULES.find((x) => x.id === id) || customRules(ctx).find((x) => x.id === id);
        console.log(`${id}: ${r.title || r.message} [${ruleAction(ctx, id)}]${NO_EXCUSE.has(id) ? ' (GATE_OK never lifts it)' : ''}`);
        const src = readFileSync(join(FW, 'gate.mjs'), 'utf8').split('\n'); src.forEach((l, i) => { if (l.includes(`'${id}'`)) console.log(`  gate.mjs:${i + 1} ${l.trim().slice(0, 220)}`); });
        console.log(liftLine(ctx, id)); return 0; }
      // v0.16.0: the checks an excuse may hand over; the gate verifies each one itself
      if (args[0] === 'proof') { console.log('proof checks (GATE_OK="<rule>: <cause> proof: <check>; <check>"); the gate verifies each, nothing you write is run:');
        for (const v of Object.values(PROOF_KINDS)) console.log('  ' + v);
        console.log('example: GATE_OK="ship.scan: npm audit needs a lockfile and there are no dependencies proof: json package.json dependencies empty; missing package-lock.json"'); return 0; }
      console.log(`profile ${profileOf(ctx)} (${ctx.sources?.profile || 'default'}): ${PROFILES[profileOf(ctx)].about}`);
      for (const r of RULES) console.log(`  ${ruleAction(ctx, r.id).padEnd(7)} ${r.id.padEnd(18)} ${r.title} [${ruleSource(ctx, r.id)}]`);
      for (const r of customRules(ctx)) console.log(`  ${(r.bad ? 'BROKEN' : ruleAction(ctx, r.id)).padEnd(7)} ${r.id.padEnd(18)} ${r.bad || r.message} [repo rule, ${ctx.sources?.['rules.' + r.id]}]`);
      const pr = rulesProblems(ctx); pr.forEach((x) => console.log('  ' + x));
      console.log(`set one: gate rule <id> <${ACTIONS.join('|')}> [--local|--user]; all: gate profile <${Object.keys(PROFILES).join('|')}>`); return pr.length ? 1 : 0;
    }
    case 'allow': { const r = args[0] === 'lines' ? allowLines(ctx) : allow(ctx, args[0]); console.log(r.error || r.ok); return r.error ? 1 : 0; }
    case 'excuses': { // v0.15.0: the gates agents lifted; --seen marks them read so the session notice stops
      const ux = unseenExcuses(ctx);
      if (args.includes('--seen')) { ctx.state.excusesSeen = readLines(excusesPath(ctx)).length; writeJson(ctx.statePath, ctx.state); console.log(`marked ${ux.length} agent excuse(s) seen`); return 0; }
      ux.forEach((l) => console.log('  ' + l)); console.log(`${ux.length} agent excuse(s) not yet seen${ux.length ? ' (gate excuses --seen when read)' : ''}; mode ${excuseMode(ctx)}`); return 0;
    }
    case 'schema': { const p = join(FW, 'schema', 'gate.schema.json'); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(buildSchema(), null, 2) + '\n'); console.log('wrote ' + norm(p)); return 0; }
    case 'addon': case 'addons': {
      const all = addonList(); const [verb, name] = args; const on = new Set(ctx.adapter.addons || []);
      if (verb === 'on' || verb === 'off') {
        if (!all[name]) { console.log(`unknown add-on ${name}: one of ${Object.keys(all).join(', ') || 'none shipped'}`); return 1; }
        const layer = layerFlag(args);
        const p = writeLayer(ctx.R, layer, (c) => { const s = new Set(c.addons || []); if (verb === 'on') s.add(name); else s.delete(name); c.addons = [...s]; });
        const still = verb === 'off' && ctx.sources?.['addons.' + name] && ctx.sources['addons.' + name] !== layer ? ` (still on from the ${ctx.sources['addons.' + name]} layer)` : '';
        const need = verb === 'on' && all[name].requires?.bin && !onPath(all[name].requires.bin) ? `\n  ${all[name].requires.bin} is not installed: ${all[name].requires.install}` : '';
        console.log(`add-on ${name} ${verb} (${layer}: ${norm(p)})${still}${need}`); return 0;
      }
      if (verb) { console.log('gate addon [on|off <name>] [--local|--user]'); return 1; }
      for (const [n, a] of Object.entries(all)) {
        const tool = a.requires?.bin ? (onPath(a.requires.bin) ? `${a.requires.bin} installed` : `${a.requires.bin} not installed: ${a.requires.install}`) : 'no tool needed';
        console.log(`  ${(on.has(n) ? 'on' : 'off').padEnd(4)} ${n.padEnd(10)} ${a.about} [${tool}; rules: ${Object.keys(a.rules || {}).join(', ')}]`);
      }
      console.log('turn one on: gate addon on <name> [--local|--user]'); return 0;
    }
    case 'rule': {
      const [id, act] = args; const ids = [...RULE_IDS, ...customRules(ctx).map((r) => r.id)];
      if (!ids.includes(id) && !isBuiltinKey(id)) { console.log(`unknown rule ${id}: gate rules lists them (a repo rule is declared in .claude/gate.json under "rules")`); return 1; }
      if (!ACTIONS.includes(act)) { console.log(`unknown action ${act}: one of ${ACTIONS.join(', ')}`); return 1; }
      if (act === 'rewrite' && !REWRITABLE.has(id)) { console.log(`rule ${id} cannot rewrite: only ${[...REWRITABLE].join(', ')} have a fix`); return 1; }
      // v0.11.0: key=value after the action sets the rule's params (numbers), e.g. gate rule tokens.read.size rewrite fileTokensOver=30000
      const params = {}; for (const [k, v] of Object.entries(kv(args.slice(2)))) params[k] = Number(v);
      const pp = Object.keys(params).length ? paramsProblem(id, params) : null; if (pp) { console.log(`rule ${id}: ${pp}`); return 1; }
      const layer = layerFlag(args);
      const p = writeLayer(ctx.R, layer, (c) => { c.rules = c.rules || {}; const cur = c.rules[id];
        c.rules[id] = Object.keys(params).length || (cur && typeof cur === 'object') ? { ...(cur && typeof cur === 'object' ? cur : {}), action: act, ...(Object.keys(params).length ? { params: { ...(cur?.params || {}), ...params } } : {}) } : act; });
      console.log(`rule ${id}: ${act}${Object.keys(params).length ? ' ' + JSON.stringify(params) : ''} (${layer}: ${norm(p)})`); return 0;
    }
    case 'profile': {
      const name = args[0]; if (!PROFILES[name]) { console.log(`unknown profile ${name}: one of\n${Object.entries(PROFILES).map(([k, v]) => `  ${k}: ${v.about}`).join('\n')}`); return 1; }
      const layer = layerFlag(args); const p = writeLayer(ctx.R, layer, (c) => { c.profile = name; });
      console.log(`profile ${name} (${layer}: ${norm(p)}): ${PROFILES[name].about}`); return 0;
    }
    case 'config': {
      if (args[0] === 'set') {
        const [, key, ...val] = args.filter((x) => !/^--(local|user)$/.test(x)); const raw = val.join(' ');
        if (!CONFIG_KEYS.includes(key)) { console.log(`unknown key ${key}: one of ${CONFIG_KEYS.join(', ')}`); return 1; }
        if (!raw) { console.log('gate config set <key> <value> [--local|--user] (value is JSON, or plain text)'); return 1; }
        let v; try { v = JSON.parse(raw); } catch { v = raw; }
        const valueError = configValueProblem(key, v);
        if (valueError) { console.log(valueError); return 1; }
        const layer = layerFlag(args); const p = writeLayer(ctx.R, layer, (c) => { c[key] = v; });
        console.log(`${key} = ${JSON.stringify(v)} (${layer}: ${norm(p)})`); return 0;
      }
      for (const [k, v] of Object.entries(ctx.adapter)) console.log(`  ${k} = ${JSON.stringify(v).slice(0, 120)} [${ctx.sources?.[k] || 'default'}]`);
      console.log(`layers, later wins: ${LAYERS.join(' < ')}; change one: gate config set <key> <value> [--local|--user]`); return 0;
    }
    case 'status': {
      const br = gitOut(ctx.R, 'rev-parse', '--abbrev-ref', 'HEAD') || 'not a git branch'; const a = ctx.state.active;
      const fns = Object.values(ctx.reg.functions); const by = STATUSES.map((x) => `${x} ${fns.filter((f) => f.status === x).length}`).filter((x) => !x.endsWith(' 0'));
      console.log(`mode: ${teamMode(ctx) ? 'team' : 'solo'}${teamMode(ctx) ? '' : ' (gate team on for a shared repo)'}\nbranch: ${br}${teamMode(ctx) ? ` (protected: ${protectedBranches(ctx).join(', ')})` : ''}\ntask: ${a ? a.id : 'none open'}\nfunctions: ${by.join(', ') || 'none'}`);
      // v0.10.0: which profile, from which layer, and every rule that does not simply block
      const eased = allRuleIds(ctx).filter((id) => ruleAction(ctx, id) !== 'block');
      console.log(`profile: ${profileOf(ctx)} (${ctx.sources?.profile || 'default'})\nrules not blocking: ${eased.filter((id) => !id.startsWith('tokens.')).map((id) => `${id} ${ruleAction(ctx, id)}`).join(', ') || 'none'}`);
      // v0.11.0: the token rules, the daily budget and what the token rules saved today
      const tsrc = (id) => ctx.sources?.[`rules.${id}`] || ctx.sources?.['rules.tokens.*'] || (PROFILES[profileOf(ctx)].rules['tokens.*'] ? 'profile' : 'default');
      console.log(`token rules: ${TOKEN_RULES.map(([id]) => `${id.slice(7)} ${ruleAction(ctx, id)} [${tsrc(id)}]`).join(', ')}`);
      const st = T.savedToday(); if (ctx.floored?.length) console.log(`managed floor kept: ${ctx.floored.join(', ')}`);
      console.log(`${B.statusLine(ctx.adapter.budgets, B.readSpend(), { project: ctx.R, session: '', agent: B.agentOf() })}\nsaved today: ~${st.saved.toLocaleString('en-US')} tokens in ${st.events} token rule event(s) (gate stats for more)`); return 0;
    }
    case 'compact': { const c = compact(ctx); if (c.error) { console.log(c.error); return 1; } console.log(`gate compact: ${c.before} -> ${c.after} proof facts`); return 0; }
    case 'check': { const p = check(ctx, args[0] || ''); p.forEach((x) => console.log('  ' + x)); console.log(`gate check${args[0] ? ' ' + args[0] : ''}: ${p.length} problem(s), ${Object.keys(ctx.reg.functions).length} function(s)`); return p.length ? 1 : 0; }
    case 'next': {
      const n = next(ctx); if (!n) { const o = openFindings(ctx); console.log(o.length ? `no task open; ${o.length} finding(s) open: gate findings` : 'nothing open'); return 0; }
      console.log(`${n.t.id}: ${n.t.title}  [group ${n.g.id}, feature ${n.f.id}]`);
      if (n.g.goal) console.log(`  goal: ${n.g.goal}`);
      if (!n.g.plan) console.log(`  no token plan: gate plan ${n.g.id} budget=<tokens> model=<m> effort=<e> tools=<a,b>`);
      for (const id of n.t.functions) console.log(`  ${id} (${ctx.reg.functions[id].status}): ${needs(ctx, id)}`);
      batchHints(ctx).forEach((h) => console.log('  ' + h));
      { const o = openFindings(ctx); if (o.length) console.log(`  findings open: ${o.length} (${o.filter((f) => !findingOwned(ctx, f)).length} with no open task): gate findings`); }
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
      if (!id || !o.feature || !o.title) { console.log('gate map <fn> feature=<feature> title="..."'); return 1; }
      if (ctx.reg.functions[id]) { console.log(id + ' exists'); return 1; }
      if (!ctx.reg.features.some((f) => f.id === o.feature)) ctx.reg.features.push({ id: o.feature, title: o.feature, value: 'medium', groups: [] });
      ctx.reg.functions[id] = { feature: o.feature, title: o.title, status: 'mapped' }; save(); console.log('mapped ' + id); return 0;
    }
    // v0.8.2: describe a function from the CLI, so nobody hand-edits registry JSON (a new function needs feature=)
    case 'spec': {
      const [id, ...rest] = args; const o = kv(rest); const LIST = ['data', 'packs', 'code'];
      const FIELDS = ['feature', 'title', 'actor', 'workspace', 'perm', 'scope', 'spec', 'route', 'noscreen', 'expected', 'nofail', 'norepeat', 'outside', 'nooutage', ...LIST];
      const bad = Object.keys(o).filter((k) => !FIELDS.includes(k));
      if (!id || !Object.keys(o).length || bad.length) { console.log(`${bad.length ? 'unknown field(s): ' + bad.join(', ') + '\n' : ''}gate spec <fn> ${FIELDS.map((k) => k + '=').join(' ')} (lists comma-separated)`); return 1; }
      { const bad = outsideRepo(ctx.R, String(o.code || '').split(',')); if (bad.length) { console.log(oneRepo(ctx.R, bad)); return 1; } }
      let f = ctx.reg.functions[id];
      if (!f) { if (!o.feature || !o.title) { console.log(`unknown function ${id}; give feature= and title= to add it`); return 1; } f = ctx.reg.functions[id] = { feature: o.feature, title: o.title, status: 'mapped' }; }
      // v0.10.0: a new feature named here is added too, as gate map does, so gate task can find it
      if (o.feature && !ctx.reg.features.some((x) => x.id === o.feature)) ctx.reg.features.push({ id: o.feature, title: o.feature, value: 'medium', groups: [] });
      for (const [k, v] of Object.entries(o)) f[k] = LIST.includes(k) ? v.split(',').map((x) => x.trim()).filter(Boolean) : v;
      save(); const left = checkFn(ctx, id, f, 'specced').filter((x) => !/no acceptance criteria/.test(x));
      console.log(`saved ${id}.${left.length ? ' Still needed before specced:\n  ' + left.join('\n  ') : ' Add criteria (gate criterion), then gate set ' + id + ' specced.'}`); return 0;
    }
    case 'criterion': {
      const [id, ...rest] = args; const o = kv(rest); const f = ctx.reg.functions[id];
      const use = `gate criterion <fn> kind=<${KINDS.join('|')}> text="Given ... When ... Then ..." test=<pack>:<file>::<test name>`;
      if (!f) { console.log(id ? `unknown function ${id}\n${use}` : use); return 1; }
      { const bad = outsideRepo(ctx.R, testFiles([{ test: o.test }])); if (bad.length) { console.log(oneRepo(ctx.R, bad)); return 1; } }
      // v0.9.0: gate criterion <fn> <cN> [kind= text= test=] changes one, gate criterion <fn> <cN> drop removes it; its proof
      // is keyed by the criterion's text, so a changed criterion must be proven again
      if (/^c\d+$/.test(rest[0] || '')) {
        const i = (f.criteria || []).findIndex((c) => c.id === rest[0]); if (i < 0) { console.log(`${id} has no ${rest[0]}`); return 1; }
        if (rest[1] === 'drop') { f.criteria.splice(i, 1); save(); console.log(`dropped ${id}.${rest[0]}`); return 0; }
        const c = { ...f.criteria[i], ...Object.fromEntries(['kind', 'text', 'test'].filter((k) => o[k]).map((k) => [k, o[k]])) };
        const bad = !Object.keys(o).length ? 'give kind=, text= or test=, or drop' : !KINDS.includes(c.kind) ? 'kind must be one of ' + KINDS.join(', ')
          : !/given .+ when .+ then /i.test(c.text) ? 'text must read "Given ... When ... Then ..."' : !parseTest(c.test) ? 'test must read <pack>:<file>::<test name>' : null;
        if (bad) { console.log(`${bad}\ngate criterion <fn> <cN> kind= text= test= | drop`); return 1; }
        f.criteria[i] = c; save(); console.log(`changed ${id}.${c.id}`); return 0;
      }
      const why = !KINDS.includes(o.kind) ? 'kind must be one of ' + KINDS.join(', ') : !/given .+ when .+ then /i.test(o.text || '') ? 'text must read "Given ... When ... Then ..."'
        : !parseTest(o.test) ? 'test must read <pack>:<file>::<test name>' : null;
      if (why) { console.log(`${why}\n${use}`); return 1; }
      f.criteria = f.criteria || []; let n = f.criteria.length + 1; while (f.criteria.some((c) => c.id === 'c' + n)) n++;
      f.criteria.push({ id: 'c' + n, kind: o.kind, text: o.text, test: o.test }); save(); console.log(`added ${id}.c${n}`); return 0;
    }
    case 'task': {
      const [id, ...rest] = args; const o = kv(rest); const fns = String(o.fn || '').split(',').map((x) => x.trim()).filter(Boolean);
      if (!id || !o.group || !fns.length || !o.title) { console.log('gate task <task> group=<group> fn=<fn,fn> title="..."'); return 1; }
      if (tasks(ctx.reg).some((x) => x.t.id === id)) { console.log('task ' + id + ' exists'); return 1; }
      const bad = fns.filter((n) => !ctx.reg.functions[n]); if (bad.length) { console.log('unknown function(s): ' + bad.join(', ') + ' (gate map them first)'); return 1; }
      const taken = fns.map((n) => [n, tasks(ctx.reg).find((y) => y.t.status !== 'done' && (y.t.functions || []).includes(n))]).filter(([, y]) => y);
      if (taken.length) { console.log(taken.map(([n, y]) => `${n} is already in open task ${y.t.id}; close it (gate done) first`).join('\n')); return 1; }
      const feat = ctx.reg.features.find((f) => (f.groups || []).some((g) => g.id === o.group)) || ctx.reg.features.find((f) => f.id === ctx.reg.functions[fns[0]].feature);
      if (!feat) { console.log('feature ' + ctx.reg.functions[fns[0]].feature + ' is not in the registry'); return 1; }
      feat.groups = feat.groups || []; let g = feat.groups.find((x) => x.id === o.group);
      if (!g) { g = { id: o.group, order: feat.groups.length + 1, tasks: [] }; feat.groups.push(g); }
      g.tasks.push({ id, title: o.title, functions: fns }); save(); console.log(`task ${id} added to group ${o.group}`); return 0;
    }
    case 'plan': {
      const x = tasks(ctx.reg).find((y) => y.g.id === args[0]); if (!x) { console.log(P.planUsage(args[0])); return 1; }
      const o = kv(args.slice(1)); const pl = { ...(x.g.plan || {}) };
      if (o.budget) pl.budget = Number(o.budget); for (const k of ['model', 'effort', 'skip']) if (o[k]) pl[k] = o[k]; if (o.tools) pl.tools = o.tools.split(',');
      if (!pl.budget || !pl.model || !pl.effort || !(pl.tools || []).length) { console.log('a token plan needs budget, model, effort and tools'); return 1; }
      x.g.plan = pl; const gt = x.g.tasks || []; let also = '';
      if (o.budget && gt.length === 1) { const t = gt[0]; // a one-task group: its plan budget is the task's budget
        if (!t.budget) { t.budget = pl.budget; also = `\ntask ${t.id} budget ${pl.budget} set (gate start reads it)`; }
        else if (t.budget !== pl.budget) also = `\ntask ${t.id} budget stays ${t.budget}; change it with gate budget ${t.id} ${pl.budget} (raises need cause= and why=)`; }
      else if (o.budget && gt.length > 1) also = `\nthis is the group budget; each task sets its own: gate budget <task> <tokens>`;
      save(); console.log(`plan ${args[0]}: ${JSON.stringify(pl)}${also}`); return 0;
    }
    // v0.13.0: a goal on a group, printed in every brief of its tasks
    case 'goal': {
      const x = tasks(ctx.reg).find((y) => y.g.id === args[0]); const text = args.slice(1).join(' ').trim();
      if (!x) { console.log(`unknown group ${args[0] || ''}: gate goal <group> "<what this group is for>"`); return 1; }
      const bad = L.goalProblem(text); if (bad) { console.log(bad); return 1; }
      x.g.goal = text; save(); console.log(`goal ${x.g.id}: ${text}`); return 0;
    }
    // v0.13.0: scheduled checks, written as cron, Task Scheduler or GitHub Actions entries (no daemon)
    case 'routine': case 'routines': {
      const [sub, ...rest] = args; const docs = LO(ctx).docs;
      if (sub === 'add') { const [name, ...more] = rest; const o = kv(more); const cmdText = more.filter((w) => !/^(every|at|day)=/.test(w)).join(' ');
        const r = L.addRoutine(ctx.R, docs, { name, cmd: cmdText, ...o }); if (r.error) { console.log(`${r.error}
usage: gate routine add <name> "<command>" every=hour|day|week [at=HH:MM] [day=mon]`); return 1; }
        console.log(`routine ${r.routine.name}: ${r.routine.cmd} every ${r.routine.every} at ${r.routine.at}${r.routine.every === 'week' ? ' on ' + r.routine.day : ''}. Schedule it: gate routine export cron|windows|actions`); return 0; }
      if (sub === 'rm') { if (!L.removeRoutine(ctx.R, docs, rest[0])) { console.log('no routine ' + rest[0]); return 1; } console.log('removed ' + rest[0]); return 0; }
      if (sub === 'export') { const list = L.readRoutines(ctx.R, docs); const kind = rest[0];
        if (!list.length) { console.log('no routines yet: gate routine add <name> "<command>" every=day'); return 1; }
        const out = L.exportRoutines(list, kind, ctx.R); if (out === null) { console.log('gate routine export cron|windows|actions [--write]'); return 1; }
        if (kind === 'actions' && rest.includes('--write')) { const p = join(ctx.R, '.github/workflows/gate-routines.yml'); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, out); console.log('wrote .github/workflows/gate-routines.yml'); return 0; }
        console.log(out); if (kind !== 'actions') console.log(kind === 'cron' ? '# add these with crontab -e' : 'REM run these in a terminal to add them to Task Scheduler'); return 0; }
      const list = L.readRoutines(ctx.R, docs); if (!list.length) console.log('no routines (gate routine add <name> "<command>" every=hour|day|week [at=HH:MM] [day=mon])');
      list.forEach((r) => console.log(`  ${r.name}: ${r.cmd}  every ${r.every} at ${r.at}${r.every === 'week' ? ' on ' + r.day : ''}`)); return 0;
    }
    // v0.13.0: a person signs a function's approve criteria on its current code; an agent's shell has no terminal
    case 'approve': {
      const [id, ...rest] = args; const r = approve(ctx, id, rest.find((w) => /^c\d+$/.test(w)), kv(rest).by, !!process.stdin.isTTY);
      if (r.error) { console.log(r.error); return 1; } save(); console.log(r.text); return 0;
    }
    case 'drop': {
      const o = kv(args.slice(1));
      if (!args[0] || String(o.why || '').trim().length < 20) { console.log('gate drop <task> why="<why it never ships, 20+ chars>"   retire a task with nothing proven or shipped (logged)'); return 1; }
      const r = dropTask(ctx, args[0], o.why); console.log(r.out); return r.code;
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
      if (raise) { const p = join(ctx.R, LO(ctx).docs, 'IMPROVEMENTS.md'); mkdirSync(dirname(p), { recursive: true }); const c = (s) => String(s).replace(/\s+/g, ' ');
        appendFileSync(p, `- ${new Date().toISOString().slice(0, 10)} budget ${args[0]}: ${cur} -> ${n} (raise ${t.raises}, cause ${o.cause}). ${c(o.why)}${o.fix ? ' Fix: ' + c(o.fix) + '.' : ''} Approved by gate rule${o.owner ? ' and owner: ' + c(o.owner) : ''}.
`); }
      if (adhoc) writeJson(ctx.statePath, ctx.state); else save(); console.log(`budget ${args[0]}: ${n}`); return 0;
    }
    case 'start': {
      if (args[0] === 'adhoc') {
        const reason = args.slice(1).join(' ').trim(); if (reason.length < 8) { console.log('say why: gate start adhoc "<reason>"'); return 1; }
        const ab = Number(kv(args.slice(1)).budget) || ADHOC_BUDGET; const why = args.slice(1).filter((w) => !/^budget=/.test(w)).join(' ').trim();
        ctx.state.active = { id: 'adhoc', reason: why, budget: ab, at: new Date().toISOString(), who: whoSlug(excuseOwner(ctx)) }; ctx.state.active.file = adhocFile(ctx, ctx.state.active.at, ctx.state.active.who); excuse(ctx, 'adhoc', why); console.log(`adhoc budget: ${ab} (gate start adhoc "<reason>" budget=N to change; edits stop at ${HARD}x)`);
      } else {
        const x = groupOf(ctx.reg, args[0]); if (!x) { console.log('unknown task ' + args[0]); return 1; }
        const ap = [...actorBook(ctx).problems, ...(x.t.functions || []).flatMap((n) => actorProblems(ctx, n, ctx.reg.functions[n] || {}))];
        if (ap.length) { console.log('actors gate: name who uses each function and where, from the actors file, before any work:'); ap.forEach((q) => console.log('  ' + q)); return 1; }
        if (refusedByRules(ctx, [...P.startProblems(x.t, ctx.reg.functions), ...taskProofProblems(ctx, x.t)])) return 1;
        if (!x.g.plan) { console.log(`group ${x.g.id} has no token plan; decide one first: gate plan ${x.g.id} budget=... model=... effort=... tools=...`); return 1; }
        const med = medianSpend(ctx);
        if (!x.t.budget) { console.log(`task ${x.t.id} has no token budget. Recent tasks cost a median of ${med || 'unknown'}; set one: gate budget ${x.t.id} <tokens>`); return 1; }
        if (med && x.t.budget < 0.5 * med && !x.t.budgetWhy) { console.log(`budget ${x.t.budget} is under half the recent median (${med}). Raise it, or keep it with a reason: gate budget ${x.t.id} ${x.t.budget} why="<why this one is smaller>"`); return 1; }
        if (teamMode(ctx)) { const me = whoSlug(excuseOwner(ctx)); const o = kv(args.slice(1)); const other = claims(ctx).filter((c) => c.task === x.t.id && c.who !== me);
          if (other.length && !(o.take === 'yes' && String(o.why || '').trim().length >= 8)) { console.log(`task ${x.t.id} is claimed by ${other.map((c) => `${c.who} (${c.branch}, ${c.at.slice(0, 10)})`).join(', ')}. Pick another (gate next), or take it over: gate start ${x.t.id} take=yes why="<why, e.g. they handed it over>" (logged)`); return 1; }
          if (other.length) excuse(ctx, 'take', `${x.t.id} from ${other.map((c) => c.who).join(', ')} "${o.why}"`);
          mkdirSync(claimDir(ctx), { recursive: true }); writeFileSync(join(claimDir(ctx), x.t.id), JSON.stringify({ who: me, at: new Date().toISOString(), branch: gitOut(ctx.R, 'rev-parse', '--abbrev-ref', 'HEAD') }) + '\n');
          console.log(`claimed ${x.t.id} as ${me}: commit ${relative(ctx.R, join(claimDir(ctx), x.t.id)).replace(/\\/g, '/')} and push your branch so others see it`); }
        console.log(`budget ${x.t.budget} (recent median ${med || 'unknown'}); edits stop at ${Math.round(HARD * x.t.budget)}`);
        x.t.status = 'active'; save(); ctx.state.active = { id: x.t.id, group: x.g.id, at: new Date().toISOString() };
      }
      writeJson(ctx.statePath, ctx.state); console.log('open: ' + ctx.state.active.id);
      { const gx = ctx.state.active.group && tasks(ctx.reg).find((y) => y.g.id === ctx.state.active.group); if (gx?.g.goal) console.log('goal: ' + gx.g.goal); }
      const tr = traps(ctx); if (tr.length) { console.log('known traps (check before building; every new one goes here as a check, not a retry):'); tr.forEach((t) => console.log('  - ' + t)); }
      batchHints(ctx).filter((h) => h.includes(' ' + ctx.state.active.id + ' ')).forEach((h) => console.log('  ' + h)); return 0;
    }
    case 'set': {
      const [id, st] = args; const fn = ctx.reg.functions[id]; if (!fn) { console.log('unknown function ' + id); return 1; }
      const o = kv(args.slice(2)); { const bad = outsideRepo(ctx.R, String(o.code || '').split(',')); if (bad.length) { console.log(oneRepo(ctx.R, bad)); return 1; } }
      if (o.code) fn.code = [...new Set([...(fn.code || []), ...o.code.split(',').map((c) => c.trim()).filter(Boolean)])];
      if (rank(st) >= rank('proven')) { console.log('proven comes only from gate prove, shipped only from gate ship after a deploy'); return 1; }
      const p = checkFn(ctx, id, fn, st); if (p.length) { p.forEach((x) => console.log('  ' + x)); return 1; }
      if (st === 'built' && refusedByRules(ctx, [testFirstFinding(ctx, id)])) return 1;
      fn.status = st; save(); console.log(`${id}: ${st}`); return 0;
    }
    case 'scaffold': {
      const fn = ctx.reg.functions[args[0]]; if (!fn) { console.log('unknown function ' + args[0]); return 1; }
      const byFile = {};
      for (const c of fn.criteria || []) { const t = parseTest(c.test); if (t && ctx.packs[t.pack] && !testExists(ctx, t)) (byFile[t.pack + ':' + t.file] = byFile[t.pack + ':' + t.file] || []).push({ c, t }); }
      for (const [k, list] of Object.entries(byFile)) {
        const pack = ctx.packs[list[0].t.pack]; const tp = pack.templates || {}; const dir = join(FW, 'packs', list[0].t.pack);
        if (!tp.file || !tp.case) { console.log(`pack ${list[0].t.pack} has no test templates; write these by hand in ${list[0].t.file}: ${list.map((x) => x.t.name).join(', ')}`); continue; }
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
    case 'ci': {
      const r = ci(ctx); if (args.includes('--json')) { console.log(JSON.stringify(r, null, 2)); return r.ok ? 0 : 1; }
      for (const [p, v] of Object.entries(r.packs)) if (v !== 'ran') console.log(`  pack ${p}: ${v}`);
      r.gaps.forEach((g) => console.log('  ' + g));
      const n = Object.keys(r.functions).length; console.log(`gate ci: ${n - r.gaps.length} of ${n} built functions pass in this run${r.ok ? '' : '; FAILED'}`); return r.ok ? 0 : 1;
    }
    case 'prove': {
      const o = {}; for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) { const k = args[i].slice(2); o[k] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true; }
      const needed = Object.values(ctx.reg.functions).some((f) => (f.criteria || []).some((c) => parseTest(c.test)?.pack === o.pack));
      if (!needed) { console.log(`gate prove ${o.pack}: no function has ${o.pack} criteria`); return 0; }
      const out = prove(ctx, o.pack, typeof o.from === 'string' ? o.from : null, !!o.run);
      const unproven = out.short.length;
      const causes = unproven ? `: ${unproven - out.notRun} failed in this run, ${out.notRun} did not run` : '';
      const kept = out.kept ? `; ${out.kept} kept from an earlier run` : '';
      console.log(`gate prove ${o.pack}: ${out.proven.length} newly proven`
        + `${out.proven.length ? ' (' + out.proven.join(', ') + ')' : ''}; ${unproven} unproven${causes}${kept}`);
      if (out.failedFirst.length) console.log(`  seen failing first: ${out.failedFirst.join(', ')} (now write the code)`);
      if (out.waiting.length) console.log(`  tests pass but not marked built, so not proven: ${out.waiting.join(', ')} (gate set <id> built code=<files>, then prove again)`);
      out.short.forEach((x) => console.log('  ' + x)); // last, because the list can be long
      return out.short.length ? 1 : 0;
    }
    case 'ship': { const of = openFlaws(ctx); if (of.length) { console.log(`refused: ${of.length} open flaw(s) in IMPROVEMENTS.md; fix each and add Fixed: to it:`); of.forEach((l) => console.log('  ' + l.slice(2, 160))); return 1; }
      let n = 0; for (const [id, fn] of Object.entries(ctx.reg.functions)) if (fn.status === 'proven' && !proofState(ctx, id).missing.length) { fn.status = 'shipped'; n++; } save();
      try { const head = execSync('git rev-parse HEAD', { cwd: ctx.R, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        ctx.state.shipped = Object.fromEntries(Object.keys(ctx.packs).map((k) => [k, head])); writeJson(ctx.statePath, ctx.state); } catch { /* not a git tree */ }
      console.log(`gate ship: ${n} function(s) shipped`); return 0; }
    case 'tests': {
      const o = kv(args.slice(1)); const list = changedTests(ctx, args[0], o.since);
      if (!ctx.packs[args[0]]) { console.log('gate tests <pack> [since=<rev>]'); return 1; }
      list.forEach((f) => console.log(f)); return 0;
    }
    case 'simple': return simpleCommand(ctx, args);
    case 'question': return questionCommand(ctx, args, save);
    case 'answer': return answerCommand(ctx, args, save);
    case 'extra': return extraCommand(ctx, args);
    case 'find': return findCommand(ctx, args);
    case 'tidy': return tidyCommand(ctx, args);
    case 'names': return namesCommand(ctx, args);
    case 'comments': return commentsCommand(ctx, args);
    case 'name': return nameCommand(ctx, args);
    case 'folder': {
      if (args[0] === 'approve') {
        const targetFolder = args[1]; const options = kv(args.slice(2));
        if (!targetFolder || String(options.purpose || '').trim().length < 5 || String(options.why || '').trim().length < 8) {
          console.log('gate folder approve <path> purpose="<what lives here>" unlike="<existing folder>" why="<why existing folder does not fit>"');
          return 1;
        }
        const saved = Folders.saveApprovedFolder(ctx.R, targetFolder, options);
        console.log(`approved folder ${saved.folder}: ${saved.entry.purpose}`);
        return 0;
      }
      const approved = Folders.readApprovedFolders(ctx.R);
      const entries = Object.entries(approved);
      console.log(Folders.formatLayout(ctx.R, ctx.adapter, ctx.packs));
      if (entries.length) console.log('Approved custom folders:\n' + entries.map(([folder, record]) => `  ${folder}: ${record.purpose} (unlike ${record.unlike || 'none'}: ${record.why})`).join('\n'));
      return 0;
    }
    case 'layout': {
      if (args.includes('--init')) {
        const created = Folders.scaffoldLayout(ctx.R, ctx.adapter, ctx.packs);
        console.log(created.length ? `created layout folders: ${created.join(', ')}` : 'all layout folders already exist');
        return 0;
      }
      console.log(Folders.formatLayout(ctx.R, ctx.adapter, ctx.packs));
      return 0;
    }
    case 'ponytail': {
      const requested = args[0];
      if (requested && Ponytail.PONYTAIL_LEVELS.includes(requested)) {
        writeLayer(ctx.R, layerFlag(args), (layer) => { layer.ponytail = requested; });
        console.log(`ponytail set to ${requested}`);
        if (requested !== 'off') console.log(Ponytail.ponytailBanner(requested));
        return 0;
      }
      const level = Ponytail.ponytailLevel(ctx.adapter);
      console.log(level === 'off' ? 'ponytail is off (gate ponytail full|lite|ultra to enable)' : Ponytail.ponytailBanner(level));
      return 0;
    }
    case 'dep': {
      if (args[0] === 'approve') {
        const pkgName = args[1]; const options = kv(args.slice(2));
        if (!pkgName || String(options.why || '').trim().length < 8) {
          console.log('gate dep approve <package> why="<why stdlib and existing code cannot do this>"');
          return 1;
        }
        const saved = Ponytail.saveApprovedDep(ctx.R, pkgName, options.why);
        console.log(`approved dependency ${saved.name}: ${saved.entry.why}`);
        return 0;
      }
      const approved = Ponytail.readApprovedDeps(ctx.R);
      const entries = Object.entries(approved);
      console.log(entries.length ? entries.map(([name, record]) => `  ${name}: ${record.why} (${record.recorded})`).join('\n') : 'no approved dependencies recorded');
      return 0;
    }
    case 'finding': { const r = findingCmd(ctx, args); console.log(r.out); return r.code; }
    case 'findings': { const l = findingsList(ctx, args.includes('--all')); l.forEach((x) => console.log(x)); console.log(`${l.length} finding(s)${args.includes('--all') ? '' : ' open'}`); return 0; }
    case 'left': {
      const o = kv(args.slice(1)); if (args[0] !== 'ok' || String(o.why || '').trim().length < 8) { console.log('gate left ok why="<why the findings kept over 30 days still stay>"'); return 1; }
      ctx.state.leftSeen = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 16); writeJson(ctx.statePath, ctx.state); excuse(ctx, 'left', `"${o.why}"`);
      console.log('kept: findings left before 30 days ago are acknowledged; newer ones come back when they pass 30 days'); return 0;
    }
    case 'renew': {
      const a = ctx.state.active; if (!a) { console.log('no open task'); return 1; }
      const o = kv(args); if (String(o.why || '').trim().length < 8) { console.log('gate renew why="<what is left of this task>"'); return 1; }
      a.renewed = new Date().toISOString(); writeJson(ctx.statePath, ctx.state); excuse(ctx, 'renew', `${a.id} "${o.why}"`);
      console.log(`renewed ${a.id}; the clock restarts (budget unchanged: gate budget ${a.id} <tokens> to change it)`); return 0;
    }
    case 'retro': {
      // v0.18.2: the stop hook asks for a retro once a feature ships; this records it, so nobody hand-edits the registry
      const id = args[0]; const f = id && ctx.reg.features.find((x) => x.id === id);
      if (!f) { console.log(`gate retro <feature>: ${id ? `no feature "${id}"` : 'name the feature'} (${ctx.reg.features.map((x) => x.id).join(', ')})`); return 1; }
      const fns = Object.entries(ctx.reg.functions).filter(([, v]) => v.feature === id); const open = fns.filter(([, v]) => v.status !== 'shipped').map(([n]) => n);
      if (!fns.length || open.length) { console.log(`feature ${id} is not shipped yet${open.length ? ': ' + open.join(', ') : ''}; a retro follows shipping`); return 1; }
      const ip = join(ctx.R, LO(ctx).docs, 'IMPROVEMENTS.md'); const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const line = (existsSync(ip) ? readFileSync(ip, 'utf8') : '').split('\n').reverse().find((l) => new RegExp(`^- \\d{4}-\\d{2}-\\d{2} Retro ${esc}\\b`).test(l));
      if (!line || line.length < 80) { console.log(`gate retro ${id} needs a line in ${LO(ctx).docs}/IMPROVEMENTS.md: "- YYYY-MM-DD Retro ${id}: what escaped, tokens against budget, hook misfires" (80+ characters)`); return 1; }
      f.retro = line.slice(2, 12); save(); console.log(`retro recorded for ${id} (${f.retro})`); return 0;
    }
    case 'done': {
      const a = ctx.state.active; if (!a) { console.log('no open task'); return 1; }
      try { T.pruneOut(); B.pruneSpend(); } catch { /* the saved output is tidied next time */ }
      const sp = summaryPath(ctx, a); const bad = summaryCheck(existsSync(sp) ? readFileSync(sp, 'utf8') : '');
      { const mine = openFindings(ctx).filter((f) => f.task === taskKey(a)); if (mine.length) { console.log(`gate done refused: ${mine.length} finding(s) of this task are open: fix each (gate finding fix <id> proof=...), or give it to a planned task (gate finding move <id> task=<task>):\n  ${mine.slice(0, 10).map((f) => `${f.id} [${f.sev}] ${f.text.slice(0, 100)}`).join('\n  ')}`); return 1; } }
      if (bad) { console.log(`gate done needs the owner's summary in ${relative(ctx.R, sp).replace(/\\/g, '/')}: ${bad}\n${SUMMARY_FORMAT}`); return 1; }
      if (a.id !== 'adhoc') { const x = groupOf(ctx.reg, a.id); const short = x.t.functions.filter((n) => rank(ctx.reg.functions[n].status) < rank('proven'));
        if (short.length) { console.log('not proven yet: ' + short.join(', ')); return 1; }
        const note = kv(args).simpler;
        const testFirst = x.t.functions.map((id) => testFirstFinding(ctx, id));
        if (refusedByRules(ctx, [...taskProofProblems(ctx, x.t), ...testFirst, ['close.design', C.designNoteProblem(note)]])) return 1;
        if (note) x.t.simpler = note.trim();
        x.t.status = 'done'; save();
        if (teamMode(ctx)) { const led = ledger(ctx).filter((r) => r.task === a.id).reduce((n, r) => n + (r.cost || 0), 0);
          const tokens = ctx.state.live?.task === a.id ? Math.max(led, ctx.state.live.v - teamSpent(ctx, (r) => r.task === a.id)) : led;
          appendFileSync(spendPath(ctx), JSON.stringify({ task: a.id, group: x.g.id, who: whoSlug(excuseOwner(ctx)), tokens, at: new Date().toISOString().slice(0, 10) }) + '\n'); } }
      const cp = join(claimDir(ctx), a.id); if (a.id !== 'adhoc' && existsSync(cp)) unlinkSync(cp);
      delete ctx.state.active; writeJson(ctx.statePath, ctx.state); console.log('closed ' + a.id);
      // v0.13.0: the handoff line is drafted from the summary, so the next session and the commit gate both have it
      const hf = L.handoffFile(ctx.R, ctx.adapter); if (hf && L.appendHandoff(ctx.R, hf, L.handoffLine(readFileSync(sp, 'utf8'), a.id)) && (ensureAttrs(ctx.R, LO(ctx).docs, [`${hf} merge=union`]), true)) console.log(`handoff: added a line to ${hf} (edit it if the next session needs more)`);
      console.log('Give the owner this summary as your closing message, as written, once:\n' + readFileSync(sp, 'utf8').trim()); return 0;
    }
    case 'scan': { const stage = args[0] === '--stage' ? args[1] : 'commit'; const f = scan(ctx, stage); f.forEach((x) => console.log(x)); console.log(`gate scan ${stage}: ${f.length} failing`); return f.length ? 1 : 0; }
    case 'report': {
      const c = {}; for (const fn of Object.values(ctx.reg.functions)) c[fn.status] = (c[fn.status] || 0) + 1;
      console.log('functions: ' + STATUSES.map((s) => `${s} ${c[s] || 0}`).join(', '));
      const L = ledger(ctx); const seen = new Set();
      for (const x of tasks(ctx.reg)) if (x.g.plan && !seen.has(x.g.id)) { seen.add(x.g.id); console.log(`group ${x.g.id}: spent ${L.filter((r) => r.group === x.g.id).reduce((n, r) => n + r.cost, 0) + teamSpent(ctx, (r) => r.group === x.g.id)} of ${x.g.plan.budget}`); }
      const ex = join(ctx.R, ctx.adapter.excuses || `${LO(ctx).docs}/excuses.log`);
      console.log(`excuses: ${readLog(ex).length}; spend outside any group: ${L.filter((r) => !r.group).reduce((n, r) => n + r.cost, 0)}`);
      return 0;
    }
    default:
      console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1).filter((l, i, a) => a.slice(0, i + 1).every((x) => x.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
      return cmd ? 1 : 0;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
