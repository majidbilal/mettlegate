// Before writing a function, look for the one that already does it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gate, project, write, commit, read } from './helpers/project.mjs';

const FILES = {
  'src/totals.mjs': 'export function getBookingTotal(booking, currency) {\n  return booking.total + currency;\n}\n',
  'src/files.mjs': 'export function removeOldFiles(folder) {\n  return folder;\n}\n',
};
const REGISTRY = {
  version: 1, features: [{ id: 'f', title: 'Bills', groups: [{ id: 'g', title: 'Bills', tasks: [{ id: 't1', title: 'Total of a booking', functions: ['bill.total'] }] }] }],
  functions: { 'bill.total': { title: 'Total', status: 'mapped', criteria: [] } },
};
const withTask = () => { const R = project(FILES); write(R, { 'docs/gate/registry.json': JSON.stringify(REGISTRY) }); return commit(R); };
const study = (R, ...more) => gate(R, 'study', 't1', 'files=src/**', 'notes=the bill page calls it; it only reads the booking', ...more);

test('reuse: a search finds the function under another verb and plural', () => {
  const R = project(FILES);
  assert.match(gate(R, 'find', 'fetch', 'bookings', 'total').text, /src\/totals\.mjs:1: getBookingTotal\(booking, currency\)/);
  assert.match(gate(R, 'find', 'delete file').text, /src\/files\.mjs:1: removeOldFiles\(folder\)/);
  const none = gate(R, 'find', 'send', 'letter');
  assert.match(none.text, /nothing in the project does this yet/);
  assert.equal(none.status, 0);
  assert.equal(gate(R, 'find').status, 1);
});

test('reuse: a study without a reuse note is reported', () => {
  const R = withTask();
  const { status, text } = study(R);
  assert.match(text, /study\.reuse[^\n]*gate find/);
  assert.equal(status, 0);
  assert.match(text, /studied t1/);
  write(R, { '.claude/gate.json': JSON.stringify({ ...JSON.parse(read(R, '.claude/gate.json')), rules: { 'study.reuse': 'block' } }) });
  assert.equal(study(R).status, 1);
});

test('reuse: a reuse note clears it', () => {
  const R = withTask();
  const { status, text } = study(R, 'reuse=getBookingTotal already adds it up; the page calls that');
  assert.equal(status, 0);
  assert.doesNotMatch(text, /study\.reuse/);
  assert.match(read(R, 'docs/gate/registry.json'), /"reuse": "getBookingTotal already adds it up/);
  assert.match(study(R, 'reuse=no').text, /study\.reuse/);
});
