// node --test test/declared.test.mjs : every new name is clear, and one that looks like an existing name is questioned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { G, commit, gate, project as plainProject, read, write } from './helpers/project.mjs';

// A project with all three stacks, so Python and Vue files are its code too.
const STACKS = { 'pytest.ini': '[pytest]\n', 'package.json': '{"scripts":{"test":"node --test"},"dependencies":{"vue":"3"}}' };
const project = (files) => plainProject({ ...STACKS, ...files });
const GETTER = 'export function getUnit(key) {\n  return openRow(key);\n}\n';
const edit = (root, tool_input, level) => { // name-ok: the hook sends this field name
  const ctx = G.load(root);
  ctx.state.active = { id: 'adhoc', at: new Date().toISOString() };
  if (level) ctx.adapter.rules = { ...ctx.adapter.rules, 'edit.names': level };
  return { refusal: G.nameGate(ctx, { tool_input }, tool_input.file_path), notes: (ctx.notes || []).join('\n') };
};
const writing = (root, file, content) => edit(root, { file_path: file, content }).refusal;
const problemsOf = (file, content) => writing(project({ 'start.mjs': 'export const started = true;\n' }), file, content) || '';
const isRefused = (file, content, reason) => assert.match(problemsOf(file, content), reason, `${file}: ${content}`);

