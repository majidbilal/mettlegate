// node --test test/safecalls.test.mjs : money is not taken twice, and an outside service that never answers is planned for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gate, newProject } from './project.mjs';

const outside = () => import('../outside.mjs');
const criterion = (id, kind) => ({ id, kind, text: 'Given a bill When it is paid Then it closes', test: `node-test:test/pay.test.mjs::${id}` });
const money = (fields = {}) => ({ data: ['money'], expected: 'docs/rent.md', criteria: [criterion('c1', 'happy'), criterion('c2', 'audit')], ...fields });
const write = (root, path, text) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text); };
const startOf = (pay, files = {}) => {
  const root = newProject({ functions: { pay } });
  for (const [path, text] of Object.entries(files)) write(root, path, text);
  const start = gate(root, 'start', 't1');
  assert.equal(start.code, 0, start.out);
  return start.out;
};

test('safecalls: a money function with no repeat test is reported', () => {
  assert.match(startOf(money()), /\[spec\.repeat, warn\] pay: .*sent twice/);
});
test('safecalls: a repeat test or a stated reason clears it', () => {
  const twice = money({ criteria: [...money().criteria, criterion('c3', 'repeat')] });
  assert.doesNotMatch(startOf(twice), /spec\.repeat/);
  const root = newProject({ functions: { pay: money() } });
  assert.equal(gate(root, 'spec', 'pay', 'norepeat=only reads').code, 0);
  const start = gate(root, 'start', 't1');
  assert.equal(start.code, 0, start.out);
  assert.doesNotMatch(start.out, /spec\.repeat/);
});
test('safecalls: shipped functions and functions without money are left alone', () => {
  assert.match(startOf(money()), /spec\.repeat/);
  assert.doesNotMatch(startOf({}), /spec\.repeat/);
  assert.doesNotMatch(startOf(money({ status: 'shipped', code: ['package.json'] })), /spec\.repeat/);
});
test('safecalls: the start is refused once the project blocks repeat', () => {
  const root = newProject({ functions: { pay: money() }, settings: { rules: { 'spec.repeat': 'block' } } });
  const refused = gate(root, 'start', 't1');
  assert.equal(refused.code, 1);
  assert.match(refused.out, /pay: .*sent twice/);
});

const PAID = "export const pay = () => fetch('https://bank.example/pay');\n";
test('safecalls: code that calls an outside service needs an outage test', () => {
  assert.match(startOf({ code: ['src/pay.mjs'] }, { 'src/pay.mjs': PAID }), /\[spec\.outage, warn\] pay: .*never answers/);
  assert.doesNotMatch(startOf({ code: ['src/pay.mjs'] }, { 'src/pay.mjs': "export const pay = () => fetch('/api/pay');\n" }), /spec\.outage/);
});
test('safecalls: a planned outside service needs an outage test', () => {
  const root = newProject();
  assert.equal(gate(root, 'spec', 'pay', 'outside=the bank').code, 0);
  assert.match(gate(root, 'start', 't1').out, /\[spec\.outage, warn\] pay: .*never answers/);
});
test('safecalls: an outage test or a stated reason clears it', () => {
  const planned = { outside: 'the bank' };
  assert.match(startOf(planned), /spec\.outage/);
  assert.doesNotMatch(startOf({ ...planned, criteria: [criterion('c1', 'happy'), criterion('c2', 'outage')] }), /spec\.outage/);
  assert.doesNotMatch(startOf({ ...planned, nooutage: 'a nightly job that runs again' }), /spec\.outage/);
});

const git = (root, ...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@test.invalid', ...args], { cwd: root, encoding: 'utf8' });
function changedProject(before, after) {
  const root = newProject();
  write(root, 'src/pay.mjs', before);
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'base');
  write(root, 'src/pay.mjs', after);
  git(root, 'add', '-A');
  return root;
}
test('safecalls: a new outside call with no time limit is reported at commit', async () => {
  const { load, preBash } = await import('../gate.mjs');
  const root = changedProject('// pays\n', `// pays\n${PAID}`);
  const commit = { tool_input: { command: 'git commit -m x' }, cwd: root };
  const open = load(root); preBash(open, commit);
  assert.match((open.notes || []).join('\n'), /\[commit\.timeout, warn\][\s\S]*src\/pay\.mjs:2: .*no time limit/);
  const strict = load(root); strict.adapter.rules = { ...strict.adapter.rules, 'commit.timeout': 'block' };
  assert.match(preBash(strict, commit), /\[commit\.timeout\].*src\/pay\.mjs:2/);
  const listed = gate(root, 'timeouts');
  assert.equal(listed.code, 1);
  assert.match(listed.out, /src\/pay\.mjs:2/);
});
test('safecalls: a time limit on any line of the call clears it', async () => {
  const { outsideCalls } = await outside();
  const limited = (text, file) => outsideCalls(text, file).map((call) => call.limited);
  assert.deepEqual(limited('requests.post(\n  url,\n  json={"a": (1, 2)},\n)\n', 'a.py'), [false]);
  assert.deepEqual(limited('requests.post(\n  url,\n  json={"a": (1, 2)},\n  timeout=10,\n)\n', 'a.py'), [true]);
  assert.deepEqual(limited('requests.get(url)\nrequests.get(url, timeout=5)\n', 'a.py'), [false, true]);
  assert.deepEqual(limited('requests.get("https://x.example/a)b", timeout=5)\n', 'a.py'), [true]);
  assert.deepEqual(limited("fetch('https://x.example', { signal: AbortSignal.timeout(5000) })", 'a.mjs'), [true]);
  assert.deepEqual(limited('requests.get(url)  # timeout-ok: the caller sets a socket limit\n', 'a.py'), [true]);
  assert.deepEqual(limited('requests.get(url)  # timeout-ok:\n', 'a.py'), [false]);
  assert.deepEqual(limited('requests.get("https://x.example/?timeout=5")\n', 'a.py'), [false]);
});
test('safecalls: an untouched call is left alone', () => {
  const root = changedProject(PAID, `${PAID}export const total = 1;\n`);
  const listed = gate(root, 'timeouts');
  assert.equal(listed.code, 0, listed.out);
  assert.doesNotMatch(listed.out, /pay\.mjs/);
});
test('safecalls: calls that stay inside the project are not outside calls', async () => {
  const { outsideCalls } = await outside();
  const found = (text, file) => outsideCalls(text, file).length;
  assert.equal(found("fetch('/api/pay'); fetch(url); prefetch('https://x.example')", 'a.mjs'), 0);
  assert.equal(found("// fetch('https://x.example')\n", 'a.mjs'), 0);
  assert.equal(found('# requests.get(url)\nmy_requests.get(url)\nself.requests.get(url)\n', 'a.py'), 0);
  assert.equal(found('note = "requests.get(url)"\n', 'a.py'), 0);
  assert.equal(found('requests.get(url)\n', 'a.mjs'), 0);
  assert.equal(found('urllib.request.urlopen(url)\nsmtplib.SMTP(host)\n', 'a.py'), 2);
  assert.equal(found("axios.post('https://x.example', body); https.get(address, done)", 'a.ts'), 2);
});
test('safecalls: every call can be listed', () => {
  const root = changedProject(PAID, `${PAID}export const total = 1;\n`);
  const listed = gate(root, 'timeouts', '--all');
  assert.equal(listed.code, 1);
  assert.match(listed.out, /src\/pay\.mjs:1: .*no time limit/);
  assert.match(listed.out, /1 outside call\(s\)/);
});
