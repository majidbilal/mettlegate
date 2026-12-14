// node --test test/consent.test.mjs : 0.15.0 excuse consent (who may lift a gate, and on what evidence).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const HOME = mkdtempSync(join(tmpdir(), 'fwhome-'));
process.env.GATE_HOME = HOME;
const fw = await import('../gate.mjs');

function gitProject() {
  const R = mkdtempSync(join(tmpdir(), 'fwproj-'));
  const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  mkdirSync(join(R, 'src'), { recursive: true }); writeFileSync(join(R, 'src/a.js'), 'export const a = 1;\n');
  fw.init(R); git('add', '-A'); git('commit', '-qm', 'one');
  const cli = (...a) => spawnSync(process.execPath, [join(import.meta.dirname, '..', 'gate.mjs'), ...a], { cwd: R, encoding: 'utf8', env: { ...process.env, GATE_HOME: HOME } });
  return { R, git, cli };
}
const review = (cli) => cli('review', 'tool=code-review', 'findings=0', 'fixed=0', 'decay=nothing piles up; reviews.log grows one line a push');

test('ledger: a review-log-only commit keeps the review', () => {
  const { R, git, cli } = gitProject();
  assert.equal(review(cli).status, 0);
  assert.equal(fw.reviewProblem(fw.load(R)), null);
  git('add', 'docs/gate/reviews.log'); git('commit', '-qm', 'Record review');
  assert.equal(fw.reviewProblem(fw.load(R)), null, 'only the review record changed since the reviewed commit');
});

test('ledger: a code change after review is refused', () => {
  const { R, git, cli } = gitProject();
  assert.equal(review(cli).status, 0);
  git('add', 'docs/gate/reviews.log'); git('commit', '-qm', 'Record review');
  appendFileSync(join(R, 'src/a.js'), 'export const b = 2;\n'); git('commit', '-qam', 'more code');
  assert.match(fw.reviewProblem(fw.load(R)), /no recorded review/);
  writeFileSync(join(R, 'docs/gate/reviews.log'), 'x\n'); appendFileSync(join(R, 'src/a.js'), '//\n'); git('commit', '-qam', 'log and code');
  assert.match(fw.reviewProblem(fw.load(R)), /no recorded review/, 'a commit touching the log and code still needs review');
});

// a session log as the hook passes it: one assistant line per tool call
function transcript(calls) {
  const p = join(mkdtempSync(join(tmpdir(), 'fwlog-')), 's.jsonl');
  writeFileSync(p, calls.map(([name, input]) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } })).join('\n') + '\n');
  return p;
}
const push = (ctx, why, transcript_path) => fw.preBash(ctx, { transcript_path, tool_input: { command: `GATE_OK="${why}" git push` } });
const READ = [['Bash', { command: 'node gate.mjs rules push.review' }]];
const CAUSE = 'push.review: the only commit since the review adds the review log itself';
// 0.16.0: a lifted excuse also needs the rule to have refused in this session, and proof the gate checks itself
const PROVED = `${CAUSE} proof: exists src/a.js`;
function refusedLog(R) {
  const p = transcript(READ), refusal = fw.preBash(fw.load(R), { tool_input: { command: 'git push' } });
  appendFileSync(p, JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'r1', name: 'Bash', input: { command: 'git push' } }] } }) + '\n'
    + JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'r1', is_error: true, content: refusal }] } }) + '\n');
  return p;
}

test('evidence: excuse without reading the rule is pushed back', () => {
  const { R } = gitProject();
  const r = push(fw.load(R), CAUSE, transcript([['Bash', { command: 'ls' }]]));
  assert.match(r, /pushed back/); assert.match(r, /gate rules push\.review/);
  const bare = push(fw.load(R), 'trust me', transcript(READ));
  assert.match(bare, /name the rule it lifts/); assert.match(bare, /full sentence/, 'every missing piece is listed');
});

