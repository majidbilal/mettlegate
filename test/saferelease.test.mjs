// node --test test/saferelease.test.mjs : a deploy has a way back that was tried, is checked after, and is judged by its slow end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gate, newProject } from './project.mjs';
import { load, preBash } from '../gate.mjs';

const DAY = 86400000;
const PASSES = 'node -e "process.exit(0)"', BREAKS = 'node -e "process.exit(3)"';
const git = (root, ...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@test.invalid', ...args], { cwd: root, encoding: 'utf8' });
function deployable(settings = {}) {
  const root = newProject({ settings: { deployMatch: 'ship-it', audit: { deploys: false }, ...settings } });
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'base');
  return root;
}
function deploy(root, rules = {}, change = () => {}) {
  const ctx = load(root);
  ctx.adapter.rules = { ...ctx.adapter.rules, ...rules };
  change(ctx.state);
  const refused = preBash(ctx, { tool_input: { command: 'ship-it now' }, cwd: root });
  return { refused, notes: (ctx.notes || []).join('\n') };
}

test('saferelease: a deploy with no way back is reported', () => {
  assert.match(deploy(deployable()).notes, /\[deploy\.rollback, warn\].*no way back/);
});
test('saferelease: a rehearsal that passed clears it', () => {
  const root = deployable({ rollback: { cmd: 'ship-it --previous', test: PASSES } });
  assert.match(deploy(root).notes, /\[deploy\.rollback, warn\].*never been tried/);
  const tried = gate(root, 'rollback');
  assert.equal(tried.code, 0, tried.out);
  assert.doesNotMatch(deploy(root).notes, /deploy\.rollback/);
});
test('saferelease: a broken or old rehearsal is reported', () => {
  const broken = deployable({ rollback: { cmd: 'ship-it --previous', test: BREAKS } });
  assert.equal(gate(broken, 'rollback').code, 1);
  assert.match(deploy(broken).notes, /\[deploy\.rollback, warn\].*did not work/);
  const old = deployable({ rollback: { cmd: 'ship-it --previous', test: PASSES } });
  assert.equal(gate(old, 'rollback').code, 0);
  const age = (days) => (state) => { state.rollback.at = new Date(Date.now() - days * DAY).toISOString(); };
  assert.match(deploy(old, {}, age(91)).notes, /\[deploy\.rollback, warn\].*91 days ago/);
  assert.doesNotMatch(deploy(old, {}, age(89)).notes, /deploy\.rollback/);
  const untestable = gate(deployable({ rollback: { cmd: 'ship-it --previous' } }), 'rollback');
  assert.equal(untestable.code, 1);
  assert.match(untestable.out, /rollback\.test/);
});
test('saferelease: the deploy is refused once the project blocks', () => {
  const { refused } = deploy(deployable(), { 'deploy.rollback': 'block' });
  assert.match(refused || '', /deploy.*refused[\s\S]*no way back/);
});

const site = { cmd: PASSES, msg: 'site up' };
test('saferelease: fewer than two production checks are reported', () => {
  assert.match(deploy(deployable()).notes, /\[deploy\.checks, warn\].*one key page/);
  assert.match(deploy(deployable({ watch: [site] })).notes, /\[deploy\.checks, warn\].*one key page/);
});
test('saferelease: two production checks clear it', () => {
  const both = deployable({ watch: [site, { cmd: PASSES, msg: 'the rent page opens' }] });
  assert.match(deploy(deployable({ watch: [site] })).notes, /deploy\.checks/);
  assert.doesNotMatch(deploy(both).notes, /deploy\.checks/);
});

// a project whose speed command prints the given lines
function timed(lines, speed = {}) {
  const root = deployable({ speed: { cmd: 'node timings.cjs', limitMs: 150, ...speed } });
  writeFileSync(join(root, 'timings.cjs'), `process.stdout.write(${JSON.stringify(lines.join('\n'))})`);
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'timings');
  return root;
}
const requests = (name, fast, slow) => [...Array(100 - slow).fill(`${name} ${fast}`), ...Array(slow).fill(`${name} 900`)];

test('saferelease: a fast average does not hide a slow tail', () => {
  const slow = gate(timed([...requests('home', 40, 6), ...requests('bills', 40, 5)]), 'speed');
  assert.equal(slow.code, 1);
  assert.match(slow.out, /home: .*900 ms.*limit 150 ms/);
  assert.match(slow.out, /bills: .*40 ms/);
  assert.doesNotMatch(slow.out, /bills: .*over/);
});
test('saferelease: requests inside the limit pass and clear the deploy', () => {
  const root = timed(requests('GET /api/bills list', 40.5, 0));
  assert.match(deploy(root).notes, /\[deploy\.speed, warn\].*never been measured/);
  const measured = gate(root, 'speed');
  assert.equal(measured.code, 0, measured.out);
  assert.match(measured.out, /GET \/api\/bills list: .*40\.5 ms/);
  assert.doesNotMatch(deploy(root).notes, /deploy\.speed/);
});
test('saferelease: too few timings are not a pass', () => {
  const few = gate(timed(Array(19).fill('home 40')), 'speed');
  assert.equal(few.code, 1);
  assert.match(few.out, /home: 19 timing\(s\), at least 20/);
  const empty = gate(timed(['all good']), 'speed');
  assert.equal(empty.code, 1);
  assert.match(empty.out, /no timings/);
  const broken = gate(timed([], { cmd: BREAKS }), 'speed');
  assert.equal(broken.code, 1);
  assert.match(broken.out, /did not finish/);
  assert.equal(gate(timed(requests('home', 40, 0), { limitMs: 'soon' }), 'speed').code, 1);
  assert.match(gate(deployable(), 'speed').out, /speed\.cmd/);
});
test('saferelease: a measurement older than the last deploy is reported', () => {
  const root = timed(requests('home', 40, 0));
  assert.equal(gate(root, 'speed').code, 0);
  const deployedAfter = (state) => { state.deploy = { at: new Date(Date.now() + DAY).toISOString(), cmd: 'ship-it', whole: true }; };
  assert.match(deploy(root, {}, deployedAfter).notes, /\[deploy\.speed, warn\].*before the last deploy/);
  const over = timed(requests('home', 40, 6));
  assert.equal(gate(over, 'speed').code, 1);
  assert.match(deploy(over).notes, /\[deploy\.speed, warn\].*home/);
  assert.match(readFileSync(join(over, 'docs/gate/watch.log'), 'utf8'), /speed .*home/);
});
test('saferelease: what other commands save during a rehearsal is kept', () => {
  const root = deployable({ rollback: { cmd: 'ship-it --previous', test: 'node meanwhile.cjs' } });
  const { statePath } = load(root);
  writeFileSync(join(root, 'meanwhile.cjs'), `const fs = require('node:fs');
    fs.mkdirSync(${JSON.stringify(dirname(statePath))}, { recursive: true });
    fs.writeFileSync(${JSON.stringify(statePath)}, '{"savedMeanwhile": true}');`);
  const tried = gate(root, 'rollback');
  assert.equal(tried.code, 0, tried.out);
  const { state } = load(root);
  assert.equal(state.savedMeanwhile, true);
  assert.equal(state.rollback.ok, true);
});
