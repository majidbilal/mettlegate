// node --test test/*.test.mjs : the framework proves itself on a throwaway project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, renameSync, utimesSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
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
  spec: 'Ship role bundles', data: ['none'], packs: ['frappe'], nofail: 'test fixture',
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
  const q = fw.checkFn(ctx, 'x.y', { criteria: [], status: 'specced' }); // no perm yet: the message names the fix, not "undefined"
  assert.ok(q.some((x) => x.includes('set "perm" first'))); assert.ok(!q.some((x) => x.includes('undefined')));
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
  assert.equal(s.hooks.PreToolUse.length, 3); // edit, bash, and v0.11.0's tokens hook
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
  assert.equal(cmds.length, 3); // edit, bash, tokens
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
  const rp = join(R, 'docs/gate/registry.json'); const r0 = JSON.parse(readFileSync(rp, 'utf8')); r0.features[0].groups[0].tasks[0].status = 'done'; writeFileSync(rp, JSON.stringify(r0, null, 2));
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
  // v0.10.0: a new feature named by gate spec is added, so gate task finds it
  assert.equal(cliIn(R, 'spec', 'billing.pay', 'feature=billing', 'title=Pay').status, 0);
  const t = cliIn(R, 'task', 'pay', 'group=billing-1', 'fn=billing.pay', 'title=Pay');
  assert.equal(t.status, 0, t.stdout + t.stderr);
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

test('tailread: a growing transcript is read from the last offset and counts the same as a full read', () => {
  const R = project(), p = join(R, 't.jsonl'); const row = (id, n) => JSON.stringify({ type: 'assistant', message: { id, usage: { input_tokens: n, output_tokens: 1 } } }) + '\n';
  writeFileSync(p, row('a', 1) + row('b', 2) + 'not json\n');
  const one = fw.transcriptTokens(p, 0); assert.equal(one.lines, 3); assert.equal(one.t.input, 3);
  writeFileSync(p, readFileSync(p, 'utf8') + row('c', 4) + row('é', 8));
  const two = fw.transcriptTokens(p, one.lines); assert.equal(two.lines, 5); assert.equal(two.t.input, 12);
  assert.equal(fw.transcriptTokens(p, 1, 4).t.input, 6); // a range before the saved offset falls back to a full read
  writeFileSync(p, row('z', 16)); // a rewritten, shorter file is read from the start
  const three = fw.transcriptTokens(p, 0); assert.equal(three.lines, 1); assert.equal(three.t.input, 16);
});

// v0.9.0 teams: a real git repo with an initial commit, for merge tests
function gitRepo() {
  const R = mkdtempSync(join(tmpdir(), 'fwgit-')); const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  git('init', '-q', '-b', 'main'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't'); git('config', 'core.autocrlf', 'false');
  writeFileSync(join(R, 'package.json'), '{"name":"cart","type":"module","scripts":{"test":"node --test"}}'); writeFileSync(join(R, 'cart.js'), 'export const add = (a, b) => a + b;\n'); mkdirSync(join(R, 'test'));
  writeFileSync(join(R, 'test/cart.test.mjs'), "test('adds', () => {});\ntest('refuses', () => {});\n");
  const ctx = setup(R, fn({ status: 'built', code: ['cart.js'], packs: ['node-test'], perm: 'public', criteria: [
    { id: 'c1', kind: 'happy', text: 'Given a cart When it adds Then sums', test: 'node-test:test/cart.test.mjs::adds' },
    { id: 'c2', kind: 'validation', text: 'Given a cart When bad Then refused', test: 'node-test:test/cart.test.mjs::refuses' }] }));
  git('add', '-A'); git('commit', '-qm', 'init');
  return { R, git, ctx };
}
// a repo with both criteria proven, review required, ready to push
function pushRepo() { const g = gitRepo(); proveWith(g.R, tap('adds', 'refuses')); const p = join(g.R, '.claude/gate.json');
  writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), review: true }, null, 2)); return g; }
const pushSays = (R, cmd) => fw.preBash(fw.load(R), { tool_input: { command: cmd } }) || '';
const tap = (...ok) => ok.map((n) => '<testcase name="' + n + '" classname="cart"/>').join('\n');
function proveWith(R, out) { const ctx = fw.load(R); mkdirSync(join(R, '.ci'), { recursive: true }); writeFileSync(join(R, '.ci/t.xml'), out); fw.prove(ctx, 'node-test', '.ci/t.xml'); return ctx; }

test('facts: two clones append facts and merge with no conflict', () => {
  const { R, git } = gitRepo();
  git('checkout', '-qb', 'bob'); writeFileSync(join(R, 'cart.js'), 'export const add = (a, b) => a + b; // bob\n'); proveWith(R, tap('adds', 'refuses'));
  appendFileSync(join(R, 'docs/gate/excuses.log'), '2026-12-12T10:00 gate "bob reason" task=t1 owner=bob\n'); git('add', '-A'); git('commit', '-qm', 'bob');
  git('checkout', '-q', 'main'); proveWith(R, tap('adds', 'refuses'));
  appendFileSync(join(R, 'docs/gate/excuses.log'), '2026-12-12T09:00 gate "alice reason" task=t1 owner=alice\n'); git('add', '-A'); git('commit', '-qm', 'alice');
  const m = git('merge', '-q', '--no-edit', 'bob'); assert.equal(m.status, 0, m.stdout + m.stderr);
  const f = fw.readFacts(join(R, 'docs/gate/evidence.jsonl')); assert.equal(f.length, 4, 'both proofs of both criteria are kept');
  assert.equal(fw.proofState(fw.load(R), 'admin.roles').missing.length, 0, 'the merged code is proven by bob\'s facts');
  assert.deepEqual(fw.readLog(join(R, 'docs/gate/excuses.log')).map((l) => l.slice(0, 16)), ['2026-12-12T09:00', '2026-12-12T10:00']);
});

test('facts: old evidence.json migrates once to evidence.jsonl', () => {
  const { R } = gitRepo(); const ctx = fw.load(R); const h = fw.fnHash(ctx, ctx.reg.functions['admin.roles']);
  writeFileSync(join(R, 'docs/gate/evidence.json'), JSON.stringify({ 'admin.roles': { c1: { ok: true, hash: h, at: 'x', pack: 'node-test' }, c9: { ok: true } } }));
  rmSync(join(R, '.gitattributes'), { force: true });
  const c2 = fw.load(R); assert.ok(!existsSync(join(R, 'docs/gate/evidence.json'))); assert.equal(fw.readFacts(c2.evPath).length, 1, 'a criterion no longer in the registry is not carried');
  assert.deepEqual(fw.proofState(c2, 'admin.roles').missing.map((c) => c.id), ['c2']);
  assert.match(readFileSync(join(R, '.gitattributes'), 'utf8'), /docs\/gate\/\*\.jsonl merge=union/);
  fw.load(R); assert.equal(fw.readFacts(c2.evPath).length, 1, 'the second load does not migrate again');
});

test('facts: readers dedupe repeated lines, skip a bad line and sort logs by time', () => {
  const D = mkdtempSync(join(tmpdir(), 'fwfacts-')); const p = join(D, 'f.jsonl');
  writeFileSync(p, '{"fn":"a","c":"c1"}\n{"fn":"a","c":"c1"}\nnot json\n[1]\n\n{"fn":"b","c":"c1"}\n'); assert.equal(fw.readFacts(p).length, 2);
  const l = join(D, 'x.log'); writeFileSync(l, '2026-12-12T10:00 b\n2026-12-12T09:00 a\n2026-12-12T10:00 b\n'); assert.deepEqual(fw.readLog(l), ['2026-12-12T09:00 a', '2026-12-12T10:00 b']);
});

