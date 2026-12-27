// node --test test/closing.test.mjs : closing a task records what its design check made simpler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gate, newProject, readTask } from './project.mjs';

const NOTE = 'one helper replaces three copies';
function readyToClose(rules = {}, task = {}) {
  const root = newProject({ task: { functions: [], ...task }, settings: { rules, screenCode: ['src/**'] } });
  const start = gate(root, 'start', 't1');
  assert.equal(start.code, 0, start.out);
  mkdirSync(join(root, 'docs/gate/summaries'), { recursive: true });
  writeFileSync(join(root, 'docs/gate/summaries/t1.md'), '1. What: bills. Why: rent. Where: pay. How: one call.\n');
  return root;
}

test('closing: the design note is kept with the task', () => {
  const root = readyToClose();
  const done = gate(root, 'done', `simpler=${NOTE}`);
  assert.equal(done.code, 0, done.out);
  assert.doesNotMatch(done.out, /close\.design/);
  assert.equal(readTask(root).simpler, NOTE);
  assert.equal(readTask(root).status, 'done');
});
test('closing: closing without a design note is refused once the project blocks', () => {
  const root = readyToClose({ 'close.design': 'block' });
  const refused = gate(root, 'done');
  assert.equal(refused.code, 1);
  assert.match(refused.out, /gate done simpler=/);
  assert.equal(readTask(root).status, 'active');
  assert.equal(gate(root, 'done', 'simpler=ok').code, 1, 'one word is not a design check');
  assert.equal(gate(root, 'done', `simpler=${NOTE}`).code, 0);
});
test('closing: a task closes with a warning by default', () => {
  const done = gate(readyToClose(), 'done');
  assert.equal(done.code, 0, done.out);
  assert.match(done.out, /\[close\.design, warn\]/);
});
