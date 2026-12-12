// node --test test/budgets.test.mjs : the v0.12.0 budgets, spend log, managed floor and guard import, on throwaway folders.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = mkdtempSync(join(tmpdir(), 'budhome-'));
process.env.GATE_HOME = HOME;
process.env.GATE_MANAGED = join(HOME, 'no-managed.json');
delete process.env.GATE_AGENT;
const G = await import('../gate.mjs');
const B = await import('../budgets.mjs');
const GATE = fileURLToPath(new URL('../gate.mjs', import.meta.url));
const SWITCHES = ['CLAUDE_TOKEN_GUARD', 'CLAUDE_HANDOFF_GUARD', 'CLAUDE_SECURITY_GUARD', 'CLAUDE_BUILD_GUARD', 'CLAUDE_DOCS_GUARD'];
const env = (home, extra = {}) => { const e = { ...process.env, GATE_HOME: home, GATE_MANAGED: join(home, 'no-managed.json'), ...extra }; for (const k of SWITCHES) if (!(k in extra)) delete e[k]; delete e.GATE_AGENT; return e; };
const cli = (cwd, home, ...a) => spawnSync(process.execPath, [GATE, ...a], { cwd, encoding: 'utf8', env: env(home) });
const hookRun = (which, input, home) => spawnSync(process.execPath, [GATE, 'hook', which], { input: JSON.stringify(input), encoding: 'utf8', env: env(home) });
const dir = () => mkdtempSync(join(tmpdir(), 'buddir-'));
const freshHome = () => mkdtempSync(join(tmpdir(), 'budh-'));
const spendFile = (home = HOME) => join(home, 'gate', 'spend.jsonl');
const rows = (home = HOME) => (existsSync(spendFile(home)) ? readFileSync(spendFile(home), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const now = () => new Date().toISOString().slice(0, 16);
const seed = (list, home = HOME) => { mkdirSync(join(home, 'gate'), { recursive: true }); writeFileSync(spendFile(home), list.map((r) => JSON.stringify({ at: now(), project: null, session: 's', model: 'claude-opus-5-5', agent: 'main', usd: 0, ...r }) + '\n').join('')); };
const fakeCtx = (budgets, state = {}) => { const d = dir(); return { R: d, adapter: { profile: 'solo', rules: {}, budgets }, state, statePath: join(d, 'state.json'), notes: [] }; };
const msg = (id, model, out, inp = 100) => JSON.stringify({ type: 'assistant', message: { id, model, usage: { input_tokens: inp, output_tokens: out, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
beforeEach(() => seed([]));

function gated() {
  const R = dir(); mkdirSync(join(R, '.git'));
  writeFileSync(join(R, 'package.json'), '{"name":"x","scripts":{"test":"node --test"}}');
  G.init(R); return R;
}

// ---------- spend.log ----------
test('spend: a stop logs model, agent, tokens and dollars', () => {
  const home = freshHome(); const R = gated(); const t = join(R, 't.jsonl');
  writeFileSync(t, [msg('a', 'claude-opus-5-5', 1000), msg('b', 'claude-haiku-5-5', 10), msg('a', 'claude-opus-5-5', 1000)].join('\n') + '\n');
  const r = hookRun('stop', { session_id: 'sess-1', transcript_path: t, cwd: R }, home);
  assert.equal(r.status, 0, r.stderr);
  const rs = rows(home); assert.equal(rs.length, 1, JSON.stringify(rs));
  const x = rs[0]; assert.equal(x.model, 'claude-opus-5-5'); assert.equal(x.agent, 'main'); assert.equal(x.session, 'sess-1');
  assert.equal(x.tokens, 100 + 1000 + 100 + 10); // message a counted once
  const want = (100 * 15 + 1000 * 75 + 100 * 1 + 10 * 5) / 1e6; assert.ok(Math.abs(x.usd - want) < 0.0001, `${x.usd} vs ${want}`);
});
test('spend: a subagent is logged once under its type', () => {
  const home = freshHome(); const d = dir(); const t = join(d, 'agent.jsonl');
  writeFileSync(t, msg('z', 'claude-sonnet-5-5', 500) + '\n');
  const input = { session_id: 's9', agent_id: 'ag-1', agent_type: 'reviewer', agent_transcript_path: t, cwd: d };
  assert.equal(hookRun('subagent-stop', input, home).status, 0); assert.equal(hookRun('subagent-stop', input, home).status, 0);
  const rs = rows(home); assert.equal(rs.length, 1); assert.equal(rs[0].agent, 'reviewer'); assert.equal(rs[0].tokens, 600); assert.equal(rs[0].sub, 'ag-1');
});

// ---------- budget.set ----------
test('budget: set writes tokens, dollars and marks', () => {
  const home = freshHome(); const d = dir();
  assert.equal(cli(d, home, 'budget', 'set', 'day', '2M', 'warn=50,80', 'stop=150%').status, 0);
  const r = cli(d, home, 'budget', 'set', 'agent:reviewer', '$5'); assert.equal(r.status, 0, r.stdout);
  assert.equal(cli(d, home, 'budget', 'set', 'context', '70%').status, 0);
  const c = JSON.parse(readFileSync(join(home, 'gate', 'config.json'), 'utf8')).budgets;
  assert.equal(c.day, 2000000); assert.deepEqual(c.warn, [50, 80]); assert.equal(c.stop, 150); assert.equal(c.agents.reviewer.usd.day, 5); assert.equal(c.context, 70);
});
test('budget: a bad scope or amount is refused', () => {
  const home = freshHome(); const d = dir();
  const a = cli(d, home, 'budget', 'set', 'fortnight', '2M'); assert.equal(a.status, 1); assert.match(a.stdout, /unknown scope fortnight.*day, week, session/);
  const b = cli(d, home, 'budget', 'set', 'day', 'lots'); assert.equal(b.status, 1); assert.match(b.stdout, /unknown amount lots.*tokens/);
  assert.ok(!existsSync(join(home, 'gate', 'config.json')));
});

// ---------- spend.gate ----------
test('spend: a crossed mark is told once', () => {
  seed([{ tokens: 600 }]); const ctx = fakeCtx({ day: 1000, warn: [50, 80] });
  assert.equal(G.spendGate(ctx, { session_id: 's' }), null);
  assert.equal(ctx.notes.length, 1); assert.match(ctx.notes[0], /day budget at 60%.*600 tokens of 1,000 tokens/);
  G.spendGate(ctx, { session_id: 's' }); assert.equal(ctx.notes.length, 1);
});
test('spend: past the stop mark calls are refused', () => {
  seed([{ tokens: 1600 }]); const ctx = fakeCtx({ day: 1000 });
  assert.match(G.spendGate(ctx, { session_id: 's' }, 'echo hi > out.txt') || '', /STOP: day.*160%.*stop at 150%/);
  assert.equal(G.spendGate(ctx, { session_id: 's' }, 'git status'), null);
  assert.equal(G.spendGate(ctx, { session_id: 's' }, 'node gate.mjs done'), null);
  assert.equal(G.ruleAction({ adapter: { profile: 'light', rules: {} } }, 'spend'), 'warn');
  assert.equal(G.ruleAction({ adapter: { profile: 'ci', rules: {} } }, 'spend'), 'off');
});

// ---------- budget.context ----------
test('context: a percent budget suggests a fresh session', () => {
  const d = dir(); const t = join(d, 't.jsonl'); writeFileSync(t, msg('c', 'claude-opus-5-5', 10, 120000) + '\n');
  const ctx = fakeCtx({ context: 50 }, { active: { id: 'adhoc' } });
  const m = G.contextGate(ctx, { transcript_path: t }) || '';
  assert.match(m, /over your 50% budget of a 200k window/); assert.match(m, /handoff/); assert.match(m, /fresh session/);
  assert.equal(G.contextGate(fakeCtx({}, { active: { id: 'adhoc' } }), { transcript_path: t }), null); // 120k is under the 150k default
});

// ---------- managed.floor ----------
const floor = (managed, user, repo) => { const m = G.mergeLayers([['defaults', G.DEFAULTS], ['managed', managed], ['user', user], ['repo', repo]]); const f = B.applyFloor(m.adapter, m.sources, managed); return { a: m.adapter, f }; };
test('floor: lower layers cannot loosen the managed layer', () => {
  const { a, f } = floor({ rules: { 'commit.handoff': 'block' }, budgets: { day: 1000000 } }, { budgets: { day: 5000000 } }, { rules: { 'commit.handoff': 'off', 'push.review': 'warn' } });
  assert.equal(a.rules['commit.handoff'], 'block'); assert.equal(a.budgets.day, 1000000); assert.equal(a.rules['push.review'], 'warn');
  assert.ok(f.some((x) => /commit\.handoff off -> block/.test(x))); assert.ok(f.some((x) => /budgets\.day 5000000 -> 1000000/.test(x)));
  const tighter = floor({ budgets: { day: 1000000 } }, { budgets: { day: 500000 } }, {}); assert.equal(tighter.a.budgets.day, 500000); assert.equal(tighter.f.length, 0);
});
test('floor: a stricter profile stands and a looser one is undone', () => {
  assert.equal(floor({ profile: 'solo' }, null, { profile: 'strict' }).a.profile, 'strict');
  const r = floor({ profile: 'solo' }, null, { profile: 'light' }); assert.equal(r.a.profile, 'solo'); assert.match(r.f.join(), /profile light -> solo/);
});

// ---------- import.guard ----------
test('import: a guard config becomes gate rules', () => {
  const d = dir(); mkdirSync(join(d, '.claude'));
  writeFileSync(join(d, '.claude', 'guard.json'), JSON.stringify({ token: { bigFileLines: 300, blocks: [{ match: 'rm -rf', unless: 'rm -rf node_modules', reason: 'no recursive deletes here' }] }, handoff: false, builds: {} }));
  const r = cli(d, freshHome(), 'import', 'guard', '--write'); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /not mapped:[\s\S]*builds: paid builds/);
  const c = JSON.parse(readFileSync(join(d, '.claude', 'gate.json'), 'utf8')).rules;
  assert.equal(c['tokens.read.size'].params.fileTokensOver, 3000); assert.equal(c['commit.handoff'], 'off');
  const rr = { id: 'guard.block-1', ...c['guard.block-1'] }; assert.equal(rr.when.commandNot, 'rm -rf node_modules');
  assert.equal(G.ruleProblem('guard.block-1', c['guard.block-1']), null);
  assert.ok(G.ruleHits(rr, 'Bash', 'rm -rf build')); assert.ok(!G.ruleHits(rr, 'Bash', 'rm -rf node_modules'));
});
test('import: nothing to import says so', () => {
  const d = dir(); const r = cli(d, freshHome(), 'import', 'guard', '--write');
  assert.equal(r.status, 0); assert.match(r.stdout, /nothing to import/); assert.ok(!existsSync(join(d, '.claude', 'gate.json')));
});

// ---------- budget.agents ----------
test('agents: an agent over its own cap is stopped alone', () => {
  seed([{ tokens: 2000, agent: 'reviewer' }]); const ctx = fakeCtx({ agents: { reviewer: { day: 1000 } } });
  assert.match(G.spendGate(ctx, { session_id: 's', agent_type: 'reviewer' }, 'echo x > y') || '', /STOP: agent:reviewer day/);
  assert.equal(G.spendGate(ctx, { session_id: 's' }, 'echo x > y'), null);
});
test('agents: show breaks spend down by agent and model', () => {
  const home = freshHome();
  seed([{ tokens: 700, agent: 'main', model: 'claude-opus-5-5', usd: 1.5 }, { tokens: 300, agent: 'reviewer', model: 'claude-haiku-5-5', usd: 0.1 }], home);
  writeFileSync(join(home, 'gate', 'config.json'), JSON.stringify({ budgets: { day: 2000, models: { haiku: { day: 1000 } } } }));
  const r = cli(dir(), home, 'budget', 'show'); assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /day\s+1,000 tokens of 2,000 tokens\s+50%/); assert.match(r.stdout, /model:haiku day\s+300 tokens/);
  assert.match(r.stdout, /today by agent:[\s\S]*main[\s\S]*reviewer/); assert.match(r.stdout, /today by model:[\s\S]*claude-opus-5-5\s+700 tokens\s+\$1\.50/);
});