test('evidence: a fact is keyed by code, criteria, test file and pack with no time', () => {
  const { R } = gitRepo(); proveWith(R, tap('adds')); proveWith(R, tap('adds'));
  const f = fw.readFacts(join(R, 'docs/gate/evidence.jsonl')); assert.equal(f.length, 2, 'proving again adds nothing');
  assert.deepEqual(Object.keys(f[0]).sort(), ['c', 'ch', 'fn', 'h', 'ok', 'pack']);
  writeFileSync(join(R, 'test/cart.test.mjs'), "test('adds', () => {});\ntest('refuses', () => {}); // changed\n");
  const ctx = fw.load(R); assert.equal(fw.proofState(ctx, 'admin.roles').missing.length, 2, 'a changed test file needs a new proof');
});

test('evidence: gate compact drops superseded facts only on the default branch', () => {
  const { R, git } = gitRepo(); proveWith(R, tap('adds', 'refuses'));
  writeFileSync(join(R, 'cart.js'), 'export const add = (a, b) => b + a;\n'); proveWith(R, tap('adds', 'refuses'));
  assert.equal(fw.readFacts(join(R, 'docs/gate/evidence.jsonl')).length, 4);
  git('checkout', '-qb', 'feat'); let c = fw.compact(fw.load(R)); assert.match(c.error, /run it on main only/);
  git('checkout', '-q', 'main'); c = fw.compact(fw.load(R)); assert.deepEqual([c.before, c.after], [4, 2]);
  assert.equal(fw.proofState(fw.load(R), 'admin.roles').missing.length, 0, 'the current proof is kept');
});

test('criterion: an existing criterion can be edited or dropped', () => {
  const { R } = gitRepo(); proveWith(R, tap('adds', 'refuses'));
  let r = cliIn(R, 'criterion', 'admin.roles', 'c1', 'text=Given a cart When it adds two Then it sums them'); assert.equal(r.status, 0, r.stdout);
  let ctx = fw.load(R); assert.match(ctx.reg.functions['admin.roles'].criteria[0].text, /adds two/);
  assert.deepEqual(fw.proofState(ctx, 'admin.roles').missing.map((c) => c.id), ['c1'], 'a changed criterion is proven again');
  r = cliIn(R, 'criterion', 'admin.roles', 'c1', 'text=no form'); assert.equal(r.status, 1); assert.match(r.stdout, /Given/);
  r = cliIn(R, 'criterion', 'admin.roles', 'c2', 'drop'); assert.equal(r.status, 0);
  ctx = fw.load(R); assert.deepEqual(ctx.reg.functions['admin.roles'].criteria.map((c) => c.id), ['c1']);
});

test('adhocname: adhoc summary is named with the date and who and the old name still counts', () => {
  // happy: Given an adhoc task When gate done looks for its summary Then it wants adhoc-<date>-<who>.md and accepts the old name
  const { R, git } = gitRepo(); git('config', 'user.name', 'Ana Lee'); const day = new Date().toISOString().slice(0, 10);
  const line = '1. What: fixed a typo. Why: it misled readers. Where: cart.js. How: one word changed.\n';
  assert.equal(cliIn(R, 'start', 'adhoc', 'small fix outside the plan').status, 0);
  assert.equal(fw.load(R).state.active.who, 'ana-lee');
  const d1 = cliIn(R, 'done'); assert.equal(d1.status, 1); assert.match(d1.stdout, new RegExp('summaries/adhoc-' + day + '-ana-lee\\.md'));
  mkdirSync(join(R, 'docs/gate/summaries'), { recursive: true }); writeFileSync(join(R, 'docs/gate/summaries/adhoc-' + day + '-ana-lee.md'), line);
  const d2 = cliIn(R, 'done'); assert.equal(d2.status, 0, d2.stdout); assert.match(d2.stdout, /closed adhoc/);
  // a second person the same day gets a file of their own
  git('config', 'user.name', 'Bo'); assert.equal(cliIn(R, 'start', 'adhoc', 'another small fix here').status, 0);
  assert.match(cliIn(R, 'done').stdout, new RegExp('adhoc-' + day + '-bo\\.md'));
  // the old name counts for a task opened before 0.9.0, but only when written after it started
  const st = fw.load(R).statePath; const S = JSON.parse(readFileSync(st, 'utf8')); delete S.active.file; S.active.at = new Date(Date.now() + 60000).toISOString(); writeFileSync(st, JSON.stringify(S));
  writeFileSync(join(R, 'docs/gate/summaries/adhoc-' + day + '.md'), line);
  assert.equal(cliIn(R, 'done').status, 1, 'an old-name file from before the task started is not its summary');
  S.active.at = new Date(Date.now() - 60000).toISOString(); writeFileSync(st, JSON.stringify(S));
  const d3 = cliIn(R, 'done'); assert.equal(d3.status, 0, d3.stdout);
  // the same person twice in one day gets a second file instead of reusing the first
  git('config', 'user.name', 'Ana Lee'); assert.equal(cliIn(R, 'start', 'adhoc', 'a second fix the same day').status, 0);
  assert.equal(fw.load(R).state.active.file, 'adhoc-' + day + '-ana-lee-2.md');
  const d4 = cliIn(R, 'done'); assert.equal(d4.status, 1); assert.match(d4.stdout, /ana-lee-2\.md/);
  assert.equal(fw.whoSlug('  José  O\'Neil '), 'jos-o-neil'); assert.equal(fw.whoSlug(''), 'unknown');
});

test('mode: solo by default and gate team on switches and status shows it', () => {
  // happy: Given a new project When gate team on runs Then the mode is team and gate status shows it
  const { R } = gitRepo();
  assert.match(cliIn(R, 'status').stdout, /^mode: solo/m); assert.equal(fw.teamMode(fw.load(R)), false);
  const on = cliIn(R, 'team', 'on'); assert.equal(on.status, 0); assert.match(on.stdout, /mode: team; protected: main/);
  assert.equal(JSON.parse(readFileSync(join(R, '.claude/gate.json'), 'utf8')).team, true);
  const st = cliIn(R, 'status').stdout; assert.match(st, /^mode: team$/m); assert.match(st, /branch: main \(protected: main\)/);
  assert.equal(fw.projectStatus(fw.load(R)).mode, 'team');
  assert.match(cliIn(R, 'team', 'off').stdout, /mode: solo/); assert.equal(JSON.parse(readFileSync(join(R, '.claude/gate.json'), 'utf8')).team, undefined);
  assert.equal(cliIn(R, 'team', 'maybe').status, 1);
});

test('mode: gate init says nothing about team mode', () => {
  // validation: Given a new repo When gate init runs Then nothing about team mode is printed or written
  const R = mkdtempSync(join(tmpdir(), 'fwinit-')); spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: R });
  writeFileSync(join(R, 'package.json'), '{"name":"x","scripts":{"test":"node --test"}}');
  const i = cliIn(R, 'init'); assert.equal(i.status, 0, i.stdout + i.stderr); assert.doesNotMatch(i.stdout, /\bteam\b/i);
  const a = JSON.parse(readFileSync(join(R, '.claude/gate.json'), 'utf8')); assert.equal('team' in a, false); assert.equal('protect' in a, false);
});

test('push: team mode refuses a push to a protected branch', () => {
  // happy: Given team mode When a push targets main Then it is refused
  const { R, ctx } = pushRepo(); assert.equal(cliIn(R, 'team', 'on').status, 0);
  for (const c of ['git push', 'git push origin main', 'git push origin +HEAD:refs/heads/main', 'git push --all origin', 'git -C . push origin :main'])
    assert.match(pushSays(R, c), /team mode: main is protected/, c);
  const p = join(R, '.claude/gate.json'); writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), protect: ['release'] }));
  assert.deepEqual(fw.protectedBranches(fw.load(R)), ['release']); assert.match(pushSays(R, 'git push origin release'), /release is protected/);
  assert.doesNotMatch(pushSays(R, 'git push origin main'), /protected/);
});

