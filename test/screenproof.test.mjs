// node --test test/screenproof.test.mjs : what people use is proven on a screen, and money figures name their source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gate, newProject } from './project.mjs';

const settings = { screenCode: ['src/**'] };
const criterion = (file) => ({ id: 'c1', kind: 'happy', text: 'Given a bill When it is paid Then it closes', test: `node-test:${file}::pays` });
const money = (fields = {}) => {
  const audit = { ...criterion('test/pay.test.mjs'), id: 'c2', kind: 'audit' };
  return { data: ['money'], criteria: [criterion('test/pay.test.mjs'), audit], ...fields };
};
const startOf = (pay, projectSettings = settings) => {
  const start = gate(newProject({ functions: { pay }, settings: projectSettings }), 'start', 't1');
  assert.equal(start.code, 0, start.out);
  return start.out;
};

test('screenproof: server tests alone are reported for a function people use on a screen', () => {
  assert.match(startOf({}), /\[spec\.screen, warn\] pay: no criterion is proven on a screen/);
});
test('screenproof: a browser test or a stated reason clears it', () => {
  assert.doesNotMatch(startOf({ criteria: [criterion('tests/e2e/pay.test.mjs')] }), /spec\.screen/);
  assert.doesNotMatch(startOf({ noscreen: 'runs every night on its own' }), /spec\.screen/);
  const ownFolder = { ...settings, screenTests: ['walks/**'] };
  assert.doesNotMatch(startOf({ criteria: [criterion('walks/pay.test.mjs')] }, ownFolder), /spec\.screen/);
});
test('screenproof: a project without screens is not asked', () => {
  assert.doesNotMatch(startOf({}, {}), /spec\.screen/);
});
test('screenproof: a function that already shipped is left alone', () => {
  assert.doesNotMatch(startOf({ ...money(), status: 'shipped', code: ['package.json'] }), /spec\.(screen|expected)/);
});
test('screenproof: a money function with no worked example is reported', () => {
  assert.match(startOf(money()), /\[spec\.expected, warn\] pay: .*worked example/);
});
test('screenproof: naming the worked example clears it', () => {
  const root = newProject({ functions: { pay: money() }, settings });
  assert.equal(gate(root, 'spec', 'pay', 'expected=docs/rent-example.md').code, 0);
  assert.doesNotMatch(gate(root, 'start', 't1').out, /spec\.expected/);
});
test('screenproof: the start is refused once the project blocks', () => {
  const root = newProject({ settings: { ...settings, rules: { 'spec.screen': 'block' } } });
  const refused = gate(root, 'start', 't1');
  assert.equal(refused.code, 1);
  assert.match(refused.out, /pay: no criterion is proven on a screen/);
});
