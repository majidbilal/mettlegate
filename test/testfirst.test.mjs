// node --test test/testfirst.test.mjs : a test is seen failing before the code it checks is called built.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PARSERS } from '../gate.mjs';
import { gate, newProject } from './project.mjs';

const RUN = 'run.xml';
const REAL_TEST = "test('pays', () => {\n  assert.equal(pay(5), 5);\n});\n";
const STUB = "test('pays', () => {\n  // happy: Given a bill When it is paid Then it closes\n  assert.fail('not written yet');\n});\n";
const caseOf = (body, name = 'pays') => `<testcase name="${name}" file="test/pay.test.mjs">${body}</testcase>`;
const FAILED = caseOf('<failure message="5 is not 4"/>');
const PASSED = caseOf('');
const SKIPPED = caseOf('<skipped/>');

function project({ pay = {}, rules = {}, source = REAL_TEST } = {}) {
  const root = newProject({ functions: { pay }, settings: { rules } });
  mkdirSync(join(root, 'test'), { recursive: true });
  writeFileSync(join(root, 'test/pay.test.mjs'), source);
  assert.equal(gate(root, 'start', 't1').code, 0);
  return root;
}
function proveWith(root, testcase) {
  writeFileSync(join(root, RUN), `<testsuites>${testcase}</testsuites>`);
  return gate(root, 'prove', '--pack', 'node-test', '--from', RUN).out;
}
const build = (root) => gate(root, 'set', 'pay', 'built', 'code=package.json');
const statusOf = (root) => JSON.parse(readFileSync(join(root, 'docs/gate/registry.json'), 'utf8')).functions.pay.status;
const UNSEEN = /pay: .*never seen failing.*c1/;