test('push: team mode needs no review on a feature branch and solo keeps the rule', () => {
  // validation: Given team mode on a feature branch When it is pushed without a review Then it is allowed, while solo still needs the review
  const { R, git } = pushRepo(); git('checkout', '-q', '-b', 'feat');
  assert.match(pushSays(R, 'git push -u origin feat'), /no recorded review/);
  assert.equal(cliIn(R, 'team', 'on').status, 0);
  assert.equal(pushSays(R, 'git push -u origin feat'), ''); assert.equal(pushSays(R, 'git push'), '');
  assert.match(pushSays(R, 'git push origin feat:main'), /main is protected/);
});

test('push: git push inside quoted text is not a push but sh -c still is', () => {
  // validation: Given a command that only mentions git push inside quotes When the gate reads it Then it is not a push, but sh -c with it still is
  const { R } = pushRepo();
  for (const c of ['grep -n "git push" gate.mjs', "echo 'run git push later' > notes.txt", 'git log --grep="git push"'])
    assert.equal(pushSays(R, c), '', c);
  for (const c of ['git push origin main', 'bash -c "git push origin main"', "pwsh -Command 'git push'", 'node -e "require(\'child_process\').execSync(\'git push\')"', 'eval "git push"'])
    assert.match(pushSays(R, c), /no recorded review/, c);
  assert.match(pushSays(R, 'git commit -m "say git push" && git push'), /no recorded review/);
});

const LINE = '1. What: did the task. Why: it was planned. Where: cart.js. How: one change and its test.\n';
function teamRepo() { const g = gitRepo(); assert.equal(cliIn(g.R, 'team', 'on').status, 0); assert.equal(cliIn(g.R, 'budget', 't1', '5000').status, 0); return g; }

test('claims: team start writes a claim and done removes it', () => {
  // happy: Given team mode When a task starts and is done Then its claim file is written and then removed
  const { R } = teamRepo(); const cp = join(R, 'docs/gate/claims/t1');
  const s1 = cliIn(R, 'start', 't1'); assert.equal(s1.status, 0, s1.stdout); assert.match(s1.stdout, /claimed t1 as t: commit docs\/gate\/claims\/t1/);
  const c = JSON.parse(readFileSync(cp, 'utf8')); assert.equal(c.who, 't'); assert.equal(c.branch, 'main');
  assert.deepEqual(fw.claims(fw.load(R)).map((x) => [x.task, x.who]), [['t1', 't']]);
  proveWith(R, tap('adds', 'refuses')); mkdirSync(join(R, 'docs/gate/summaries'), { recursive: true }); writeFileSync(join(R, 'docs/gate/summaries/t1.md'), LINE);
  const d = cliIn(R, 'done'); assert.equal(d.status, 0, d.stdout); assert.equal(existsSync(cp), false, 'done removes the claim');
});

