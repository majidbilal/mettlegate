// node --test test/findings.test.mjs : 0.18.0 audit findings are tracked by the gate, and skips need the owner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = mkdtempSync(join(tmpdir(), 'fwhome-'));
process.env.GATE_HOME = HOME;
const GATE = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'gate.mjs');
const fw = await import('../gate.mjs');

function project() {
  const R = mkdtempSync(join(tmpdir(), 'fwproj-'));
  const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  mkdirSync(join(R, 'src'), { recursive: true }); writeFileSync(join(R, 'src/a.js'), 'export const a = 1;\n');
  fw.init(R); git('add', '-A'); git('commit', '-qm', 'one');
  return R;
}
const env = { ...process.env, GATE_HOME: HOME }; for (const k of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CODEX_SANDBOX', 'CODEX_THREAD_ID', 'GEMINI_CLI', 'ANTIGRAVITY_AGENT']) delete env[k];
const gate = (R, ...args) => { const r = spawnSync('node', [GATE, ...args], { cwd: R, encoding: 'utf8', env }); return { code: r.status, out: r.stdout + r.stderr }; };
const withTask = (R) => { gate(R, 'spec', 'x.b', 'feature=f', 'title=t'); gate(R, 'task', 't1', 'group=g', 'fn=x.b', 'title=T'); };
const add = (ctx, id, extra = []) => fw.findingCmd(ctx, ['add', id, 'sev=normal', 'src=journey run', 'text=the save button does nothing', ...extra]);
const transcript = (lines) => { const p = join(mkdtempSync(join(tmpdir(), 'fwtr-')), 't.jsonl');
  writeFileSync(p, lines.map((l) => JSON.stringify(l)).join('\n')); return p; };
const ran = (cmd, text) => [{ message: { content: [{ type: 'tool_use', id: 'u1', input: { command: cmd } }] } }, { message: { content: [{ type: 'tool_result', tool_use_id: 'u1', content: text }] } }];

test('findings: add needs a task, a known severity and a real description', () => {
  const R = project(); const ctx = fw.load(R);
  assert.match(add(ctx, 'j1').out, /no open task/);
  assert.match(fw.findingCmd(ctx, ['add', 'j1', 'sev=urgent', 'src=a', 'text=the save button does nothing']).out, /sev= is one of/);
  assert.match(fw.findingCmd(ctx, ['add', 'j1', 'sev=high', 'src=a', 'text=short']).out, /12\+ characters/);
  withTask(R); const c2 = fw.load(R);
  assert.match(add(c2, 'j1', ['task=nope']).out, /not in the registry/);
  assert.equal(add(c2, 'j1', ['task=t1']).code, 0);
  assert.match(add(c2, 'j1', ['task=t1']).out, /exists/);
  assert.equal(fw.findingsList(c2).length, 1);
});

test('findings: gate done refuses while the open task has a finding open', () => {
  const R = project();
  assert.equal(gate(R, 'start', 'adhoc', 'audit the write journeys').code, 0);
  assert.equal(gate(R, 'finding', 'add', 'j1', 'sev=normal', 'src=journey run', 'text=the save button does nothing').code, 0);
  const r = gate(R, 'done'); assert.equal(r.code, 1); assert.match(r.out, /gate done refused: 1 finding\(s\) of this task are open/);
  assert.match(fw.findings(fw.load(R)).j1.task, /^adhoc@/);
  assert.match(gate(R, 'findings').out, /j1 \[normal\] the save button does nothing/);
});

test('findings: a push refuses a finding whose task is closed; move hands it to a planned task', () => {
  const R = project(); withTask(R);
  const ctx = fw.load(R); ctx.state.active = { id: 'adhoc', at: '2026-12-17T10:00:00.000Z' };
  assert.equal(add(ctx, 'j1').code, 0); delete ctx.state.active;
  assert.match(fw.findingProblems(ctx).join('\n'), /finding j1 \(normal\) is open with no open task/);
  assert.match(fw.preBash(ctx, { tool_input: { command: 'git push' } }) || '', /\[push\.findings\] finding j1/);
  assert.equal(fw.findingCmd(ctx, ['move', 'j1', 'task=t1']).code, 0);
  assert.deepEqual(fw.findingProblems(ctx), []);
  assert.deepEqual(fw.projectStatus(ctx).findings, { open: 1, high: 0, unowned: 0 });
});

test('findings: a deploy refuses an open high finding', () => {
  const R = project(); withTask(R); const ctx = fw.load(R);
  assert.equal(fw.findingCmd(ctx, ['add', 'h1', 'sev=high', 'src=security audit', 'text=a guest can read every bill', 'task=t1']).code, 0);
  assert.deepEqual(fw.findingProblems(ctx, false), []);
  assert.match(fw.findingProblems(ctx, true).join('\n'), /finding h1 \(high\) is open: fix it before a deploy/);
});

test('findings: fix needs proof the gate checks; printed by the agent itself does not count', () => {
  const R = project(); withTask(R); const ctx = fw.load(R); add(ctx, 'j1', ['task=t1']);
  assert.match(fw.findingCmd(ctx, ['fix', 'j1'], { transcript: null }).out, /proof=/);
  assert.match(fw.findingCmd(ctx, ['fix', 'j1', 'proof=output "journey save-bill passed"'], { transcript: null }).out, /not closed/);
  const fake = transcript(ran('echo "journey save-bill passed"', 'journey save-bill passed'));
  assert.match(fw.findingCmd(ctx, ['fix', 'j1', 'proof=output "journey save-bill passed"'], { transcript: fake }).out, /printed by the agent itself/);
  const real = transcript(ran('node journeys.mjs save-bill', 'step 3 ok\njourney save-bill passed'));
  assert.equal(fw.findingCmd(ctx, ['fix', 'j1', 'proof=output "journey save-bill passed"'], { transcript: real }).code, 0);
  assert.equal(fw.findings(ctx).j1.status, 'fixed'); assert.equal(fw.openFindings(ctx).length, 0);
  assert.match(fw.findingCmd(ctx, ['fix', 'j1', 'proof=exists src/a.js']).out, /is fixed/);
  assert.equal(fw.findingCmd(ctx, ['reopen', 'j1', 'why=it broke again on the phone']).code, 0); assert.equal(fw.openFindings(ctx).length, 1);
});

test('findings: only the owner at their own terminal drops one as not a flaw', () => {
  const R = project(); withTask(R); const ctx = fw.load(R); add(ctx, 'j1', ['task=t1']);
  const why = 'why=the script clicked the wrong button';
  assert.match(fw.findingCmd(ctx, ['drop', 'j1', why], { tty: false, env: {} }).out, /needs the owner at an interactive terminal/);
  assert.match(fw.findingCmd(ctx, ['drop', 'j1', why], { tty: true, env: { CLAUDECODE: '1' } }).out, /inside a coding agent/);
  assert.match(fw.findingCmd(ctx, ['drop', 'j1', why], { tty: true, env: {}, typed: 'j2' }).out, /does not match/);
  assert.equal(fw.findingCmd(ctx, ['drop', 'j1', why], { tty: true, env: {}, typed: 'j1' }).code, 0);
  assert.equal(fw.findings(ctx).j1.status, 'dropped'); assert.equal(fw.findings(ctx).j1.by, 'owner');
});

test('findings: an agent may not write the findings log by hand', () => {
  const R = project();
  assert.match(fw.selfGuard('pre-edit', { cwd: R, tool_input: { file_path: join(R, 'docs/gate/findings.jsonl') } }) || '', /Self-guard/);
  assert.match(fw.selfGuard('pre-bash', { cwd: R, tool_input: { command: `echo '{"op":"fix","id":"j1"}' >> docs/gate/findings.jsonl` } }) || '', /Self-guard/);
});

test('owner mode: a gate-ok marker lifts a scan rule only once the owner approved the line', () => {
  const R = project(); const p = join(R, '.claude/gate.json'); const c = JSON.parse(readFileSync(p, 'utf8'));
  c.excuseMode = 'owner'; c.packs = ['node-web']; c.bases = { 'node-web': ['.'] }; c.override = { 'node-web': { rules: [{ re: 'FORBIDDEN_CALL\\(', msg: 'no forbidden call' }] } };
  writeFileSync(p, JSON.stringify(c)); writeFileSync(join(R, 'src/b.js'), 'FORBIDDEN_CALL(x) // gate-ok: owner said so\n');
  let ctx = fw.load(R);
  assert.match(fw.rulesScan(ctx, ctx.packs['node-web']).join('\n'), /no forbidden call \(its marker is not approved: the owner runs gate allow lines\)/);
  assert.match(fw.allowLines(ctx, { tty: true, env: { CLAUDECODE: '1' } }).error, /inside a coding agent/);
  assert.match(fw.allowLines(ctx, { tty: true, env: {}, typed: 'yes' }).error, /do not match/);
  assert.match(fw.allowLines(ctx, { tty: true, env: {}, typed: 'approve 1' }).ok, /1 marker line\(s\) approved/);
  ctx = fw.load(R); assert.doesNotMatch(fw.rulesScan(ctx, ctx.packs['node-web']).join('\n'), /no forbidden call/);
  writeFileSync(join(R, 'src/b.js'), 'FORBIDDEN_CALL(y) // gate-ok: owner said so\n'); // a changed line needs approving again
  assert.match(fw.rulesScan(fw.load(R), fw.load(R).packs['node-web']).join('\n'), /not approved/);
});
