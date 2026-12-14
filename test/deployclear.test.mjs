// node --test test/deployclear.test.mjs : 0.16.0 gate deploy clear rechecks the recorded command; JSON reads accept a BOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';

const HOME = mkdtempSync(join(tmpdir(), 'fwhome-'));
process.env.GATE_HOME = HOME;
const fw = await import('../gate.mjs');

function project() {
  const R = mkdtempSync(join(tmpdir(), 'fwproj-'));
  const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  mkdirSync(join(R, 'src'), { recursive: true }); writeFileSync(join(R, 'src/a.js'), 'export const a = 1;\n');
  fw.init(R); git('add', '-A'); git('commit', '-qm', 'one');
  return R;
}
const NP = ['npm', 'publish'].join(' ');
const put = (p, body) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body); };
const mark = (R, deploy) => { const ctx = fw.load(R); ctx.state.deploy = deploy; put(ctx.statePath, JSON.stringify(ctx.state)); };
const stateOf = (R) => fw.load(R).state;
const exLog = (R) => (existsSync(join(R, 'docs/gate/excuses.log')) ? readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8') : '');

test('clear: a mention is cleared and logged', () => {
  const R = project(); const cmd = `sed -i 's/upload/${NP}/' docs/HANDOFF.md`;
  mark(R, { at: '2026-12-14T12:04', cmd, whole: true });
  const r = fw.deployClear(fw.load(R), { CLAUDECODE: '1' });
  assert.equal(r.code, 0); assert.match(r.out, /deploy mark 2026-12-14T12:04: sed -i/); assert.match(r.out, /cleared: rechecked now/);
  assert.equal(stateOf(R).deploy, undefined);
  assert.match(exLog(R), /deploy-clear rechecked 2026-12-14T12:04: not a deploy: sed -i.* by=agent/);
  assert.equal(fw.unseenExcuses(fw.load(R)).length, 1, 'an agent clear shows at the next session start');
});

test('clear: a real deploy is refused', () => {
  const R = project();
  mark(R, { at: '2026-12-14T13:00', cmd: `cd pkg && ${NP}`, whole: true });
  const r = fw.deployClear(fw.load(R));
  assert.equal(r.code, 1); assert.match(r.out, /refused: rechecked now, this is a real deploy/);
  assert.equal(stateOf(R).deploy.cmd, `cd pkg && ${NP}`); assert.equal(exLog(R), '');
});

test('clear: a cut record is refused', () => {
  const R = project();
  mark(R, { at: '2026-12-14T12:04', cmd: `echo "${'x'.repeat(100)}` });
  const r = fw.deployClear(fw.load(R));
  assert.equal(r.code, 1); assert.match(r.out, /the record was cut short/);
  assert.ok(stateOf(R).deploy, 'the mark stays');
});

test('clear: no mark changes nothing', () => {
  const R = project(); put(fw.load(R).statePath, '{}'); const before = readFileSync(fw.load(R).statePath, 'utf8');
  const r = fw.deployClear(fw.load(R));
  assert.equal(r.code, 0); assert.match(r.out, /no deploy mark/);
  assert.equal(readFileSync(fw.load(R).statePath, 'utf8'), before); assert.equal(exLog(R), '');
});

test('bom: a byte-order mark is read', () => {
  const R = project(); const p = fw.load(R).statePath;
  const s = fw.load(R).state; s.deploy = { at: '2026-12-14T12:04', cmd: 'x', whole: true };
  put(p, '\uFEFF' + JSON.stringify(s));
  assert.equal(fw.load(R).state.deploy.at, '2026-12-14T12:04');
  const cli = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'gate.mjs'), 'status'], { cwd: R, encoding: 'utf8', env: { ...process.env, GATE_HOME: HOME } });
  assert.equal(cli.status, 0, cli.stderr);
});
