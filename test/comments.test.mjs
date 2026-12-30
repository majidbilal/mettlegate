// node --test test/comments.test.mjs : new code says in one short line what it does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, commit, gate, project as plainProject, write } from './helpers/project.mjs';

const STACKS = { 'pytest.ini': '[pytest]\n', 'package.json': '{"scripts":{"test":"node --test"},"dependencies":{"vue":"3"}}' };
const project = (files) => plainProject({ ...STACKS, 'start.mjs': 'export const started = true;\n', ...files });
const edit = (root, tool_input, level) => { // name-ok: the hook sends this field name
  const context = G.load(root);
  context.state.active = { id: 'adhoc', at: new Date().toISOString() };
  if (level) context.adapter.rules = { ...context.adapter.rules, 'edit.comments': level };
  return { refusal: G.commentGate(context, { tool_input }, tool_input.file_path), notes: (context.notes || []).join('\n') };
};
const writing = (root, file, content) => edit(root, { file_path: file, content }).refusal;
const problemsOf = (file, content) => writing(project({}), file, content) || '';
const BODY = '  const rents = units.map((unit) => unit.rent);\n  const total = rents.reduce(add, 0);\n  const share = total / units.length;\n  report(share);\n  return total;\n';
const RENT = `export function totalRent(units) {\n${BODY}}\n`;
const HEAD = '// rents: what a month brings in\n';
const PYTHON_BODY = '    rents = [unit.rent for unit in units]\n    total = sum(rents)\n    share = total / len(units)\n    report(share)\n    return total\n';

test('comments: commented code passes in every language', () => {
  assert.equal(problemsOf('rent.mjs', `${HEAD}// Adds up the rent of every unit and reports the share.\n${RENT}`), '');
  assert.equal(problemsOf('rent.mjs', `#!/usr/bin/env node\n${HEAD}/**\n * Adds up what every unit brings in.\n * @param units the list\n */\n${RENT}`), '');
  assert.equal(problemsOf('rent.mjs', `${HEAD}export function totalRent(units) { // adds up every unit\n${BODY}}\n`), '');
  assert.equal(problemsOf('rent.mjs', `${HEAD}export function totalRent(units) {\n  // adds up every unit\n${BODY}}\n`), '');
  assert.equal(problemsOf('rent.py', `"""What a month brings in."""\n\n\n@cached(\n    limit=4,\n)\ndef total_rent(units):\n    """Adds up every unit and reports the share."""\n${PYTHON_BODY}`), '');
  assert.equal(problemsOf('rent.py', `# rents: what a month brings in\n\n\n# Adds up every unit and reports the share.\n@cached\ndef total_rent(units):\n${PYTHON_BODY}`), '');
  assert.equal(problemsOf('src/rent.vue', `<!-- The rent card: total and share. -->\n<template><p /></template>\n<script setup>\n// Adds up every unit and reports it.\n${RENT.replace('export ', '')}</script>\n`), '');
  assert.equal(problemsOf('rent.css', `/* The rent card: total and share. */\n${'.rent-card { color: red; }\n'.repeat(12)}`), '');
});
test('comments: new code with no comment is refused', () => {
  assert.match(problemsOf('rent.mjs', `${HEAD}\n${RENT}`), /rent\.mjs:3: "totalRent" has no comment; add one short line above it/);
  assert.match(problemsOf('rent.mjs', RENT + '\n'.repeat(1) + '// Adds up again and reports it.\n' + RENT.replace('totalRent', 'yearRent')), /rent\.mjs:1: the file has no comment.*[\s\S]*"totalRent"/);
  assert.match(problemsOf('rent.mjs', `${HEAD}\nexport class RentList {\n  constructor(units) {\n    this.units = units;\n  }\n  first() {\n    return this.units[0];\n  }\n}\n`), /"RentList" has no comment/);
  assert.match(problemsOf('rent.py', `# rents: what a month brings in\n\n\ndef total_rent(units):\n${PYTHON_BODY}`), /rent\.py:4: "total_rent" has no comment/);
  assert.match(problemsOf('src/rent.vue', `<template><p /></template>\n<script setup>\n${RENT.replace('export ', '')}</script>\n`), /src\/rent\.vue:1: the file has no comment[\s\S]*src\/rent\.vue:3: "totalRent"/);
  assert.match(problemsOf('rent.css', '.rent-card { color: red; }\n'.repeat(12)), /rent\.css:1: the file has no comment/);
});
test('comments: a comment says something and stays short', () => {
  assert.match(problemsOf('rent.mjs', `${HEAD}\n// total rent\n${RENT}`), /"totalRent" has a comment that only repeats the name/);
  assert.match(problemsOf('rent.mjs', `${HEAD}\n// The total rent function.\n${RENT}`), /only repeats the name/);
  assert.match(problemsOf('rent.mjs', `${HEAD}\n// eslint-disable-next-line\n${RENT}`), /"totalRent" has no comment/);
  assert.match(problemsOf('rent.mjs', `${HEAD}\n${'// Adds up every unit and tells more about it.\n'.repeat(7)}${RENT}`), /"totalRent" has a comment of 7 lines; say it in one or two/);
});
test('comments: old code, short functions and tests are left alone', () => {
  const root = project({ 'rent.mjs': RENT });
  assert.equal(writing(root, 'rent.mjs', RENT.replace('report(share)', 'tell(share)')), null);
  assert.equal(writing(root, 'rent.mjs', RENT.replace('totalRent(units)', 'totalRent(units, month)')), null);
  assert.equal(writing(root, 'late.mjs', 'export const firstUnit = (units) => units[0];\nexport function lastUnit(units) {\n  return units.at(-1);\n}\n'), null);
  assert.equal(writing(root, 'test/rent.test.mjs', RENT), null);
  assert.equal(writing(root, 'late.mjs', `${HEAD}\n${RENT.replace(') {', ') { // comment-ok: made by the converter')}`), null);
  assert.equal(writing(root, 'notes.md', '# Rent\n'.repeat(30)), null);
});
test('comments: an edit and a commit are both refused', () => {
  const root = project({ 'rent.mjs': `${HEAD}` });
  const added = { file_path: 'rent.mjs', old_string: HEAD, new_string: `${HEAD}\n${RENT}` };
  const context = G.load(root);
  context.state.active = { id: 'adhoc', at: new Date().toISOString() };
  assert.match(G.preEdit(context, { tool_input: added }), /"totalRent" has no comment/);
  assert.match(edit(root, added, 'warn').notes, /"totalRent" has no comment/);
  assert.equal(edit(root, added, 'off').refusal, null);
  write(root, { 'rent.mjs': `${HEAD}\n${RENT}` });
  assert.match(G.commentProblems(G.load(root)).join('\n'), /rent\.mjs:3: "totalRent" has no comment/);
  assert.match(G.preBash(G.load(root), { tool_input: { command: 'git commit -m x' } }), /"totalRent" has no comment/);
  commit(root);
  assert.deepEqual(G.commentProblems(G.load(root)), []);
  assert.match(gate(root, 'comments', '--all').text, /"totalRent" has no comment[\s\S]*1 place\(s\)/);
});