test('evidence: excuse with evidence lifts the rule once', () => {
  const { R } = gitProject();
  assert.equal(push(fw.load(R), PROVED, refusedLog(R)), null);
  assert.match(readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8'), /refused=push\.review .*by=agent/);
  assert.match(fw.preBash(fw.load(R), { transcript_path: transcript(READ), tool_input: { command: 'git push' } }), /no recorded review/, 'the next push is gated again');
});

test('evidence: no-excuse rules never lift', () => {
  const { R } = gitProject();
  for (const id of ['budget', 'commit.secrets', 'deploy.audit']) {
    assert.match(push(fw.load(R), `${id}: a long and careful reason given here`, transcript([['Bash', { command: `gate rules ${id}` }]])), /cannot be lifted by GATE_OK/);
    assert.match(fw.preBash(fw.load(R), { tool_input: { command: `GATE_OK="${id}: a long and careful reason" git push` } }), /cannot be lifted by GATE_OK/, 'owner terminal too');
  }
});

test('mode: owner mode refuses agent excuses', () => {
  const { R } = gitProject();
  const ctx = fw.load(R); ctx.adapter.excuseMode = 'owner';
  const r = push(ctx, CAUSE, transcript(READ));
  assert.match(r, /only the owner/); assert.match(r, /Explain the block to the owner/); assert.match(r, /gate allow push\.review/);
  const home = mkdtempSync(join(tmpdir(), 'fwhome-'));
  const s = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'gate.mjs'), 'setup', '--yes', '--excuses=owner'], { cwd: R, encoding: 'utf8', env: { ...process.env, GATE_HOME: home } });
  assert.equal(s.status, 0, s.stdout); assert.equal(JSON.parse(readFileSync(join(home, 'gate', 'config.json'), 'utf8')).excuseMode, 'owner');
});

test('mode: default is agent with evidence', () => {
  const { R } = gitProject();
  const ctx = fw.load(R); assert.equal(ctx.adapter.excuseMode, undefined); assert.equal(fw.excuseMode(ctx), 'agent');
  assert.equal(push(ctx, PROVED, refusedLog(R)), null);
});

