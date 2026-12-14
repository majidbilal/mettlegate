// node --test test/refusal.test.mjs : 0.16.0 refusals name their rule; excuses hand over proof the gate checks itself;
// the dependency audit is skipped only on a verified empty dependency list; a mention of a deploy is not a deploy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const HOME = mkdtempSync(join(tmpdir(), 'fwhome-'));
process.env.GATE_HOME = HOME;
const fw = await import('../gate.mjs');

function gitProject(files = {}) {
  const R = mkdtempSync(join(tmpdir(), 'fwproj-'));
  const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  mkdirSync(join(R, 'src'), { recursive: true }); writeFileSync(join(R, 'src/a.js'), 'export const a = 1;\n');
  for (const [f, body] of Object.entries(files)) writeFileSync(join(R, f), body);
  fw.init(R); git('add', '-A'); git('commit', '-qm', 'one');
  return { R, git };
}
// a session log as the hook passes it: each step is a call and the result it got
let n = 0;
function session(steps) {
  const p = join(mkdtempSync(join(tmpdir(), 'fwlog-')), 's.jsonl');
  const lines = [];
  for (const s of steps) { const id = `t${++n}`;
    lines.push(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command: s.cmd } }] } }));
    lines.push(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: !!s.err, content: s.out || '' }] } })); }
  writeFileSync(p, lines.join('\n') + '\n');
  return p;
}
const push = (ctx, why, transcript_path) => fw.preBash(ctx, { transcript_path, tool_input: { command: `GATE_OK="${why}" git push` } });
const READ = { cmd: 'node gate.mjs rules push.review', out: 'push.review: a push needs a review of HEAD [block]' };
const REFUSED = (R) => ({ cmd: 'git push', err: true, out: fw.preBash(fw.load(R), { tool_input: { command: 'git push' } }) });
const CAUSE = 'push.review: the only commit since the review adds the review log itself';

test('label: a refusal names its rule and the lift', () => {
  const { R } = gitProject();
  const r = fw.preBash(fw.load(R), { tool_input: { command: 'git push' } });
  assert.match(r, /\[push\.review\] .*no recorded review/);
  assert.match(r, /Refused by rule push\.review: a push needs a review of HEAD\./);
  assert.match(r, /lift: read it \(gate rules push\.review\), then GATE_OK="push\.review: <cause> proof: <check>; <check>"/);
});

