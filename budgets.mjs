// mettlegate budgets (v0.12.0): one budget shape for tokens and dollars over a day, a week, a session, a project, a
// context window, each model and each agent; a spend log that feeds it; the managed floor; and gate import guard.
// gate.mjs imports this module and this module imports gate.mjs: nothing here runs at load time, so the cycle is safe.
import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, renameSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { HOME_GATE, ACTIONS, PROFILES, findRoot } from './gate.mjs';

const norm = (p) => String(p).replace(/\\/g, '/');
const readJ = (p, d = null) => { try { return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : d; } catch { return d; } };
const writeJ = (p, v) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p + '.tmp', JSON.stringify(v, null, 2) + '\n'); renameSync(p + '.tmp', p); };
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
const money = (n) => '$' + (Math.round(n * 100) / 100).toFixed(2);

// ---------- prices ----------
// dollars per million tokens: [input, output, cache read, cache write], matched by a part of the model id. A "prices"
// key in any config layer adds or replaces rows. These are list prices when written: check yours.
export const PRICES = { opus: [15, 75, 1.5, 18.75], sonnet: [3, 15, 0.3, 3.75], haiku: [1, 5, 0.1, 1.25], fable: [3, 15, 0.3, 3.75], other: [3, 15, 0.3, 3.75] };
export function priceOf(model, table = {}) {
  const all = { ...PRICES, ...table }; const m = String(model || '').toLowerCase();
  const k = Object.keys(all).filter((x) => x !== 'other' && m.includes(x.toLowerCase())).sort((a, b) => b.length - a.length)[0];
  return all[k || 'other'];
}
export function usdOf(t, model, table) {
  if (!t) return 0; const p = priceOf(model, table);
  return ((t.input || 0) * p[0] + (t.output || 0) * p[1] + (t.cacheRead || 0) * p[2] + (t.cacheWrite || 0) * p[3]) / 1e6;
}

// ---------- the spend log ----------
// one row per turn (Stop) and per subagent (SubagentStop), machine-wide, so a day budget counts every gated project
export const spendPath = () => join(HOME_GATE, 'spend.jsonl');
export const agentOf = (input = {}) => String(process.env.GATE_AGENT || input.agent_type || 'main').slice(0, 40);
export function logSpend(row) {
  mkdirSync(dirname(spendPath()), { recursive: true });
  appendFileSync(spendPath(), JSON.stringify({ at: new Date().toISOString().slice(0, 16), ...row }) + '\n');
}
export function readSpend(since = '') {
  const p = spendPath(); if (!existsSync(p)) return [];
  const out = []; for (const l of readFileSync(p, 'utf8').split('\n')) { if (!l.trim()) continue; try { const r = JSON.parse(l); if (r && String(r.at) >= since) out.push(r); } catch { /* skipped */ } }
  return out;
}
export const SPEND_KEEP_DAYS = 40;
export function pruneSpend(now = Date.now()) {
  const p = spendPath(); if (!existsSync(p)) return 0; const cut = new Date(now - SPEND_KEEP_DAYS * 86400000).toISOString().slice(0, 16);
  const L = readFileSync(p, 'utf8').split('\n').filter((l) => l.trim()); const keep = L.filter((l) => { try { return String(JSON.parse(l).at) >= cut; } catch { return false; } });
  if (keep.length === L.length) return 0; writeFileSync(p + '.tmp', keep.map((l) => l + '\n').join('')); renameSync(p + '.tmp', p); return L.length - keep.length;
}
// the model that did most of a turn's work (by output), so the row names that model
export function topModel(models = {}) { return Object.entries(models).sort((a, b) => (b[1].output || 0) - (a[1].output || 0))[0]?.[0] || 'unknown'; }
// a turn's row, priced model by model when the turn mixed models
export function spendRow({ t, models = {}, project, session, agent, prices }) {
  const usd = Object.keys(models).length ? Object.entries(models).reduce((n, [m, x]) => n + usdOf(x, m, prices), 0) : usdOf(t, 'other', prices);
  const tokens = Math.round((t.input || 0) + (t.cacheWrite || 0) + (t.output || 0) + (t.cacheRead || 0) / 10);
  return { project: project ? norm(project) : null, session: session ? String(session) : null, model: topModel(models), agent, tokens, usd: Math.round(usd * 10000) / 10000 };
}

