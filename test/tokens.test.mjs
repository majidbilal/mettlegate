// node --test test/tokens.test.mjs : the v0.11.0 token rules prove themselves on throwaway folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = mkdtempSync(join(tmpdir(), 'tokhome-'));
process.env.GATE_HOME = HOME;
process.env.GATE_MANAGED = join(HOME, 'no-managed.json'); // never read the machine's real organisation layer
const T = await import('../tokens.mjs');
const G = await import('../gate.mjs');
const GATE = fileURLToPath(new URL('../gate.mjs', import.meta.url));
const OUT = join(HOME, 'gate', 'out');
const cli = (cwd, home, ...a) => spawnSync(process.execPath, [GATE, ...a], { cwd, encoding: 'utf8', env: { ...process.env, GATE_HOME: home, GATE_MANAGED: join(home, 'no-managed.json') } });
const hook = (input, home = HOME) => spawnSync(process.execPath, [GATE, 'hook', 'tokens'], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, GATE_HOME: home, GATE_MANAGED: join(home, 'no-managed.json') } });
const freshHome = () => mkdtempSync(join(tmpdir(), 'tokh-'));
const dir = () => mkdtempSync(join(tmpdir(), 'tokdir-'));
const ad = (rules = {}, extra = {}) => ({ profile: 'solo', rules, ...extra });
const bigLines = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('\n');
const KEY = 'sk-' + 'abcdefghijklmnopqrstuvwxyz0123456789ABCD';

// ---------- out ----------
test('out: secrets are redacted before saving', () => {
  const text = bigLines(3000, (i) => (i === 10 ? `OPENAI_API_KEY=${KEY}` : i === 20 ? 'password=hunter2secret' : `line ${i} of build output here`));
  const s = T.squeeze(text, { label: 'redact' });
  assert.ok(s.id);
  const saved = readFileSync(join(OUT, s.id + '.txt'), 'utf8');
  for (const t of [saved, s.text]) { assert.ok(!t.includes(KEY)); assert.ok(!t.includes('hunter2secret')); }
  assert.match(saved, /password=\[redacted\]/);
});
test('out: squeeze keeps errors and names the saved copy', () => {
  const text = bigLines(3000, (i) => (i === 1200 ? 'Error: checkout total is wrong' : i === 2100 ? 'FAILED tests/cart.test.js' : `ok ${i} step passes fine with plenty of words`));
  const s = T.squeeze(text, { label: 'test', budget: 2000 });
  assert.ok(s.after <= 3000, `after ${s.after}`); assert.ok(s.after < s.before / 5);
  assert.match(s.text, /Error: checkout total is wrong/); assert.match(s.text, /FAILED tests\/cart\.test\.js/);
  assert.match(s.text, new RegExp(`out ${s.id} grep`));
});
test('out: short output passes unchanged', () => {
  const before = existsSync(OUT) ? readdirSync(OUT).length : 0;
  const text = bigLines(20, (i) => `line ${i}`);
  const s = T.squeeze(text, { label: 'short' });
  assert.equal(s.text, text); assert.equal(s.id, null);
  assert.equal(existsSync(OUT) ? readdirSync(OUT).length : 0, before);
});
test('out: an identical rerun names the earlier run', () => {
  const text = bigLines(2500, (i) => `same output ${i} with enough words to count`);
  const a = T.squeeze(text, { label: 'dup' }); const b = T.squeeze(text, { label: 'dup' });
  assert.equal(b.id, a.id); assert.ok(b.repeat); assert.match(b.text, new RegExp(`identical to run ${a.id}`));
});
test('out: gate out greps and slices a saved run', () => {
  const s = T.squeeze(bigLines(3000, (i) => (i === 1500 ? 'needle in the middle' : `hay ${i} and more hay words`)), { label: 'grep' });
  const g = cli(dir(), HOME, 'out', s.id, 'grep', 'needle');
  assert.equal(g.status, 0); assert.match(g.stdout, /1501: needle in the middle/); assert.match(g.stdout, /1 matching line/);
  const sl = cli(dir(), HOME, 'out', s.id, 'slice', '1500:1502');
  assert.equal(sl.status, 0); assert.equal(sl.stdout.trim().split('\n').length, 3); assert.match(sl.stdout, /1501: needle/);
  assert.match(cli(dir(), HOME, 'out').stdout, new RegExp(s.id));
});
test('out: an unknown id is refused', () => {
  const r = cli(dir(), HOME, 'out', 'nosuchrun1', 'grep', 'x');
  assert.equal(r.status, 1); assert.match(r.stdout, /no saved output nosuchrun1/);
  assert.equal(cli(dir(), HOME, 'out', '../../etc').status, 1);
});
test('out: gate run keeps the exit code', () => {
  const r = cli(dir(), HOME, 'run', '--label', 'exit', '--', 'node -e "console.log(1); process.exit(3)"');
  assert.equal(r.status, 3); assert.match(r.stdout, /1/);
  const ok = cli(dir(), HOME, 'run', '--', 'node -e "console.log(2)"');
  assert.equal(ok.status, 0);
});
test('out: prune drops the oldest copies first', () => {
  const h = freshHome(); const o = join(h, 'gate', 'out'); mkdirSync(o, { recursive: true });
  const ids = ['old1', 'mid2', 'new3']; const now = Date.now() / 1000;
  ids.forEach((id, i) => { writeFileSync(join(o, id + '.txt'), 'x'.repeat(600)); utimesSync(join(o, id + '.txt'), now - 3000 + i * 1000, now - 3000 + i * 1000); });
  writeFileSync(join(o, 'index.jsonl'), ids.map((id) => JSON.stringify({ id, hash: id, label: 'p', lines: 1, tokens: 150 })).join('\n') + '\n');
  writeFileSync(join(h, 'gate', 'config.json'), JSON.stringify({ outMaxMB: 0.001 }));
  const r = cli(dir(), h, 'out', 'prune');
  assert.equal(r.status, 0, r.stdout); assert.match(r.stdout, /removed 2/);
  assert.ok(!existsSync(join(o, 'old1.txt'))); assert.ok(!existsSync(join(o, 'mid2.txt'))); assert.ok(existsSync(join(o, 'new3.txt')));
  assert.ok(!readFileSync(join(o, 'index.jsonl'), 'utf8').includes('old1'));
});

