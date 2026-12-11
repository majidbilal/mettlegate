// node --test fw/test : the framework proves itself on a throwaway project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const HOME = mkdtempSync(join(tmpdir(), 'fwhome-'));
process.env.FW_HOME = HOME;
const fw = await import('../fw.mjs');

function project() {
  const R = mkdtempSync(join(tmpdir(), 'fwproj-'));
  mkdirSync(join(R, '.git'));
  mkdirSync(join(R, 'app/app/tests'), { recursive: true });
  writeFileSync(join(R, 'app/app/hooks.py'), 'app_name = "app"\n');
  writeFileSync(join(R, 'app/app/api.py'), 'def roles():\n    return []\n');
  mkdirSync(join(R, 'web/src'), { recursive: true });
  writeFileSync(join(R, 'web/package.json'), '{"dependencies":{"vue":"3"}}');
  return R;
}
const fn = (over = {}) => ({
  feature: 'admin', title: 'Role bundles', status: 'specced', actor: 'Company Admin', workspace: 'admin', perm: 'System Manager', scope: 'none',
  spec: 'Ship role bundles', data: ['none'], packs: ['frappe'],
  criteria: [
    { id: 'c1', kind: 'happy', text: 'Given an admin When they open roles Then bundles list', test: 'frappe:test_roles.py::test_lists' },
    { id: 'c2', kind: 'deny', text: 'Given a clerk When they open roles Then refused', test: 'frappe:test_roles.py::test_denied' },
  ], ...over,
});
function setup(R, f = fn()) {
  fw.init(R);
  writeFileSync(join(R, 'docs/ACTORS.md'), ['# Actors', '', '| Actor | Interface |', '|---|---|', '| Company Admin | setup |', '| Tenant | rent |', ''].join('\n'));
  const reg = { version: 1, features: [{ id: 'admin', title: 'Admin', value: 'high', groups: [{ id: 'g1', order: 1, plan: { budget: 1000, model: 'opus', effort: 'medium', tools: ['grep'] }, tasks: [{ id: 't1', title: 'Roles', functions: ['admin.roles'], status: 'open' }] }] }], functions: { 'admin.roles': f } };
  writeFileSync(join(R, 'docs/fw/registry.json'), JSON.stringify(reg));
  return fw.load(R);
}

test('globs', () => {
  assert.ok(fw.matches('a/b/c.vue', ['a/**/*.{js,vue}']));
  assert.ok(fw.matches('a/c.js', ['a/**/*.{js,vue}']));
  assert.ok(!fw.matches('b/c.js', ['a/**/*.js']));
});

test('detects stacks and their bases', () => {
  const d = fw.detect(project());
  assert.deepEqual(d.frappe, ['app/app']);
  assert.deepEqual(d['node-web'], ['web']);
});

