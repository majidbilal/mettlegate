// node --test test/lifecycle.test.mjs : the v0.13.0 lifecycle (handoff, services, paid builds, routines, approve, goals), on throwaway folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = mkdtempSync(join(tmpdir(), 'lifehome-'));
process.env.GATE_HOME = HOME;
process.env.GATE_MANAGED = join(HOME, 'no-managed.json');
delete process.env.GATE_AGENT; delete process.env.GATE_OK;
const G = await import('../gate.mjs');
const L = await import('../lifecycle.mjs');
const GATE = fileURLToPath(new URL('../gate.mjs', import.meta.url));
const SWITCHES = ['CLAUDE_TOKEN_GUARD', 'CLAUDE_HANDOFF_GUARD', 'CLAUDE_SECURITY_GUARD', 'CLAUDE_BUILD_GUARD', 'CLAUDE_DOCS_GUARD', 'GATE_OK'];
const env = () => { const e = { ...process.env, GATE_HOME: HOME, GATE_MANAGED: join(HOME, 'no-managed.json') }; for (const k of SWITCHES) delete e[k]; delete e.GATE_AGENT; return e; };
const cli = (cwd, ...a) => spawnSync(process.execPath, [GATE, ...a], { cwd, encoding: 'utf8', env: env() });
const hookRun = (which, input) => spawnSync(process.execPath, [GATE, 'hook', which], { input: JSON.stringify(input), encoding: 'utf8', env: env() });
const dir = () => mkdtempSync(join(tmpdir(), 'lifedir-'));
function gated() {
  const R = dir(); mkdirSync(join(R, '.git'));
  writeFileSync(join(R, 'package.json'), '{"name":"x","scripts":{"test":"node --test"}}');
  G.init(R); writeFileSync(join(R, 'docs/ACTORS.md'), '| Actor | What they do |\n|---|---|\n| Owner | runs the project |\n'); return R;
}
const SPEC = ['feature=x', 'actor=Owner', 'workspace=terminal', 'perm=public', 'scope=none', 'data=none', 'packs=node-test', 'code=a.mjs'];
function specced(R, id, kind = 'happy', test = 'node-test:test/a.test.mjs::a works') {
  writeFileSync(join(R, 'a.mjs'), 'export const a = 1;\n');
  for (const a of [['spec', id, 'title=One thing', 'spec=does one thing for the owner', ...SPEC], ['criterion', id, `kind=${kind}`, 'text=Given a When b Then c happens', `test=${test}`], ['set', id, 'specced']]) {
    const r = cli(R, ...a); assert.equal(r.status, 0, a.join(' ') + ': ' + r.stdout + r.stderr);
  }
}
const ctxOf = (R) => { const c = G.load(R); c.notes = []; return c; };
const bash = (R, command) => ({ cwd: R, tool_input: { command } });

// ---------- handoff ----------
test('handoff: done appends one line from the summary', () => {
  const R = dir(); mkdirSync(join(R, 'docs')); writeFileSync(join(R, 'docs/HANDOFF.md'), '# Handoff\n');
  const sum = '1. What: added the export button. Why: owners asked. Where: app.js. How: a fetch.\n2. What: fixed the date format. Why: wrong in UK. Where: fmt.js. How: Intl.';
  const line = L.handoffLine(sum, 'export', '2026-12-12');
  assert.equal(line, '- 2026-12-12 export: added the export button; fixed the date format');
  assert.equal(L.handoffFile(R, {}), 'docs/HANDOFF.md'); assert.equal(L.handoffFile(dir(), {}), null);
  assert.equal(L.appendHandoff(R, 'docs/HANDOFF.md', line), true);
  assert.equal(readFileSync(join(R, 'docs/HANDOFF.md'), 'utf8'), '# Handoff\n' + line + '\n');
  assert.ok(L.handoffLine('1. What: ' + 'x'.repeat(600), 't').length <= 400);
});

test('handoff: the same task and day is not added twice', () => {
  const R = dir(); mkdirSync(join(R, 'docs')); writeFileSync(join(R, 'docs/HANDOFF.md'), '# Handoff');
  const a = L.handoffLine('1. What: one thing. Why: y.', 't1', '2026-12-12');
  assert.equal(L.appendHandoff(R, 'docs/HANDOFF.md', a), true);
  assert.equal(L.appendHandoff(R, 'docs/HANDOFF.md', L.handoffLine('1. What: again. Why: y.', 't1', '2026-12-12')), false);
  assert.equal(L.appendHandoff(R, 'docs/HANDOFF.md', L.handoffLine('1. What: next day. Why: y.', 't1', '2026-12-13')), true);
  const text = readFileSync(join(R, 'docs/HANDOFF.md'), 'utf8');
  assert.equal(text.split('\n').filter((l) => l.startsWith('- 2026-12-12 t1:')).length, 1);
  assert.ok(text.startsWith('# Handoff\n- 2026-12-12 t1: one thing\n'), 'a file without a final newline gets one first');
});

