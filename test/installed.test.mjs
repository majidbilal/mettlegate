// The installed copy must be the framework in this repo: every module and pack it ships, and nothing about packs added for other stacks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import * as framework from '../gate.mjs';

// A folder that holds these files: { "names.mjs": "text" }.
function folderWith(files) {
  const folder = mkdtempSync(join(tmpdir(), 'gate-copy-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
  return folder;
}

const SHIPPED = { 'gate.mjs': 'main', 'names.mjs': 'names', 'packs/python/pack.json': '{}', 'packs/python/run.py': 'run' };

test('a pack added for another stack does not make the installed copy differ', () => {
  const installed = folderWith({ ...SHIPPED, 'packs/flutter/pack.json': '{"name":"flutter"}' });
  assert.equal(framework.differsFromInstalled(folderWith(SHIPPED), installed), false);
});

test('an installed copy with an older module or pack file differs', () => {
  const source = folderWith(SHIPPED);
  for (const name of Object.keys(SHIPPED)) {
    assert.equal(framework.differsFromInstalled(source, folderWith({ ...SHIPPED, [name]: 'older' })), true, name);
  }
  const { 'names.mjs': missing, ...withoutNames } = SHIPPED;
  assert.equal(framework.differsFromInstalled(source, folderWith(withoutNames)), true, `${missing} is not there`);
});

test('line ends alone are no difference', () => {
  const source = folderWith({ ...SHIPPED, 'names.mjs': 'one\ntwo' });
  assert.equal(framework.differsFromInstalled(source, folderWith({ ...SHIPPED, 'names.mjs': 'one\r\ntwo' })), false);
});
