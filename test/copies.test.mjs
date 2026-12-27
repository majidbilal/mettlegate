// node --test test/copies.test.mjs : a copy is found even when its variables were renamed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, project, write } from './helpers/project.mjs';
import { adding } from './helpers/pieces.mjs';
import { newCodeProblems } from '../simple.mjs';

const problems = (R) => G.simpleProblems(G.load(R));
const inPython = (old, fresh) => newCodeProblems(...adding(old, fresh));
const names = (rows, row, paid) =>
  `(${rows}) {\n  const ${paid} = ${rows}.filter((${row}) => ${row}.paid && ${row}.amount > 0);\n  return ${paid}.reduce((sum, ${row}) => sum + ${row}.amount, 0);\n}\n`;
const original = `export function paidTotal${names('rows', 'row', 'paid')}`;
const python = (name, rows, extra = 'party="Unit"') =>
  `def ${name}(${rows}):\n    found = lookup(${rows}, ${extra})\n    return {one.name: one.title for one in found if one.title}\n`;
const block = (indent) => Array.from({ length: 8 }, (_, i) => `${indent}step${i}(order, ${i} + rate);\n`).join('');

test('copies: a copy with renamed variables is reported with both places', () => {
  const R = project({ 'a.mjs': original });
  write(R, { 'b.mjs': `export function sumPaid${names('bills', 'bill', 'settled')}` });
  assert.deepEqual(problems(R), ['b.mjs:1: "sumPaid" repeats "paidTotal" at a.mjs:1; use that one']);
  assert.deepEqual(inPython({ 'one.py': python('unit_names', 'units') }, { 'two.py': python('titles', 'found_units') }), [
    'two.py:1: "titles" repeats "unit_names" at one.py:1; use that one']);
});
test('copies: a block repeated in two functions is reported', () => {
  const R = project({ 'a.mjs': `export function place(order) {\n  open(order);\n${block('  ')}}\n` });
  write(R, { 'b.mjs': `export function change(order) {\n  if (order) {\n${block('    ')}  }\n  return order;\n}\n` });
  assert.deepEqual(problems(R), ['b.mjs:3: 8 lines of "change" repeat "place" at a.mjs:3; share them in one function']);
});
test('copies: functions that do different things are not copies', () => {
  const R = project({ 'a.mjs': original });
  write(R, {
    'b.mjs': `export function other${names('bills', 'bill', 'settled').replaceAll('.amount', '.tax')}`
      + `export function shaped${names('bills', 'bill', 'settled').replace('return settled', 'return bills')}`,
    'c.mjs': 'export function pair(first, second) {\n  return save({ first }, second.amount - second.tax, first.amount);\n}\n'
      + 'export function pairTwo(left, second) {\n  return save({ left }, second.amount - second.tax, left.amount);\n}\n' });
  assert.deepEqual(problems(R), []);
  assert.deepEqual(inPython({ 'one.py': python('unit_names', 'units') },
    { 'two.py': python('titles', 'found_units', 'party="Lease"') + python('more', 'found_units', 'kind="Unit"') }), []);
});
test('copies: old copies stay quiet when another line changes', () => {
  const both = original + `export function sumPaid${names('bills', 'bill', 'settled')}`
    + `export function place(order) {\n${block('  ')}}\nexport function change(order) {\n  open(order);\n${block('  ')}}\n`;
  const R = project({ 'a.mjs': both });
  write(R, { 'a.mjs': `${both}export const later = 1;\n` });
  assert.deepEqual(problems(R), []);
});