test('claims: a task claimed by someone else needs take=yes and why', () => {
  // deny: Given a task claimed by someone else When gate start runs without take=yes why= Then it is refused
  const { R, git } = teamRepo(); git('add', '-A'); git('commit', '-qm', 'team');
  git('checkout', '-qb', 'ana'); git('config', 'user.name', 'Ana Lee'); assert.equal(cliIn(R, 'start', 't1').status, 0); git('add', '-A'); git('commit', '-qm', 'claim');
  git('checkout', '-q', 'main'); git('config', 'user.name', 'Bo'); rmSync(fw.load(R).statePath, { force: true });
  const r = cliIn(R, 'start', 't1'); assert.equal(r.status, 1); assert.match(r.stdout, /claimed by ana-lee \(ana, /);
  assert.equal(cliIn(R, 'start', 't1', 'take=yes', 'why=short').status, 1, 'a why under 8 characters is refused');
  const t = cliIn(R, 'start', 't1', 'take=yes', 'why=Ana handed it over'); assert.equal(t.status, 0, t.stdout);
  assert.match(readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8'), /take.*t1 from ana-lee "Ana handed it over"/);
  assert.equal(JSON.parse(readFileSync(join(R, 'docs/gate/claims/t1'), 'utf8')).who, 'bo');
});

test('claims: hub lists claims from branches and skips done tasks', () => {
  // state: Given claims on fetched branches and a done task When gate hub runs Then open claims are listed and the done one is not
  const { R, git } = teamRepo(); git('add', '-A'); git('commit', '-qm', 'team');
  git('checkout', '-qb', 'ana'); git('config', 'user.name', 'Ana'); assert.equal(cliIn(R, 'start', 't1').status, 0); git('add', '-A'); git('commit', '-qm', 'claim');
  git('checkout', '-q', 'main');
  const p = fw.projectStatus(fw.load(R)); assert.deepEqual(p.claims.map((c) => [c.task, c.who, c.branch]), [['t1', 'ana', 'ana']]);
  assert.match(fw.hubText({ at: 'now', projects: [p], shared: [] }), /claims: t1 by ana \(ana, \d{4}-/);
  const reg = fw.load(R).regPath; writeFileSync(reg, readFileSync(reg, 'utf8').replace(/("id":\s*"t1"[^}]*?"status":\s*)"open"/, '$1"done"'));
  assert.equal(fw.load(R).reg.features.flatMap((f) => (f.groups || []).flatMap((g) => g.tasks || [])).find((t) => t.id === 't1')?.status, 'done');
  assert.deepEqual(fw.claims(fw.load(R)), [], 'a done task\'s claim is not listed');
  git('config', 'user.name', 't'); assert.deepEqual(fw.projectStatus(fw.load(R)).claims, []);
});

function ledgerRow(R, row) { const p = join(dirname(fw.load(R).statePath), 'ledger.jsonl'); mkdirSync(dirname(p), { recursive: true }); appendFileSync(p, JSON.stringify(row) + '\n'); }
function closeT1(R) { proveWith(R, tap('adds', 'refuses')); mkdirSync(join(R, 'docs/gate/summaries'), { recursive: true }); writeFileSync(join(R, 'docs/gate/summaries/t1.md'), LINE);
  const d = cliIn(R, 'done'); assert.equal(d.status, 0, d.stdout); }

test('spend: team done appends spend and budgets add committed spend', () => {
  // happy: Given team mode and a teammate's committed spend When a budget is checked Then their spend counts
  const { R } = teamRepo(); assert.equal(cliIn(R, 'start', 't1').status, 0); ledgerRow(R, { task: 't1', group: 'g1', cost: 700 }); closeT1(R);
  const sp = join(R, 'docs/gate/spend.jsonl'); assert.deepEqual(fw.readFacts(sp).map((r) => [r.task, r.group, r.who, r.tokens]), [['t1', 'g1', 't', 700]]);
  appendFileSync(sp, JSON.stringify({ task: 't1', group: 'g1', who: 'ana', tokens: 3000, at: '2026-12-12' }) + '\n');
  const ctx = fw.load(R); assert.equal(fw.teamSpent(ctx, (r) => r.group === 'g1'), 3000, 'a teammate counts');
  ctx.state.active = { id: 't1', group: 'g1', at: new Date().toISOString() }; assert.equal(fw.liveSpend(ctx), 3700, 'my ledger plus their committed spend');
  assert.match(cliIn(R, 'report').stdout, /group g1: spent 3700 of/);
});

test('spend: solo writes no spend file and my own rows do not count twice', () => {
  // validation: Given solo mode or my own committed spend When a budget is checked Then nothing is written and nothing counts twice
  const { R } = gitRepo(); assert.equal(cliIn(R, 'budget', 't1', '5000').status, 0); assert.equal(cliIn(R, 'start', 't1').status, 0);
  ledgerRow(R, { task: 't1', group: 'g1', cost: 700 }); closeT1(R);
  const sp = join(R, 'docs/gate/spend.jsonl'); assert.equal(existsSync(sp), false, 'solo writes no spend file');
  writeFileSync(sp, JSON.stringify({ task: 't1', group: 'g1', who: 'ana', tokens: 3000 }) + '\n' + JSON.stringify({ task: 't1', group: 'g1', who: 't', tokens: 700 }) + '\n');
  assert.equal(fw.teamSpent(fw.load(R), () => true), 0, 'solo ignores the file');
  assert.equal(cliIn(R, 'team', 'on').status, 0); assert.equal(fw.teamSpent(fw.load(R), () => true), 3000, 'my own row is already in my ledger');
  assert.match(cliIn(R, 'report').stdout, /group g1: spent 3700 of/);
});

test('ci: gate ci runs the pack tests itself and exits 1 on a failing criterion', () => {
  // happy: Given a failing criterion When gate ci runs Then it runs the tests itself and exits 1
  const { R } = gitRepo(); writeFileSync(join(R, 'test/cart.test.mjs'), "import { test } from 'node:test';\ntest('adds', () => {});\ntest('refuses', () => { throw new Error('no'); });\n");
  const bad = cliIn(R, 'ci'); assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stdout, /admin\.roles: c2 not passing in this run/); assert.match(bad.stdout, /0 of 1 built functions pass in this run; FAILED/);
  writeFileSync(join(R, 'test/cart.test.mjs'), "import { test } from 'node:test';\ntest('adds', () => {});\ntest('refuses', () => {  });\n");
  const good = cliIn(R, 'ci'); assert.equal(good.status, 0, good.stdout + good.stderr); assert.match(good.stdout, /1 of 1 built functions pass in this run$/m);
});

test('ci: gate ci ignores committed evidence and prints json', () => {
  // validation: Given committed evidence that claims a pass When gate ci --json runs Then it ignores it and prints json
  const { R } = gitRepo(); const ctx = proveWith(R, tap('adds', 'refuses'));
  writeFileSync(join(R, 'test/cart.test.mjs'), "import { test } from 'node:test';\ntest('adds', () => {});\ntest('refuses', () => { throw new Error('no'); });\n");
  const evp = join(R, 'docs/gate/evidence.jsonl'); const ev0 = readFileSync(evp, 'utf8'); const reg0 = readFileSync(ctx.regPath, 'utf8');
  const r = cliIn(R, 'ci', '--json'); assert.equal(r.status, 1, r.stderr); const j = JSON.parse(r.stdout);
  assert.equal(j.ok, false); assert.equal(j.version, fw.VERSION); assert.equal(j.packs['node-test'], 'ran');
  assert.deepEqual(j.functions['admin.roles'], { ok: false, missing: ['c2'] });
  assert.equal(readFileSync(evp, 'utf8'), ev0, 'evidence untouched'); assert.equal(readFileSync(ctx.regPath, 'utf8'), reg0, 'registry untouched');
});

test('ci: gate init --ci writes a pinned workflow', () => {
  // happy: Given a repo When gate init --ci runs Then a workflow pinned to this version is written
  const { R } = gitRepo(); const r = cliIn(R, 'init', '--ci'); assert.equal(r.status, 0, r.stderr);
  const w = join(R, '.github/workflows/gate.yml'); const y = readFileSync(w, 'utf8');
  assert.ok(y.includes('mettlegate@' + fw.VERSION + ' ci'), y); assert.match(y, /setup-node/);
  writeFileSync(w, y + '# mine\n'); const again = cliIn(R, 'init', '--ci');
  assert.match(again.stdout, /already exists; left as it is/); assert.ok(readFileSync(w, 'utf8').endsWith('# mine\n'));
});

test('version: a newer schemaVersion is refused and a higher minVersion warns', () => {
  // validation: Given a registry with a newer schemaVersion or a higher minVersion When gate loads it Then the first is refused and the second warns
  const { R, ctx } = gitRepo(); const reg = JSON.parse(readFileSync(ctx.regPath, 'utf8'));
  assert.equal(fw.load(R).reg.schemaVersion, fw.SCHEMA, 'a missing schemaVersion reads as the current one');
  writeFileSync(ctx.regPath, JSON.stringify({ ...reg, schemaVersion: fw.SCHEMA + 1 }));
  const r = cliIn(R, 'status'); assert.equal(r.status, 1); assert.match(r.stdout, /gate refused: the registry is schemaVersion/);
  writeFileSync(ctx.regPath, JSON.stringify({ ...reg, minVersion: '99.0.0' }));
  const w = cliIn(R, 'status'); assert.equal(w.status, 0, w.stdout + w.stderr); assert.match(w.stdout, /warning: this project asks for mettlegate 99\.0\.0 or newer/);
  assert.equal(fw.cmpVer('0.10.0', '0.9.9'), 1); assert.equal(fw.cmpVer('1.0', '1.0.0'), 0); assert.equal(fw.cmpVer('0.8.3', '0.9.0'), -1);
});

// e2e: a second task t2 (admin.users) next to t1, budgets set, committed; then clones or branches close one task each
function twoTaskRepo(team) {
  const g = gitRepo(); const { R, git } = g; const rp = join(R, 'docs/gate/registry.json'); const reg = JSON.parse(readFileSync(rp, 'utf8'));
  const f1 = reg.functions['admin.roles'];
  reg.functions['admin.users'] = { ...f1, title: 'Users', code: ['users.js'], criteria: [
    { id: 'c1', kind: 'happy', text: 'Given users When listed Then shown', test: 'node-test:test/users.test.mjs::lists' },
    { id: 'c2', kind: 'validation', text: 'Given a bad user When added Then refused', test: 'node-test:test/users.test.mjs::blocks' }] };
  reg.features[0].groups[0].tasks.push({ id: 't2', title: 'Users', functions: ['admin.users'], status: 'open', study: { files: ['**'], notes: 'test setup: whole tree studied' } });
  writeFileSync(rp, JSON.stringify(reg)); writeFileSync(join(R, 'users.js'), 'export const list = () => [];\n');
  writeFileSync(join(R, 'test/users.test.mjs'), "test('lists', () => {});\ntest('blocks', () => {});\n");
  if (team) assert.equal(cliIn(R, 'team', 'on').status, 0);
  for (const t of ['t1', 't2']) assert.equal(cliIn(R, 'budget', t, '5000').status, 0);
  git('add', '-A'); git('commit', '-qm', 'two tasks'); return g;
}
function closeTask(R, t) {
  const s = cliIn(R, 'start', t); assert.equal(s.status, 0, s.stdout + s.stderr);
  proveWith(R, t === 't1' ? tap('adds', 'refuses') : tap('lists', 'blocks').replace(/classname="cart"/g, 'classname="users"'));
  mkdirSync(join(R, 'docs/gate/summaries'), { recursive: true }); writeFileSync(join(R, 'docs/gate/summaries/' + t + '.md'), LINE);
  const d = cliIn(R, 'done'); assert.equal(d.status, 0, d.stdout + d.stderr);
}
const taskStatus = (R, t) => JSON.parse(readFileSync(join(R, 'docs/gate/registry.json'), 'utf8')).features[0].groups[0].tasks.find((x) => x.id === t).status;
const fnStatus = (R, f) => JSON.parse(readFileSync(join(R, 'docs/gate/registry.json'), 'utf8')).functions[f].status;

test('e2e: two clones in team mode build and merge with no conflict', () => {
  // happy: Given two clones in team mode When both build tasks and merge Then there is no conflict and both claims and facts are kept
  const { R } = twoTaskRepo(true); const O = mkdtempSync(join(tmpdir(), 'fwo-'));
  assert.equal(spawnSync('git', ['clone', '-q', '--bare', R, O]).status, 0);
  const clone = (who) => { const C = mkdtempSync(join(tmpdir(), 'fwc-')); assert.equal(spawnSync('git', ['clone', '-q', O, C]).status, 0);
    const git = (...a) => spawnSync('git', a, { cwd: C, encoding: 'utf8' }); git('config', 'user.email', who + '@t'); git('config', 'user.name', who); git('config', 'core.autocrlf', 'false');
    git('checkout', '-qb', who); return { C, git }; };
  const A = clone('ana'), B = clone('bo');
  // both start before either pushes: each claim is on its own branch
  closeTask(A.C, 't1'); A.git('add', '-A'); A.git('commit', '-qm', 't1'); assert.equal(A.git('push', '-q', 'origin', 'ana').status, 0);
  closeTask(B.C, 't2'); B.git('add', '-A'); B.git('commit', '-qm', 't2');
  B.git('fetch', '-q', 'origin'); const m = B.git('merge', '--no-edit', 'origin/ana'); assert.equal(m.status, 0, 'merge conflict: ' + m.stdout + m.stderr);
  for (const t of ['t1', 't2']) assert.equal(taskStatus(B.C, t), 'done', t + ' done after the merge');
  for (const f of ['admin.roles', 'admin.users']) assert.equal(fnStatus(B.C, f), 'proven', f + ' proven after the merge');
  const spend = fw.readFacts(join(B.C, 'docs/gate/spend.jsonl')).map((r) => r.task + ':' + r.who).sort(); assert.deepEqual(spend, ['t1:ana', 't2:bo']);
  const ev = readFileSync(join(B.C, 'docs/gate/evidence.jsonl'), 'utf8'); assert.match(ev, /admin\.roles/); assert.match(ev, /admin\.users/);
  assert.ok(!existsSync(join(B.C, 'docs/gate/claims/t1')) && !existsSync(join(B.C, 'docs/gate/claims/t2')), 'no claim left once both are done');
  const st = cliIn(B.C, 'status'); assert.equal(st.status, 0, st.stdout); assert.match(st.stdout, /team/);
});

test('e2e: solo on two branches merges with no conflict', () => {
  // state: Given solo mode on two branches When they merge Then there is no conflict
  const { R, git } = twoTaskRepo(false);
  git('checkout', '-qb', 'a'); closeTask(R, 't1'); git('add', '-A'); git('commit', '-qm', 't1');
  git('checkout', '-q', 'main'); git('checkout', '-qb', 'b'); closeTask(R, 't2'); git('add', '-A'); git('commit', '-qm', 't2');
  const m = git('merge', '--no-edit', 'a'); assert.equal(m.status, 0, 'merge conflict: ' + m.stdout + m.stderr);
  for (const t of ['t1', 't2']) assert.equal(taskStatus(R, t), 'done', t + ' done after the merge');
  for (const f of ['admin.roles', 'admin.users']) assert.equal(fnStatus(R, f), 'proven', f + ' proven after the merge');
  assert.ok(!existsSync(join(R, 'docs/gate/spend.jsonl')) && !existsSync(join(R, 'docs/gate/claims')), 'solo writes no spend or claims');
});

test('version: gate --version prints the package version', () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'));
  for (const flag of ['--version', '-v', 'version']) {
    const r = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'gate.mjs'), flag], { encoding: 'utf8' });
    assert.equal(r.status, 0); assert.equal(r.stdout.trim(), pkg.version); assert.equal(r.stdout.trim(), fw.VERSION);
  }
});