// ---------- services ----------
test('services: an unlisted service CLI is flagged', () => {
  const R = gated(); mkdirSync(join(R, 'docs'), { recursive: true });
  writeFileSync(join(R, 'docs/SERVICES.md'), '| Service | For |\n| GitHub | code and CI |\n');
  const m = L.servicesProblem(R, {}, 'cd app && npx vercel --prod');
  assert.match(m, /Vercel/); assert.match(m, /docs\/SERVICES\.md/);
  assert.equal(L.servicesProblem(R, {}, 'gh pr list | head'), null);
  assert.equal(L.servicesProblem(R, {}, 'echo "vercel"'), null, 'a word inside quotes is not a command');
  const ctx = ctxOf(R); assert.equal(G.preBash(ctx, bash(R, 'vercel ls')), null, 'a warn rule never blocks');
  assert.ok(ctx.notes.some((n) => /Vercel/.test(n)), 'the note reaches the agent');
});

test('services: no services doc means no note', () => {
  const R = gated();
  assert.equal(L.servicesFile(R, {}), null); assert.equal(L.servicesProblem(R, {}, 'vercel deploy'), null);
  mkdirSync(join(R, 'docs'), { recursive: true }); writeFileSync(join(R, 'docs/TOOLS_AND_SERVICES.md'), 'Vercel hosts the site.\n');
  assert.equal(L.servicesFile(R, {}), 'docs/TOOLS_AND_SERVICES.md'); assert.equal(L.servicesProblem(R, {}, 'vercel ls'), null);
  assert.equal(L.servicesProblem(R, { services: 'ops/none.md' }, 'stripe listen'), null, 'a named doc that is missing gives no note');
});

// ---------- paid builds ----------
test('builds: a paid build is refused', () => {
  const R = gated(); const ctx = ctxOf(R);
  const r = G.preBash(ctx, bash(R, 'eas build -p android --profile production'));
  assert.match(r, /EAS/); assert.match(r, /GATE_OK="build:/);
  assert.match(G.preBash(ctxOf(R), bash(R, 'gh workflow run release.yml')), /GitHub Actions/);
  assert.match(G.preBash(ctxOf(R), bash(R, 'gcloud builds submit --tag x')), /Cloud Build/);
  assert.equal(L.paidBuild('curl -X POST https://api.codemagic.io/builds -d x'), 'Codemagic');
  assert.equal(L.paidBuild('eas build:list'), null); assert.equal(L.paidBuild('gh run list'), null);
  assert.match(G.preBash(ctxOf(R), bash(R, 'GATE_OK="looked" eas build -p ios')), /EAS/, 'a bare excuse does not lift it');
  const h = hookRun('pre-bash', bash(R, 'eas build -p ios')); assert.equal(h.status, 2); assert.match(h.stderr, /EAS/);
});

test('builds: a named build excuse lets it through', () => {
  const R = gated(); const ctx = ctxOf(R);
  assert.equal(G.preBash(ctx, bash(R, 'GATE_OK="build: tests pass and a local build works" eas build -p android')), null);
  const log = readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8');
  assert.match(log, /tests pass and a local build works/); assert.match(log, /build\.paid/);
  assert.equal(G.preBash(ctxOf(R), bash(R, 'eas build -p android --local')), null, 'a local build is free');
  assert.equal(G.namedExcuse('services: listed later').id, 'docs.services');
});

// ---------- routines ----------
test('routine: add, list and remove', () => {
  const R = gated();
  const a = cli(R, 'routine', 'add', 'audit', 'gate check', 'every=day', 'at=09:30'); assert.equal(a.status, 0, a.stdout);
  const saved = JSON.parse(readFileSync(join(R, 'docs/gate/routines.json'), 'utf8')).routines;
  assert.deepEqual(saved, [{ name: 'audit', cmd: 'gate check', every: 'day', at: '09:30', day: 'mon' }]);
  assert.match(cli(R, 'routine').stdout, /audit: gate check {2}every day at 09:30/);
  assert.equal(cli(R, 'routine', 'rm', 'audit').status, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(R, 'docs/gate/routines.json'), 'utf8')).routines, []);
  assert.equal(cli(R, 'routine', 'rm', 'audit').status, 1);
});

test('routine: a bad interval or time is refused', () => {
  const R = gated();
  const a = cli(R, 'routine', 'add', 'x1', 'gate check', 'every=fortnight'); assert.equal(a.status, 1); assert.match(a.stdout, /every is one of/);
  const b = cli(R, 'routine', 'add', 'x2', 'gate check', 'every=day', 'at=25:00'); assert.equal(b.status, 1); assert.match(b.stdout, /at is HH:MM/);
  assert.match(L.routineProblem({ name: 'ok', cmd: '', every: 'day', at: '09:00', day: 'mon' }), /command/);
  assert.ok(!existsSync(join(R, 'docs/gate/routines.json')), 'nothing is stored');
});

