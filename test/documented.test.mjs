// node --test test/documented.test.mjs : a document names everything the project says it must.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { G, commitNotes, project, read, write } from './helpers/project.mjs';

const PACKAGE = dirname(dirname(fileURLToPath(import.meta.url)));
const LIST = "console.log(['shop open', 'shop close', 'open.late'].join('\\n'));\n";
const FULL = '# Shop\nRun `shop open` or\n`shop\nclose`. The rule open.late.\n';
const ASKED = [{ doc: 'README.md', cmd: 'node list.mjs' }];

// A project whose settings ask for a complete document, with that document staged.
function shop(readme, documented = ASKED, list = LIST) {
  const root = project({ 'list.mjs': list });
  const settings = JSON.parse(read(root, '.claude/gate.json'));
  write(root, { '.claude/gate.json': JSON.stringify({ ...settings, documented, handoff: null }), 'README.md': readme });
  return root;
}
const refusalOf = (...given) => commitNotes(shop(...given)).refusal || '';

test('documented: a document that names everything passes', () => {
  assert.equal(refusalOf(FULL), '');
  assert.match(refusalOf(''), /does not name 3 of 3/);
});
test('documented: a missing name refuses the commit and is listed', () => {
  assert.match(refusalOf('Run shop open.\n'), /\[commit\.documented\] README\.md does not name 2 of 3: shop close, open\.late/);
  const many = "for (let day = 1; day <= 40; day += 1) console.log('shop day' + day);\n";
  assert.match(refusalOf('# Shop\n', ASKED, many), /does not name 40 of 40: shop day1, .*shop day30 and 10 more/);
});
test('documented: a longer word does not count as the name', () => {
  assert.match(refusalOf(FULL.replace('open.late', 'reopen.late open.later open.late.night')), /does not name 1 of 3: open\.late/);
  assert.match(refusalOf(FULL.replace('shop open', 'shop open-air')), /does not name 1 of 3: shop open/);
});
test('documented: the text being committed is what counts', () => {
  const root = shop('Run shop open.\n');
  writeFileSync(join(root, 'README.md'), FULL);
  assert.match(commitNotes(root).refusal || '', /does not name 2 of 3/);
  assert.equal(G.preBash(G.load(root), { tool_input: { command: 'git commit -am x' } }), null);
  write(root, {});
  assert.equal(commitNotes(root).refusal, null);
});
test('documented: a list that cannot be made refuses the commit', () => {
  assert.match(refusalOf(FULL, ASKED, "throw new Error('no shop here');\n"), /README\.md was not checked: "node list\.mjs" stopped.*no shop here/s);
  assert.match(refusalOf(FULL, ASKED, ''), /README\.md was not checked: "node list\.mjs" printed nothing/);
  assert.match(refusalOf(FULL, [{ doc: 'README.md' }]), /documented: each entry needs a doc and a cmd/);
  assert.match(refusalOf(FULL, { doc: 'README.md', cmd: 'node list.mjs' }), /documented: this setting is a list/);
  assert.match(refusalOf(FULL, [{ doc: 'GUIDE.md', cmd: 'node list.mjs' }]), /GUIDE\.md is not in this commit or the project/);
});
test('documented: a project without the setting sees nothing', () => {
  const root = project({ 'README.md': '# Shop\n' });
  assert.ok(G.RULE_IDS.includes('commit.documented'));
  assert.doesNotMatch(commitNotes(root).refusal || '', /documented/);
  assert.equal(refusalOf('# Shop\n', [], "throw new Error('must not run');\n"), '');
});
test('documented: a rule that is off runs no command, and one that warns lets the commit through', () => {
  const root = shop('# Shop\n');
  assert.match(commitNotes(root, 'commit.documented', 'warn').notes, /does not name 3 of 3/);
  assert.equal(commitNotes(root, 'commit.documented', 'warn').refusal, null);
  write(root, { 'list.mjs': "import { writeFileSync } from 'node:fs';\nwriteFileSync('was-run.txt', 'yes');\n" });
  assert.equal(commitNotes(root, 'commit.documented', 'off').refusal, null);
  assert.throws(() => read(root, 'was-run.txt'), /ENOENT/);
});
test('documented: the README names every command, rule and setting of the gate', () => {
  const run = spawnSync(process.execPath, ['scripts/facilities.mjs'], { cwd: PACKAGE, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const names = run.stdout.trim().split('\n');
  for (const known of ['gate tidy', 'commit.documented', '`documented`']) assert.ok(names.includes(known), known);
  assert.ok(G.RULE_IDS.every((rule) => names.includes(rule)));
  assert.deepEqual(G.namesLeftOut(readFileSync(join(PACKAGE, 'README.md'), 'utf8'), names), []);
});
