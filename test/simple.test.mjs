// node --test test/simple.test.mjs : new code does not repeat code that exists, on throwaway git repos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const HOME = mkdtempSync(join(tmpdir(), 'simplehome-'));
process.env.GATE_HOME = HOME;
process.env.GATE_MANAGED = join(HOME, 'no-managed.json');
delete process.env.GATE_AGENT; delete process.env.GATE_OK;
const G = await import('../gate.mjs');
const S = await import('../simple.mjs');
const git = (R, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@test.invalid', '-c', 'core.autocrlf=false', ...a], { cwd: R, encoding: 'utf8' });
const helper = (name) => `export function ${name}(rows) {\n  const paid = rows.filter((row) => row.paid);\n\n  return paid.reduce((sum, row) => sum + row.amount, 0);\n}\n`;
const long = (word) => `export const ${word} = '${'word '.repeat(40)}';\n`;
function repo(code) {
  const R = mkdtempSync(join(tmpdir(), 'simple-'));
  git(R, 'init', '-q');
  writeFileSync(join(R, 'package.json'), '{"name":"x","scripts":{"test":"node --test"}}');
  G.init(R); writeFileSync(join(R, 'a.mjs'), code);
  git(R, 'add', '-A'); git(R, 'commit', '-qm', 'base');
  return R;
}
const change = (R, file, text) => { writeFileSync(join(R, file), text); git(R, 'add', '-A'); };
const problems = (R) => G.simpleProblems(G.load(R));

test('simple: a copied function is reported with both places', () => {
  const R = repo(helper('paidTotal'));
  change(R, 'b.mjs', '// totals\n' + helper('sumPaid'));
  assert.deepEqual(problems(R), ['b.mjs:2: "sumPaid" repeats "paidTotal" at a.mjs:1; use that one']);
});
test('simple: a new line over 160 characters is reported', () => {
  const R = repo(helper('paidTotal'));
  change(R, 'b.mjs', '\n' + long('notice'));
  assert.deepEqual(problems(R), ['b.mjs:2: 225 characters; keep a line to 160']);
});
test('simple: copies and long lines that were already there are left alone', () => {
  const R = repo(helper('paidTotal') + helper('sumPaid') + long('notice'));
  change(R, 'a.mjs', helper('paidTotal') + helper('sumPaid') + long('notice') + 'export const later = 1;\n');
  assert.deepEqual(problems(R), []);
  change(R, 'a.mjs', helper('paidTotal')); change(R, 'b.mjs', helper('sumPaid') + long('notice'));
  assert.deepEqual(problems(R), [], 'moved to another file');
});
test('simple: tiny functions, markup and excused lines pass', () => {
  const R = repo('export function one() {\n  return 1;\n}\n');
  change(R, 'b.mjs', 'export function two() {\n  return 1;\n}\n' + long('notice').replace(';\n', '; // simple-ok: one message\n') + `<p class="${'px-2 '.repeat(50)}">\n`);
  assert.deepEqual(problems(R), []);
});
test('simple: python bodies end at the dedent, and a signature over several lines is read', () => {
  const text = 'def first(a,\n          b):\n    total = a + b\n    return total * 2\n\n\ndef second(a):\n    return a\n';
  assert.deepEqual(S.functionsIn(text, 'a.py').map((f) => [f.name, f.line, f.body.split('\n').length]), [['first', 1, 3], ['second', 7, 1]]);
});
test('simple: a commit warns by default and is refused once the project blocks', () => {
  const R = repo(helper('paidTotal'));
  change(R, 'b.mjs', helper('sumPaid'));
  const commit = { tool_input: { command: 'git commit -m x' } };
  const open = G.load(R); G.preBash(open, commit);
  assert.match((open.notes || []).join('\n'), /\[commit\.simple, warn\].*sumPaid/s);
  const strict = G.load(R); strict.adapter.rules = { ...strict.adapter.rules, 'commit.simple': 'block' };
  assert.match(G.preBash(strict, commit), /\[commit\.simple\].*sumPaid/s);
});
