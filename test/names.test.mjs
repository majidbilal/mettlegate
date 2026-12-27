// node --test test/names.test.mjs : new code uses the project's agreed words, on throwaway git repos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = mkdtempSync(join(tmpdir(), 'nameshome-'));
process.env.GATE_HOME = HOME;
process.env.GATE_MANAGED = join(HOME, 'no-managed.json');
delete process.env.GATE_AGENT; delete process.env.GATE_OK;
const G = await import('../gate.mjs');
const N = await import('../names.mjs');
const GATE = fileURLToPath(new URL('../gate.mjs', import.meta.url));
const GLOSSARY = '# Words\n\n| Word | Instead of | Allowed in | Meaning |\n|---|---|---|---|\n| bill | invoice | sales invoice | what a tenant owes |\n| buyer | customer, purchaser | | who buys a unit |\n';
const git = (R, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@test.invalid', '-c', 'core.autocrlf=false', ...a], { cwd: R, encoding: 'utf8' });
function repo({ glossary = GLOSSARY, code = 'export function firstThing() {}\n' } = {}) {
  const R = mkdtempSync(join(tmpdir(), 'names-'));
  git(R, 'init', '-q');
  writeFileSync(join(R, 'package.json'), '{"name":"x","scripts":{"test":"node --test"}}');
  G.init(R);
  if (glossary) { mkdirSync(join(R, 'docs'), { recursive: true }); writeFileSync(join(R, 'docs/GLOSSARY.md'), glossary); }
  writeFileSync(join(R, 'a.mjs'), code);
  git(R, 'add', '-A'); git(R, 'commit', '-qm', 'base');
  return R;
}
const change = (R, file, text) => { writeFileSync(join(R, file), text); git(R, 'add', '-A'); };
const problems = (R) => G.nameProblems(G.load(R));

test('names: a replaced word in a new function is reported with its place and the agreed word', () => {
  const R = repo();
  change(R, 'a.mjs', 'export function firstThing() {}\nexport const sendInvoices = async (to) => to;\n');
  assert.deepEqual(problems(R), ['a.mjs:2: "sendInvoices" says "invoice"; the agreed word is "bill"']);
});
test('names: a name under three letters is reported even with no glossary', () => {
  const R = repo({ glossary: null });
  change(R, 'a.mjs', 'export function firstThing() {}\nfunction _gl() {}\n');
  assert.deepEqual(problems(R), ['a.mjs:2: "_gl" is too short to say what it does']);
});
test('names: agreed words, an outside system\'s own name and an excused line pass', () => {
  const R = repo();
  change(R, 'a.mjs', 'function sendBill() {}\nfunction readSalesInvoices() {}\nfunction customerHook() {} // name-ok: the library calls it by this name\n');
  assert.deepEqual(problems(R), []);
});
test('names: old code that is edited or moved to another file is left alone', () => {
  const R = repo({ code: 'export function oldInvoice() {}\nexport function moveCustomer() {}\n' });
  change(R, 'b.mjs', 'export function moveCustomer() {}\n');
  change(R, 'a.mjs', 'export function oldInvoice(limit) { return limit; }\n');
  assert.deepEqual(problems(R), []);
});
test('names: python, go, kotlin and vue definitions are read; calls and text are not', () => {
  const found = (line, file) => N.definedName(line, file);
  assert.equal(found('    async def get_bill(name):', 'a.py'), 'get_bill');
  assert.equal(found('func (s *Store) GetBill() error {', 'a.go'), 'GetBill');
  assert.equal(found('private suspend fun getBill(): Bill {', 'A.kt'), 'getBill');
  assert.equal(found('const openBill = () => go()', 'A.vue'), 'openBill');
  assert.equal(found('  invoice(customer)', 'a.py'), null);
  assert.equal(found('def invoice', 'notes.md'), null);
});
test('names: a large commit is still read in full', () => {
  const R = repo();
  change(R, 'big.mjs', '// filler line to make the diff long\n'.repeat(60000) + 'function lastCustomer() {}\n');
  assert.deepEqual(problems(R), ['big.mjs:60001: "lastCustomer" says "customer"; the agreed word is "buyer"']);
});
test('names: a commit is only warned by default and refused once the project blocks', () => {
  const R = repo();
  change(R, 'a.mjs', 'function sendInvoice() {}\n');
  const first = G.load(R); G.preBash(first, { tool_input: { command: 'git commit -m x' } });
  assert.match((first.notes || []).join('\n'), /\[commit\.names, warn\].*sendInvoice/s);
  const strict = G.load(R); strict.adapter.rules = { ...strict.adapter.rules, 'commit.names': 'block' };
  assert.match(G.preBash(strict, { tool_input: { command: 'git commit -m x' } }), /\[commit\.names\].*sendInvoice/s);
});
test('names: gate names lists the staged problems, and --all counts old code too', () => {
  const R = repo({ code: 'export function oldInvoice() {}\n' });
  const run = (...a) => { const env = { ...process.env, GATE_HOME: HOME }; return spawnSync(process.execPath, [GATE, 'names', ...a], { cwd: R, encoding: 'utf8', env }); };
  const staged = run(); assert.equal(staged.status, 0); assert.match(staged.stdout, /2 agreed word\(s\).*\n0 name\(s\)/);
  const all = run('--all'); assert.equal(all.status, 1); assert.match(all.stdout, /a\.mjs:1: "oldInvoice"/); assert.match(all.stdout, /1 name\(s\)/);
});
test('names: a secret at the end of a large commit is still refused', () => {
  const R = repo();
  const key = ['AKIA', 'Q7RZ2MHT', '9WBXK4LD'].join('');
  change(R, 'big.mjs', '// filler line to make the diff long\n'.repeat(60000) + `const awsKey = '${key}';\n`);
  assert.equal(G.stagedSecrets(G.load(R)).length > 0, true);
});
test('names: a call on a variable named functions is not a definition', () => {
  assert.equal(N.definedName('    functions.push({ name });', 'a.mjs'), null);
  assert.equal(N.definedName('function* eachRow() {', 'a.mjs'), 'eachRow');
});