test('declared: clear names pass in every language', () => {
  const { packs } = G.load(project({}));
  assert.deepEqual(Object.keys(packs).sort(), ['node-test', 'node-web', 'python']);
  assert.equal(problemsOf('unit.mjs', `import { readFile } from 'node:fs';
const MAX_UNITS = 40;
export class UnitList {
  addUnit(unit) { this.units = [unit]; }
}
export function totalRent(units, { month, year: rentYear }) {
  const { plaza_name, id } = units[0];
  let total = 0;
  for (const [index, unit] of units.entries()) total += unit.rent * index;
  try { units.forEach((_, position) => readFile(position)); } catch (error) { return error; }
  return [total, plaza_name, id, month, rentYear, MAX_UNITS];
}
`), '');
  assert.equal(problemsOf('unit.py', `MAX_UNITS = 40


class UnitList:
    def add_unit(self, unit: dict[str, int], *args, limit=MAX_UNITS, **kwargs):
        self.units = [unit]
        first, last = self.units[0], self.units[-1]
        with open(first) as source:
            return [line for line in source if line != last and limit]
`), '');
});
test('declared: an unclear name of any kind is reported', () => {
  isRefused('one.mjs', 'export const t6 = 4;\n', /one\.mjs:1: "t6"/);
  isRefused('one.mjs', 'export function sum(a, rows) {\n  return rows[a];\n}\n', /one\.mjs:1: "a" is too short/);
  isRefused('one.mjs', 'export const totals = rows.map((r) => r.rent);\n', /"r" is too short/);
  isRefused('one.mjs', 'try { start(); } catch (e) { stop(e); }\n', /"e" is too short/);
  isRefused('one.mjs', 'let first = [1, 2], tmp = 2\nsecond(first, tmp)\n', /^(?![\s\S]*"second")[\s\S]*"tmp" could be anything/);
  isRefused('one.mjs', 'export const rowBtn = 4;\n', /"rowBtn".*button/);
  isRefused('one.mjs', 'export class Ab {\n  go() { return 1; }\n}\n', /"Ab" is too short[\s\S]*"go" is too short/);
  isRefused('one.ts', 'interface Xy {\n  rent: number;\n}\n', /"Xy" is too short/);
  isRefused('src/one.vue', '<template><p /></template>\n<script setup>\nconst tmp = 4;\n</script>\n', /src\/one\.vue:3: "tmp"/);
  isRefused('one.py', 'def total(rows):\n    for r in rows:\n        x = r.rent\n    return x\n', /"r" is too short[\s\S]*"x" is too short/);
  isRefused('one.py', 'def total(rows):\n    data = rows[0]\n    return data\n', /"data" could be anything/);
  isRefused('one.py', 'def total(rows, unit_cnt=1):\n    return unit_cnt\n', /"unit_cnt".*count/);
});
test('declared: the style and the glossary cover variables too', () => {
  isRefused('one.mjs', 'export function total(rent_rows) {\n  return rent_rows;\n}\n', /"rent_rows".*rentRows/);
  isRefused('one.py', 'def total(rentRows):\n    return rentRows\n', /"rentRows".*rent_rows/);
  isRefused('one.py', 'class unit_list:\n    pass\n', /"unit_list".*UnitList/);
  const root = project({ 'docs/GLOSSARY.md': '| Word | Instead of |\n|---|---|\n| unit | flat, shop |\n' });
  assert.match(writing(root, 'one.mjs', 'export function rentOf(flat) {\n  return flat.rent;\n}\n'), /"flat" says "flat"; the agreed word is "unit"/);
});
test('declared: names that were there before are left alone', () => {
  const old = 'export function rentOf(u) {\n  const x = u.rent;\n  return x;\n}\n';
  const root = project({ 'old.mjs': old });
  assert.equal(edit(root, { file_path: 'old.mjs', old_string: 'return x;', new_string: 'return x + 1;' }).refusal, null);
  assert.equal(edit(root, { file_path: 'old.mjs', old_string: 'rentOf(u)', new_string: 'unitRent(u)' }).refusal, null);
  const refusal = edit(root, { file_path: 'old.mjs', old_string: '  return x;', new_string: '  const z = x;\n  return z;' }).refusal;
  assert.match(refusal, /old\.mjs:3: "z" is too short/);
  assert.doesNotMatch(refusal, /"[ux]"/);
  assert.equal(writing(root, 'notes.md', 'x = 1'), null);
});
test('declared: an edit and a commit are both refused', () => {
  const root = project({ 'start.mjs': 'export const started = true;\n' });
  const unclear = { file_path: join(root, 'one.mjs'), content: 'export const t6 = 4;\n' };
  const ctx = G.load(root);
  ctx.state.active = { id: 'adhoc', at: new Date().toISOString() };
  assert.match(G.preEdit(ctx, { cwd: root, tool_input: unclear }), /"t6"[\s\S]*Refused by rule edit\.names/);
  assert.match(edit(root, { file_path: 'one.mjs', content: unclear.content }, 'warn').notes, /\[edit\.names, warn\].*"t6"/s);
  write(root, { 'one.mjs': unclear.content });
  assert.match(G.preBash(G.load(root), { tool_input: { command: 'git commit -m x' } }), /\[commit\.names\].*"t6"/s);
});
test('declared: a function that means the same is questioned', () => {
  const root = project({ 'unit.mjs': GETTER });
  assert.match(writing(root, 'late.mjs', 'export function fetchUnit(id) {\n  return ask(id);\n}\n'),
    /late\.mjs:1: "fetchUnit" looks like "getUnit" at unit\.mjs:1[\s\S]*gate name fetchUnit unlike=getUnit why=/);
  assert.equal(writing(root, 'late.mjs', 'export function fetchLease(id) {\n  return ask(id);\n}\n'), null);
  write(root, { 'uncommitted.mjs': 'export class RentBook {\n}\n' });
  assert.match(writing(root, 'late.mjs', 'export class BookRent {\n}\n'), /"BookRent" looks like "RentBook" at uncommitted\.mjs:1/);
});
test('declared: a function that passes on to its namesake is not questioned', () => {
  const root = project({ 'unit.mjs': GETTER });
  assert.equal(writing(root, 'late.mjs', "import * as unit from './unit.mjs';\nexport function fetchUnit(key) {\n  return unit.getUnit(key);\n}\n"), null);
});
test('declared: a file name and every way of editing are covered', () => {
  const root = project({ 'old.mjs': 'export const first = 1;\nexport const second = 1;\n' });
  assert.match(writing(root, 'x9.mjs', 'export const started = true;\n'), /x9\.mjs:1: "x9" is a code/);
  assert.match(edit(root, { file_path: 'old.mjs', edits: [{ old_string: 'first', new_string: 'opened' }, { old_string: 'second', new_string: 'tmp' }] }).refusal, /old\.mjs:2: "tmp" could be anything/);
  assert.match(edit(root, { file_path: 'old.mjs', old_string: ' = 1;', new_string: ' = 1, q7 = 2;', replace_all: true }).refusal, /old\.mjs:2: "q7" is a code/);
  assert.equal(writing(root, 'late.mjs', 'export const t6 = 4; // name-ok: the name the printer sends\n'), null);
});
test('declared: a second variable for the same value is questioned', () => {
  const root = project({ 'limits.mjs': "export const HELP_PAGE = 'https://help.test/start';\n" });
  assert.match(writing(root, 'late.mjs', "export const SUPPORT_LINK = 'https://help.test/start';\n"),
    /"SUPPORT_LINK" holds the same value as "HELP_PAGE" at limits\.mjs:1/);
  assert.match(writing(root, 'late.mjs', 'export function rentOf(units) {\n  const total = sum(units);\n  const amount = sum(units);\n  return total + amount;\n}\n'),
    /"amount" holds the same value as "total" at late\.mjs:2/);
  assert.equal(writing(root, 'late.mjs', 'export function screen() {\n  const isOpen = ref(false);\n  const isBusy = ref(false);\n  return [isOpen, isBusy];\n}\n'), null);
});
test('declared: an answer lets the name through and is kept', () => {
  const root = project({ 'unit.mjs': GETTER });
  const late = 'export function fetchUnit(id) {\n  return ask(id);\n}\n';
  assert.equal(gate(root, 'name', 'fetchUnit', 'unlike=getUnit', 'why=asks the server, getUnit reads the open list').status, 0);
  assert.equal(writing(root, 'late.mjs', late), null);
  assert.match(read(root, 'docs/gate/names.json'), /fetchUnit[\s\S]*asks the server/);
  write(root, { 'late.mjs': late });
  assert.deepEqual(G.nameProblems(G.load(root)), []);
  commit(root);
  assert.match(gate(root, 'name').text, /fetchUnit is not getUnit: asks the server/);
});
test('declared: a project without git is checked too, and has no commit to judge', () => {
  const root = project({ 'unit.mjs': GETTER });
  rmSync(join(root, '.git'), { recursive: true, force: true });
  assert.match(writing(root, 'late.mjs', 'export const t6 = 4;\n'), /"t6" is a code/);
  assert.deepEqual(G.nameProblems(G.load(root)), []);
});
test('declared: the light profile warns and the ci profile leaves edits alone', () => {
  const root = project({});
  const levels = ['solo', 'light', 'ci'].map((profile) => G.ruleAction({ adapter: { profile } }, 'edit.names'));
  assert.deepEqual(levels, ['block', 'warn', 'off']);
  assert.equal(edit(root, { file_path: 'late.mjs', content: 'export const t6 = 4;\n' }, 'off').refusal, null);
});
test('declared: an answer has to say what differs', () => {
  const root = project({ 'unit.mjs': GETTER });
  for (const why of ['why=', 'why=needed', 'why=different thing']) {
    const answer = gate(root, 'name', 'fetchUnit', 'unlike=getUnit', why);
    assert.equal(answer.status, 1);
    assert.match(answer.text, /say what/);
  }
});