// ---------- rules (v0.10.0) ----------
const editIn = (R) => ({ cwd: R, tool_input: { file_path: join(R, 'app/app/api.py') } });
const rulesLog = (ctx) => (existsSync(fw.rulesLogPath(ctx)) ? readFileSync(fw.rulesLogPath(ctx), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

test('rules: config layers merge in order and name their source', () => {
  const R = project(); setup(R);
  const mp = join(mkdtempSync(join(tmpdir(), 'fwman-')), 'config.json'); process.env.GATE_MANAGED = mp;
  try {
    writeFileSync(mp, JSON.stringify({ profile: 'observe', rules: { 'stop.retro': 'off', 'edit.task': 'off' } }));
    mkdirSync(join(HOME, 'gate'), { recursive: true }); writeFileSync(join(HOME, 'gate/config.json'), JSON.stringify({ profile: 'light', rules: { 'edit.task': 'observe' } }));
    const p = join(R, '.claude/gate.json'); writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), rules: { 'edit.task': 'warn' } }));
    let ctx = fw.load(R);
    assert.equal(ctx.adapter.profile, 'light'); assert.equal(ctx.sources.profile, 'user');
    assert.equal(ctx.adapter.rules['edit.task'], 'warn'); assert.equal(ctx.sources['rules.edit.task'], 'repo');
    assert.equal(ctx.adapter.rules['stop.retro'], 'off'); assert.equal(ctx.sources['rules.stop.retro'], 'managed');
    assert.ok(ctx.adapter.packs.length, 'repo keys still there');
    writeFileSync(join(R, '.claude/gate.local.json'), JSON.stringify({ profile: 'ci' }));
    ctx = fw.load(R); assert.equal(ctx.adapter.profile, 'ci'); assert.equal(ctx.sources.profile, 'local');
    rmSync(join(R, '.claude/gate.local.json')); rmSync(join(HOME, 'gate/config.json'));
    ctx = fw.load(R); assert.equal(ctx.adapter.profile, 'observe'); assert.equal(ctx.sources.profile, 'managed');
    writeFileSync(join(R, '.claude/gate.local.json'), '{ broken');
    assert.throws(() => fw.load(R), /gate.local.json is not valid JSON/);
  } finally { delete process.env.GATE_MANAGED; rmSync(join(HOME, 'gate/config.json'), { force: true }); }
});

test('rules: solo profile keeps every gate blocking', () => {
  const R = project(); const ctx = setup(R);
  assert.equal(fw.profileOf(ctx), 'solo');
  for (const id of fw.RULE_IDS) assert.equal(fw.ruleAction(ctx, id), fw.RULE_DEFAULT[id] || 'block', id);
  assert.match(fw.preEdit(ctx, editIn(R)), /no task is open/);
  assert.equal(ctx.notes, undefined);
});

test('rules: warn lets the action pass with a note', () => {
  const R = project(); const ctx = setup(R); ctx.adapter.rules = { 'edit.task': 'warn' };
  assert.equal(fw.preEdit(ctx, editIn(R)), null);
  assert.equal(ctx.notes.length, 1); assert.match(ctx.notes[0], /^\[edit\.task, warn\] .*no task is open/);
  // through the hook: exit 0 and the note as context for the agent, never a permission decision
  const p = join(R, '.claude/gate.json'); writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), rules: { 'edit.task': 'warn' } }));
  const r = hookRun(R, 'pre-edit', { file_path: join(R, 'app/app/api.py') });
  assert.equal(r.status, 0, r.stderr); const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PreToolUse'); assert.match(out.additionalContext, /edit\.task, warn/); assert.equal(out.permissionDecision, undefined);
});

test('rules: off skips a gate and observe only logs it', () => {
  const R = project(); let ctx = setup(R); ctx.adapter.rules = { 'edit.task': 'off' };
  assert.equal(fw.preEdit(ctx, editIn(R)), null); assert.equal(ctx.notes, undefined); assert.equal(rulesLog(ctx).length, 0);
  ctx = fw.load(R); ctx.adapter.rules = { 'edit.*': 'observe' };
  assert.equal(fw.preEdit(ctx, editIn(R)), null); assert.equal(ctx.notes, undefined);
  const log = rulesLog(ctx); assert.equal(log.length, 1);
  assert.equal(log[0].rule, 'edit.task'); assert.equal(log[0].action, 'observe'); assert.match(log[0].msg, /no task is open/);
});