test('init writes the adapter, registry and gitignore line', () => {
  const R = project(); fw.init(R);
  const a = JSON.parse(readFileSync(join(R, '.claude/fw.json'), 'utf8'));
  assert.deepEqual(a.packs.sort(), ['frappe', 'node-web']);
  assert.match(readFileSync(join(R, '.gitignore'), 'utf8'), /\.claude\/fw\//);
});

test('security baseline: a non-public function needs a deny criterion; money needs audit', () => {
  const R = project(); const ctx = setup(R, fn({ criteria: [fn().criteria[0]], data: ['money'] }));
  const p = fw.checkFn(ctx, 'admin.roles', ctx.reg.functions['admin.roles']);
  assert.ok(p.some((x) => x.includes('"deny"')));
  assert.ok(p.some((x) => x.includes('"audit"')));
});

test('edits to app code need an open task, and specced functions', () => {
  const R = project(); const ctx = setup(R, fn({ status: 'mapped' }));
  const input = { cwd: R, tool_input: { file_path: join(R, 'app/app/api.py') } };
  assert.match(fw.preEdit(ctx, input), /no task is open/);
  ctx.state.active = { id: 't1', group: 'g1' };
  assert.match(fw.preEdit(ctx, input), /spec first/);
  ctx.reg.functions['admin.roles'].status = 'specced';
  assert.equal(fw.preEdit(ctx, input), null);
  assert.equal(fw.preEdit(ctx, { cwd: R, tool_input: { file_path: join(R, 'README.md') } }), null);
});

test('built needs code and written tests; prove promotes on real output and demotes on change', () => {
  const R = project(); const ctx = setup(R, fn({ status: 'built', code: ['app/app/api.py'] }));
  assert.ok(fw.checkFn(ctx, 'admin.roles', ctx.reg.functions['admin.roles']).some((x) => x.includes('not written yet')));
  writeFileSync(join(R, 'app/app/tests/test_roles.py'), 'def test_lists(): pass\ndef test_denied(): pass\n');
  const ctx2 = fw.load(R);
  assert.deepEqual(fw.checkFn(ctx2, 'admin.roles', ctx2.reg.functions['admin.roles']), []);
  mkdirSync(join(R, '.ci'));
  writeFileSync(join(R, '.ci/server-tests.log'), 'FWRESULT {"passed":["test_roles::test_lists","test_roles::test_denied"],"failed":[]}\n');
  const out = fw.prove(ctx2, 'frappe');
  assert.deepEqual(out.proven, ['admin.roles']);
  assert.deepEqual(fw.check(fw.load(R), '--push'), []);
  writeFileSync(join(R, 'app/app/api.py'), 'def roles():\n    return [1]\n');
  assert.ok(fw.check(fw.load(R), '--push').some((x) => x.includes('not proven on this code')));
});

test('commit gate refuses an invalid registry; FW_OK excuses once and logs', () => {
  const R = project(); const ctx = setup(R, fn({ criteria: [] }));
  ctx.adapter.scanOnCommit = false;
  assert.match(fw.preBash(ctx, { tool_input: { command: 'git commit -m x' } }), /refused/);
  assert.equal(fw.preBash(ctx, { tool_input: { command: 'FW_OK="pilot registry fix" git commit -m x' } }), null);
  assert.ok(existsSync(join(R, 'docs/fw/excuses.log')));
  assert.equal(fw.preBash(ctx, { tool_input: { command: 'git status' } }), null);
});

test('rules scan finds risky code and skips fw-ok lines', () => {
  const R = project(); const ctx = setup(R);
  ctx.adapter.scanOnCommit = true;
  writeFileSync(join(R, 'app/app/bad.py'), 'frappe.db.sql(f"select {x}")\nfrappe.db.sql(f"x")  # fw-ok: constant\n');
  ctx.packs.frappe.security = { static: [{ cmd: 'fw:rules', stage: 'commit' }] };
  const f = fw.scan(ctx, 'commit');
  assert.equal(f.length, 1); assert.match(f[0], /bad\.py:1 /); assert.doesNotMatch(f[0], /bad\.py:2 /);
});

test('stop hook logs tokens and asks once when a group runs over budget', () => {
  const R = project(); const ctx = setup(R); ctx.state.active = { id: 't1', group: 'g1' };
  const tr = join(R, 't.jsonl');
  writeFileSync(tr, JSON.stringify({ type: 'assistant', message: { id: 'm1', usage: { input_tokens: 900, output_tokens: 500, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0 } } }) + '\n');
  const msg = fw.stopHook(ctx, { session_id: 's', transcript_path: tr });
  assert.match(msg, /Token budget: group g1 spent 1500 of 1000/);
  assert.equal(fw.stopHook(ctx, { session_id: 's', transcript_path: tr }), null);
});

test('stop hook flags a task over its own budget, once', () => {
  const R = project(); const ctx = setup(R); ctx.reg.features[0].groups[0].plan.budget = 1e9;
  ctx.reg.features[0].groups[0].tasks[0].budget = 1000; ctx.state.active = { id: 't1', group: 'g1' };
  const tr = join(R, 't.jsonl');
  writeFileSync(tr, JSON.stringify({ type: 'assistant', message: { id: 'm1', usage: { input_tokens: 900, output_tokens: 500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }) + '\n');
  assert.match(fw.stopHook(ctx, { session_id: 's', transcript_path: tr }), /task t1 spent 1400 of 1000/);
  assert.equal(fw.stopHook(ctx, { session_id: 's', transcript_path: tr }), null);
});

test('batch hints name open tasks that share a test file; merge joins them and fixes after', () => {
  const R = project(); const ctx = setup(R);
  const g = ctx.reg.features[0].groups[0];
  ctx.reg.functions['admin.grants'] = fn({ title: 'Grants', criteria: [{ id: 'c1', kind: 'happy', text: 'x', test: 'frappe:test_roles.py::test_grants' }] });
  ctx.reg.functions['admin.other'] = fn({ title: 'Other', criteria: [{ id: 'c1', kind: 'happy', text: 'x', test: 'frappe:test_other.py::test_x' }] });
  g.tasks.push({ id: 't2', title: 'Grants', functions: ['admin.grants'], status: 'open', budget: 5 },
    { id: 't3', title: 'Other', functions: ['admin.other'], status: 'open', after: ['t2'] });
  ctx.reg.functions['admin.grants'].status = 'mapped';
  assert.deepEqual(fw.batchHints(ctx), [], 'a task waiting on its spec or mockup is not offered for merging');
  ctx.reg.functions['admin.grants'].status = 'specced';
  const h = fw.batchHints(ctx);
  assert.equal(h.length, 1); assert.match(h[0], /t1 and t2 share .*test_roles\.py.*fw merge t1 t2/);
  assert.equal(fw.merge(ctx, 't1', 't2'), null);
  assert.deepEqual(g.tasks.map((t) => t.id), ['t1', 't3']);
  assert.deepEqual(g.tasks[0].functions, ['admin.roles', 'admin.grants']); assert.equal(g.tasks[0].budget, 5);
  assert.deepEqual(g.tasks[1].after, ['t1']);
  assert.deepEqual(fw.batchHints(ctx), []);
  assert.match(fw.merge(ctx, 't1', 'nope'), /same group/);
});

test('changed tests: the open task and test files changed since the last ship, nothing else', () => {
  const R = project(); const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  rmSync(join(R, '.git'), { recursive: true }); git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  writeFileSync(join(R, 'app/app/tests/test_roles.py'), 'def test_lists():\n    pass\n');
  writeFileSync(join(R, 'app/app/tests/test_other.py'), 'def test_x():\n    pass\n');
  const ctx = setup(R); git('add', '-A'); git('commit', '-qm', 'one');
  ctx.state.active = { id: 't1' };
  assert.deepEqual(fw.changedTests(ctx, 'frappe'), ['app/app/tests/test_roles.py'], 'open task test listed');
  ctx.state.active = null;
  assert.deepEqual(fw.changedTests(ctx, 'frappe'), [], 'no task and no ship mark: nothing');
  ctx.state.shipped = { frappe: git('rev-parse', 'HEAD').stdout.trim() };
  writeFileSync(join(R, 'app/app/tests/test_other.py'), 'def test_x():\n    assert 1\n');
  writeFileSync(join(R, 'app/app/api.py'), 'def roles():\n    return [1]\n');
  assert.deepEqual(fw.changedTests(ctx, 'frappe'), ['app/app/tests/test_other.py'], 'changed test file listed, code file not');
  git('add', '-A'); git('commit', '-qm', 'two');
  assert.deepEqual(fw.changedTests(ctx, 'frappe', 'HEAD^'), ['app/app/tests/test_other.py'], 'a ^ revision reaches git intact');
  assert.deepEqual(fw.changedTests(ctx, 'nope'), []);
});

test('set records code paths without a second tool', () => {
  const R = project(); setup(R);
  const r = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'fw.mjs'), 'set', 'admin.roles', 'specced', 'code=app/app/api.py, app/app/x.py'], { cwd: R, encoding: 'utf8', env: { ...process.env, FW_HOME: HOME } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(R, 'docs/fw/registry.json'), 'utf8')).functions['admin.roles'].code, ['app/app/api.py', 'app/app/x.py']);
});