// ---------- tok ----------
test('tok: rewrite and params are checked', () => {
  const p = G.rulesProblems({ adapter: ad({ 'tokens.image.size': 'rewrite', 'tokens.read.size': { action: 'rewrite', params: { bogus: 3 } }, 'tokens.shell.heavy': { action: 'rewrite', params: { budget: -1 } }, 'edit.task': 'rewrite' }) });
  assert.ok(p.some((x) => /tokens\.image\.size cannot rewrite/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /tokens\.read\.size: unknown param bogus/.test(x)));
  assert.ok(p.some((x) => /tokens\.shell\.heavy: param budget is a number above 0/.test(x)));
  assert.ok(p.some((x) => /edit\.task cannot rewrite/.test(x)));
  assert.deepEqual(G.rulesProblems({ adapter: ad({ 'tokens.read.size': { action: 'rewrite', params: { fileTokensOver: 500 } } }) }), []);
});
test('tok: profiles and params resolve', () => {
  assert.equal(G.ruleAction({ adapter: ad({}, { profile: 'ci' }) }, 'tokens.shell.heavy'), 'off');
  assert.equal(G.ruleAction({ adapter: ad() }, 'tokens.shell.heavy'), 'rewrite');
  assert.equal(G.ruleAction({ adapter: ad() }, 'tokens.image.size'), 'block');
  assert.equal(G.ruleAction({ adapter: ad({ 'tokens.*': 'observe' }) }, 'tokens.read.size'), 'observe');
  const pr = T.paramsOf(ad({ 'tokens.read.size': { action: 'rewrite', params: { fileTokensOver: 500 } } }), 'tokens.read.size');
  assert.equal(pr.fileTokensOver, 500); assert.equal(pr.sliceLines, 400);
});
test('tok: a test run is wrapped', () => {
  const d = T.decide({ tool_name: 'Bash', tool_input: { command: 'npm test' }, cwd: dir(), session_id: 'wrap1' }, ad());
  assert.equal(d.refuse, null); assert.match(d.input.command, /squeeze --label tokens\.shell\.heavy --budget 2000 --run wrap1/);
  assert.match(d.input.command, /PIPESTATUS\[0\]/);
  const ps = T.decide({ tool_name: 'PowerShell', tool_input: { command: 'npm test' }, cwd: dir() }, ad());
  assert.match(ps.input.command, / run --label tokens\.shell\.heavy --budget 2000 --ps /);
  // the wrapped command really keeps the exit code
  const w = T.wrapBash('node -e "process.exit(4)"', 2000, 'x');
  const bash = spawnSync('bash', ['-c', w], { encoding: 'utf8', env: { ...process.env, GATE_HOME: HOME } });
  if (!bash.error) assert.equal(bash.status, 4);
});
test('tok: structured or cut commands are left alone', () => {
  for (const command of ['git status --porcelain', 'npm test | tail -5', 'gh api x --jq .a', 'npm test > out.txt', 'git log -5', 'ls -la', 'npm test 2>&1 | gistline --budget 900']) {
    const d = T.decide({ tool_name: 'Bash', tool_input: { command }, cwd: dir() }, ad());
    assert.equal(d.input, null, command); assert.equal(d.refuse, null);
  }
  assert.equal(T.decide({ tool_name: 'Bash', tool_input: { command: 'npm test', run_in_background: true }, cwd: dir() }, ad()).input, null);
});
test('tok: a big code read gets an outline once', () => {
  const d = dir(); const fp = join(d, 'big.mjs');
  writeFileSync(fp, bigLines(3000, (i) => (i % 1000 === 0 ? `export function step${i}(a, b) {` : `  const v${i} = a + b + ${i}; // padding padding padding`)));
  const first = hook({ tool_name: 'Read', tool_input: { file_path: fp }, cwd: d, session_id: 'readonce' });
  assert.equal(first.status, 2); assert.match(first.stderr, /Outline:/); assert.match(first.stderr, /L1-1000 +export function step0/);
  assert.match(first.stderr, /tokens\.read\.size; change it: gate rule tokens\.read\.size warn\|off/);
  const again = hook({ tool_name: 'Read', tool_input: { file_path: fp }, cwd: d, session_id: 'readonce' });
  assert.equal(again.status, 0, again.stderr);
  const part = T.decide({ tool_name: 'Read', tool_input: { file_path: fp, offset: 1, limit: 50 }, cwd: d, session_id: 'other' }, ad());
  assert.equal(part.refuse, null); assert.equal(part.input, null);
});
test('tok: a big log read is sliced to its tail', () => {
  const d = dir(); const fp = join(d, 'server.log');
  writeFileSync(fp, bigLines(5000, (i) => `2026-01-01 INFO request ${i} served in 12ms ok fine`));
  const r = T.decide({ tool_name: 'Read', tool_input: { file_path: fp }, cwd: d }, ad());
  assert.equal(r.refuse, null); assert.equal(r.input.limit, 400); assert.equal(r.input.offset, 4601);
  const cat = T.decide({ tool_name: 'Bash', tool_input: { command: `cat ${fp.replace(/\\/g, '/')}` }, cwd: d }, ad());
  assert.match(cat.input.command, /^tail -n 400 /);
});
test('tok: outline lists symbols with ranges', () => {
  const src = ['import x from "y";', 'export function alpha() {', '  return 1;', '}', 'async function beta(a) {', '  return a;', '}', 'export class Gamma {', '  m() {}', '}', 'function delta() {}', ''].join('\n');
  const o = T.outline(src);
  for (const re of [/L2-4 +export function alpha/, /L5-7 +async function beta/, /L8-10 +export class Gamma/, /L11-12 +function delta/]) assert.match(o, re);
  assert.match(T.outline('no symbols here\njust text'), /no symbols found; 2 lines/);
});
test('tok: an outline never depends on how busy the computer is', () => {
  const src = bigLines(3000, (i) => (i % 1000 === 0 ? `export function step${i}() {` : `  const v${i} = ${i};`));
  const calm = T.outline(src); const realNow = Date.now; let clock = 0;
  Date.now = () => (clock += 1000); // every look at the clock finds a second gone
  try { assert.equal(T.outline(src), calm); } finally { Date.now = realNow; }
  assert.match(calm, /L2001-3000 +export function step2000/);
});
test('tok: an outline cut short gives no range past what it read', () => {
  const src = bigLines(100, (i) => (i % 10 === 0 ? `export function step${i}() {` : `  const v${i} = ${i};`));
  const byLines = T.outline(src, { maxLines: 15 });
  assert.match(byLines, /L1-10 +export function step0/); assert.match(byLines, /L11-15 +export function step10/);
  assert.match(byLines, /stopped at line 15 of 100/); assert.doesNotMatch(byLines, /-100 /);
  const bySymbols = T.outline(src, { max: 3 });
  assert.match(bySymbols, /L21-30 +export function step20/); assert.match(bySymbols, /first 3 symbols/); assert.doesNotMatch(bySymbols, /step30/);
  const exact = T.outline(src, { max: 10 });
  assert.match(exact, /L91-100 +export function step90/); assert.doesNotMatch(exact, /first 10 symbols/);
});
test('tok: browser reads and screenshots are clamped', () => {
  const r = T.decide({ tool_name: 'mcp__Claude_Browser__read_page', tool_input: { filter: 'all' } }, ad());
  assert.equal(r.input.max_chars, 4000); assert.equal(r.input.filter, 'all');
  assert.equal(T.decide({ tool_name: 'mcp__Claude_Browser__get_page_text', tool_input: { max_chars: 2000 } }, ad()).input, null);
  const b = T.decide({ tool_name: 'mcp__claude-in-chrome__browser_batch', tool_input: { actions: [{ name: 'computer', input: { action: 'screenshot' } }, { name: 'computer', input: { action: 'left_click', coordinate: [1, 2] } }, { name: 'get_page_text', input: {} }] } }, ad());
  assert.equal(b.input.actions[0].input.scale, 0.5); assert.equal(b.input.actions[1].input.scale, undefined); assert.equal(b.input.actions[2].input.max_chars, 4000);
  const s = T.decide({ tool_name: 'mcp__Claude_Browser__computer', tool_input: { action: 'zoom', region: [0, 0, 9, 9], scale: 1 } }, ad());
  assert.equal(s.input.scale, 0.5);
});
test('tok: a wide image is refused', () => {
  const d = dir(); const fp = join(d, 'wide.png'); const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(b, 0); b.writeUInt32BE(3000, 16); b.writeUInt32BE(800, 20);
  writeFileSync(fp, b);
  const r = T.decide({ tool_name: 'Read', tool_input: { file_path: fp }, cwd: d }, ad());
  assert.match(r.refuse, /3000 px wide/);
  b.writeUInt32BE(800, 16); writeFileSync(join(d, 'small.png'), b);
  assert.equal(T.decide({ tool_name: 'Read', tool_input: { file_path: join(d, 'small.png') }, cwd: d }, ad()).refuse, null);
});
test('tok: web and agent rules are off by default', () => {
  assert.deepEqual(T.decide({ tool_name: 'WebFetch', tool_input: { url: 'https://example.com' } }, ad()), { refuse: null, input: null, notes: [] });
  assert.equal(T.decide({ tool_name: 'Agent', tool_input: { prompt: 'x' } }, ad()).refuse, null);
  const w = T.decide({ tool_name: 'WebFetch', tool_input: { url: 'https://example.com' } }, ad({ 'tokens.web': 'block' }));
  assert.match(w.refuse, /curl -sL "<url>" \| gate squeeze/);
  assert.match(T.decide({ tool_name: 'Task', tool_input: {} }, ad({ 'tokens.agents': 'block' })).refuse, /subagent/);
});
test('tok: the hook rewrites without approving', () => {
  const r = hook({ tool_name: 'Bash', tool_input: { command: 'npm test', description: 'run tests' }, cwd: dir(), session_id: 'hk1' });
  assert.equal(r.status, 0, r.stderr); const o = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(o.hookEventName, 'PreToolUse'); assert.equal(o.permissionDecision, undefined);
  assert.match(o.updatedInput.command, /squeeze/); assert.equal(o.updatedInput.description, 'run tests');
  assert.match(o.additionalContext, /tokens\.shell\.heavy/); assert.match(o.additionalContext, /gate rule tokens\.shell\.heavy/);
  const quiet = hook({ tool_name: 'Bash', tool_input: { command: 'ls' }, cwd: dir() });
  assert.equal(quiet.status, 0); assert.equal(quiet.stdout, '');
});
test('tok: install registers the tokens hook', () => {
  const h = freshHome(); const r = cli(dir(), h, 'install', '--yes');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const s = JSON.parse(readFileSync(join(h, 'settings.json'), 'utf8'));
  const tok = s.hooks.PreToolUse.find((x) => x.hooks.some((y) => /hook tokens$/.test(y.command)));
  assert.ok(tok, 'tokens hook registered');
  for (const t of ['Read', 'Bash', 'PowerShell', 'get_page_text', 'read_page', 'computer', 'browser_batch']) assert.ok(tok.matcher.includes(t), t);
  assert.ok(new RegExp(`^(${tok.matcher})$`).test('mcp__Claude_Browser__read_page'));
  assert.equal(tok.hooks[0].timeout, 10);
});

