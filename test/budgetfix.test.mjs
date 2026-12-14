// node --test test/budgetfix.test.mjs : 0.15.0 the hard-stop escape for gate budget/done, and gate prove keeping registry edits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.GATE_HOME = mkdtempSync(join(tmpdir(), 'fwhome-'));
const fw = await import('../gate.mjs');
const passes = (cmd) => fw.readOnly(fw.closing(cmd));

test('closing: quoted semicolon passes', () => {
  assert.ok(passes('node gate.mjs budget grant 400000 cause=scope why="spent 300k; the suite ran twice | once cut off"'));
  assert.ok(passes("gate done grant"));
});

test('closing: output pipe passes', () => {
  assert.ok(passes('node gate.mjs budget grant 400000 cause=scope why="x y" 2>&1 | gistline --kind test --label b --budget 300'));
  assert.ok(passes('node gate.mjs done grant 2>&1 | Select-Object -First 3'));
  assert.ok(!passes('gate done grant 2>&1 | gistline run rm -rf src'), 'gistline run runs a command');
});

test('closing: chained command refused', () => {
  assert.ok(!passes('gate budget grant 400000 cause=scope why="x"; rm -rf src'));
  assert.ok(!passes('gate done grant && git push'));
  assert.ok(!passes('gate budget grant 400000 why="x" > src/a.js'));
  assert.ok(!passes('npm test'));
});

test('merge: raise during prove is kept', () => {
  const R = mkdtempSync(join(tmpdir(), 'fwproj-')); fw.init(R);
  const ap = join(R, '.claude', 'gate.json'), a = JSON.parse(readFileSync(ap, 'utf8')); a.packs = ['node-test']; writeFileSync(ap, JSON.stringify(a));
  const ctx = fw.load(R);
  // a raise lands on disk while prove holds the registry it read at the start
  const disk = JSON.parse(readFileSync(ctx.regPath, 'utf8'));
  disk.features = [{ id: 'f', groups: [{ id: 'g', tasks: [{ id: 't', budget: 400000, budget0: 150000 }] }] }];
  writeFileSync(ctx.regPath, JSON.stringify(disk));
  writeFileSync(join(R, 'out.xml'), '<testsuites><testsuite name="s"><testcase name="x" classname="y"/></testsuite></testsuites>');
  fw.prove(ctx, 'node-test', 'out.xml', false, true);
  assert.equal(JSON.parse(readFileSync(ctx.regPath, 'utf8')).features[0].groups[0].tasks[0].budget, 400000);
});
