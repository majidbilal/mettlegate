// node --test test/planning.test.mjs : a task starts with its questions answered and small enough to finish.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gate, newProject, readTask } from './project.mjs';
import { commitNotes, write } from './helpers/project.mjs';

const functionsNamed = (...ids) => Object.fromEntries(ids.map((id) => [id, {}]));

test('planning: a task with its questions answered starts clean', () => {
  const root = newProject();
  assert.equal(gate(root, 'question', 't1', 'ask=Who can pay?', 'rec=Only the tenant').code, 0);
  assert.equal(gate(root, 'answer', 't1', '1', 'yes').code, 0);
  const start = gate(root, 'start', 't1');
  assert.equal(start.code, 0, start.out);
  assert.doesNotMatch(start.out, /start\.questions|start\.size/);
  assert.deepEqual(readTask(root).questions, [{ ask: 'Who can pay?', rec: 'Only the tenant', answer: 'Only the tenant' }]);
});
test('planning: an open question refuses the start once the project blocks', () => {
  const root = newProject({ settings: { rules: { 'start.questions': 'block' } } });
  gate(root, 'question', 't1', 'ask=Who can pay?', 'rec=Only the tenant');
  const refused = gate(root, 'start', 't1');
  assert.equal(refused.code, 1);
  assert.match(refused.out, /1\. Who can pay\? \(recommended: Only the tenant\)/);
  gate(root, 'answer', 't1', '1', 'Tenant or owner');
  assert.equal(gate(root, 'start', 't1').code, 0);
});
test('planning: a question needs a recommended answer', () => {
  const root = newProject();
  const refused = gate(root, 'question', 't1', 'ask=Who can pay?');
  assert.equal(refused.code, 1);
  assert.match(refused.out, /rec=/);
  assert.equal(readTask(root).questions, undefined);
});
test('planning: a task with four functions is reported', () => {
  const start = gate(newProject({ functions: functionsNamed('pay', 'refund', 'print', 'send') }), 'start', 't1');
  assert.equal(start.code, 0, start.out);
  assert.match(start.out, /\[start\.size, warn\] task t1 has 4 functions/);
});
test('planning: a task with three functions is not', () => {
  const start = gate(newProject({ functions: functionsNamed('pay', 'refund', 'print') }), 'start', 't1');
  assert.equal(start.code, 0, start.out);
  assert.doesNotMatch(start.out, /start\.size/);
});
test('planning: a task with no questions is reported until someone says why there are none', () => {
  const root = newProject();
  assert.match(gate(root, 'start', 't1').out, /\[start\.questions, warn\] task t1 has no questions/);
  assert.equal(gate(root, 'question', 't1', 'none=no').code, 1, 'a reason is a sentence, not a word');
  assert.equal(gate(root, 'question', 't1', 'none=the plan already answers them').code, 0);
  assert.doesNotMatch(gate(root, 'start', 't1').out, /start\.questions/);
});
test('planning: answering a question that does not exist is refused', () => {
  const answer = gate(newProject(), 'answer', 't1', '2', 'yes');
  assert.equal(answer.code, 1);
  assert.match(answer.out, /no question 2/);
});
test('planning: an answer without a question number says how to give one', () => {
  const answer = gate(newProject(), 'answer', 't1', 'yes');
  assert.equal(answer.code, 1);
  assert.match(answer.out, /gate answer <task> <n>/);
});
test('planning: a commit names a file changed outside the study', () => {
  const root = newProject({ settings: { study: true } });
  gate(root, 'study', 't1', 'files=src/**', 'notes=the bill page calls it; it only reads the booking');
  assert.equal(gate(root, 'start', 't1').code, 0);
  write(root, { 'src/pay.mjs': 'export const paid = 1;\n', 'test/pay.test.mjs': 'export const checked = 1;\n', 'README.md': 'x\n' });
  assert.doesNotMatch(String(commitNotes(root, 'commit.study').refusal), /commit\.study/);
  write(root, { 'lib/other.mjs': 'export const rent = 1;\n' });
  assert.match(commitNotes(root, 'commit.study').refusal, /\[commit\.study\] .*lib\/other\.mjs.*gate study t1 add=/);
});
test('planning: a command without a name prints how to use it', () => {
  const root = newProject();
  for (const [command, usage] of [['plan', /^gate plan <group> budget=/], ['criterion', /^gate criterion <fn> kind=/]]) {
    const { code, out } = gate(root, command);
    assert.equal(code, 1);
    assert.match(out, usage);
    assert.match(gate(root, command, 'nowhere').out, /unknown (group|function) nowhere/);
  }
});
test('planning: starting a task names functions without a tested behaviour', () => {
  const root = newProject({ functions: { pay: {}, refund: { criteria: [], status: 'mapped' } } });
  assert.match(gate(root, 'start', 't1').out, /\[start\.criteria, warn\] refund has no criteria[^\n]*gate criterion refund/);
  assert.doesNotMatch(gate(newProject(), 'start', 't1').out, /start\.criteria/);
});
