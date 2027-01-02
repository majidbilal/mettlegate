// Tests for config set type validation and load() non-array packs guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { load } from '../gate.mjs';
import { gate, newProject } from './project.mjs';

test('config: non-array packs is refused by config set and load', () => {
  const root = newProject();
  const refused = gate(root, 'config', 'set', 'packs', '[node-test]');
  assert.equal(refused.code, 1, 'PowerShell-stripped packs string must be refused');
  assert.match(refused.out, /JSON array/);
  const saved = JSON.parse(readFileSync(join(root, '.claude', 'gate.json'), 'utf8'));
  assert.ok(Array.isArray(saved.packs), 'gate.json packs must remain an array');

  const broken = { ...saved, packs: '[node-test]' };
  writeFileSync(join(root, '.claude', 'gate.json'), JSON.stringify(broken, null, 2));
  assert.throws(() => load(root), /must be a JSON array/);
});

test('config: valid packs array saves and loads cleanly', () => {
  const root = newProject();
  const updated = gate(root, 'config', 'set', 'packs', '["node-test"]');
  assert.equal(updated.code, 0, updated.out);
  const loaded = load(root);
  assert.ok(loaded.packs['node-test']);
});
