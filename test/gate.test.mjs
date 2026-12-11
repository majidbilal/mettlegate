// node --test test/*.test.mjs : the framework proves itself on a throwaway project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, renameSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const HOME = mkdtempSync(join(tmpdir(), 'fwhome-'));
process.env.GATE_HOME = HOME;
const fw = await import('../gate.mjs');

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
  const reg = { version: 1, features: [{ id: 'admin', title: 'Admin', value: 'high', groups: [{ id: 'g1', order: 1, plan: { budget: 1000, model: 'opus', effort: 'medium', tools: ['grep'] }, tasks: [{ id: 't1', title: 'Roles', functions: ['admin.roles'], status: 'open', study: { files: ['**'], notes: 'test setup: whole tree studied' } }] }] }], functions: { 'admin.roles': f } };
  writeFileSync(join(R, 'docs/gate/registry.json'), JSON.stringify(reg));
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
  const a = JSON.parse(readFileSync(join(R, '.claude/gate.json'), 'utf8'));
  assert.deepEqual(a.packs.sort(), ['frappe', 'node-web']);
  assert.match(readFileSync(join(R, '.gitignore'), 'utf8'), /\.claude\/gate\//);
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
  assert.ok(existsSync(join(R, 'docs/gate/excuses.log')));
  assert.equal(fw.preBash(ctx, { tool_input: { command: 'git status' } }), null);
});

test('every excuse names an owner: GATE_OWNER in the command, else git user.name, else unknown', () => {
  const R = project(); const ctx = setup(R, fn({ criteria: [] }));
  ctx.adapter.scanOnCommit = false;
  assert.equal(fw.preBash(ctx, { tool_input: { command: 'GATE_OWNER="release lead" GATE_OK="pilot registry fix" git commit -m x' } }), null);
  assert.equal(fw.preBash(ctx, { tool_input: { command: 'GATE_OK="second fix here" git commit -m x' } }), null);
  const lines = readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8').trim().split('\n');
  assert.match(lines[0], /gate "pilot registry fix" task=\S+ refused=registry owner=release lead$/);
  assert.match(lines[1], /gate "second fix here" task=\S+ refused=\S+ owner=\S/);
  assert.match(fw.preBash(ctx, { tool_input: { command: 'git commit -m x' } }), /refused/, 'the override does not carry to the next command');
});

test('an override logs which checks it overrode, and the hub flags overrides per check, not repo-wide', () => {
  const R = project(); const ctx = setup(R, fn({ criteria: [] }));
  ctx.adapter.scanOnCommit = false;
  assert.equal(fw.preBash(ctx, { tool_input: { command: 'GATE_OK="pilot registry fix" git commit -m x' } }), null);
  const line = readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8').trim();
  assert.match(line, / refused=registry owner=/);
  const now = new Date().toISOString().slice(0, 16);
  assert.deepEqual(fw.excuseCounts([`${now} gate "a reason here" refused=review owner=x`, `${now} gate "b reason here" refused=review,proof owner=x`,
    `${now} security "c reason here" owner=x`, `${now} gate "old line without refused"`]), { review: 2, proof: 1, security: 1, unknown: 1 });
  const p = join(R, 'docs/gate/excuses.log');
  writeFileSync(p, ['review', 'review', 'proof', 'handoff'].map((k, i) => `${now} gate "reason number ${i}" refused=${k} owner=x`).join('\n') + '\n');
  let titles = fw.projectStatus(fw.load(R)).action.map((i) => i.title).join('\n');
  assert.doesNotMatch(titles, /overridden/, 'four overrides spread over three checks raise no flag');
  writeFileSync(p, ['review', 'review', 'review', 'proof'].map((k, i) => `${now} gate "reason number ${i}" refused=${k} owner=x`).join('\n') + '\n');
  titles = fw.projectStatus(fw.load(R)).action.map((i) => i.title).join('\n');
  assert.match(titles, /review overridden 3 times this week/);
  assert.doesNotMatch(titles, /proof overridden/);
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
  assert.equal(h.length, 1); assert.match(h[0], /t1 and t2 share .*test_roles\.py.*gate merge t1 t2/);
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
  const r = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'gate.mjs'), 'set', 'admin.roles', 'specced', 'code=app/app/api.py, app/app/x.py'], { cwd: R, encoding: 'utf8', env: { ...process.env, GATE_HOME: HOME } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(R, 'docs/gate/registry.json'), 'utf8')).functions['admin.roles'].code, ['app/app/api.py', 'app/app/x.py']);
});

