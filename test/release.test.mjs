// node --test test/release.test.mjs : what is published is complete, and the README describes it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RULE_DEFAULT, VERSION } from '../gate.mjs';

const ROOT = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const modulesLoadedBy = (path) => [...read(path).matchAll(/from '\.\/([\w-]+\.mjs)'/g)].map((found) => found[1]);
const NEW_RULES = ['commit.simple', 'start.questions', 'start.size', 'spec.screen', 'spec.expected', 'close.design'];

test('release: every module gate.mjs loads is in the package', () => {
  const { files, version } = JSON.parse(read('package.json'));
  const loaded = new Set(['gate.mjs']);
  for (const module of loaded) modulesLoadedBy(module).forEach((name) => loaded.add(name));
  assert.ok(loaded.size > 5, 'the test found the modules');
  assert.deepEqual([...loaded].filter((name) => !files.includes(name)), []);
  assert.equal(version, VERSION);
});
test('release: the name rules block, for an edit and for a commit', () => {
  const readme = read('README.md');
  for (const id of ['edit.names', 'commit.names', 'test.first']) {
    assert.equal(RULE_DEFAULT[id] ?? 'block', 'block', id);
    assert.ok(readme.includes(`\`${id}\``), `${id} is in the README`);
  }
});
test('release: each new rule warns by default and is in the README', () => {
  const readme = read('README.md');
  for (const id of NEW_RULES) {
    assert.equal(RULE_DEFAULT[id], 'warn', id);
    assert.ok(readme.includes(`\`${id}\``), `${id} is in the README`);
  }
  assert.ok(readme.includes(`Version ${VERSION}.`), 'the README names this version');
});
