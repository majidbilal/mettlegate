// node --test test/lean.test.mjs : logic is no longer or deeper than it needs to be, and nothing is left unused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, commitNotes, gate, project, write } from './helpers/project.mjs';
import { adding } from './helpers/pieces.mjs';
import { newCodeProblems } from '../simple.mjs';
import { newExtraCode } from '../extra.mjs';

const simple = (R) => G.simpleProblems(G.load(R));
const extra = (R) => G.extraProblems(G.load(R));
const simpleInPython = (text) => newCodeProblems(...adding({}, { 'b.py': text }));
const extraInPython = (fresh, others = {}) => {
  const [changes, files] = adding({}, fresh);
  return newExtraCode(changes, files, [...files, ...Object.entries(others).map(([file, text]) => ({ file, text }))]);
};
const lines = (count, line) => Array.from({ length: count }, (_, i) => line(i)).join('');
const longBody = (count) => `export function report(order) {\n${lines(count, (i) => `  add(order, ${i});\n`)}}\n`;
const deepBody = 'def walk(order):\n    if order:\n        for line in order:\n            while line:\n                with line:\n                    if line.ready:\n                        send(line)\n';
const busyBody = `export function choose(kind) {\n${lines(21, (i) => `  if (kind === ${i}) take(${i});\n`)}}\n`;