test('install registers global hooks once, replacing older ones', () => {
  const settings = join(HOME, 'settings.json');
  writeFileSync(settings, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo other' }] }] } }));
  fw.install(settings); fw.install(settings);
  const s = JSON.parse(readFileSync(settings, 'utf8'));
  assert.equal(s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, '100000'); // owner trial: compact at the minimum
  assert.equal(s.hooks.Stop.length, 2);
  assert.equal(s.hooks.PreToolUse.length, 2);
  assert.ok(existsSync(join(HOME, 'gate/packs/frappe/pack.json')));
  assert.ok(!existsSync(join(HOME, 'gate/test')));
});

test('hook entry sets up an unadopted project on a code edit, then refuses it with no task open', () => {
  const R = project();
  const run = (which, ti) => spawnSync(process.execPath, [new URL('../gate.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), 'hook', which],
    { input: JSON.stringify({ cwd: R, tool_input: ti }), env: { ...process.env, GATE_HOME: HOME }, encoding: 'utf8' });
  const edit = run('pre-edit', { file_path: join(R, 'app/app/api.py') });
  assert.equal(edit.status, 2); assert.match(edit.stderr, /no task is open/); assert.ok(existsSync(join(R, '.claude/gate.json')));
  assert.equal(run('pre-edit', { file_path: join(R, 'notes.md') }).status, 0);
  assert.equal(run('pre-bash', { command: 'git commit -m x' }).status, 0); // set up now, and nothing staged to refuse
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
  const recent = new Date(Date.now() - 3600000).toISOString().slice(0, 16); ctx.state.active = { id: 't1', group: 'g1', at: recent };
  const led = join(R, '.claude/gate/ledger.jsonl'); mkdirSync(join(R, '.claude/gate'), { recursive: true });
  const spend = (n) => { writeFileSync(led, JSON.stringify({ at: recent, task: 't1', cost: n }) + '\n'); delete ctx.state.live; };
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
  assert.equal(fw.preEdit(ctx, { tool_input: { file_path: join(R, 'docs/gate/IMPROVEMENTS.md') }, cwd: R }), null, 'can log why');
});

test('budget: a raise needs a cause and reason, a flaw needs its fix, steps at most double; start needs a budget sized to the median', async () => {
  const R = project(); setup(R);
  const run = (...a) => spawnSync(process.execPath, [join(import.meta.dirname, '..', 'gate.mjs'), ...a], { cwd: R, encoding: 'utf8', env: { ...process.env, GATE_HOME: HOME } });
  assert.match(run('start', 't1').stdout, /no token budget/);
  assert.equal(run('budget', 't1', '1000').status, 0, 'first budget needs no why');
  assert.match(run('budget', 't1', '1500').stdout, /cause=scope/);
  assert.match(run('budget', 't1', '1500', 'cause=scope', 'why=short').stdout, /20\+ characters/);
  assert.equal(run('budget', 't1', '1500', 'cause=scope', 'why=port was larger than planned').status, 0);
  assert.match(readFileSync(join(R, 'docs/gate/IMPROVEMENTS.md'), 'utf8'), /budget t1: 1000 -> 1500 \(raise 1, cause scope\)\. port was larger.*Approved by gate rule/);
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
  const run = (...a) => spawnSync(process.execPath, [join(import.meta.dirname, '..', 'gate.mjs'), ...a], { cwd: R, encoding: 'utf8', env: { ...process.env, GATE_HOME: HOME } });
  const R2 = project(); setup(R2); const run2 = (...a) => spawnSync(process.execPath, [join(import.meta.dirname, '..', 'gate.mjs'), ...a], { cwd: R2, encoding: 'utf8', env: { ...process.env, GATE_HOME: HOME } });
  mkdirSync(join(R2, '.claude/gate'), { recursive: true });
  writeFileSync(join(R2, '.claude/gate/ledger.jsonl'), ['a', 'b', 'c'].map((t) => JSON.stringify({ task: t, cost: 10000 })).join('\n') + '\n');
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
  const { readOnly } = await import('../gate.mjs');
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
  const rows = readFileSync(join(R, '.claude/gate/ledger.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(rows.map((r) => [r.task, r.cost]), [[null, 8000], ['adhoc', 700]]);
  rmSync(R, { recursive: true, force: true });
});


test('actors gate: every function names an actor from ACTORS.md and a workspace; fw start refuses otherwise', () => {
  const R = project(); let ctx = setup(R, fn({ actor: 'Plaza boss', workspace: undefined }));
  const p = fw.checkFn(ctx, 'admin.roles', ctx.reg.functions['admin.roles']);
  assert.ok(p.some((x) => x.includes('"Plaza boss" is not a row')));
  assert.ok(p.some((x) => x.includes('no "workspace"')));
  const a = JSON.parse(readFileSync(join(R, '.claude/gate.json'), 'utf8')); a.actors.workspaces = { extra: ['admin', 'portal'] };
  writeFileSync(join(R, '.claude/gate.json'), JSON.stringify(a));
  ctx = fw.load(R); ctx.reg.functions['admin.roles'].workspace = 'desk';
  assert.ok(fw.checkFn(ctx, 'admin.roles', ctx.reg.functions['admin.roles']).some((x) => x.includes('workspace "desk" does not exist')));
  ctx.reg.functions['admin.roles'] = fn({ actor: ['Company Admin', 'tenant'], workspace: ['admin', 'portal'] });
  assert.deepEqual(fw.actorProblems(ctx, 'admin.roles', ctx.reg.functions['admin.roles']), []);
  const reg = JSON.parse(readFileSync(join(R, 'docs/gate/registry.json'), 'utf8')); reg.functions['admin.roles'].actor = 'Nobody';
  writeFileSync(join(R, 'docs/gate/registry.json'), JSON.stringify(reg));
  const r = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'gate.mjs'), 'start', 't1'], { cwd: R, env: { ...process.env, GATE_HOME: HOME }, encoding: 'utf8' });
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

test('a project set up before the rename keeps .claude/fw.json, docs/fw, .claude/fw and FW_OK', () => {
  const R = project(); const ctx = setup(R, fn({ criteria: [] }));
  // move the new layout back to the old names, as a pre-rename project has them
  renameSync(join(R, '.claude/gate.json'), join(R, '.claude/fw.json'));
  renameSync(join(R, 'docs/gate'), join(R, 'docs/fw'));
  const a = JSON.parse(readFileSync(join(R, '.claude/fw.json'), 'utf8'));
  for (const k of ['registry', 'evidence', 'excuses']) a[k] = a[k].replace('docs/gate/', 'docs/fw/');
  writeFileSync(join(R, '.claude/fw.json'), JSON.stringify(a));
  assert.equal(fw.findRoot(join(R, 'app')), R);
  const old = fw.load(R); old.adapter.scanOnCommit = false;
  assert.deepEqual(old.L, { adapter: 'fw.json', state: 'fw', docs: 'docs/fw' });
  assert.ok(old.statePath.replace(/\\/g, '/').endsWith('.claude/fw/state.json'));
  assert.equal(Object.keys(old.reg.functions).length, Object.keys(ctx.reg.functions).length);
  assert.equal(fw.preBash(old, { tool_input: { command: 'FW_OK="old excuse still works" git commit -m x' } }), null);
  assert.equal(fw.preBash(old, { tool_input: { command: 'GATE_OK="new excuse works too" git commit -m x' } }), null);
  assert.equal(readFileSync(join(R, 'docs/fw/excuses.log'), 'utf8').trim().split('\n').length, 2);
  assert.deepEqual(fw.init(R).exists, true, 'init leaves an old project alone');
  assert.ok(!existsSync(join(R, '.claude/gate.json')));
});

test('install replaces hooks left by the old fw.mjs', () => {
  const settings = join(HOME, 'settings-old.json');
  const oldHook = { matcher: 'Bash|PowerShell', hooks: [{ type: 'command', command: 'node "C:/x/.claude/fw/fw.mjs" hook pre-bash' }] };
  writeFileSync(settings, JSON.stringify({ hooks: { PreToolUse: [oldHook] } }));
  fw.install(settings);
  const cmds = JSON.parse(readFileSync(settings, 'utf8')).hooks.PreToolUse.flatMap((h) => h.hooks.map((x) => x.command));
  assert.equal(cmds.length, 2);
  assert.ok(cmds.every((c) => /gate\.mjs" hook /.test(c)), cmds.join(' | '));
});

test('security gate: a deploy or publish needs a current audit naming all five checks', () => {
  const R = project(); const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  rmSync(join(R, '.git'), { recursive: true }); git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  const ctx = setup(R); git('add', '-A'); git('commit', '-qm', 'one');
  const bash = (c) => fw.preBash(ctx, { tool_input: { command: c }, cwd: R });
  assert.ok(fw.isDeploy(ctx, 'npm publish --access public') && fw.isDeploy(ctx, 'npx vercel --prod') && !fw.isDeploy(ctx, 'npm test'));
  assert.match(bash('npm publish'), /Security gate \(deploy\) refused: docs\/SECURITY_AUDIT\.md is missing/);
  assert.match(bash('GATE_OK="framework excused here" npm publish'), /SECURITY_AUDIT\.md is missing/, 'GATE_OK does not lift security');
  const doc = join(R, 'docs/SECURITY_AUDIT.md');
  writeFileSync(doc, '# Audit\n\n## 2026-12-11\n- 1 secrets: pass\n- 3 production: pass\n');
  assert.match(bash('npm publish'), /skips: 2 personal[\s\S]*5 attacker/);
  writeFileSync(doc, '# Audit\n\n## 2026-11-01\nold\n\n## 2026-12-11\n- secrets: pass\n- personal data: pass\n- production: failed, debug route open\n- auth and input: pass\n- attacker review: pass\n');
  assert.match(bash('npm publish'), /still has a failure: - production: failed/);
  writeFileSync(doc, '# Audit\n\n## 2026-12-11\n- secrets: pass\n- personal data: n/a\n- production: failed then fixed (debug route removed)\n- auth and input: pass\n- attacker review: pass\n');
  assert.equal(fw.auditProblem(ctx), null);
  assert.equal(bash('GATE_OK="framework checks run elsewhere" npm publish'), null, 'a current audit lets it through');
  assert.match(fw.auditProblem(ctx, Date.now() + 31 * 86400000), /older than 30 days/);
  assert.equal(bash('cat docs/SECURITY_AUDIT.md | grep "npm publish"'), null, 'reading is not a deploy');
  rmSync(doc); assert.equal(bash('GATE_OK="framework checks run elsewhere" SECURITY_OK="docs-only site, audited" npm publish'), null);
  assert.match(readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8'), /security "docs-only site, audited"/);
  ctx.adapter.audit = { deploys: false }; assert.equal(bash('npm publish'), null, 'a project can turn it off');
});

test('security gate: a commit with a staged secret or .env is refused', () => {
  const R = project(); const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  rmSync(join(R, '.git'), { recursive: true }); git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  const ctx = setup(R); git('add', '-A'); git('commit', '-qm', 'one');
  const key = 'sk_' + 'live_' + 'a1B2c3D4e5F6g7H8i9J0k1L2';
  writeFileSync(join(R, 'web/src/pay.js'), `const k = "${key}";\n`); git('add', 'web/src/pay.js');
  assert.match(fw.preBash(ctx, { tool_input: { command: 'GATE_OK="framework excused" git commit -m pay' } }), /web\/src\/pay\.js:1: Stripe live secret key/);
  writeFileSync(join(R, 'web/src/pay.js'), 'const k = process.env.STRIPE_KEY;\nconst password = "changeme-later";\n'); git('add', 'web/src/pay.js');
  assert.deepEqual(fw.stagedSecrets(ctx), []);
  writeFileSync(join(R, '.env'), 'X=1\n'); git('add', '-f', '.env');
  assert.match(fw.stagedSecrets(ctx).join('\n'), /^\.env: a \.env file holds secrets/);
  assert.deepEqual(fw.secretsIn('api_key = "Zq81kLmP0xYt"', 'app/conf.py').map((f) => f.what), ['hardcoded api_key']);
  assert.deepEqual(fw.secretsIn('api_key = "Zq81kLmP0xYt"', 'app/tests/test_conf.py'), [], 'test files skip the generic rule');
});

function gitProject() {
  const R = project(); const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  rmSync(join(R, '.git'), { recursive: true, force: true }); git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  const ctx = setup(R); git('add', '-A'); git('commit', '-qm', 'one');
  const cli = (...a) => spawnSync(process.execPath, [join(import.meta.dirname, '..', 'gate.mjs'), ...a], { cwd: R, encoding: 'utf8', env: { ...process.env, GATE_HOME: HOME } });
  return { R, git, ctx, cli };
}
const DEPLOY_CMD = ['firebase', 'deploy'].join(' ');

test('step 2: standards docs and a design system are checked; their sweeps run at push and ship', () => {
  const { R, ctx } = gitProject();
  assert.deepEqual(fw.standardsProblems(ctx), []);
  ctx.adapter.screenCode = ['web/src/**/*.vue']; ctx.adapter.standards = [{ doc: 'docs/UI_STANDARDS.md' }, { cmd: 'node -e "process.exit(1)"', msg: 'contrast sweep' }];
  const p = fw.standardsProblems(ctx).join('\n');
  assert.match(p, /screens but no design system/); assert.match(p, /UI_STANDARDS\.md is missing/); assert.doesNotMatch(p, /contrast sweep/, 'sweeps only run at push or ship');
  writeFileSync(join(R, 'DESIGN.md'), '# tokens'); mkdirSync(join(R, 'docs'), { recursive: true }); writeFileSync(join(R, 'docs/UI_STANDARDS.md'), '# ui');
  assert.deepEqual(fw.standardsProblems(ctx, true).map((x) => x.split('\n')[0]), ['standards: contrast sweep']);
  assert.ok(fw.check(ctx).every((x) => !x.startsWith('standards')), 'gate check holds the docs, not the sweeps');
});

test('step 3: a task records what it studied before its first code edit, and edits stay inside it', () => {
  const { R, cli } = gitProject();
  const rp = join(R, 'docs/gate/registry.json'); const reg = JSON.parse(readFileSync(rp, 'utf8'));
  delete reg.features[0].groups[0].tasks[0].study; writeFileSync(rp, JSON.stringify(reg));
  const at = () => { const c = fw.load(R); c.state.active = { id: 't1', group: 'g1' }; return c; };
  const edit = (c, f) => fw.preEdit(c, { cwd: R, tool_input: { file_path: join(R, f) } });
  assert.match(edit(at(), 'app/app/api.py'), /understand before changing[\s\S]*gate study t1/);
  assert.match(cli('study', 't1', 'files=app/app/api.py', 'notes=short').stdout, /20\+ chars/);
  assert.equal(cli('study', 't1', 'files=app/app/api.py', 'notes=roles() is called by the admin page; returns role names only').status, 0);
  const c2 = at();
  assert.equal(edit(c2, 'app/app/api.py'), null);
  assert.match(edit(c2, 'app/app/hooks.py'), /outside what task t1 studied/);
  c2.adapter.study = false; assert.equal(edit(c2, 'app/app/hooks.py'), null, 'a project can turn it off');
});

test('step 6: a push needs a recorded review of HEAD', () => {
  const { R, git, cli } = gitProject();
  assert.match(fw.reviewProblem(fw.load(R)), /no recorded review/);
  assert.match(cli('review', 'tool=code-review', 'findings=2', 'fixed=1').stdout, /not fixed/);
  assert.match(cli('review', 'tool=code-review', 'findings=2', 'fixed=1', 'left=style nit, kept on purpose').stdout, /decay question/, 'a review must answer the decay question');
  assert.equal(cli('review', 'tool=code-review', 'findings=2', 'fixed=1', 'left=style nit, kept on purpose', 'decay=logs grow; hub counts them weekly').status, 0);
  assert.equal(fw.reviewProblem(fw.load(R)), null);
  assert.match(readFileSync(join(R, 'docs/gate/reviews.log'), 'utf8'), /code-review: 2 found, 1 fixed; left: style nit[^\n]*; decay: logs grow; hub counts them weekly/);
  writeFileSync(join(R, 'notes.txt'), 'x'); git('add', 'notes.txt'); git('commit', '-qm', 'two');
  assert.match(fw.reviewProblem(fw.load(R)), /no recorded review/, 'a new commit needs its own review');
  assert.match(fw.preBash(fw.load(R), { tool_input: { command: 'git push' }, cwd: R }) || '', /review: HEAD/);
});

test('step 7: a commit with app code updates the handoff; a deploy asks for a production check', () => {
  const { R, git, ctx, cli } = gitProject();
  writeFileSync(join(R, 'app/app/api.py'), 'def roles():\n    return [1]\n'); git('add', 'app/app/api.py');
  assert.match(fw.handoffProblem(ctx), /changes app code \(app\/app\/api\.py\) but not docs\/HANDOFF\.md/);
  mkdirSync(join(R, 'docs'), { recursive: true }); writeFileSync(join(R, 'docs/HANDOFF.md'), '- roles now return ids\n'); git('add', 'docs/HANDOFF.md');
  assert.equal(fw.handoffProblem(ctx), null);
  git('commit', '-qm', 'two');
  ctx.state.deploy = { at: new Date().toISOString(), cmd: DEPLOY_CMD };
  const stop = () => fw.stopHook(ctx, { session_id: 's1', transcript_path: join(R, 'none.jsonl') });
  assert.match(String(stop()), /Production: a deploy ran[\s\S]*gate watch/);
  assert.doesNotMatch(String(stop()), /Production: a deploy ran/, 'asked once per deploy');
  assert.match(cli('watch').stdout, /no production checks/);
  ctx.adapter.watch = [{ cmd: 'node -e "process.exit(0)"', msg: 'home' }, { cmd: 'node -e "console.log(503);process.exit(1)"', msg: 'health' }];
  assert.deepEqual(fw.watch(ctx).map((x) => x.slice(0, 11)), ['health: 503']);
  assert.equal(ctx.state.watch.ok, false); assert.match(readFileSync(join(R, 'docs/gate/watch.log'), 'utf8'), /FAIL health: 503/);
});

test('gate hub: what needs action from gate records, plus connectors', () => {
  const { R, ctx, cli } = gitProject();
  ctx.state.deploy = { at: '2026-12-01T10:00:00.000Z', cmd: DEPLOY_CMD }; ctx.state.watch = { at: '2026-12-01T10:05:00.000Z', ok: false, fails: ['health: 503'], n: 1 };
  mkdirSync(join(R, ".claude/gate"), { recursive: true }); writeFileSync(ctx.statePath, JSON.stringify(ctx.state));
  writeFileSync(join(R, 'feed.js'), 'console.log(JSON.stringify([{ title: "crash in checkout", severity: "high", url: "https://example.invalid/c/1" }]))');
  const ap = join(R, '.claude/gate.json'); const a = JSON.parse(readFileSync(ap, 'utf8'));
  a.review = true; a.handoff = 'docs/HANDOFF.md'; a.hub = { connectors: [{ name: 'crashes', cmd: 'node feed.js' }, { name: 'broken', cmd: 'node -e "process.exit(2)"' }] };
  writeFileSync(ap, JSON.stringify(a));
  const s = fw.projectStatus(fw.load(R)); const titles = s.action.map((i) => i.title).join('\n');
  assert.match(titles, /production check failing: health: 503/); assert.match(titles, /security audit: .*SECURITY_AUDIT\.md/);
  assert.match(titles, /no review recorded yet/); assert.match(titles, /docs\/HANDOFF\.md is missing/);
  assert.match(titles, /crash in checkout/); assert.match(titles, /connector broken failed/);
  const out = cli('hub'); assert.equal(out.status, 0); assert.match(out.stdout, /needs action:[\s\S]*! production check failing[\s\S]*\[crashes\] https:\/\/example\.invalid\/c\/1/);
  const j = JSON.parse(cli('hub', '--json').stdout); assert.equal(j.projects[0].name, s.name);
  fw.remember(R); assert.ok(Object.keys(JSON.parse(readFileSync(join(HOME, 'gate/projects.json'), 'utf8'))).length >= 1);
});

test('v0.8.0: a bad ledger line is skipped, and an over-long ledger folds old rows into totals that still add up', () => {
  const R = project(); const ctx = setup(R); const lp = join(R, '.claude/gate/ledger.jsonl'); mkdirSync(join(R, '.claude/gate'), { recursive: true });
  const old = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 16);
  const rows = []; for (let i = 0; i < fw.LEDGER_KEEP + 10; i++) rows.push(JSON.stringify({ at: old, task: i % 2 ? 't1' : 't2', group: 'g1', cost: 1 }));
  writeFileSync(lp, rows.join('\n') + '\n{"at":"2026-12-1\n');
  assert.equal(fw.ledger(ctx).length, fw.LEDGER_KEEP + 10, 'the torn last line is skipped, not fatal');
  assert.equal(fw.rollLedger(ctx), fw.LEDGER_KEEP + 11, 'the torn line is archived with the old rows');
  const after = fw.ledger(ctx); assert.equal(after.length, 2);
  assert.equal(after.reduce((s, r) => s + r.cost, 0), fw.LEDGER_KEEP + 10, 'totals survive the fold');
  assert.ok(existsSync(join(R, '.claude/gate/ledger.old.jsonl')));
});

test('v0.8.0: an audit goes stale when security-relevant files change after it, not when it is merely saved', () => {
  const { R, git, ctx } = gitProject(); ctx.adapter.audit = ctx.adapter.audit || {};
  writeFileSync(join(R, 'docs/SECURITY_AUDIT.md'), `# Audit ${new Date().toISOString().slice(0, 10)}\n`); git('add', '-A'); git('commit', '-qm', 'audit');
  assert.deepEqual(fw.auditDrift(ctx, 'docs/SECURITY_AUDIT.md'), []);
  writeFileSync(join(R, 'notes.txt'), 'x'); git('add', '-A'); git('commit', '-qm', 'notes');
  assert.deepEqual(fw.auditDrift(ctx, 'docs/SECURITY_AUDIT.md'), [], 'a non-security commit does not age it');
  writeFileSync(join(R, 'web/package.json'), '{"dependencies":{"vue":"3","left-pad":"1"}}'); git('add', '-A'); git('commit', '-qm', 'dep');
  assert.deepEqual(fw.auditDrift(ctx, 'docs/SECURITY_AUDIT.md'), ['web/package.json']);
});

test('v0.8.0: a task open for days asks to be renewed or closed; gate renew restarts its clock', () => {
  const { R, cli } = gitProject(); const c = fw.load(R);
  c.state.active = { id: 't1', group: 'g1', at: new Date(Date.now() - 9 * 86400000).toISOString() }; mkdirSync(join(c.statePath, '..'), { recursive: true }); writeFileSync(c.statePath, JSON.stringify(c.state));
  assert.match(fw.staleTask(fw.load(R)) || '', /task t1 has been[\s\S]*gate renew/);
  assert.match(cli('renew', 'why=short').stdout, /why=/);
  assert.equal(cli('renew', 'why=roles page still needs the deny test').status, 0);
  assert.equal(fw.staleTask(fw.load(R)), null);
  assert.match(readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8'), / renew t1 "roles page still needs the deny test"/);
});

test('v0.8.0: overrides are also counted over 30 days and per task', () => {
  const R = project(); setup(R); const p = join(R, 'docs/gate/excuses.log'); mkdirSync(join(R, 'docs/gate'), { recursive: true });
  const d = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 16);
  writeFileSync(p, [2, 9, 16, 23].map((n, i) => `${d(n)} gate "reason number ${i}" task=none refused=review owner=x`).join('\n') + '\n');
  let titles = fw.projectStatus(fw.load(R)).action.map((i) => i.title).join('\n');
  assert.match(titles, /review overridden 4 times in 30 days/, 'once a week for a month still names the check');
  const c = fw.load(R); c.state.active = { id: 't9', group: 'g1', at: new Date().toISOString() }; mkdirSync(join(c.statePath, '..'), { recursive: true }); writeFileSync(c.statePath, JSON.stringify(c.state));
  writeFileSync(p, ['proof', 'review', 'handoff'].map((k, i) => `${d(0)} gate "reason number ${i}" task=t9 refused=${k} owner=x`).join('\n') + '\n');
  titles = fw.projectStatus(fw.load(R)).action.map((i) => i.title).join('\n');
  assert.match(titles, /task t9 has needed 3 overrides/);
});

test('v0.8.0: a "nothing" decay answer to a change that adds files must name what it checked', () => {
  const { R, git, cli } = gitProject();
  writeFileSync(join(R, 'cache.mjs'), 'export const c = new Map();\n'); git('add', '-A'); git('commit', '-qm', 'cache');
  assert.match(cli('review', 'tool=code-review', 'findings=0', 'fixed=0', 'decay=nothing, small change').stdout, /adds 1 file\(s\): cache\.mjs/);
  assert.equal(cli('review', 'tool=code-review', 'findings=0', 'fixed=0', 'decay=cache.mjs Map grows per key and is never evicted; fine for 20 keys').status, 0);
  assert.match(readFileSync(join(R, 'docs/gate/reviews.log'), 'utf8'), /\[1 1 \+?\]|\[\d[^\]]*\] code-review/, 'the review logs the diff size');
  writeFileSync(join(R, 'a.txt'), 'x'); writeFileSync(join(R, 'notes.txt'), 'y'); git('add', '-A'); git('commit', '-qm', 'more');
  assert.equal(cli('review', 'tool=code-review', 'findings=0', 'fixed=0', 'decay=nothing: a.txt and notes.txt are fixed text').status, 0);
});

test('v0.8.0: the hub flags a stale handoff and review findings left over 30 days ago', () => {
  const { R, cli } = gitProject(); const c = fw.load(R); const h = join(R, c.adapter.handoff || 'docs/HANDOFF.md');
  mkdirSync(join(R, 'docs'), { recursive: true }); writeFileSync(h, '# Handoff\nold\n'); const t20 = new Date(Date.now() - 20 * 86400000); utimesSync(h, t20, t20);
  const old = new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 16);
  mkdirSync(join(R, 'docs/gate'), { recursive: true }); writeFileSync(join(R, 'docs/gate/reviews.log'), `${old} abc1234 code-review: 2 found, 1 fixed; left: retry loop has no cap; decay: logs grow\n`);
  let titles = fw.projectStatus(fw.load(R)).action.map((i) => i.title).join('\n');
  assert.match(titles, /days old; bring it up to date/);
  assert.match(titles, /1 review finding\(s\) left over 30 days ago, e\.g\. "retry loop has no cap"/);
  assert.equal(cli('left', 'ok', 'why=cap lands with the queue rewrite in t4').status, 0);
  titles = fw.projectStatus(fw.load(R)).action.map((i) => i.title).join('\n');
  assert.doesNotMatch(titles, /left over 30 days/);
});

test('v0.8.0 on a real project: pre-0.7.3 lines raise no "unknown" flag, ad hoc tasks are named as such, stylesheets are not security changes', () => {
  const R = project(); setup(R); const p = join(R, 'docs/gate/excuses.log'); const now = new Date().toISOString().slice(0, 16);
  writeFileSync(p, [0, 1, 2, 3].map((i) => `${now} gate "old line ${i} no refused"`).concat([0, 1, 2].map((i) => `${now} adhoc quick fix number ${i}`)).join('\n') + '\n');
  const titles = fw.projectStatus(fw.load(R)).action.map((i) => i.title).join('\n');
  assert.doesNotMatch(titles, /unknown overridden/);
  assert.match(titles, /3 ad hoc tasks this week; plan recurring work/);
  assert.ok(fw.SEC_FILE.test('www/login.html') && fw.STYLE_FILE.test('src/styles/login.css') && !fw.STYLE_FILE.test('auth_pages.py'));
});

test('junit-xml: passing node:test cases prove, failing and skipped ones do not', () => {
  const xml = ['<testsuites>',
    '<testcase name="adds up" time="0.1" classname="test" file="C:\\repo\\test\\cart.test.mjs"/>',
    '<testcase name="refuses" time="0.1" classname="test" file="C:\\repo\\test\\cart.test.mjs"><failure message="x" type="testCodeFailure">boom</failure></testcase>',
    '<testcase name="later" time="0" classname="test" file="/repo/test/cart.test.mjs"><skipped type="skipped" message="todo"/></testcase>',
    '</testsuites>'].join('\n');
  const r = fw.PARSERS['junit-xml'](xml);
  assert.deepEqual(r.passed, ['cart::adds up']);
  assert.deepEqual(r.failed.sort(), ['cart::later', 'cart::refuses']);
  assert.throws(() => fw.PARSERS['junit-xml']('no xml here'), /no <testcase>/);
});

test('junit-xml: escaped names match the source', () => {
  const xml = '<testcase name="grep &amp;quot;git.*push&amp;quot; is not a push &amp;amp; a &lt;b&gt;" classname="test" file="/r/test/gate.test.mjs"/>';
  assert.deepEqual(fw.PARSERS['junit-xml'](xml).passed, ['gate::grep "git.*push" is not a push & a <b>']);
});

test('a test name ending in punctuation counts as written', () => {
  const R = project();
  const ctx = setup(R, fn({ status: 'built', code: ['web/src/roles.ts'], packs: ['node-web'], criteria: [
    { id: 'c1', kind: 'happy', text: 'Given an admin When they open roles Then all list', test: 'node-web:tests/roles.spec.ts::lists every role (all of them)' },
    { id: 'c2', kind: 'deny', text: 'Given a clerk When they open roles Then refused', test: 'node-web:tests/roles.spec.ts::refuses a clerk!' },
  ] }));
  writeFileSync(join(R, 'web/src/roles.ts'), 'export const roles = () => [];\n');
  mkdirSync(join(R, 'web/tests'), { recursive: true });
  writeFileSync(join(R, 'web/tests/roles.spec.ts'), "it('lists every role (all of them)', () => {});\nit('refuses a clerk!', () => {});\n");
  const ctx2 = fw.load(R);
  assert.deepEqual(fw.checkFn(ctx2, 'admin.roles', ctx2.reg.functions['admin.roles']).filter((x) => x.includes('not written yet')), []);
  writeFileSync(join(R, 'web/tests/roles.spec.ts'), "it('lists every role (all of them) twice', () => {});\n");
  const ctx3 = fw.load(R);
  assert.equal(fw.checkFn(ctx3, 'admin.roles', ctx3.reg.functions['admin.roles']).filter((x) => x.includes('not written yet')).length, 2);
});

test('prove --run makes the output folder and shows why a failing test command wrote nothing', () => {
  const R = project(); const ctx = setup(R, fn({ status: 'built', code: ['app/app/api.py'] }));
  ctx.packs.frappe.results = [{ parser: 'gate-line', file: '.ci/deep/out.log', cmd: 'node -e "process.stderr.write(\'boom here\'); process.exit(3)"' }];
  assert.throws(() => fw.prove(ctx, 'frappe', null, true), /test command failed: .*boom here/);
  assert.ok(existsSync(join(R, '.ci/deep')));
});

const hookRun = (R, which, ti = {}) => spawnSync(process.execPath, [new URL('../gate.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), 'hook', which],
  { input: JSON.stringify({ cwd: R, tool_input: ti }), env: { ...process.env, GATE_HOME: HOME }, encoding: 'utf8' });

test('onboard: gate guide lists every step in order', () => {
  const g = fw.guide();
  const steps = ['gate init', 'docs/ACTORS.md', 'gate map', 'gate spec', 'gate criterion', 'gate task', 'gate plan', 'gate start', 'gate study', 'gate scaffold', 'gate prove', 'gate done'];
  let at = -1; for (const s of steps) { const i = g.indexOf(s, at + 1); assert.ok(i > at, `${s} missing or out of order`); at = i; }
  const R = project(); const out = hookRun(R, 'session').stdout;
  assert.match(out, /set this project up/); assert.match(out, /gate guide/);
});

test('onboard: the no-task refusal points to gate guide', () => {
  const R = project(); const ctx = setup(R, fn({ status: 'specced' }));
  assert.match(fw.preEdit(ctx, { tool_input: { file_path: join(R, 'app/app/api.py') } }), /no task is open[\s\S]*gate guide/);
});

test('onboard: a repo no pack detects gets a visible notice', () => {
  const R = mkdtempSync(join(tmpdir(), 'fwbare-')); mkdirSync(join(R, '.git')); writeFileSync(join(R, 'main.go'), 'package main\n');
  const out = hookRun(R, 'session');
  assert.equal(out.status, 0); assert.match(out.stdout, /not gating this project/); assert.match(out.stdout, /packs\/_template/);
  assert.equal(hookRun(R, 'pre-edit', { file_path: join(R, 'main.go') }).status, 0);
});

test('onboard: gate task adds a task without editing JSON', () => {
  const R = project(); setup(R, fn());
  const cli = (...a) => spawnSync(process.execPath, [new URL('../gate.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), ...a], { cwd: R, env: { ...process.env, GATE_HOME: HOME }, encoding: 'utf8' });
  const ok = cli('task', 't9', 'group=g9', 'fn=admin.roles', 'title=Roles again');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const reg = JSON.parse(readFileSync(join(R, 'docs/gate/registry.json'), 'utf8'));
  const g = reg.features[0].groups.find((x) => x.id === 'g9'); assert.deepEqual(g.tasks[0], { id: 't9', title: 'Roles again', functions: ['admin.roles'] });
  assert.equal(cli('task', 't10', 'group=g9', 'fn=admin.nope', 'title=x').status, 1);
  assert.equal(cli('task', 't9', 'group=g9', 'fn=admin.roles', 'title=dup').status, 1);
});

test('shell writes: a write to app code through the shell meets the edit gate', () => {
  const R = project(); const ctx = setup(R, fn({ status: 'specced' }));
  for (const c of ['sed -i "s/a/b/" app/app/api.py', 'echo x > app/app/api.py', 'printf x >> ./app/app/api.py', 'cat notes | tee app/app/api.py',
    'cp /tmp/x.py app/app/api.py', `node -e "require('fs').writeFileSync('app/app/api.py','x')"`, `python -c "open('app/app/api.py','w').write('x')"`, 'perl -pi -e "s/a/b/" app/app/api.py'])
    assert.match(fw.preBash(ctx, { cwd: R, tool_input: { command: c } }) || '', /app\/app\/api\.py is app code and no task is open/, c);
});

test('shell writes: reads and non-code writes pass', () => {
  const R = project(); const ctx = setup(R, fn({ status: 'specced' }));
  for (const c of ['cat app/app/api.py', 'grep -n roles app/app/api.py > notes.txt', 'echo hi > README.md', 'node gate.mjs status 2>&1', 'sed -n 1,5p app/app/api.py', 'cp app/app/api.py /tmp/copy.py', 'ls > /dev/null'])
    assert.equal(fw.preBash(ctx, { cwd: R, tool_input: { command: c } }), null, c);
});

const cliIn = (R, ...a) => spawnSync(process.execPath, [new URL('../gate.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), ...a], { cwd: R, env: { ...process.env, GATE_HOME: HOME }, encoding: 'utf8' });

test('fields: gate spec and gate criterion fill a function', () => {
  const R = project(); setup(R, fn());
  const s = cliIn(R, 'spec', 'admin.bundles', 'feature=admin', 'title=Bundles', 'actor=Company Admin', 'workspace=admin', 'perm=public', 'scope=none', 'data=none', 'spec=Group roles into bundles', 'packs=frappe');
  assert.equal(s.status, 0, s.stdout + s.stderr);
  const c = cliIn(R, 'criterion', 'admin.bundles', 'kind=happy', 'text=Given an admin When they open bundles Then they list', 'test=frappe:test_roles.py::test_bundles');
  assert.equal(c.status, 0, c.stdout + c.stderr);
  const f = JSON.parse(readFileSync(join(R, 'docs/gate/registry.json'), 'utf8')).functions['admin.bundles'];
  assert.equal(f.actor, 'Company Admin'); assert.deepEqual(f.data, ['none']); assert.deepEqual(f.packs, ['frappe']); assert.equal(f.status, 'mapped');
  assert.deepEqual(f.criteria, [{ id: 'c1', kind: 'happy', text: 'Given an admin When they open bundles Then they list', test: 'frappe:test_roles.py::test_bundles' }]);
});

test('fields: bad fields and criteria are refused', () => {
  const R = project(); setup(R, fn());
  assert.equal(cliIn(R, 'spec', 'admin.roles', 'colour=red').status, 1);
  assert.equal(cliIn(R, 'spec', 'admin.nope', 'actor=Tenant').status, 1);
  assert.equal(cliIn(R, 'criterion', 'admin.roles', 'kind=happy', 'text=it works', 'test=frappe:x.py::y').status, 1);
  assert.equal(cliIn(R, 'criterion', 'admin.roles', 'kind=odd', 'text=Given a When b Then c', 'test=frappe:x.py::y').status, 1);
  assert.equal(cliIn(R, 'criterion', 'admin.roles', 'kind=happy', 'text=Given a When b Then c', 'test=no-pack-here').status, 1);
});

test('packs: python, android and go repos are detected', () => {
  const mk = (files) => { const R = mkdtempSync(join(tmpdir(), 'fwstack-')); for (const [p, s] of Object.entries(files)) { mkdirSync(join(R, p, '..'), { recursive: true }); writeFileSync(join(R, p), s); } return fw.detect(R); };
  assert.deepEqual(mk({ 'pyproject.toml': '[tool.pytest.ini_options]\n' }).python, ['.']);
  assert.deepEqual(mk({ 'requirements-dev.txt': 'pytest==8\n' }).python, ['.']);
  assert.deepEqual(mk({ 'gradlew': '#!/bin/sh\n', 'app/build.gradle.kts': 'plugins { id("com.android.application") }\n' }).gradle, ['.']);
  assert.deepEqual(mk({ 'go.mod': 'module example.com/shop\n\ngo 1.22\n' }).go, ['.']);
});

test('packs: junit classname stands in for a missing file', () => {
  const xml = ['<testcase name="test_adds" classname="tests.test_cart"/>', '<testcase name="test_x" classname="tests.test_cart.TestCart"/>',
    '<testcase name="addsUp" classname="com.shop.CartTest"/>'].join('\n');
  assert.deepEqual(fw.PARSERS['junit-xml'](xml).passed, ['test_cart::test_adds', 'test_cart::test_x', 'CartTest::addsUp']);
});

test('packs: go test json proves by name', () => {
  const out = ['{"Action":"run","Package":"shop","Test":"TestAdds"}', '{"Action":"output","Package":"shop","Test":"TestAdds","Output":"ok"}',
    '{"Action":"pass","Package":"shop","Test":"TestAdds"}', '{"Action":"fail","Package":"shop","Test":"TestRefuses"}', '{"Action":"pass","Package":"shop"}', 'not json'].join('\n');
  const r = fw.PARSERS['go-json'](out);
  assert.deepEqual(r.passed, ['*::TestAdds']); assert.deepEqual(r.failed, ['*::TestRefuses']);
  const R = mkdtempSync(join(tmpdir(), 'fwgo-')); mkdirSync(join(R, '.git'));
  writeFileSync(join(R, 'go.mod'), 'module shop\n'); writeFileSync(join(R, 'cart.go'), 'package shop\n'); writeFileSync(join(R, 'cart_test.go'), 'package shop\nfunc TestAdds(t *testing.T) {}\nfunc TestRefuses(t *testing.T) {}\n');
  const ctx = setup(R, fn({ status: 'built', code: ['cart.go'], packs: ['go'], perm: 'public', criteria: [
    { id: 'c1', kind: 'happy', text: 'Given a cart When it adds Then sums', test: 'go:cart_test.go::TestAdds' },
    { id: 'c2', kind: 'validation', text: 'Given a cart When bad Then refused', test: 'go:cart_test.go::TestRefuses' }] }));
  mkdirSync(join(R, '.ci')); writeFileSync(join(R, '.ci/go-test.json'), out);
  fw.prove(ctx, 'go');
  assert.equal(ctx.ev['admin.roles'].c1.ok, true); assert.equal(ctx.ev['admin.roles'].c2.ok, false);
});

test('packs: a results glob reads every file', () => {
  const R = project(); const ctx = setup(R, fn({ status: 'built', code: ['app/app/api.py'] }));
  ctx.packs.frappe.results = [{ parser: 'junit-xml', file: 'app/build/test-results/**/*.xml' }];
  mkdirSync(join(R, 'app/build/test-results/unit'), { recursive: true });
  writeFileSync(join(R, 'app/build/test-results/unit/a.xml'), '<testcase name="test_lists" classname="app.tests.test_roles"/>');
  writeFileSync(join(R, 'app/build/test-results/b.xml'), '<testcase name="test_denied" classname="app.tests.test_roles"/>');
  fw.prove(ctx, 'frappe');
  assert.equal(ctx.ev['admin.roles'].c1.ok, true); assert.equal(ctx.ev['admin.roles'].c2.ok, true);
});

test('autoinit: a detected repo is set up at session start', () => {
  const R = project(); const out = hookRun(R, 'session');
  assert.equal(out.status, 0); assert.match(out.stdout, /set this project up/); assert.match(out.stdout, /gate guide/);
  assert.ok(existsSync(join(R, '.claude/gate.json'))); assert.ok(existsSync(join(R, 'docs/ACTORS.md')));
  const e = hookRun(R, 'pre-edit', { file_path: join(R, 'app/app/api.py') });
  assert.equal(e.status, 2); assert.match(e.stderr, /no task is open[\s\S]*gate start adhoc/);
});

test('autoinit: init keeps gate logs and ignores test output', () => {
  const R = project(); writeFileSync(join(R, '.gitignore'), '*.log\n'); fw.init(R);
  const gi = readFileSync(join(R, '.gitignore'), 'utf8');
  assert.match(gi, /^\.claude\/gate\/$/m); assert.match(gi, /^!docs\/gate\/\*\.log$/m); assert.match(gi, /^\.ci\/$/m);
  assert.match(readFileSync(join(R, 'docs/ACTORS.md'), 'utf8'), /\| Actor \|/);
  fw.init(R); assert.equal(readFileSync(join(R, '.gitignore'), 'utf8'), gi);
});

const hook = (which, cwd, ti) => spawnSync(process.execPath, [new URL('../gate.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), 'hook', which],
  { input: JSON.stringify({ cwd, tool_input: ti }), env: { ...process.env, GATE_HOME: HOME }, encoding: 'utf8' });

test('detectcache: a new pack is seen at once', () => {
  const R = project(); mkdirSync(join(HOME, 'gate'), { recursive: true });
  // cached a minute ago as having no pack, under an older pack set
  writeFileSync(join(HOME, 'gate', '.detect-cache.json'), JSON.stringify({ [R]: { at: Date.now() - 60000, sig: 'frappe', packs: {} } }));
  const s = hook('session', R, {});
  assert.match(s.stdout + s.stderr, /set this project up/); assert.ok(existsSync(join(R, '.claude/gate.json')));
});

test('cdscope: cd into a repo meets its gates', () => {
  const R = project(), away = mkdtempSync(join(tmpdir(), 'fwaway-'));
  assert.equal(fw.cmdCwd(away, `cd "${R}" && git commit -m x`), R);
  assert.equal(fw.cmdCwd(away, `git -C ${R} commit -m x`), R);
  assert.equal(fw.cmdCwd(away, 'git commit -m x'), null);
  const r = hook('pre-bash', away, { command: `cd "${R}" && echo x > app/app/api.py` });
  assert.equal(r.status, 2); assert.match(r.stderr, /no task is open/);
});

test('cdscope: cd outside any repo passes', () => {
  const away = mkdtempSync(join(tmpdir(), 'fwaway-')), other = mkdtempSync(join(tmpdir(), 'fwplain-'));
  assert.equal(hook('pre-bash', away, { command: `cd "${other}" && echo x > a.py` }).status, 0);
  assert.equal(fw.cmdCwd(away, 'cd /no/such/dir && ls'), null);
});

test('abswrite: absolute shell write meets the owning repo', () => {
  const R = project(), away = mkdtempSync(join(tmpdir(), 'fwaway-'));
  fw.init(R); const f = join(R, 'app/app/api.py').replace(/\\/g, '/');
  const r = hook('pre-bash', away, { command: `sed -i s/a/b/ ${f}` });
  assert.equal(r.status, 2); assert.match(r.stderr, /no task is open.*written through the shell/s);
});

test('abswrite: write outside any gated repo passes', () => {
  const away = mkdtempSync(join(tmpdir(), 'fwaway-')), other = mkdtempSync(join(tmpdir(), 'fwplain-'));
  assert.equal(hook('pre-bash', away, { command: `sed -i s/a/b/ ${join(other, 'a.py').replace(/\\/g, '/')}` }).status, 0);
});

const hookS = (which, cwd, extra) => spawnSync(process.execPath, [new URL('../gate.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), 'hook', which],
  { input: JSON.stringify({ cwd, ...extra }), env: { ...process.env, GATE_HOME: HOME }, encoding: 'utf8' });

test('sessionledger: a turn from another folder is charged to the repo it worked in', () => {
  const R = project(); const ctx = setup(R); ctx.state.active = { id: 't1', group: 'g1' }; mkdirSync(join(ctx.statePath, '..'), { recursive: true }); writeFileSync(ctx.statePath, JSON.stringify(ctx.state));
  const away = mkdtempSync(join(tmpdir(), 'fwaway-')); const tr = join(away, 't.jsonl');
  writeFileSync(tr, JSON.stringify({ type: 'assistant', message: { id: 'm1', usage: { input_tokens: 700, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }) + '\n');
  assert.equal(hookS('pre-bash', away, { session_id: 'sl-1', tool_input: { command: `cd "${R.replace(/\\/g, '/')}" && ls` } }).status, 0);
  assert.equal(hookS('stop', away, { session_id: 'sl-1', transcript_path: tr }).status, 0);
  const rows = fw.ledger(fw.load(R)); assert.equal(rows.length, 1); assert.equal(rows[0].task, 't1'); assert.ok(rows[0].cost > 0);
});

test('sessionledger: a session that touched no repo writes no ledger', () => {
  const R = project(); setup(R); const away = mkdtempSync(join(tmpdir(), 'fwaway-')); const tr = join(away, 't.jsonl');
  writeFileSync(tr, JSON.stringify({ type: 'assistant', message: { id: 'm1', usage: { input_tokens: 700, output_tokens: 100 } } }) + '\n');
  const r = hookS('stop', away, { session_id: 'sl-none', transcript_path: tr });
  assert.equal(r.status, 0); assert.equal(r.stdout, ''); assert.equal(fw.ledger(fw.load(R)).length, 0);
});

test('closetask: a push with a task open is refused', () => {
  const { R, ctx } = gitProject(); ctx.state.active = { id: 't1', group: 'g1' }; mkdirSync(join(ctx.statePath, '..'), { recursive: true }); writeFileSync(ctx.statePath, JSON.stringify(ctx.state));
  assert.match(fw.preBash(fw.load(R), { tool_input: { command: 'git push' }, cwd: R }) || '', /task t1 is still open/);
});

test('closetask: a finished task open at stop is flagged once', () => {
  const R = project(); const ctx = setup(R, fn({ status: 'proven' })); ctx.state.active = { id: 't1', group: 'g1' };
  const stop = () => fw.stopHook(ctx, { session_id: 'c1', transcript_path: join(R, 'none.jsonl') });
  assert.match(stop() || '', /Task t1: all its functions are proven/); assert.doesNotMatch(stop() || '', /Task t1/);
});