test('rules: a named excuse lifts only that rule', () => {
  const R = project(); const ctx = setup(R, fn({ criteria: [] })); ctx.adapter.scanOnCommit = false;
  assert.match(fw.preBash(ctx, { tool_input: { command: 'git commit -m x' } }), /refused/);
  // naming another rule leaves the registry gate standing
  assert.match(fw.preBash(fw.load(R), { tool_input: { command: 'GATE_OK="commit.handoff: docs move only" git commit -m x' } }), /refused/);
  let lines = readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8').trim().split('\n');
  assert.match(lines.at(-1), / gate .*refused=commit\.handoff /);
  const c2 = fw.load(R); c2.adapter.scanOnCommit = false;
  assert.equal(fw.preBash(c2, { tool_input: { command: 'GATE_OK="ship.registry: criteria come next task" git commit -m x' } }), null);
  lines = readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8').trim().split('\n'); assert.match(lines.at(-1), /refused=ship\.registry /);
  assert.ok(rulesLog(c2).some((x) => x.rule === 'ship.registry' && x.action === 'excused'));
  assert.match(fw.preBash(fw.load(R), { tool_input: { command: 'GATE_OK="ship.nothing: no such rule" git commit -m x' } }), /unknown rule ship\.nothing/);
  assert.match(fw.preBash(fw.load(R), { tool_input: { command: 'GATE_OK="commit.secrets: it is fine" git commit -m x' } }), /cannot be lifted by GATE_OK/);
  // strict wants the rule named; a bare GATE_OK still works under solo
  const s = fw.load(R); s.adapter.profile = 'strict';
  assert.match(fw.preBash(s, { tool_input: { command: 'GATE_OK="pilot registry fix" git commit -m x' } }), /needs the rule named/);
  const o = fw.load(R); o.adapter.scanOnCommit = false;
  assert.equal(fw.preBash(o, { tool_input: { command: 'GATE_OK="pilot registry fix" git commit -m x' } }), null);
});

test('rules: profiles set actions and explicit rules override them', () => {
  const R = project(); let ctx = setup(R); ctx.adapter.profile = 'light';
  assert.equal(fw.preEdit(ctx, editIn(R)), null); assert.match(ctx.notes[0], /edit\.task, warn/);
  assert.equal(fw.ruleAction(ctx, 'stop.retro'), 'warn'); assert.equal(fw.ruleAction(ctx, 'ship.proof'), 'block');
  // shipping unproven functions is still refused under light
  const g = gitRepo(); const lc = fw.load(g.R); lc.adapter.profile = 'light';
  assert.match(fw.preBash(lc, { tool_input: { command: 'git push' } }) || '', /not proven/);
  // a rule named in config beats the profile
  ctx = fw.load(R); ctx.adapter.profile = 'light'; ctx.adapter.rules = { 'edit.task': 'block' };
  assert.match(fw.preEdit(ctx, editIn(R)), /no task is open/);
  ctx = fw.load(R); ctx.adapter.profile = 'ci'; assert.equal(fw.ruleAction(ctx, 'edit.study'), 'off'); assert.equal(fw.ruleAction(ctx, 'push.review'), 'block');
  ctx = fw.load(R); ctx.adapter.profile = 'observe'; assert.equal(fw.ruleAction(ctx, 'ship.proof'), 'observe'); assert.equal(fw.ruleAction(ctx, 'commit.secrets'), 'block');
  ctx = fw.load(R); ctx.adapter.profile = 'nope'; assert.equal(fw.profileOf(ctx), 'solo');
});

// ---------- rulecustom (v0.10.0) ----------
const withRules = (R, rules, extra = {}) => { const p = join(R, '.claude/gate.json'); writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), ...extra, rules })); return fw.load(R); };
const bash = (command) => ({ tool_input: { command } });

test('rules: a declared repo rule blocks or warns on matching calls', () => {
  const R = project(); setup(R);
  let ctx = withRules(R, {
    'no-rm-rf': { on: 'Bash', when: { command: 'rm\\s+-rf' }, message: 'delete with the project clean script instead' },
    'no-env-edit': { on: 'Edit', when: { path: '\\.env$' }, action: 'warn', message: 'env files hold secrets; say why in the task' } });
  assert.match(fw.preBash(ctx, bash('rm -rf build')), /Repo rule no-rm-rf: delete with the project clean script/);
  assert.equal(fw.preBash(fw.load(R), bash('ls build')), null);
  ctx = fw.load(R); fw.preEdit(ctx, { cwd: R, tool_input: { file_path: join(R, '.env') } });
  assert.ok((ctx.notes || []).some((n) => /no-env-edit, warn\] Repo rule no-env-edit/.test(n)), 'warn gives a note');
  assert.ok(rulesLog(ctx).some((x) => x.rule === 'no-env-edit' && x.action === 'warn'));
  // a named excuse lifts a repo rule like a built-in one
  assert.equal(fw.preBash(fw.load(R), bash('GATE_OK="no-rm-rf: build dir is generated" rm -rf build')), null);
  assert.match(readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8'), /refused=no-rm-rf /);
});

test('rules: a broken repo rule is reported, not run', () => {
  const R = project(); setup(R);
  const ctx = withRules(R, {
    'bad-re': { when: { command: 'rm (-rf' }, message: 'a regex that does not compile' },
    'bad-act': { when: { command: 'rm' }, action: 'stop', message: 'an action that does not exist' },
    'edit.task': 'blok', 'no-msg': { when: { command: 'x' } } });
  assert.equal(fw.preBash(ctx, bash('rm -rf build')), null, 'broken rules never refuse');
  const p = fw.check(ctx).join('\n');
  assert.match(p, /repo rule bad-re: when\.command is not a valid regular expression; it is not applied/);
  assert.match(p, /repo rule bad-act: action must be one of off, observe, warn, block/);
  assert.match(p, /repo rule no-msg: needs a message/);
  assert.match(p, /rule edit\.task has unknown action "blok"/);
  assert.equal(fw.ruleAction(ctx, 'edit.task'), 'block', 'a misspelt action never opens a gate');
  const out = cliIn(R, 'rules'); assert.equal(out.status, 1); assert.match(out.stdout, /BROKEN\s+bad-re/);
});

test("rules: gate rules test runs each rule's fixtures", () => {
  const R = project(); setup(R);
  withRules(R, { 'no-force': { when: { command: 'push .*--force' }, message: 'force push rewrites shared history', fixtures: { block: ['git push --force'], pass: ['git push'] } },
    'no-lock': { when: { path: 'package-lock\\.json$' }, message: 'the lock file changes only by install', fixtures: { block: ['package-lock.json'] } },
    'quiet': { when: { command: 'make clean' }, message: 'no fixtures on this one' } });
  let out = cliIn(R, 'rules', 'test');
  assert.equal(out.status, 0, out.stdout); assert.match(out.stdout, /2 rule\(s\) tested, 0 failure/); assert.match(out.stdout, /no fixtures: quiet/);
  withRules(R, { 'no-force': { when: { command: 'push --force' }, message: 'force push rewrites shared history', fixtures: { block: ['git push origin --force'], pass: ['git push --force-with-lease'] } } });
  out = cliIn(R, 'rules', 'test');
  assert.equal(out.status, 1); assert.match(out.stdout, /FAIL no-force: should match but does not: git push origin --force/);
  assert.match(out.stdout, /FAIL no-force: should pass but matches: git push --force-with-lease/);
});

test('rules: gate rule, profile and config set write the right layer', () => {
  const R = project(); setup(R);
  try {
    let out = cliIn(R, 'rule', 'edit.study', 'warn'); assert.equal(out.status, 0, out.stdout);
    assert.equal(JSON.parse(readFileSync(join(R, '.claude/gate.json'), 'utf8')).rules['edit.study'], 'warn');
    out = cliIn(R, 'profile', 'light', '--local'); assert.equal(out.status, 0, out.stdout);
    assert.deepEqual(JSON.parse(readFileSync(join(R, '.claude/gate.local.json'), 'utf8')), { profile: 'light' });
    assert.match(readFileSync(join(R, '.gitignore'), 'utf8'), /^\.claude\/gate\.local\.json$/m);
    assert.equal(JSON.parse(readFileSync(join(R, '.claude/gate.json'), 'utf8')).profile, undefined, 'repo file untouched');
    out = cliIn(R, 'config', 'set', 'handoffDays', '5', '--user'); assert.equal(out.status, 0, out.stdout);
    assert.deepEqual(JSON.parse(readFileSync(join(HOME, 'gate/config.json'), 'utf8')), { handoffDays: 5 });
    out = cliIn(R, 'rules'); assert.match(out.stdout, /profile light \(local\)/); assert.match(out.stdout, /warn\s+edit\.study .*\[repo\]/);
    out = cliIn(R, 'status'); assert.match(out.stdout, /profile: light \(local\)/); assert.match(out.stdout, /rules not blocking: .*edit\.study warn/);
    out = cliIn(R, 'config'); assert.match(out.stdout, /handoffDays = 5 \[user\]/);
  } finally { rmSync(join(HOME, 'gate/config.json'), { force: true }); }
});