test('lean: a long, deep or branching function is reported', () => {
  const R = project({ 'a.mjs': 'report(); choose();\n' });
  write(R, { 'b.mjs': longBody(61) + busyBody });
  assert.deepEqual(simple(R), [
    'b.mjs:1: "report" is 61 lines long; keep a function to 60, split it by job',
    'b.mjs:64: "choose" makes 21 decisions; keep a function to 20, split it by job or use a table']);
  assert.deepEqual(simpleInPython(deepBody), ['b.py:1: "walk" is nested 5 deep; keep a function to 4, return early or split it by job']);
});
test('lean: a roundabout form is reported with the shorter one', () => {
  const R = project({ 'a.mjs': 'const kept = 1;\n' });
  write(R, {
    'b.mjs': 'export const paid = (bill) => {\n  if (bill.paid) {\n    return true;\n  } else {\n    return false;\n  }\n};\nexport const open = (bill) => (bill.paid ? false : true);\nexport const first = (bills) => bills.filter((bill) => bill.paid)[0];\nexport const has = (bills, bill) => bills.indexOf(bill) !== -1;\n' });
  assert.deepEqual(simple(R), [
    'b.mjs:2: this if only turns a test into true or false; return the test itself',
    'b.mjs:8: "? false : true" adds nothing; use the test itself',
    'b.mjs:9: filter(...)[0] builds a whole list for one item; use find(...)',
    'b.mjs:10: indexOf compared with -1; use includes(...)']);
  assert.deepEqual(simpleInPython('def late(bill):\n    if bill.late:\n        return True\n    return False\n\n\ndef saved(bill):\n    try:\n        save(bill)\n    except ValueError:\n        raise\n\n\ndef both(bill):\n    if bill.a:\n        return True\n    if bill.b:\n        return True\n    return False\n'), [
    'b.py:2: this if only turns a test into true or false; return the test itself',
    'b.py:10: catching an error only to raise it again does nothing; leave it out']);
});
test('lean: an old complex function that got no worse is left alone', () => {
  const R = project({ 'a.mjs': longBody(70) });
  write(R, { 'a.mjs': longBody(70).replace('order, 3)', 'order, 300)') });
  assert.deepEqual(simple(R), []);
  write(R, { 'a.mjs': longBody(71) });
  assert.deepEqual(simple(R), ['a.mjs:1: "report" is 71 lines long; keep a function to 60, split it by job']);
});
test('lean: unused functions, unused imports and commented-out code are reported', () => {
  const R = project({ 'a.mjs': 'export const kept = 1;\n' });
  write(R, {
    'b.mjs': "import { join, dirname } from 'node:path';\nimport { kept } from './a.mjs';\n\nexport function forgotten(file) {\n  debugger;\n  return join(file, 'x');\n}\n// const old = load(file);\n// if (old) {\n//   save(old);\n// }\n" });
  assert.deepEqual(extra(R), [
    'b.mjs:1: "dirname" is imported and never used; remove it',
    'b.mjs:2: "kept" is imported and never used; remove it',
    'b.mjs:4: nothing in the project uses "forgotten"; remove it',
    'b.mjs:5: a stop for the debugger was left in; remove it',
    'b.mjs:8: 4 lines of commented-out code; remove them, git keeps the old version']);
  assert.deepEqual(extraInPython({ 'b.py': 'import os\nfrom json import (\n    dumps,\n    loads as read_json,\n)\n\nprint(dumps(1))\n# total = sum(rows)\n# for row in rows:\n#     total = total + row.amount\n' }), [
    'b.py:1: "os" is imported and never used; remove it',
    'b.py:4: "read_json" is imported and never used; remove it',
    'b.py:8: 3 lines of commented-out code; remove them, git keeps the old version']);
  assert.match(commitNotes(R, 'commit.extra').notes, /\[commit\.extra, warn\].*forgotten/s);
  assert.match(commitNotes(R, 'commit.extra', 'block').refusal, /\[commit\.extra\].*forgotten/s);
  assert.match(gate(R, 'extra').text, /5 place\(s\) with extra code/);
});
test('lean: code reached another way is left alone', () => {
  const R = project({ 'a.mjs': 'export const kept = 1;\n' });
  write(R, {
    'page.mjs': 'export default function page() {\n  return 5;\n}\n' });
  assert.deepEqual(extra(R), []);
  assert.deepEqual(extraInPython({ 'jobs.py': '@api.route("/x")\ndef answer():\n    return 1\n\n\ndef send_daily():\n    return 2\n\n\nclass Unit:\n    def validate_rent(self):\n        return 3\n\n\ndef by_name():  # extra-ok: called as "by_" + kind\n    return 4\n' },
    { 'hooks.json': '{"daily": "jobs.send_daily"}' }), []);
});
test('lean: plain comments and passed-on imports are left alone', () => {
  const R = project({ 'a.mjs': 'export const kept = 1;\n' });
  write(R, {
    'b.mjs': '// The total is kept here (see below).\n// Return the first one, if there is one;\n// for each unit we add its rent.\n// ---- totals ----\nexport const total = 1;\n// Example:\n// const one = total(1);\n// const two = total(2);\n// save(one, two);\n',
    'Card.vue': "<script setup>\nimport UnitCard from './UnitCard.vue';\nimport { money } from './money.mjs';\n</script>\n<template><unit-card :rent=\"money(1)\" /></template>\n",
    'money.mjs': 'export const money = (n) => n;\n' });
  assert.deepEqual(extra(R), []);
  assert.deepEqual(extraInPython({
    'shared.py': 'from decimal import Decimal\nfrom json import loads  # noqa\n\ntry:\n    import fast_json\nexcept ImportError:\n    pass\n',
    'user.py': 'from shared import Decimal\n\nprint(Decimal(1))\n' }), []);
});
test('lean: old unused code stays quiet when another line changes', () => {
  const old = "import { join } from 'node:path';\nexport function forgotten(file) {\n  return file;\n}\n// const old = load(file);\n// save(old);\n// close(old);\n";
  const R = project({ 'a.mjs': old });
  write(R, { 'a.mjs': `${old}export const later = 1;\n` });
  assert.deepEqual(extra(R), []);
  assert.match(gate(R, 'extra', '--all').text, /3 place\(s\) with extra code/);
});
test('lean: a generated file has no line limit', () => {
  const long = `export const wide = '${'x'.repeat(200)}';\n`;
  const R = project({ 'a.mjs': 'export const kept = 1;\n' });
  write(R, { 'made.mjs': `// Generated by make.mjs from the list; don't edit.\n${long}`, 'marked.mjs': `// @generated\n${long}`, 'own.mjs': long });
  assert.deepEqual(simple(R), ['own.mjs:1: 223 characters; keep a line to 160']);
});
const TWICE = 'def total(order):\n    return order.sum\n\n\ndef tax(order):\n    return order.tax\n\n\ndef total(order):\n    return order.all\n\n\nuse(total, tax)\n';
test('lean: a function defined twice in one place is reported', () => {
  assert.deepEqual(extraInPython({ 'bills.py': TWICE }), [
    'bills.py:9: "total" is defined on line 1 too, and only this last one is used; keep one, or give them two names']);
  const script = 'function total(order) {\n  return order.sum;\n}\nfunction total(order) {\n  return order.all;\n}\nexport default total;\n';
  const R = project({ 'a.mjs': 'export const kept = 1;\n' });
  write(R, { 'b.mjs': script });
  assert.equal(extra(R).length, 1);
  assert.match(extra(R)[0], /^b\.mjs:4: "total" is defined on line 1 too/);
});
test('lean: alternatives, setters and overloads are not doubles', () => {
  const alternatives = 'if fast:\n    def total(order):\n        return 1\nelse:\n    def total(order):\n        return 2\n\n\nuse(total)\n';
  const setters = 'class Bill:\n    @property\n    def due(self):\n        return self.own\n\n    @due.setter\n    def due(self, amount):\n        self.own = amount\n';
  const twoClasses = 'class Bill:\n    def save(self):\n        return 1\n\n\nclass Lease:\n    def save(self):\n        return 2\n\n\nuse(Bill, Lease)\n';
  const usedBetween = 'def step(order):\n    return 1\n\n\nadd(step)\n\n\ndef step(order):\n    return 2\n\n\nadd(step)\n';
  const files = { 'a.py': alternatives, 'b.py': `${setters}\n\nuse(Bill)\n`, 'c.py': twoClasses, 'd.py': usedBetween };
  assert.deepEqual(extraInPython(files), []);
  const R = project({ 'a.mjs': 'export const kept = 1;\n' });
  write(R, { 'b.mjs': 'export const text = `\nfunction one() {\n  return 1;\n}\nfunction one() {\n  return 2;\n}\n`;\n' });
  assert.deepEqual(extra(R), []);
});
test('lean: a variable nothing reads is reported', () => {
  assert.deepEqual(extraInPython({ 'bills.py': 'def close(bill):\n    total = bill.total\n    note: str = "x"\n    bill.save(total=1)\n\n\nuse(close)\n' }), [
    'bills.py:2: nothing reads "total"; remove it, or keep only the call',
    'bills.py:3: nothing reads "note"; remove it, or keep only the call']);
  const R = project({ 'a.mjs': 'export const kept = 1;\n' });
  write(R, { 'b.mjs': 'export default function close(bill) {\n  const total = bill.total;\n  let rent = 2;\n  return rent;\n}\n' });
  assert.deepEqual(extra(R), ['b.mjs:2: nothing reads "total"; remove it, or keep only the call']);
});
test('lean: a variable that is read or ignored on purpose is left alone', () => {
  const python = ['def close(bill):', '    _ignored = bill.lock()', '    first, second = bill.pair()', '    amount = 5', '    print(f"{amount} due")',
    '    count = 0', '', '    def add():', '        nonlocal count', '        count = 1', '    add()', '    class Row:', '        size = 1',
    '# a comment at the left edge', '    rent = 3', '    text = """', 'left', '"""', '    return first, Row, rent, text', '', '', 'use(close)', ''].join('\n');
  assert.deepEqual(extraInPython({ 'bills.py': python }), []);
  assert.deepEqual(extraInPython({ 'page.py': 'def show(bill):\n    total = bill.total\n    return render(locals())\n\n\nuse(show)\n' }), []);
  const R = project({ 'a.mjs': 'export const kept = 1;\n' });
  write(R, { 'b.mjs': ['export default function close(bill) {', '  const total = 1;', '  const rent = 2;', '  const _kept = 3;', '  for (let i = 0; i < 3;) bill.add();',
    '  const { due } = bill;', '  return { total, text: `${rent}` };', '}', ''].join('\n') });
  assert.deepEqual(extra(R), []);
});