// ---------- budgets ----------
// "budgets": { "day": 3000000, "week": ..., "session": ..., "project": ..., "usd": { "day": 20 }, "context": 70, "window": 200000,
//   "warn": [50, 80], "stop": 150, "agents": { "<name>": { "day": ..., "usd": { "day": ... } } }, "models": { "<id>": { ... } } }
export const PERIODS = ['day', 'week', 'session', 'project'];
export const SCOPE_HELP = 'day, week, session, project, context, model:<id> or agent:<name>';
export const MARKS = { warn: [80], stop: 150 };
export function parseAmount(s) {
  const v = String(s || '').trim(); let m;
  if ((m = /^\$(\d+(?:\.\d+)?)$/.exec(v))) return { usd: Number(m[1]) };
  if ((m = /^(\d+(?:\.\d+)?)%$/.exec(v))) return { pct: Number(m[1]) };
  if ((m = /^(\d+(?:\.\d+)?)([kKmM]?)$/.exec(v))) return { tokens: Math.round(Number(m[1]) * ({ k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1)) };
  if (v === 'off' || v === 'none') return { off: true };
  return null;
}
// gate budget set <scope> <amount> [per=day] [warn=50,80] [stop=150%]: returns { budgets } or { bad }
export function setBudget(budgets, scope, amount, o = {}) {
  const b = JSON.parse(JSON.stringify(budgets || {})); const a = parseAmount(amount);
  const sm = /^(day|week|session|project|context|(model|agent):([\w.:@/-]{1,60}))$/.exec(String(scope || ''));
  if (!sm) return { bad: `unknown scope ${scope || '(none)'}: use ${SCOPE_HELP}` };
  if (!a) return { bad: `unknown amount ${amount || '(none)'}: tokens (2M, 300k, 50000), dollars ($5), a percent for context (70%) or off` };
  if (scope === 'context') { if (a.off) delete b.context; else if (!a.pct || a.pct > 100) return { bad: 'context takes a percent of the window, e.g. 70%' }; else b.context = a.pct; }
  else {
    if (a.pct) return { bad: 'a percent is only for context; use tokens (2M) or dollars ($5)' };
    let node = b, per = scope;
    if (sm[2]) { const key = sm[2] + 's'; per = o.per || 'day'; if (!PERIODS.includes(per)) return { bad: `per= is one of ${PERIODS.join(', ')}` };
      b[key] = b[key] || {}; node = b[key][sm[3]] = b[key][sm[3]] || {}; }
    if (a.off) { delete node[per]; if (node.usd) delete node.usd[per]; }
    else if (a.usd != null) node.usd = { ...(node.usd || {}), [per]: a.usd };
    else node[per] = a.tokens;
  }
  if (o.warn) { const w = String(o.warn).split(',').map((x) => Number(String(x).replace('%', ''))); if (w.some((x) => !(x > 0 && x < 1000))) return { bad: 'warn= is percents, e.g. warn=50,80' }; b.warn = w.sort((x, y) => x - y); }
  if (o.stop) { const s = Number(String(o.stop).replace('%', '')); if (!(s > 0)) return { bad: 'stop= is a percent, e.g. stop=150%' }; b.stop = s; }
  return { budgets: b };
}
// where a period starts (local midnight; a week is the last 7 days)
export function since(per, now = Date.now()) {
  if (per === 'day') { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.toISOString().slice(0, 16); }
  if (per === 'week') return new Date(now - 7 * 86400000).toISOString().slice(0, 16);
  return '';
}
// every budget that applies, with its spend: logged rows plus the turn so far.
// who = { project, session, agent }; live = { tokens, usd, model } for the turn not yet logged
export function budgetLines(budgets, rows, who, live = { tokens: 0, usd: 0, model: null }, now = Date.now()) {
  const b = budgets || {}; const out = [];
  const pick = (r, per) => (per === 'session' ? r.session === who.session : per === 'project' ? r.project === norm(who.project || '') : String(r.at) >= since(per, now));
  const add = (label, node, filter, liveOk) => {
    for (const per of PERIODS) for (const unit of ['tokens', 'usd']) {
      const cap = unit === 'usd' ? node.usd?.[per] : node[per]; if (!(cap > 0)) continue;
      const field = unit === 'usd' ? 'usd' : 'tokens';
      const spent = rows.filter((r) => filter(r) && pick(r, per)).reduce((n, r) => n + (r[field] || 0), 0) + (liveOk ? live[field] || 0 : 0);
      out.push({ scope: label ? `${label} ${per}` : per, label, key: `${label || 'all'}:${per}:${unit}`, per, unit, cap, spent, pct: (spent / cap) * 100 });
    }
  };
  add('', b, () => true, true);
  for (const [name, node] of Object.entries(b.agents || {})) add(`agent:${name}`, node, (r) => r.agent === name, who.agent === name);
  for (const [id, node] of Object.entries(b.models || {})) add(`model:${id}`, node, (r) => String(r.model || '').toLowerCase().includes(id.toLowerCase()), String(live.model || '').toLowerCase().includes(id.toLowerCase()));
  return out;
}
const amount = (x, n) => (x.unit === 'usd' ? money(n) : fmt(n) + ' tokens');
// the check on every edit and shell call: one note per mark crossed, and a stop message past stop%. An agent is
// stopped only by the shared budgets and its own; another agent's cap never stops it.
export function spendCheck(budgets, lines, asked = {}, who = {}, now = Date.now()) {
  const b = budgets || {}; const warn = b.warn || MARKS.warn; const stop = b.stop || MARKS.stop; const notes = []; let stopMsg = null;
  const day = new Date(now).toISOString().slice(0, 10);
  for (const x of lines) {
    if (x.label.startsWith('agent:') && x.label !== `agent:${who.agent || 'main'}`) continue;
    const period = x.per === 'day' ? day : x.per === 'week' ? 'w' + Math.floor(now / (7 * 86400000)) : x.per;
    if (x.pct >= stop) { if (!stopMsg) stopMsg = `Spend budget STOP: ${x.scope} spent ${amount(x, x.spent)} of ${amount(x, x.cap)} (${Math.round(x.pct)}%, stop at ${stop}%). Close what is shipped (gate done), or the owner raises it with gate budget set ${x.label || x.per} <amount>${x.label ? ` per=${x.per}` : ''}. GATE_OK="spend: <why>" lifts it for one call.`; continue; }
    const crossed = warn.filter((w) => x.pct >= w).pop(); if (crossed == null) continue;
    const k = `spend:${x.key}:${period}:${x.cap}:${crossed}`; if (asked[k]) continue; asked[k] = true;
    notes.push(`[spend] ${x.scope} budget at ${Math.round(x.pct)}% (${amount(x, x.spent)} of ${amount(x, x.cap)}); calls stop at ${stop}%. Finish the smallest shippable piece.`);
  }
  return { notes, stop: stopMsg, asked };
}
// gate budget show: each budget with its spend, then today's spend by agent and by model
export function showText(budgets, rows, who, now = Date.now()) {
  const b = budgets || {}; const L = [];
  const lines = budgetLines(b, rows, who, undefined, now);
  L.push(lines.length ? 'budgets:' : 'no spend budgets set (gate budget set day 3M, or day $20)');
  for (const x of lines) L.push(`  ${x.scope.padEnd(24)} ${amount(x, x.spent).padStart(18)} of ${amount(x, x.cap).padEnd(18)} ${String(Math.round(x.pct)).padStart(4)}%`);
  if (b.context) L.push(`  context                  over ${b.context}% of a ${fmt(b.window || 200000)}-token window suggests a fresh session`);
  L.push(`marks: warn at ${(b.warn || MARKS.warn).join('%, ')}%, stop at ${b.stop || MARKS.stop}%`);
  const today = rows.filter((r) => String(r.at) >= since('day', now));
  for (const k of ['agent', 'model']) {
    const by = {}; for (const r of today) { const v = r[k] || 'unknown'; by[v] = by[v] || { tokens: 0, usd: 0 }; by[v].tokens += r.tokens || 0; by[v].usd += r.usd || 0; }
    if (Object.keys(by).length) { L.push(`today by ${k}:`); for (const [v, s] of Object.entries(by).sort((a, c) => c[1].tokens - a[1].tokens)) L.push(`  ${v.padEnd(24)} ${fmt(s.tokens).padStart(12)} tokens  ${money(s.usd)}`); }
  }
  return L.join('\n');
}
// the line gate status shows
export function statusLine(budgets, rows, who, now = Date.now()) {
  const lines = budgetLines(budgets, rows, who, undefined, now);
  if (!lines.length) return 'spend budgets: none (gate budget set day 3M, or gate setup --budget day=3M)';
  return 'spend budgets: ' + lines.map((x) => `${x.scope} ${Math.round(x.pct)}% of ${x.unit === 'usd' ? money(x.cap) : fmt(x.cap)}`).join(', ');
}

// ---------- the managed floor ----------
// What the managed layer sets, a later layer may make stricter but never looser: a rule's action
// (off < observe < warn < rewrite < block), the profile (observe/ci < light < solo < team/strict) and budget caps
// (lower is stricter). Each loosening is undone and named, so gate status and gate rules can say what the floor kept.
const ASTR = (a) => Math.max(0, ACTIONS.indexOf(a));
export const PSTR = { observe: 0, ci: 0, light: 1, solo: 2, team: 3, strict: 3 };
const actOf = (v) => (v && typeof v === 'object' ? v.action : v);
export function applyFloor(out, sources, managed) {
  const floored = []; if (!managed || typeof managed !== 'object') return floored;
  if (managed.profile && PROFILES[managed.profile] && (PSTR[out.profile] ?? 2) < PSTR[managed.profile]) {
    floored.push(`profile ${out.profile} -> ${managed.profile}`); out.profile = managed.profile; sources.profile = 'managed'; }
  for (const [mid, mv] of Object.entries(managed.rules || {})) {
    const ma = actOf(mv); if (!ACTIONS.includes(ma)) continue;
    const covers = (k) => k === mid || mid === '*' || (mid.endsWith('.*') && k.startsWith(mid.slice(0, -1)));
    for (const k of Object.keys(out.rules || {})) {
      if (!covers(k)) continue; const v = out.rules[k]; const a = actOf(v);
      if (ACTIONS.includes(a) && ASTR(a) < ASTR(ma)) { floored.push(`rules.${k} ${a} -> ${ma}`); out.rules[k] = v && typeof v === 'object' ? { ...v, action: ma } : ma; sources[`rules.${k}`] = 'managed'; }
    }
  }
  const cap = (m, o, path) => {
    for (const [k, mv] of Object.entries(m || {})) {
      if (k === 'warn') continue;
      if (typeof mv === 'number') { if (!(typeof o[k] === 'number' && o[k] <= mv)) { if (o[k] !== undefined) floored.push(`${path}.${k} ${o[k]} -> ${mv}`); o[k] = mv; } }
      else if (mv && typeof mv === 'object' && !Array.isArray(mv)) { o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {}; cap(mv, o[k], `${path}.${k}`); }
    }
  };
  if (managed.budgets && typeof managed.budgets === 'object') { const before = floored.length; out.budgets = JSON.parse(JSON.stringify(out.budgets || {})); cap(managed.budgets, out.budgets, 'budgets'); if (floored.length > before) sources.budgets = 'managed'; }
  return floored;
}

// ---------- gate import guard ----------
// Claude Guard kept project settings in .claude/guard.json and kill switches in CLAUDE_*_GUARD=off. This maps what has
// a gate rule and names what has none, so nothing is dropped without being said.
const KNOWN_UNMAPPED = {
  'token.rulesFile': 'the token rules are built in', 'token.readLimitCap': 'tokens.read.size slices by tokens', 'token.uiScript': 'no phone screen rule yet',
  'token.sourceDirs': 'code is found by the stack pack', 'token.searchExempt': 'no exempt list', 'token.strictDownloads': 'no download rule', 'token.tallShotRule': 'tokens.browser.shot clamps scale',
  'handoff.docs': 'gate reads docs/HANDOFF.md', 'handoff.watch': 'the commit gate watches every change', 'handoff.ignore': 'no ignore list', 'handoff.stopGate': 'the Stop hook never traps',
  'handoff.commitTriggers': 'commit.handoff applies to every commit', 'handoff.taskGate': 'tasks live in the registry', 'handoff.note': 'no custom note',
  'security.writes': 'secrets are scanned at commit', 'security.commands': 'secrets are scanned at commit', 'security.auditDoc': 'deploy.audit keeps its own record',
  'security.auditMaxDays': 'deploy.audit keeps its own window', 'security.allowPaths': 'no allow list for the commit scan', 'security.deployExtra': 'deploys are found by the adapter',
  builds: 'paid builds arrive in 0.13.0', bootstrap: 'gate init sets a repo up',
};
const SWITCHES = ['CLAUDE_TOKEN_GUARD', 'CLAUDE_HANDOFF_GUARD', 'CLAUDE_SECURITY_GUARD', 'CLAUDE_BUILD_GUARD', 'CLAUDE_DOCS_GUARD'];
export function importGuard(R, env = process.env) {
  const g = readJ(join(R, '.claude', 'guard.json'), null); const rules = {}; const mapped = []; const unmapped = [];
  const off = (k) => String(env[k] || '').toLowerCase() === 'off';
  if (!g && !SWITCHES.some(off)) return { nothing: true, rules, mapped, unmapped };
  const c = g || {}; const sect = (v) => (v === false ? { enabled: false } : v || {});
  const tok = sect(c.token), hand = sect(c.handoff), sec = sect(c.security);
  if (tok.enabled === false || off('CLAUDE_TOKEN_GUARD')) { rules['tokens.*'] = 'off'; mapped.push('token guard off -> rules tokens.* off'); }
  else {
    if (tok.bigFileLines > 0) { const n = Math.max(2000, Math.round(tok.bigFileLines * 10)); rules['tokens.read.size'] = { action: 'rewrite', params: { fileTokensOver: n } }; mapped.push(`token.bigFileLines ${tok.bigFileLines} -> tokens.read.size fileTokensOver ${n} (about 10 tokens a line)`); }
    (tok.blocks || []).forEach((b, i) => { if (!b || !b.match) return; const id = `guard.block-${i + 1}`;
      rules[id] = { on: 'Bash', when: { command: b.match, ...(b.unless ? { commandNot: b.unless } : {}) }, action: 'block', message: String(b.reason || 'blocked by the project (from guard.json)').slice(0, 300) };
      mapped.push(`token.blocks[${i}] -> repo rule ${id}`); });
    (tok.heavyExtra || []).forEach((re, i) => { const id = `guard.heavy-${i + 1}`;
      rules[id] = { on: 'Bash', when: { command: re, commandNot: '\\|\\s*(gate|gistline|head|tail|grep)\\b|>\\s*\\S' }, action: 'warn', message: 'heavy command: run it as gate run -- <command> so its output is squeezed' };
      mapped.push(`token.heavyExtra[${i}] -> repo rule ${id} (warn)`); });
  }
  if (hand.enabled === false || hand.commitGate === false || off('CLAUDE_HANDOFF_GUARD')) { rules['commit.handoff'] = 'off'; mapped.push('handoff guard off -> rules commit.handoff off'); }
  if (sec.enabled === false || off('CLAUDE_SECURITY_GUARD')) { rules['ship.scan'] = 'warn'; mapped.push('security guard off -> ship.scan warn (commit.secrets always blocks)'); }
  else { if (sec.deploys === false) { rules['deploy.audit'] = 'warn'; mapped.push('security.deploys false -> deploy.audit warn'); }
    if (sec.commits === false) unmapped.push('security.commits false: commit.secrets cannot be turned off'); }
  if (off('CLAUDE_BUILD_GUARD')) unmapped.push('CLAUDE_BUILD_GUARD=off: paid builds arrive in 0.13.0');
  if (off('CLAUDE_DOCS_GUARD')) unmapped.push('CLAUDE_DOCS_GUARD=off: gate has no doc-section rule; that stays in the owner add-on');
  for (const [name, o] of [['token', tok], ['handoff', hand], ['security', sec]]) for (const k of Object.keys(o)) {
    const why = KNOWN_UNMAPPED[`${name}.${k}`]; if (why && o[k] !== null && !(Array.isArray(o[k]) && !o[k].length)) unmapped.push(`${name}.${k}: ${why}`); }
  for (const k of ['builds', 'bootstrap']) if (c[k] !== undefined) unmapped.push(`${k}: ${KNOWN_UNMAPPED[k]}`);
  return { nothing: false, rules, mapped, unmapped };
}
export function importGuardCmd(args, cwd = process.cwd()) {
  const R = findRoot(cwd) || resolve(cwd); const r = importGuard(R);
  if (r.nothing) { console.log('nothing to import: no .claude/guard.json and no CLAUDE_*_GUARD=off switch'); return 0; }
  console.log('maps to gate rules:'); (r.mapped.length ? r.mapped : ['(nothing)']).forEach((x) => console.log('  ' + x));
  if (r.unmapped.length) { console.log('not mapped:'); r.unmapped.forEach((x) => console.log('  ' + x)); }
  if (!args.includes('--write')) { console.log('dry run: gate import guard --write adds these rules to .claude/gate.json'); return 0; }
  const p = join(R, '.claude', 'gate.json'); const a = readJ(p, {}); a.rules = { ...(a.rules || {}), ...r.rules }; writeJ(p, a);
  console.log(`wrote ${Object.keys(r.rules).length} rule(s) to .claude/gate.json; .claude/guard.json is left for you to remove`); return 0;
}