test('rules: unknown rule, action or key is refused', () => {
  const R = project(); setup(R);
  const before = readFileSync(join(R, '.claude/gate.json'), 'utf8');
  let out = cliIn(R, 'rule', 'edit.nope', 'warn'); assert.equal(out.status, 1); assert.match(out.stdout, /unknown rule edit\.nope/);
  out = cliIn(R, 'rule', 'edit.task', 'pause'); assert.equal(out.status, 1); assert.match(out.stdout, /unknown action pause: one of off, observe, warn, rewrite, block/);
  out = cliIn(R, 'profile', 'loose'); assert.equal(out.status, 1); assert.match(out.stdout, /unknown profile loose/); assert.match(out.stdout, /light: /);
  out = cliIn(R, 'config', 'set', 'handofDays', '5'); assert.equal(out.status, 1); assert.match(out.stdout, /unknown key handofDays: one of .*handoffDays/);
  out = cliIn(R, 'config', 'set', 'profile', 'loose'); assert.equal(out.status, 1);
  assert.equal(readFileSync(join(R, '.claude/gate.json'), 'utf8'), before, 'nothing written');
});

test('rules: init writes $schema and the schema knows every rule', () => {
  const R = project(); setup(R);
  const cfg = JSON.parse(readFileSync(join(R, '.claude/gate.json'), 'utf8'));
  assert.equal(cfg.$schema, fw.SCHEMA_URL);
  const s = JSON.parse(readFileSync(new URL('../schema/gate.schema.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(s.properties.rules.properties).sort(), [...fw.RULE_IDS, ...Object.values(fw.addonList()).flatMap((a) => Object.keys(a.rules))].sort());
  assert.deepEqual(s.properties.addons.items.enum, Object.keys(fw.addonList()));
  assert.deepEqual(s.properties.profile.enum.sort(), Object.keys(fw.PROFILES).sort());
  for (const k of Object.keys(cfg)) assert.ok(s.propertyNames.enum.includes(k), 'init key in schema: ' + k);
  assert.ok(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).files.includes('schema/'));
});

test('prove names functions whose tests pass but are not marked built', () => {
  const R = project(); const ctx = setup(R, fn({ status: 'specced', code: ['app/app/api.py'] }));
  writeFileSync(join(R, 'app/app/tests/test_roles.py'), 'def test_lists(): pass\ndef test_denied(): pass\n');
  mkdirSync(join(R, '.ci'));
  writeFileSync(join(R, '.ci/server-tests.log'), 'FWRESULT {"passed":["test_roles::test_lists","test_roles::test_denied"],"failed":[]}\n');
  const out = fw.prove(ctx, 'frappe');
  assert.deepEqual(out.proven, []); assert.deepEqual(out.waiting, ['admin.roles']);
  const cli = cliIn(R, 'prove', '--pack', 'frappe');
  assert.match(cli.stdout, /0 newly proven/); assert.match(cli.stdout, /tests pass but not marked built, so not proven: admin\.roles/);
});

const withAddons = (R, addons, layer = '.claude/gate.json') => { const p = join(R, layer); const c = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {}; writeFileSync(p, JSON.stringify({ ...c, addons })); return fw.load(R); };
const notes = (ctx) => (ctx.notes || []).join('\n');

test('addons: gate addon lists contrib packs and turns them on and off', () => {
  const R = project(); setup(R);
  let out = cliIn(R, 'addon');
  assert.equal(out.status, 0); assert.match(out.stdout, /off\s+gistline\s+notes when a command/); assert.match(out.stdout, /off\s+graphify\s+in a repo with a graphify/);
  out = cliIn(R, 'addon', 'on', 'gistline', '--local'); assert.equal(out.status, 0, out.stdout);
  assert.deepEqual(JSON.parse(readFileSync(join(R, '.claude/gate.local.json'), 'utf8')).addons, ['gistline']);
  assert.match(cliIn(R, 'addon').stdout, /on\s+gistline/);
  out = cliIn(R, 'addon', 'off', 'gistline', '--local'); assert.equal(out.status, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(R, '.claude/gate.local.json'), 'utf8')).addons, []);
  assert.match(cliIn(R, 'addon').stdout, /off\s+gistline/);
});

test('addons: an unknown add-on is refused', () => {
  const R = project(); setup(R);
  const before = readFileSync(join(R, '.claude/gate.json'), 'utf8');
  const out = cliIn(R, 'addon', 'on', 'nope');
  assert.equal(out.status, 1); assert.match(out.stdout, /unknown add-on nope: one of gistline, graphify/);
  assert.equal(readFileSync(join(R, '.claude/gate.json'), 'utf8'), before); assert.ok(!existsSync(join(R, '.claude/gate.local.json')));
});

test("addons: an add-on's rules apply and the repo can change their action", () => {
  const R = project(); setup(R); const heavy = 'git ' + 'diff';
  let ctx = fw.load(R); assert.equal(fw.preBash(ctx, bash(heavy)), null); assert.doesNotMatch(notes(ctx), /gistline\.heavy/, 'off by default');
  ctx = withAddons(R, ['gistline']); assert.equal(fw.preBash(ctx, bash(heavy)), null); assert.match(notes(ctx), /gistline\.heavy, warn\]/);
  ctx = fw.load(R); fw.preBash(ctx, bash(heavy + ' | gistline --label d')); assert.doesNotMatch(notes(ctx), /gistline\.heavy/);
  assert.equal(cliIn(R, 'rule', 'gistline.heavy', 'off').status, 0);
  ctx = fw.load(R); fw.preBash(ctx, bash(heavy)); assert.doesNotMatch(notes(ctx), /gistline\.heavy/, 'the repo setting wins');
  assert.equal(cliIn(R, 'rule', 'gistline.heavy', 'block').status, 0);
  assert.match(fw.preBash(fw.load(R), bash('npm test 2>&1')), /gistline --budget/);
  assert.equal(cliIn(R, 'rules', 'test').status, 0, 'shipped fixtures pass');
});

test('addons: a rule with when.exists applies only where the file exists', () => {
  const R = project(); setup(R); withAddons(R, ['graphify']);
  let ctx = fw.load(R); fw.preBash(ctx, bash('grep -rn handler src')); assert.doesNotMatch(notes(ctx), /graphify\.first/);
  mkdirSync(join(R, 'graphify-out'), { recursive: true }); writeFileSync(join(R, 'graphify-out/graph.json'), '{}');
  ctx = fw.load(R); fw.preBash(ctx, bash('grep -rn handler src')); assert.match(notes(ctx), /graphify\.first, warn\]/);
  ctx = fw.load(R); fw.preBash(ctx, bash('grep -n x file.txt')); assert.doesNotMatch(notes(ctx), /graphify\.first/);
});

test('addons: gate check names a missing tool or unknown add-on', () => {
  const R = project(); setup(R); const ctx = withAddons(R, ['gistline', 'nope']);
  const path = process.env.PATH; process.env.PATH = join(R, 'empty-bin');
  try {
    const p = fw.check(ctx);
    assert.ok(p.some((x) => /addon gistline is on but gistline is not installed: npm i -g gistline/.test(x)), p.join('\n'));
    assert.ok(p.some((x) => /addon nope is on but unknown/.test(x)));
  } finally { process.env.PATH = path; }
  assert.ok(!fw.check(withAddons(R, [])).some((x) => x.startsWith('addon ')));
});