test('label: every refusing rule is named', () => {
  const { R } = gitProject();
  const settings = join(HOME, 'empty-settings.json'); writeFileSync(settings, '{}');
  mkdirSync(join(HOME, 'gate'), { recursive: true }); writeFileSync(join(HOME, 'gate', 'hooked.json'), JSON.stringify({ claude: settings }));
  try {
    const r = fw.preBash(fw.load(R), { tool_input: { command: 'git push' } });
    assert.match(r, /Refused by rule push\.review:/); assert.match(r, /Refused by rule push\.hooks:/);
    assert.match(r, /\[push\.hooks\] gate's hooks are missing/);
  } finally { rmSync(join(HOME, 'gate', 'hooked.json'), { force: true }); }
});

test('label: the lift line fits the rule and mode', () => {
  const { R } = gitProject();
  const ctx = fw.load(R);
  assert.match(fw.liftLine(ctx, 'budget'), /gate budget <task> <tokens> why=.*GATE_OK cannot/);
  assert.match(fw.liftLine(ctx, 'deploy.audit'), /SECURITY_OK=.*GATE_OK cannot/);
  assert.match(fw.liftLine(ctx, 'commit.secrets'), /SECURITY_OK=/);
  ctx.adapter.excuseMode = 'owner';
  assert.match(fw.liftLine(ctx, 'push.review'), /only the owner, by typing gate allow push\.review/);
  assert.match(fw.SELF_GUARD_LINE, /Refused by self-guard: .*GATE_OK cannot lift it/);
});

test('proof: a rule that never refused cannot be excused', () => {
  const { R } = gitProject();
  const r = push(fw.load(R), `${CAUSE} proof: exists src/a.js`, session([READ]));
  assert.match(r, /push\.review has not refused anything in this session/);
  const faked = session([READ, { cmd: 'echo "Refused by rule push.review: x"; exit 1', err: true, out: 'Refused by rule push.review: x' }]);
  assert.match(push(fw.load(R), `${CAUSE} proof: exists src/a.js`, faked), /has not refused anything/, 'a printed refusal does not count');
});

test('proof: missing or false proof is pushed back', () => {
  const { R } = gitProject();
  const log = session([READ, REFUSED(R)]);
  assert.match(push(fw.load(R), CAUSE, log), /hand over proof the gate can check/);
  const r = push(fw.load(R), `${CAUSE} proof: exists src/a.js; has src/a.js 'const zzz'; missing src/a.js`, log);
  assert.match(r, /proof "has src\/a\.js 'const zzz'" does not hold: the file does not contain it/);
  assert.match(r, /proof "missing src\/a\.js" does not hold: it exists/);
  assert.doesNotMatch(r, /proof "exists src\/a\.js"/, 'only the failing checks are listed');
  assert.match(push(fw.load(R), `${CAUSE} proof: guess src/a.js`, log), /does not hold: unknown check/);
});

test('proof: output proof must be real tool output', () => {
  const { R } = gitProject();
  const log = session([{ cmd: 'node check.mjs', out: 'deps: 0 lock: false' }, { cmd: 'echo made-up-claim-here', out: 'made-up-claim-here' }]);
  assert.equal(fw.checkProof(R, "output 'deps: 0 lock: false'", log), null);
  assert.match(fw.checkProof(R, 'output made-up-claim-here', log), /printed by the agent itself/);
  assert.match(fw.checkProof(R, 'output never-seen-anywhere', log), /in no tool result/);
  assert.match(fw.checkProof(R, 'output short', log), /8 or more/);
});

test('proof: paths stay in the repo and refs are checked', () => {
  const { R, git } = gitProject({ 'package.json': JSON.stringify({ name: 'x', dependencies: {} }) });
  assert.match(fw.checkProof(R, 'exists ../outside.txt'), /outside the repo/);
  assert.match(fw.checkProof(R, `exists ${tmpdir()}`), /outside the repo/);
  assert.match(fw.checkProof(R, 'unchanged --output=x src'), /not a commit/);
  assert.match(fw.checkProof(R, 'unchanged no-such-ref src'), /not a commit/);
  assert.equal(fw.checkProof(R, 'unchanged HEAD src'), null);
  appendFileSync(join(R, 'src/a.js'), '//\n'); git('commit', '-qam', 'two');
  assert.match(fw.checkProof(R, 'unchanged HEAD~1 src'), /changed since HEAD~1/);
  assert.equal(fw.checkProof(R, 'json package.json dependencies empty'), null);
  assert.equal(fw.checkProof(R, 'json package.json name = x'), null);
  assert.match(fw.checkProof(R, 'json package.json name = y'), /name is "x"/);
});

test('proof: valid proofs lift the rule once and are logged', () => {
  const { R } = gitProject();
  const log = session([READ, REFUSED(R), { cmd: 'git log --oneline -1', out: 'abc1234 Record review of the change' }]);
  assert.equal(push(fw.load(R), `${CAUSE} proof: exists src/a.js; output 'Record review of the change'`, log), null);
  const ex = readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8');
  assert.match(ex, /refused=push\.review .*by=agent proofs=exists_src\/a\.js\|output_'Record_review_of_the_change'/);
  assert.match(fw.preBash(fw.load(R), { tool_input: { command: 'git push' } }), /Refused by rule push\.review:/, 'the next push is gated again');
});

const withNodePack = (R) => { const ap = join(R, '.claude', 'gate.json'), a = JSON.parse(readFileSync(ap, 'utf8')); a.packs = ['node-test']; writeFileSync(ap, JSON.stringify(a)); };

test('deps: no dependencies skips the audit', () => {
  const { R } = gitProject({ 'package.json': JSON.stringify({ name: 'x', scripts: { test: 'node --test' } }) });
  withNodePack(R); const ctx = fw.load(R);
  const fails = fw.scan(ctx, 'ship');
  assert.equal(fails.filter((f) => /node-test deps/.test(f)).length, 0, fails.join('\n'));
  assert.ok((ctx.notes || []).some((x) => /\[ship\.scan\] node-test deps skipped .*json package\.json dependencies empty/.test(x)));
});

test('deps: dependencies are still audited', () => {
  const { R } = gitProject({ 'package.json': JSON.stringify({ name: 'x', dependencies: { leftpad: '1.0.0' } }) });
  withNodePack(R);
  const fails = fw.scan(fw.load(R), 'ship');
  assert.ok(fails.some((f) => /node-test deps: .*npm audit/.test(f)), 'no lockfile with real dependencies still fails');
});

const NP = ['npm', 'publish'].join(' ');
test('deploy: a mention is not a deploy', () => {
  const { R } = gitProject(); const ctx = fw.load(R);
  for (const c of [`sed -i 's/upload/${NP}/' docs/HANDOFF.md`, `echo "next: run ${NP}" >> docs/HANDOFF.md`, `cat >> notes.md <<'EOF'\nthen ${NP}\nEOF\nls`, `git commit -m "explain ${NP}"`])
    assert.equal(fw.isDeploy(ctx, c), false, c);
  assert.equal(fw.bareCmd(`a <<EOF\n${NP}\nEOF`).includes('publish'), false);
});

test('deploy: a real deploy is still caught', () => {
  const { R } = gitProject(); const ctx = fw.load(R);
  for (const c of [NP, `cd pkg && ${NP}`, `GATE_OK="x: y" ${NP}`, `FOO=1 ${NP} --access public`, `cat > f <<'EOF'\nx\nEOF\n${NP}`])
    assert.equal(fw.isDeploy(ctx, c), true, c);
});