test('install registers global hooks once, replacing older ones', () => {
  const settings = join(HOME, 'settings.json');
  writeFileSync(settings, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo other' }] }] } }));
  fw.install(settings); fw.install(settings);
  const s = JSON.parse(readFileSync(settings, 'utf8'));
  assert.equal(s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, '100000'); // owner trial: compact at the minimum
  assert.equal(s.hooks.Stop.length, 2);
  assert.equal(s.hooks.PreToolUse.length, 2);
  assert.ok(existsSync(join(HOME, 'fw/packs/frappe/pack.json')));
  assert.ok(!existsSync(join(HOME, 'fw/test')));
});

test('hook entry refuses code edits in a project that has not run init', () => {
  const R = project();
  const run = (which, ti) => spawnSync(process.execPath, [new URL('../fw.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), 'hook', which],
    { input: JSON.stringify({ cwd: R, tool_input: ti }), env: { ...process.env, FW_HOME: HOME }, encoding: 'utf8' });
  const edit = run('pre-edit', { file_path: join(R, 'app/app/api.py') });
  assert.equal(edit.status, 2); assert.match(edit.stderr, /not set up/);
  assert.equal(run('pre-edit', { file_path: join(R, 'notes.md') }).status, 0);
  assert.equal(run('pre-bash', { command: 'git commit -m x' }).status, 2);
  assert.equal(run('pre-bash', { command: 'ls' }).status, 0);
});

test('a task whose functions all shipped counts as done for next and after', () => {
  const R = project(); const ctx = setup(R, fn({ status: 'shipped' }));
  ctx.reg.features[0].groups[0].tasks.push({ id: 't2', title: 'Panel', functions: ['admin.p'], status: 'open', after: ['t1'] });
  ctx.reg.functions['admin.p'] = fn({ title: 'Panel' });
  assert.equal(fw.next(ctx).t.id, 't2');
});

test('budget: live spend refuses once over budget, hard-stops past 1.5x, reads stay allowed', () => {
  const R = project(); const ctx = setup(R);
  ctx.reg.features[0].groups[0].tasks[0].budget = 1000;
  ctx.state.active = { id: 't1', group: 'g1', at: '2026-12-01T00:00' };
  const led = join(R, '.claude/fw/ledger.jsonl'); mkdirSync(join(R, '.claude/fw'), { recursive: true });
  const spend = (n) => { writeFileSync(led, JSON.stringify({ at: '2026-12-01T01:00', task: 't1', cost: n }) + '\n'); delete ctx.state.live; };
  const edit = { tool_input: { file_path: join(R, 'app/app/api.py') }, cwd: R };
  const bash = (c) => ({ tool_input: { command: c }, cwd: R });
  spend(900); assert.equal(fw.preEdit(ctx, edit), null, 'under budget');
  spend(1200); assert.match(fw.preEdit(ctx, edit), /HARD STOP: task t1 spent 1200 of 1000/); assert.match(fw.preEdit(ctx, edit), /HARD STOP/, 'stops at the budget, every call');
  assert.equal(fw.qaGate({ budget: 9, runs: [{ code: 3 }, { code: 3 }] }, 'pilot', 'h', 0), 'two method flaws in a row: stop and write the cause first: why="<cause and what the fix changes>"');
  assert.equal(fw.qaGate({ budget: 9, runs: [{ code: 3 }, { code: 3 }] }, 'pilot', 'h', 0, 'name clash on session variable fixed'), '');
  spend(1600); assert.match(fw.preBash(ctx, bash('npm test')), /HARD STOP/);
  assert.match(fw.preBash(ctx, bash('FW_OK="trying to skip it" npm test')), /HARD STOP/, 'FW_OK does not lift it');
  assert.match(fw.preEdit(ctx, edit), /HARD STOP/);
  assert.equal(fw.preBash(ctx, bash('git status && grep -n x a.py | head')), null, 'read-only allowed');
  assert.equal(fw.preBash(ctx, bash('node fw/fw.mjs budget t1 2000 why="x"')), null, 'fw allowed');
  assert.match(fw.preBash(ctx, bash('cat a > b')), /HARD STOP/, 'a redirect is not read-only');
  assert.equal(fw.preEdit(ctx, { tool_input: { file_path: join(R, 'docs/fw/IMPROVEMENTS.md') }, cwd: R }), null, 'can log why');
});

test('budget: a raise needs a cause and reason, a flaw needs its fix, steps at most double; start needs a budget sized to the median', async () => {
  const R = project(); setup(R);
  const run = (...a) => spawnSync(process.execPath, [join(import.meta.dirname, '..', 'fw.mjs'), ...a], { cwd: R, encoding: 'utf8', env: { ...process.env, FW_HOME: HOME } });
  assert.match(run('start', 't1').stdout, /no token budget/);
  assert.equal(run('budget', 't1', '1000').status, 0, 'first budget needs no why');
  assert.match(run('budget', 't1', '1500').stdout, /cause=scope/);
  assert.match(run('budget', 't1', '1500', 'cause=scope', 'why=short').stdout, /20\+ characters/);
  assert.equal(run('budget', 't1', '1500', 'cause=scope', 'why=port was larger than planned').status, 0);
  assert.match(readFileSync(join(R, 'docs/fw/IMPROVEMENTS.md'), 'utf8'), /budget t1: 1000 -> 1500 \(raise 1, cause scope\)\. port was larger.*Approved by fw rule/);
  assert.match(run('budget', 't1', '4000', 'cause=estimate', 'why=still larger than the plan said').stdout, /at most double/);
  assert.match(run('budget', 't1', '2500', 'cause=flaw', 'why=a hook misfire wasted many calls').stdout, /fixed before the raise/);
});

test('raiseCheck: flaw fix must name a changed file; a fourth raise needs the owner', () => {
  const ok = { cause: 'flaw', why: 'a hook misfire wasted many calls', fix: 'fw/fw.mjs: gate skips reads' };
  assert.match(fw.raiseCheck({ budget: 10 }, 15, ok, () => false), /no change in this work/);
  assert.equal(fw.raiseCheck({ budget: 10 }, 15, ok, () => true), null);
  const sc = { cause: 'scope', why: 'the owner added two more tabs' };
  assert.match(fw.raiseCheck({ budget: 10, raises: 3 }, 15, sc, () => true), /owner=/);
  assert.equal(fw.raiseCheck({ budget: 10, raises: 3 }, 15, { ...sc, owner: 'go on' }, () => true), null);
});

test('summary: done needs a numbered what/why/where/how summary, no repeats', () => {
  const line = (n, w) => `${n}. What: ${w}. Why: owners asked. Where: Admin, Approvals. How: a sheet asks first.`;
  assert.match(fw.summaryCheck(''), /missing/);
  const NL = String.fromCharCode(10);
  assert.equal(fw.summaryCheck([line(1, 'Reject asks a reason'), line(2, 'Clock icon on waiting tag')].join(NL)), null);
  assert.match(fw.summaryCheck(line(2, 'x')), /start with "1\. "/);
  assert.match(fw.summaryCheck('1. Did things.'), /What:, Why:, Where: and How:/);
  assert.match(fw.summaryCheck([line(1, 'Same'), line(2, 'same')].join(NL)), /repeats/);
  assert.match(fw.summaryCheck(Array.from({ length: 8 }, (_, i) => line(i + 1, 'p' + i)).join(NL)), /7 or fewer/);
});

test('budget: start needs a budget sized to the median', async () => {
  const R = project(); setup(R);
  const run = (...a) => spawnSync(process.execPath, [join(import.meta.dirname, '..', 'fw.mjs'), ...a], { cwd: R, encoding: 'utf8', env: { ...process.env, FW_HOME: HOME } });
  const R2 = project(); setup(R2); const run2 = (...a) => spawnSync(process.execPath, [join(import.meta.dirname, '..', 'fw.mjs'), ...a], { cwd: R2, encoding: 'utf8', env: { ...process.env, FW_HOME: HOME } });
  mkdirSync(join(R2, '.claude/fw'), { recursive: true });
  writeFileSync(join(R2, '.claude/fw/ledger.jsonl'), ['a', 'b', 'c'].map((t) => JSON.stringify({ task: t, cost: 10000 })).join('\n') + '\n');
  run2('budget', 't1', '2500');
  assert.match(run2('start', 't1').stdout, /under half the recent median \(10000\)/);
  assert.equal(run2('budget', 't1', '2500', 'why=a small one-file fix').status, 0);
  const s = run2('start', 't1'); assert.equal(s.status, 0, s.stdout); assert.match(s.stdout, /edits stop at 2500/);
  const ad = run('start', 'adhoc', 'converter fixes here', 'budget=50000'); assert.match(ad.stdout, /adhoc budget: 50000/);
});

test('deploy gate refuses uncommitted app code', () => {
  const R = project(); const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  rmSync(join(R, '.git'), { recursive: true }); git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  const ctx = setup(R); ctx.adapter.deployMatch = 'scripts/deploy.sh'; git('add', '-A'); git('commit', '-qm', 'one');
  writeFileSync(join(R, 'app/app/api.py'), 'def roles():\n    return [2]\n');
  assert.deepEqual(fw.uncommittedCode(ctx), ['app/app/api.py']);
  assert.match(fw.preBash(ctx, { tool_input: { command: 'sh scripts/deploy.sh' }, cwd: R }), /commit the app code first/);
  assert.equal(fw.preBash(ctx, { tool_input: { command: 'grep -n ssh scripts/deploy.sh | head -3' }, cwd: R }), null, 'reading the deploy script is not a deploy');
});

test('only git push itself is a push (git stash push and grep "git.*push" are not)', () => {
  const push = fw.GIT('push'), commit = fw.GIT('commit');
  for (const c of ['git push origin main', 'cd x && git -C d push', 'git --no-pager push']) assert.ok(push.test(c), c);
  for (const c of ['git stash push -q -- a.vue', 'grep -n "git.*push" fw.mjs', 'git commit -m "push it"', 'git log -- push.md']) assert.ok(!push.test(c), c);
  assert.ok(commit.test('git add a && git commit -q -F msg.txt'));
});

test('preflight runs before a deploy and traps print at start', () => {
  const R = project(); const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  rmSync(join(R, '.git'), { recursive: true }); git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  const ctx = setup(R); git('add', '-A'); git('commit', '-qm', 'one');
  ctx.adapter.deployMatch = 'ship-it';
  ctx.adapter.preflight = [{ cmd: 'node -e "process.exit(0)"', msg: 'fine' }, { cmd: 'node -e "console.log(1234);process.exit(1)"', msg: 'audit is stale' }];
  assert.match(fw.preBash(ctx, { tool_input: { command: 'sh ship-it' }, cwd: R }), /before spending a deploy:[\s\S]*audit is stale[\s\S]*1234/);
  ctx.adapter.preflight = [{ cmd: 'node -e "process.exit(0)"' }]; assert.deepEqual(fw.preflight(ctx), []);
  ctx.adapter.traps = ['commit before deploy']; assert.ok(fw.traps(ctx).includes('project: commit before deploy'));
  assert.ok(fw.traps(ctx).some((t) => t.startsWith('frappe: ')), 'the frappe pack ships its traps');
});

test('readOnly ignores separators inside quotes (fw budget why="a; b" must stay allowed past the hard stop)', async () => {
  const { readOnly } = await import('../fw.mjs');
  assert.equal(readOnly('node ~/.claude/fw/fw.mjs budget adhoc 9 why="a; b | c" check="x && y"'), true);
  assert.equal(readOnly('fw status; rm -rf x'), false);
  assert.equal(readOnly('echo "x" > f'), false);
});

test('a task opened mid-turn is charged only from its start line', () => {
  const R = project(); const ctx = setup(R);
  const tp = join(R, 't.jsonl'); const row = (id, n) => JSON.stringify({ type: 'assistant', message: { id, usage: { input_tokens: n, output_tokens: 0 } } });
  writeFileSync(tp, [row('a', 5000), row('b', 3000)].join('\n') + '\n');
  ctx.state.active = { id: 'adhoc', reason: 'mid-turn test', budget: 100000, at: new Date().toISOString() };
  const input = { session_id: 's1', transcript_path: tp };
  assert.equal(fw.liveSpend(ctx, input), 0); // first gate call after start records the line
  writeFileSync(tp, [row('a', 5000), row('b', 3000), row('c', 700)].join('\n') + '\n');
  assert.equal(fw.liveSpend(ctx, input, Date.now() + 60000), 700);
  fw.stopHook(ctx, input);
  const rows = readFileSync(join(R, '.claude/fw/ledger.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(rows.map((r) => [r.task, r.cost]), [[null, 8000], ['adhoc', 700]]);
  rmSync(R, { recursive: true, force: true });
});


test('actors gate: every function names an actor from ACTORS.md and a workspace; fw start refuses otherwise', () => {
  const R = project(); let ctx = setup(R, fn({ actor: 'Plaza boss', workspace: undefined }));
  const p = fw.checkFn(ctx, 'admin.roles', ctx.reg.functions['admin.roles']);
  assert.ok(p.some((x) => x.includes('"Plaza boss" is not a row')));
  assert.ok(p.some((x) => x.includes('no "workspace"')));
  const a = JSON.parse(readFileSync(join(R, '.claude/fw.json'), 'utf8')); a.actors.workspaces = { extra: ['admin', 'portal'] };
  writeFileSync(join(R, '.claude/fw.json'), JSON.stringify(a));
  ctx = fw.load(R); ctx.reg.functions['admin.roles'].workspace = 'desk';
  assert.ok(fw.checkFn(ctx, 'admin.roles', ctx.reg.functions['admin.roles']).some((x) => x.includes('workspace "desk" does not exist')));
  ctx.reg.functions['admin.roles'] = fn({ actor: ['Company Admin', 'tenant'], workspace: ['admin', 'portal'] });
  assert.deepEqual(fw.actorProblems(ctx, 'admin.roles', ctx.reg.functions['admin.roles']), []);
  const reg = JSON.parse(readFileSync(join(R, 'docs/fw/registry.json'), 'utf8')); reg.functions['admin.roles'].actor = 'Nobody';
  writeFileSync(join(R, 'docs/fw/registry.json'), JSON.stringify(reg));
  const r = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'fw.mjs'), 'start', 't1'], { cwd: R, env: { ...process.env, FW_HOME: HOME }, encoding: 'utf8' });
  assert.notEqual(r.status, 0); assert.match(r.stdout, /actors gate/);
  rmSync(join(R, 'docs/ACTORS.md'));
  assert.ok(fw.check(fw.load(R)).some((x) => x.includes('ACTORS.md is missing')));
});

test('qa gate: budget first, pilot before full, a failed pilot or changed tool blocks full, spent budget stops', () => {
  assert.match(fw.qaGate({}, 'pilot', 'h1', 0), /token budget/);
  assert.equal(fw.qaGate({ budget: 1000 }, 'pilot', 'h1', 10), '');
  assert.match(fw.qaGate({ budget: 1000 }, 'full', 'h1', 10), /pilot first/);
  assert.equal(fw.qaGate({ budget: 1000, pilot: { hash: 'h1', ok: true } }, 'full', 'h1', 10), '');
  assert.match(fw.qaGate({ budget: 1000, pilot: { hash: 'h0', ok: true } }, 'full', 'h1', 10), /pilot first/);
  assert.match(fw.qaGate({ budget: 1000, pilot: { hash: 'h1', ok: false } }, 'full', 'h1', 10), /last pilot of this tool failed/);
  assert.match(fw.qaGate({ budget: 1000, pilot: { hash: 'h1', ok: true } }, 'full', 'h1', 1001), /budget spent/);
});
