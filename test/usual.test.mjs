// node --test test/usual.test.mjs : one thing keeps one name across the project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, commitNotes, gate, project, write } from './helpers/project.mjs';
import { adding, files } from './helpers/pieces.mjs';
import { everyUnusualName, mixedNames, newUnusualNames } from '../usual.mjs';

const problems = (R) => G.nameProblems(G.load(R));
const inPython = (old, fresh) => newUnusualNames(...adding(old, fresh));
const use = (i, name, call = 'store.get_doc("Booking", key)') => `def use_${i}(key):\n    ${name} = ${call}\n    return ${name}.total\n\n\n`;
const usual = (name, call) => [1, 2, 3, 4].map((i) => use(i, name, call)).join('');

test('usual: a second name for the same thing is reported', () => {
  const R = project({ 'a.mjs': [1, 2, 3, 4].map((i) => `export function show${i}(key) {\n  const unit = await loadUnit(key);\n  return unit.rent;\n}\n`).join('') });
  write(R, { 'late.mjs': 'export function later(key) {\n  const flat = await loadUnit(key);\n  return flat.rent;\n}\n' });
  assert.deepEqual(problems(R), ['late.mjs:2: "flat" holds what the project calls "unit" (4 of 4 places); use that name']);
  assert.deepEqual(inPython({ 'a.py': usual('booking') }, { 'b.py': use('late', 'reservation', 'store.new_doc("Booking")') }), [
    'b.py:2: "reservation" holds what the project calls "booking" (4 of 4 places); use that name']);
  assert.match(commitNotes(R, 'commit.names', 'warn').notes, /\[commit\.names, warn\].*flat/s);
  assert.match(commitNotes(R, 'commit.names').refusal, /\[commit\.names\].*flat/s);
});
test('usual: the same function under another verb is reported', () => {
  const old = { 'a.py': 'def get_unit(key):\n    return read_unit_row(key)\n' };
  assert.deepEqual(inPython(old, { 'b.py': 'def fetch_unit(key):\n    return open_unit(key)\n', 'c.py': 'def retrieve_unit(key):\n    return cached(get_unit(key))\n' }), ['b.py:1: "fetch_unit" reads like "get_unit" at a.py:1; use that one, or name what differs']);
});
test('usual: one function name with two meanings is reported', () => {
  const old = { 'a.py': 'def unit_total(key):\n    return sum_of(key)\n\n\ndef execute():\n    return 1\n' };
  assert.deepEqual(inPython(old, { 'b.py': 'def unit_total(key):\n    return count_of(key)\n\n\ndef execute():\n    return 2\n' }), ['b.py:1: "unit_total" already names another function at a.py:1; use that one, or name what differs']);
});
test('usual: neutral, longer and paired names are left alone', () => {
  assert.deepEqual(inPython({ 'a.py': usual('booking') }, { 'b.py': use('neutral', 'doc') + use('longer', 'old_booking') + use('field', 'when', 'store.get_doc("Booking", key).date')
    + 'def swap(one, two):\n    booking = store.get_doc("Booking", one)\n    other = store.get_doc("Booking", two)\n    return booking.total - other.total\n'
    + use('said', 'parent', 'store.get_doc("Booking", key)  # name-ok: the booking this one was split from') }), []);
});
test('usual: no usual name means no report', () => {
  const old = { 'a.py': use(1, 'booking') + use(2, 'booking') + use(3, 'bk') + use(4, 'reservation') };
  assert.deepEqual(inPython(old, { 'b.py': use('late', 'sale') }), []);
});
test('usual: abbreviations, private helpers and conventions are left alone', () => {
  const home = (n) => `def home_page():\n    return ${n}\n\n\ndef _row_of(key):\n    return ${n}\n`;
  assert.deepEqual(inPython({ 'a.py': usual('bk') }, { 'b.py': use('late', 'reservation') }), []);
  assert.deepEqual(inPython({ 'a.py': home(1), 'b.py': home(2) }, { 'c.py': home(3) }), []);
});
test('usual: a thing with no settled name is listed with every name in use', () => {
  const old = { 'a.py': use(1, 'booking') + use(2, 'booking') + use(3, 'bk') + use(4, 'reservation') + use(5, 'doc') };
  assert.deepEqual(mixedNames(files(old)),
    ['a.py:2: "Booking" goes by booking (2), bk (1), reservation (1); agree on one name and add it to the glossary']);
  assert.deepEqual(mixedNames(files({ 'a.py': usual('booking') + use(5, 'reservation') })), []);
});
test('usual: old mixed names are listed only on request', () => {
  const show = (name) => `export function show_${name}(key) {\n  const ${name} = loadUnit(key);\n  return ${name}.rent;\n}\n`;
  const old = [1, 2, 3, 4].map(() => show('unit')).join('') + show('flat');
  const R = project({ 'a.mjs': old });
  write(R, { 'a.mjs': `${old}export const later = 1;\n` });
  assert.deepEqual(problems(R), []);
  assert.match(gate(R, 'names', '--all').text, /a\.mjs:18: "flat" holds what the project calls "unit" \(4 of 5 places\)/);
  assert.deepEqual(everyUnusualName(files({ 'a.py': usual('booking') + use('old', 'reservation') })),
    ['a.py:22: "reservation" holds what the project calls "booking" (4 of 5 places); use that name']);
});