// ---------- runs, learn, stats, bench ----------
test('runs: decisions are logged per session', () => {
  T.squeeze(bigLines(3000, (i) => `run ${i} log line with words`), { label: 'tokens.shell.heavy', session: 's1' });
  T.decide({ tool_name: 'mcp__Claude_Browser__read_page', tool_input: {}, session_id: 's1' }, ad());
  const lines = readFileSync(join(HOME, 'gate', 'runs', 's1.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const sq = lines.find((x) => x.rule === 'tokens.shell.heavy');
  assert.ok(sq.before > sq.after && sq.after > 0); assert.equal(sq.action, 'squeeze');
  assert.ok(lines.some((x) => x.rule === 'tokens.browser.read' && x.action === 'rewrite'));
  assert.ok(!JSON.stringify(lines).includes('run 17 log line'));
});
const writeRuns = (h, sessions) => { const d = join(h, 'gate', 'runs'); mkdirSync(d, { recursive: true }); for (const [s, lines] of Object.entries(sessions)) writeFileSync(join(d, s + '.jsonl'), lines.map((x) => JSON.stringify({ at: new Date().toISOString().slice(0, 19), ...x })).join('\n') + '\n'); };
test('learn: recommends after five sessions', () => {
  const h = freshHome(); const s = {}; for (let i = 0; i < 5; i++) s['a' + i] = [{ rule: 'tokens.shell.heavy', action: 'observe', before: 9000, after: 1500 }];
  writeRuns(h, s); const r = cli(dir(), h, 'learn');
  assert.equal(r.status, 0); assert.match(r.stdout, /5 sessions/); assert.match(r.stdout, /recommend: .*gate setup --tokens on --profile solo/);
});
test('learn: too few sessions says how many more', () => {
  const h = freshHome(); writeRuns(h, { b1: [{ rule: 'tokens.read.size', action: 'observe', before: 30000, after: 900 }], b2: [{ rule: 'tokens.read.size', action: 'observe', before: 30000, after: 900 }] });
  assert.match(cli(dir(), h, 'learn').stdout, /2 session\(s\) logged; 3 more needed/);
});
test('stats: savings and unrecovered refusals', () => {
  const h = freshHome();
  writeRuns(h, { c1: [{ rule: 'tokens.read.size', action: 'rewrite', before: 30000, after: 2000, key: 'k1' }, { rule: 'tokens.image.size', action: 'block', key: 'img' }, { rule: 'tokens.image.size', action: 'block', key: 'img' }],
    c2: [{ rule: 'tokens.shell.heavy', action: 'squeeze', before: 8000, after: 1000 }] });
  const r = cli(dir(), h, 'stats'); assert.equal(r.status, 0);
  assert.match(r.stdout, /tokens\.read\.size +rewrites 1 .*saved ~28000 tokens/); assert.match(r.stdout, /tokens\.shell\.heavy +rewrites 0 +squeezed 1 .*saved ~7000/);
  assert.match(r.stdout, /not recovered .*: 1/); assert.match(r.stdout, /Task Friction Index: 0\.50/);
});
test('bench: rules save at least a quarter and keep errors', async () => {
  const { runBench } = await import('../bench/run.mjs'); const r = runBench();
  assert.ok(r.saved >= 0.25, `saved ${r.saved}`); assert.ok(r.errorsKept);
  assert.ok(r.rows.find((x) => x.name === 'porcelain status').after === r.rows.find((x) => x.name === 'porcelain status').before);
});

// ---------- setup, status ----------
test('setup: install takes flags', () => {
  const h = freshHome(); const r = cli(dir(), h, 'install', '--yes', '--profile', 'team', '--budget', 'day=3M', '--tokens', 'watch');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = JSON.parse(readFileSync(join(h, 'gate', 'config.json'), 'utf8'));
  assert.equal(c.profile, 'team'); assert.equal(c.budgets.day, 3000000); assert.equal(c.rules['tokens.*'], 'observe');
  assert.ok(existsSync(join(h, 'settings.json')));
});
test('setup: a flag value may hold an equals sign', () => {
  const h = freshHome(); const r = cli(dir(), h, 'setup', '--yes', '--budget=day=3M', '--profile=team');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = JSON.parse(readFileSync(join(h, 'gate', 'config.json'), 'utf8'));
  assert.equal(c.budgets.day, 3000000); assert.equal(c.profile, 'team');
});
test('setup: a bad answer is refused', () => {
  const h = freshHome(); const r = cli(dir(), h, 'install', '--yes', '--profile', 'nope');
  assert.equal(r.status, 1); assert.match(r.stdout, /unknown profile nope; pick one of solo/);
  assert.ok(!existsSync(join(h, 'settings.json')), 'nothing installed on a bad answer');
  assert.equal(cli(dir(), h, 'setup', '--yes', '--budget', 'lots').status, 1);
  assert.equal(cli(dir(), h, 'setup', '--yes', '--tokens', 'maybe').status, 1);
});
test('setup: gate setup reruns the questions', () => {
  const h = freshHome(); assert.equal(cli(dir(), h, 'install', '--yes', '--tokens', 'watch').status, 0);
  const before = readFileSync(join(h, 'settings.json'), 'utf8');
  const r = cli(dir(), h, 'setup', '--yes', '--tokens', 'on'); assert.equal(r.status, 0, r.stdout);
  const c = JSON.parse(readFileSync(join(h, 'gate', 'config.json'), 'utf8'));
  assert.equal(c.rules?.['tokens.*'], undefined); assert.equal(readFileSync(join(h, 'settings.json'), 'utf8'), before);
  assert.match(r.stdout, /hooks unchanged/);
  // a rerun with no flags keeps earlier answers
  assert.equal(cli(dir(), h, 'setup', '--yes', '--profile', 'team', '--budget', 'day=2M', '--tokens', 'watch').status, 0);
  assert.equal(cli(dir(), h, 'setup', '--yes').status, 0);
  const k = JSON.parse(readFileSync(join(h, 'gate', 'config.json'), 'utf8'));
  assert.equal(k.profile, 'team'); assert.equal(k.budgets.day, 2000000); assert.equal(k.rules['tokens.*'], 'observe');
});
test('status: shows profile, token rules, budget and savings', () => {
  const h = freshHome(); const R = dir(); mkdirSync(join(R, '.git')); writeFileSync(join(R, 'package.json'), '{"name":"x"}');
  assert.equal(cli(R, h, 'setup', '--yes', '--budget', 'day=3M').status, 0);
  assert.equal(cli(R, h, 'init').status, 0);
  writeRuns(h, { d1: [{ rule: 'tokens.read.size', action: 'rewrite', before: 30000, after: 1000 }] });
  const r = cli(R, h, 'status'); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /profile: solo \(user\)/); assert.match(r.stdout, /token rules: shell\.heavy rewrite \[default\]/);
  assert.match(r.stdout, /spend budgets: day \d+% of 3,000,000/); assert.match(r.stdout, /saved today: ~29,000 tokens in 1/);
});
