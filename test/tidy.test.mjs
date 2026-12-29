// A project that gets the gate late: count what is untidy, plan it, and fix the certain part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commit, emptyProject, gate, project, read, write } from './helpers/project.mjs';

const adder = (name) => `export function ${name}(rows) {\n  const kept = rows.filter((row) => row.open);\n  const sum = kept.reduce((all, row) => all + row.amount, 0);\n  if (sum < 0) throw new Error('below zero');\n  return Math.round(sum * 100) / 100;\n}\n`;
const loader = (i, name, more = '') => `export function show${i}(id) {\n  const ${name} = getDoc('Booking', id);\n${more}  return ${name}.total + ${i};\n}\n`;
const USUAL = Object.fromEntries([1, 2, 3, 4].map((i) => [`src/show${i}.mjs`, loader(i, 'booking')]));
const UNUSED = "import { join, dirname } from 'node:path';\nimport os from 'node:os';\n\nexport const here = (file) => join('a', file); // kept as it is\n";
const PYTHON = { 'pyproject.toml': '[project]\nname = "x"\n[tool.pytest.ini_options]\n' };
const MESSY = {
  ...USUAL,
  'src/pay.mjs': adder('totalOfBills'), 'src/due.mjs': adder('sumOfDues'),
  'src/show5.mjs': loader(5, 'wip'),
  'src/paths.mjs': UNUSED,
  'src/run.mjs': "import * as all from './all.mjs';\nconsole.log(all);\n",
};
const start = (R) => gate(R, 'start', 'adhoc', 'clean the names and imports');

test('tidy: every kind is counted with its places and its fix', () => {
  const { status, text } = gate(project(MESSY), 'tidy');
  assert.equal(status, 0);
  assert.match(text, /Imports nothing uses: 2\n  how: gate tidy fix imports/);
  assert.match(text, /src\/paths\.mjs:1:[^\n]*dirname/);
  assert.match(text, /Copies: 1\n  how: [^\n]+\n  [^\n]*src\/(pay|due)\.mjs/);
  assert.match(text, /Different names for one thing: 1\n  how: [^\n]+\n  src\/show5\.mjs:2/);
  assert.match(text, /place\(s\) to tidy/);
  assert.match(gate(project(MESSY), 'tidy', 'names').text, /^src\/show5\.mjs:2[^\n]*\n1 place/);
});