test('testfirst: a test that fails before the code is recorded', () => {
  const root = project();
  assert.match(proveWith(root, FAILED), /seen failing first: pay\.c1/);
  const built = build(root);
  assert.equal(built.code, 0, built.out);
  assert.doesNotMatch(built.out, /test\.first/);
});
test('testfirst: a skipped or missing test does not count', () => {
  for (const run of [SKIPPED, caseOf('<failure/>', 'another test')]) {
    const root = project();
    proveWith(root, run);
    assert.match(build(root).out, UNSEEN);
  }
});
test('testfirst: every parser lists skipped tests apart from failed ones', () => {
  const unit = { testResults: [{ name: 'a.test.js', assertionResults: [
    { status: 'failed', title: 'breaks' }, { status: 'skipped', title: 'waits' }, { status: 'passed', title: 'works' }] }] };
  const spec = (title, status) => ({ title, file: 'a.spec.js', ok: false, tests: [{ results: [{ status }] }] });
  const browser = { suites: [{ file: 'a.spec.js', specs: [spec('breaks', 'failed'), spec('waits', 'skipped')] }] };
  const go = [{ Action: 'fail', Test: 'breaks' }, { Action: 'skip', Test: 'waits' }].map((line) => JSON.stringify(line)).join('\n');
  const runs = { 'vitest-json': JSON.stringify(unit), 'playwright-json': JSON.stringify(browser), 'go-json': go };
  for (const [name, text] of Object.entries(runs)) {
    const { skipped } = PARSERS[name](text);
    assert.equal(skipped.length, 1, name);
    assert.match(skipped[0], /waits$/, name);
  }
});
test('testfirst: an unfilled stub does not count', () => {
  const root = project({ source: STUB });
  proveWith(root, FAILED);
  assert.match(build(root).out, UNSEEN);
});
test('testfirst: a stub is not mistaken for a test whose name starts the same', () => {
  const root = project({ source: STUB.replace("'pays'", "'pays late'") + REAL_TEST });
  assert.match(proveWith(root, FAILED), /seen failing first: pay\.c1/);
});
test('testfirst: a failure after the function is built does not count', () => {
  const root = project({ rules: { 'test.first': 'warn' } });
  build(root);
  proveWith(root, FAILED);
  assert.match(build(root).out, UNSEEN);
});
test('testfirst: a new criterion on a finished function is recorded', () => {
  const root = project();
  proveWith(root, FAILED);
  build(root);
  proveWith(root, PASSED);
  assert.equal(statusOf(root), 'proven');
  writeFileSync(join(root, 'test/pay.test.mjs'), `${REAL_TEST}${REAL_TEST.replace("'pays'", "'refunds'")}`);
  gate(root, 'criterion', 'pay', 'kind=state', 'text=Given a paid bill When it is refunded Then it opens',
    'test=node-test:test/pay.test.mjs::refunds');
  assert.match(proveWith(root, PASSED + caseOf('<failure/>', 'refunds')), /seen failing first: pay\.c2/);
  assert.doesNotMatch(build(root).out, /test\.first/);
});
test('testfirst: a test never seen failing is reported', () => {
  const root = project({ rules: { 'test.first': 'warn' } });
  proveWith(root, PASSED);
  const built = build(root);
  assert.equal(built.code, 0, 'a warning does not refuse');
  assert.match(built.out, UNSEEN);
});
test('testfirst: a stated reason clears it', () => {
  const root = project();
  assert.equal(gate(root, 'spec', 'pay', 'nofail=the code was here before the gate').code, 0);
  const built = build(root);
  assert.equal(built.code, 0, built.out);
  assert.doesNotMatch(built.out, /test\.first/);
});
test('testfirst: marking built is refused once the project blocks', () => {
  const root = project({ rules: { 'test.first': 'block' } });
  const refused = build(root);
  assert.equal(refused.code, 1);
  assert.match(refused.out, /never seen failing/);
  assert.equal(statusOf(root), 'specced');
  proveWith(root, FAILED);
  assert.equal(build(root).code, 0);
});
test('testfirst: a changed criterion must fail again', () => {
  const root = project();
  proveWith(root, FAILED);
  gate(root, 'criterion', 'pay', 'c1', 'text=Given a bill When half is paid Then it stays open');
  assert.match(build(root).out, UNSEEN);
});
test('testfirst: closing reports it and leaves shipped functions alone', () => {
  const close = (root) => {
    mkdirSync(join(root, 'docs/gate/summaries'), { recursive: true });
    writeFileSync(join(root, 'docs/gate/summaries/t1.md'), '1. What: bills. Why: rent. Where: pay. How: one call.\n');
    const done = gate(root, 'done', 'simpler=one helper replaces three copies');
    assert.equal(done.code, 0, done.out);
    return done.out;
  };
  const unseen = project({ rules: { 'test.first': 'warn' } });
  build(unseen);
  proveWith(unseen, PASSED);
  assert.match(close(unseen), UNSEEN);
  assert.doesNotMatch(close(project({ pay: { status: 'shipped', code: ['package.json'] } })), /test\.first/);
});
test('testfirst: a test that printed a failure never counts as passed', () => {
  const output = ['FAIL: test_pays (shop.tests.test_pay.Pay.test_pays) (kind=1)', 'ERROR: test_opens (shop.tests.test_pay.Pay.test_opens)',
    'FAILED tests/test_page.py::test_draws - AssertionError',
    'GATERESULT {"passed":["test_pay::test_pays","test_pay::test_closes","test_other::test_pays","test_page::test_draws"],"failed":["test_pay::test_opens"],"skipped":[]}'];
  const { passed, failed } = PARSERS['gate-line'](output.join('\n'));
  assert.deepEqual(passed, ['test_pay::test_closes', 'test_other::test_pays']);
  assert.deepEqual(failed, ['test_pay::test_opens', 'test_pay::test_pays', 'test_page::test_draws']);
});
test('testfirst: what ran is said before what did not', () => {
  const root = project();
  const text = proveWith(root, FAILED);
  assert.match(text.split('\n')[1], /seen failing first: pay\.c1/);
  assert.equal(build(root).code, 0);
  const other = proveWith(root, caseOf('', 'something else'));
  assert.match(other, /1 unproven: 0 failed in this run, 1 did not run/);
});

// A project whose function is proven, for what a later run may and may not take away.
function provenProject() {
  const root = project();
  proveWith(root, FAILED);
  build(root);
  proveWith(root, PASSED);
  assert.equal(statusOf(root), 'proven');
  return root;
}
test('testfirst: results of one file leave the proof of the others alone', () => {
  const root = provenProject();
  const said = proveWith(root, caseOf('', 'something else'));
  assert.equal(statusOf(root), 'proven', said);
  assert.match(said, /0 unproven; 1 kept from an earlier run/);
});
test('testfirst: a failed or skipped test, or changed code, takes the proof away', () => {
  for (const testcase of [FAILED, SKIPPED]) {
    const root = provenProject();
    proveWith(root, testcase);
    assert.equal(statusOf(root), 'built');
  }
  const changed = provenProject();
  writeFileSync(join(changed, 'package.json'), '{"name":"changed"}');
  proveWith(changed, caseOf('', 'something else'));
  assert.equal(statusOf(changed), 'built');
});
test('testfirst: default solo profile blocks marking built until test fails first', () => {
  const root = project();
  const refused = build(root);
  assert.equal(refused.code, 1, 'default solo profile must refuse marking built before a failing test');
  assert.match(refused.out, /never seen failing/);
  assert.equal(statusOf(root), 'specced');
  proveWith(root, FAILED);
  assert.equal(build(root).code, 0);
});