test('routine: export cron, windows and actions', () => {
  const R = gated();
  cli(R, 'routine', 'add', 'audit', 'gate check', 'every=day', 'at=09:30');
  cli(R, 'routine', 'add', 'weekly', 'npm test', 'every=week', 'at=09:00', 'day=mon');
  const cron = cli(R, 'routine', 'export', 'cron').stdout;
  assert.match(cron, /^30 9 \* \* \* cd ".+" && gate check/m); assert.match(cron, /^0 9 \* \* 1 cd ".+" && npm test/m);
  const win = cli(R, 'routine', 'export', 'windows').stdout;
  assert.match(win, /schtasks \/Create \/F \/TN "gate-audit" \/SC DAILY \/ST 09:30/); assert.match(win, /\/SC WEEKLY \/D MON \/ST 09:00/);
  const yml = cli(R, 'routine', 'export', 'actions').stdout;
  assert.match(yml, /- cron: '30 9 \* \* \*'/); assert.match(yml, /- cron: '0 9 \* \* 1'/);
  assert.equal(cli(R, 'routine', 'export', 'windows', '--write').status, 0); assert.ok(!existsSync(join(R, '.github')), 'only actions writes a file');
  assert.equal(cli(R, 'routine', 'export', 'actions', '--write').status, 0);
  assert.equal(readFileSync(join(R, '.github/workflows/gate-routines.yml'), 'utf8'), yml.slice(0, -1));
  assert.equal(cli(R, 'routine', 'export', 'fax').status, 1);
});

// ---------- approve ----------
function approvable() {
  const R = gated(); specced(R, 'x.copy', 'approve', 'approve:owner::copy reads right');
  const ctx = G.load(R); ctx.reg.functions['x.copy'].status = 'built'; writeFileSync(ctx.regPath, JSON.stringify(ctx.reg, null, 2)); return R;
}
const facts = (ctx) => (existsSync(ctx.evPath) ? readFileSync(ctx.evPath, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

test('approve: a human signs and the function is proven', () => {
  const R = approvable(); const ctx = G.load(R);
  assert.equal(G.checkFn(ctx, 'x.copy', ctx.reg.functions['x.copy'], 'proven').filter((p) => /approve|pack/.test(p)).length, 0, 'an approve criterion is a valid test');
  const r = G.approve(ctx, 'x.copy', null, 'owner', true); assert.ok(!r.error, r.error); assert.match(r.text, /approved x\.copy c1 by owner/);
  assert.equal(ctx.reg.functions['x.copy'].status, 'proven');
  const f = facts(ctx).find((x) => x.pack === 'approve'); assert.equal(f.by, 'owner'); assert.equal(f.ok, true); assert.equal(f.c, 'c1');
  assert.deepEqual(G.proofState(G.load(R), 'x.copy').missing, [], 'the signature is read back from the fact log');
});

test('approve: no terminal or no name is refused', () => {
  const R = approvable(); const ctx = G.load(R);
  assert.match(G.approve(ctx, 'x.copy', null, 'owner', false).error, /terminal/);
  assert.match(G.approve(ctx, 'x.copy', null, '', true).error, /by=/);
  assert.match(G.approve(ctx, 'x.nope', null, 'owner', true).error, /unknown/);
  const c = cli(R, 'approve', 'x.copy', 'by=owner'); assert.equal(c.status, 1, 'a spawned shell has no terminal'); assert.match(c.stdout, /terminal/);
  assert.equal(facts(G.load(R)).length, 0); assert.equal(G.load(R).reg.functions['x.copy'].status, 'built');
});

// ---------- goals ----------
test('goal: a group goal shows in next and start', () => {
  const R = gated();
  specced(R, 'x.one'); assert.equal(cli(R, 'task', 't1', 'group=g1', 'fn=x.one', 'title=One').status, 0);
  assert.equal(cli(R, 'plan', 'g1', 'budget=100000', 'model=opus', 'effort=high', 'tools=gistline').status, 0);
  assert.equal(cli(R, 'goal', 'g1', 'short').status, 1);
  const g = cli(R, 'goal', 'g1', 'ship the export before the audit'); assert.equal(g.status, 0, g.stdout);
  assert.match(cli(R, 'next').stdout, /goal: ship the export before the audit/);
  assert.match(cli(R, 'start', 't1').stdout, /goal: ship the export before the audit/);
  assert.equal(cli(R, 'goal', 'nope', 'a goal for nothing').status, 1);
});