test('tidy: progress since the last plan is shown', () => {
  const R = project(MESSY);
  assert.match(gate(R, 'tidy', 'plan').text, /docs\/gate\/TIDY\.md/);
  assert.match(read(R, 'docs/gate/TIDY.md'), /## 1\. Imports nothing uses: 2/);
  write(R, { 'src/paths.mjs': UNUSED.replace(', dirname', '') });
  assert.match(gate(R, 'tidy').text, /Imports nothing uses: 1 \(2 when planned, 1 fewer\)/);
});

test('tidy: a project that gets the gate late is told to run it', () => {
  const R = commit(emptyProject(MESSY));
  assert.match(gate(R, 'init').text, /gate tidy/);
  assert.match(gate(R, 'hub').text, /gate tidy plan/);
  gate(R, 'tidy', 'plan');
  assert.doesNotMatch(gate(R, 'hub').text, /gate tidy/);
  const fresh = emptyProject({});
  assert.doesNotMatch(gate(fresh, 'init').text, /has code already/);
  write(fresh, { 'src/pay.mjs': adder('totalOfBills') });
  assert.doesNotMatch(gate(commit(fresh), 'hub').text, /gate tidy/);
});

test('tidy: a clean project is told so', () => {
  const R = project({ 'src/one.mjs': 'export const one = 1;\n', 'src/two.mjs': "import { one } from './one.mjs';\nconsole.log(one);\n" });
  assert.match(gate(R, 'tidy').text, /nothing to clean/);
});

test('tidy: names and imports are fixed in place', () => {
  const R = project({
    ...MESSY, ...PYTHON,
    'src/both.mjs': "import path, { join } from 'node:path';\r\nexport const both = () => path.sep;\r\n",
    'src/jobs.py': 'import os\nimport json, sys\nfrom typing import (\n    Any,\n    List,\n)\n\n\ndef run() -> Any:\n    return sys.argv\n',
  });
  start(R);
  const imports = gate(R, 'tidy', 'fix', 'imports', 'write=yes');
  assert.equal(imports.status, 0, imports.text);
  assert.equal(read(R, 'src/paths.mjs'), "import { join } from 'node:path';\n\nexport const here = (file) => join('a', file); // kept as it is\n");
  assert.equal(read(R, 'src/both.mjs'), "import path from 'node:path';\r\nexport const both = () => path.sep;\r\n");
  assert.equal(read(R, 'src/jobs.py'), 'import sys\nfrom typing import (\n    Any,\n)\n\n\ndef run() -> Any:\n    return sys.argv\n');
  gate(R, 'tidy', 'fix', 'names', 'write=yes');
  assert.equal(read(R, 'src/show5.mjs'), loader(5, 'booking'));
  assert.equal(read(R, 'src/pay.mjs'), MESSY['src/pay.mjs']);
});

test('tidy: nothing is written without write=yes', () => {
  const R = project(MESSY);
  start(R);
  const { text } = gate(R, 'tidy', 'fix', 'names');
  assert.match(text, /src\/show5\.mjs:2: wip to booking/);
  assert.match(text, /write=yes/);
  gate(R, 'tidy', 'fix', 'imports');
  assert.equal(read(R, 'src/show5.mjs'), MESSY['src/show5.mjs']);
  assert.equal(read(R, 'src/paths.mjs'), UNUSED);
});

test('tidy: a write needs an open task', () => {
  const R = project(MESSY);
  const { status, text } = gate(R, 'tidy', 'fix', 'names', 'write=yes');
  assert.equal(status, 1);
  assert.match(text, /no task is open, so nothing was changed/);
  assert.equal(read(R, 'src/show5.mjs'), MESSY['src/show5.mjs']);
});

test('tidy: a rename that is not certain is left for a person', () => {
  const unsure = {
    'src/text.mjs': loader(6, 'wip', '  console.log(`${wip.name}`);\n'),
    'src/taken.mjs': loader(7, 'wip', '  const booking = id;\n  console.log(booking);\n'),
    'src/object.mjs': loader(8, 'wip', '  send({ wip });\n'),
    'src/twice.mjs': loader(9, 'wip').replace('const', 'let').replace('  return', '  wip = id;\n  return'),
    'src/acts.mjs': "import setup from './setup.mjs';\nexport const acts = 1;\n",
    'src/setup.mjs': 'export default 1;\n',
    'src/line.mjs': "import a from 'node:fs'; import b from 'node:os';\nconsole.log(a);\n",
  };
  const more = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`src/more${i}.mjs`, loader(i + 20, 'booking')]));
  const R = project({ ...USUAL, ...more, ...unsure });
  start(R);
  const names = gate(R, 'tidy', 'fix', 'names', 'write=yes').text;
  for (const [file, reason] of [['text', 'inside a text'], ['taken', 'already used'], ['object', 'field name'], ['twice', 'exactly one place']]) {
    assert.match(names, new RegExp(`src/${file}\\.mjs:2: wip to booking left for you: [^\\n]*${reason}`));
  }
  const imports = gate(R, 'tidy', 'fix', 'imports', 'write=yes').text;
  assert.match(imports, /src\/acts\.mjs:1: setup left for you: loading it may do something/);
  assert.match(imports, /src\/line\.mjs:1: b left for you: another import/);
  for (const [file, text] of Object.entries(unsure)) assert.equal(read(R, file), text);
});

test('tidy: an argument keeps its name in the call', () => {
  const R = project({ ...PYTHON, ...Object.fromEntries([1, 2, 3, 4].map((i) => [`src/a${i}.py`, `def show${i}(name):\n    booking = get_doc("Booking", name)\n    return booking.total + ${i}\n`])),
    'src/call.py': 'def send(name):\n    bk = get_doc("Booking", name)\n    print(bk.total, bk.bk)\n    return post(bk=bk)\n' });
  start(R);
  gate(R, 'tidy', 'fix', 'names', 'write=yes');
  assert.equal(read(R, 'src/call.py'), 'def send(name):\n    booking = get_doc("Booking", name)\n    print(booking.total, booking.bk)\n    return post(bk=booking)\n');
});

test('tidy: a Python import from another folder does not make this one safe to remove', () => {
  const keep = 'def keep():\n    return 1\n', load = 'from .shared import keep\n\nprint(1)\n';
  const R = project({ ...PYTHON, 'src/bills/shared.py': keep, 'src/rent/shared.py': keep,
    'src/bills/page.py': load, 'src/bills/other.py': 'from .shared import keep\n\nprint(keep())\n', 'src/rent/page.py': load });
  const { text } = gate(R, 'tidy', 'fix', 'imports');
  assert.match(text, /src\/bills\/page\.py:1: keep removed/);
  assert.match(text, /src\/rent\/page\.py:1: keep left for you: loading it may do something by itself/);
});