test('notice: unseen excuses print at session start', () => {
  const { R, cli } = gitProject();
  assert.doesNotMatch(fw.sessionText(fw.load(R)), /agent lifted/);
  assert.equal(push(fw.load(R), PROVED, refusedLog(R)), null);
  assert.match(fw.sessionText(fw.load(R)), /Gates an agent lifted since you last looked \(1/);
  assert.match(fw.sessionText(fw.load(R)), /push\.review/, 'still shown next session');
  assert.equal(cli('excuses', '--seen').status, 0);
  assert.doesNotMatch(fw.sessionText(fw.load(R)), /agent lifted/);
});

const OWNER = { tty: true, env: {}, typed: 'push.review' };
const plainPush = (R) => fw.preBash(fw.load(R), { transcript_path: transcript([]), tool_input: { command: 'git push' } });

test('grant: no terminal, no grant', () => {
  const { R } = gitProject(); const before = existsSync(fw.GRANTS()) ? readFileSync(fw.GRANTS(), 'utf8') : null;
  assert.match(fw.allow(fw.load(R), 'push.review', { ...OWNER, tty: false }).error, /interactive terminal/);
  assert.match(fw.allow(fw.load(R), 'push.review', { ...OWNER, env: { CLAUDECODE: '1' } }).error, /inside a coding agent/);
  assert.match(fw.allow(fw.load(R), 'push.review', { ...OWNER, typed: 'yes' }).error, /does not match/);
  assert.match(fw.allow(fw.load(R), 'commit.secrets', { ...OWNER, typed: 'commit.secrets' }).error, /not lifted by a grant/);
  assert.equal(existsSync(fw.GRANTS()) ? readFileSync(fw.GRANTS(), 'utf8') : null, before, 'nothing was written');
});

test('grant: typed grant is used once', () => {
  const { R } = gitProject();
  assert.match(fw.allow(fw.load(R), 'push.review', OWNER).ok, /lifted once/);
  assert.equal(plainPush(R), null, 'the grant lifts the next push');
  assert.match(readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8'), /grant owner grant \(gate allow push\.review\).*refused=push\.review/);
  assert.match(plainPush(R), /no recorded review/, 'used up');
  assert.equal(fw.unseenExcuses(fw.load(R)).length, 0, 'an owner grant is not an agent excuse');
});

test('grant: stale or other-HEAD grant is ignored', () => {
  const { R, git } = gitProject();
  fw.allow(fw.load(R), 'push.review', { ...OWNER, now: Date.now() - fw.GRANT_MS - 60000 });
  assert.match(plainPush(R), /no recorded review/, 'older than 30 minutes');
  fw.allow(fw.load(R), 'push.review', OWNER);
  appendFileSync(join(R, 'src/a.js'), '//\n'); git('commit', '-qam', 'later');
  assert.match(plainPush(R), /no recorded review/, 'granted for another HEAD');
});

test('selfguard: agent cannot edit gate files', () => {
  const { R } = gitProject();
  const edit = (file_path, extra = {}) => fw.selfGuard('pre-edit', { tool_input: { file_path, ...extra } });
  assert.match(edit(join(R, '.claude/gate/state.json')), /Self-guard/);
  assert.match(edit(fw.GRANTS()), /Self-guard/);
  assert.equal(edit(join(R, 'src/a.js')), null);
  const home = mkdtempSync(join(tmpdir(), 'fwagent-')), s = join(home, '.claude', 'settings.json'); mkdirSync(join(home, '.claude'));
  const line = 'node \\"C:/x/gate.mjs\\" hook pre-bash';
  writeFileSync(s, `{"hooks":{"PreToolUse":[{"hooks":[{"command":"${line}"}]}]},"theme":"dark"}`);
  assert.match(edit(s, { old_string: `"command":"${line}"`, new_string: '"command":"echo"' }), /switch gate off/);
  assert.equal(edit(s, { old_string: '"theme":"dark"', new_string: '"theme":"light"' }), null, 'the rest of the file stays editable');
  assert.match(edit(s, { content: '{}' }), /switch gate off/);
  const bash = (command) => fw.selfGuard('pre-bash', { tool_input: { command } });
  assert.match(bash('node gate.mjs uninstall'), /uninstall/); assert.match(bash(`rm ${fw.GRANTS()}`), /delete or move/);
  assert.match(bash(`echo {} > ${s}`), /switch gate off/); assert.equal(bash('ls src'), null);
  assert.equal(fw.hookCore('pre-edit', { cwd: R, tool_input: { file_path: join(R, '.claude/gate/state.json') } }).code, 2, 'the hook refuses it');
});

test('selfguard: missing hooks block push', () => {
  const { R } = gitProject();
  const s = join(mkdtempSync(join(tmpdir(), 'fwagent-')), 'settings.json');
  try {
    fw.install(s);
    assert.doesNotMatch(plainPush(R), /hooks are missing/);
    writeFileSync(s, '{}');
    assert.match(plainPush(R), /gate's hooks are missing for Claude Code/);
  } finally { rmSync(fw.HOOKED(), { force: true }); }
});

test('selfguard: repo config cannot undo owner mode', () => {
  const { R } = gitProject(); const u = join(HOME, 'gate', 'config.json'), had = existsSync(u) ? readFileSync(u, 'utf8') : null;
  mkdirSync(join(HOME, 'gate'), { recursive: true }); writeFileSync(u, JSON.stringify({ excuseMode: 'owner' }));
  try { const ctx = fw.load(R); ctx.adapter.excuseMode = 'agent'; assert.equal(fw.excuseMode(ctx), 'owner'); }
  finally { if (had === null) rmSync(u, { force: true }); else writeFileSync(u, had); }
});