test("budget: gate plan budget= on a one-task group sets the task's first budget; a later change points to gate budget", () => {
  const R = project(); setup(R);
  let out = cliIn(R, 'plan', 'g1', 'budget=40000', 'model=opus', 'effort=medium', 'tools=Bash');
  assert.equal(out.status, 0, out.stdout); assert.match(out.stdout, /task t1 budget 40000 set/);
  out = cliIn(R, 'start', 't1'); assert.equal(out.status, 0, out.stdout); assert.match(out.stdout, /edits stop at 40000/);
  out = cliIn(R, 'plan', 'g1', 'budget=90000'); assert.match(out.stdout, /task t1 budget stays 40000; change it with gate budget t1 90000/);
});

test('flaws: an open flaw blocks the push check until it is fixed', () => {
  const R = project(); const ctx = setup(R); const p = join(R, 'docs/gate/IMPROVEMENTS.md');
  writeFileSync(p, '- 2026-01-01 flaw: the hint is noise. Open.\n- 2026-01-02 flaw: x broke. Fixed: y now checks it.\n');
  assert.ok(fw.check(ctx, '--push').some((x) => /open flaw .*the hint is noise/.test(x)));
  assert.ok(!fw.check(ctx, '--push').some((x) => /x broke/.test(x)), 'a fixed entry is not open');
  assert.ok(!fw.check(ctx).some((x) => /open flaw/.test(x)), 'only the push check refuses');
  assert.match(cliIn(R, 'ship').stdout, /refused: 1 open flaw/);
  writeFileSync(p, '- 2026-01-01 flaw: the hint is noise. Open. Fixed: hints skip shared files.\n- 2026-01-03 x. Fixed in a. Open: b remains.\n');
  assert.deepEqual(fw.openFlaws(fw.load(R)).map((l) => l.slice(2, 12)), ['2026-01-03'], 'open after the last fixed stays open');
});

test('flaws: the hard stop lets the open task close', () => {
  const R = project(); const ctx = setup(R);
  ctx.reg.features[0].groups[0].tasks[0].budget = 1000;
  const recent = new Date(Date.now() - 3600000).toISOString().slice(0, 16); ctx.state.active = { id: 't1', group: 'g1', at: recent };
  mkdirSync(join(R, '.claude/gate'), { recursive: true });
  writeFileSync(join(R, '.claude/gate/ledger.jsonl'), JSON.stringify({ at: recent, task: 't1', cost: 1600 }) + '\n'); delete ctx.state.live;
  const ed = (f) => fw.preEdit(ctx, { tool_input: { file_path: join(R, f) }, cwd: R });
  const sh = (c) => fw.preBash(ctx, { tool_input: { command: c }, cwd: R });
  assert.match(ed('app/app/api.py'), /HARD STOP/);
  assert.doesNotMatch(String(ed('docs/gate/summaries/t1.md')), /HARD STOP/, 'its own summary');
  assert.match(String(ed('docs/gate/summaries/t2.md')), /HARD STOP/, 'not another task summary');
  assert.doesNotMatch(String(sh('node "C:/x/gate.mjs" done t1 2>&1 | tail -3')), /HARD STOP/);
  assert.doesNotMatch(String(sh('gate done t1')), /HARD STOP/);
  assert.match(String(sh('gate done t1 && rm -rf app')), /HARD STOP/, 'done does not carry other work through');
});

test('flaws: gate study prints the shapes the notes name', () => {
  const R = project(); setup(R);
  writeFileSync(join(R, 'lib.mjs'), "export const RULES = [{ id: 'a', title: 'b' }];\nexport function ruleHits(r, tool, text) {\n  return 1;\n}\n");
  const out = fw.studyShapes(R, ['lib.mjs'], 'RULES feeds ruleHits; nothing else');
  assert.deepEqual(out, ["lib.mjs:1 export const RULES = [{ id: 'a', title: 'b' }];", 'lib.mjs:2 export function ruleHits(r, tool, text) {']);
});

test('flaws: the merge hint ignores a file every task touches', () => {
  const R = project(); const ctx = setup(R); const g = ctx.reg.features[0].groups[0];
  for (const [id, code] of [['f1', ['core.mjs', 'ui.mjs']], ['f2', ['core.mjs', 'ui.mjs']], ['f3', ['core.mjs']]]) ctx.reg.functions[id] = { feature: 'admin', title: id, status: 'specced', code };
  g.tasks = [{ id: 'a', functions: ['f1'] }, { id: 'b', functions: ['f2'] }, { id: 'c', functions: ['f3'] }];
  const h = fw.batchHints(ctx);
  assert.ok(h.some((x) => /a and b share ui\.mjs;/.test(x)), h.join('\n'));
  assert.ok(!h.some((x) => /core\.mjs/.test(x)), 'core.mjs is in every task');
});

test('flaws: the shipped schema matches buildSchema', () => {
  const file = readFileSync(new URL('../schema/gate.schema.json', import.meta.url), 'utf8');
  assert.equal(JSON.stringify(fw.buildSchema(), null, 2) + '\n', file, 'stale: run gate schema');
});

test('flaws: gate task creates a group and task', () => {
  const R = project(); setup(R);
  assert.equal(cliIn(R, 'map', 'x.one', 'feature=admin', 'title=one').status, 0); cliIn(R, 'map', 'x.two', 'feature=admin', 'title=two');
  const out = cliIn(R, 'task', 'tx', 'group=gx', 'fn=x.one,x.two', 'title=Two things');
  assert.equal(out.status, 0, out.stdout); assert.match(out.stdout, /task tx added to group gx/);
  const g = fw.load(R).reg.features.find((f) => f.id === 'admin').groups.find((x) => x.id === 'gx');
  assert.deepEqual(g.tasks, [{ id: 'tx', title: 'Two things', functions: ['x.one', 'x.two'] }]);
  assert.equal(cliIn(R, 'plan', 'gx', 'budget=50000', 'model=opus', 'effort=medium', 'tools=Bash').status, 0);
});

test('flaws: gate task refuses bad input', () => {
  const R = project(); setup(R); cliIn(R, 'map', 'x.one', 'feature=admin', 'title=one');
  const reg = () => readFileSync(join(R, 'docs/gate/registry.json'), 'utf8'); const before = reg();
  assert.match(cliIn(R, 'task', 'tx', 'group=gx', 'fn=x.nope', 'title=t').stdout, /unknown function\(s\): x\.nope/);
  assert.match(cliIn(R, 'task', 't1', 'group=gx', 'fn=x.one', 'title=t').stdout, /task t1 exists/);
  const inT1 = fw.load(R).reg.features[0].groups[0].tasks[0].functions[0];
  assert.match(cliIn(R, 'task', 'ty', 'group=gx', `fn=${inT1}`, 'title=t').stdout, new RegExp(`${inT1.replace('.', '\\.')} is already in open task t1`));
  assert.equal(reg(), before);
});

test('gate retro: records a shipped feature\'s retro only with its dated IMPROVEMENTS line', () => {
  const { R, cli } = gitProject();
  const rp = join(R, 'docs/gate/registry.json'); const reg = JSON.parse(readFileSync(rp, 'utf8'));
  assert.match(cli('retro', 'nope').stdout, /no feature "nope"/);
  assert.match(cli('retro', 'admin').stdout, /not shipped yet/, 'a retro follows shipping');
  for (const v of Object.values(reg.functions)) v.status = 'shipped'; writeFileSync(rp, JSON.stringify(reg));
  assert.match(cli('retro', 'admin').stdout, /needs a line/, 'no retro line, no flag');
  appendFileSync(join(R, 'docs/gate/IMPROVEMENTS.md'), '\n- 2026-12-20 Retro admin: short\n');
  assert.match(cli('retro', 'admin').stdout, /needs a line/, 'a stock line is too short');
  appendFileSync(join(R, 'docs/gate/IMPROVEMENTS.md'), '- 2026-12-20 Retro admin: the clerk deny case escaped review; tokens 900 of 1000; no hook misfires this time\n');
  const r = cli('retro', 'admin'); assert.equal(r.status, 0, r.stdout); assert.match(r.stdout, /retro recorded for admin \(2026-12-20\)/);
  assert.equal(JSON.parse(readFileSync(rp, 'utf8')).features[0].retro, '2026-12-20');
});
