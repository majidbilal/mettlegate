// Tests for ponytail.mjs: lazy-senior-dev ladder levels and speculative dependency guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ponytailBanner, ponytailLevel, dependencyProblem, saveApprovedDep } from '../ponytail.mjs';

test('ponytail: ladder returns guidance for lite, full, ultra, and empty for off', () => {
  assert.equal(ponytailLevel({}), 'full');
  assert.equal(ponytailBanner('off'), '');
  assert.match(ponytailBanner('lite'), /Mode lite/);
  assert.match(ponytailBanner('full'), /Does it need to exist/);
  assert.match(ponytailBanner('ultra'), /push back/);
});

test('ponytail: unjustified new dependency is refused', () => {
  const root = mkdtempSync(join(tmpdir(), 'mettlegate-ponytail-'));
  try {
    const beforeText = JSON.stringify({ name: 'app', dependencies: {} });
    const afterText = JSON.stringify({ name: 'app', dependencies: { 'left-pad': '^1.0.0' } });
    const refusal = dependencyProblem(root, 'package.json', beforeText, afterText, '', { ponytail: 'full' });
    assert.ok(refusal);
    assert.match(refusal, /left-pad/);
    assert.match(refusal, /gate dep approve/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('ponytail: approved or justified dependency passes', () => {
  const root = mkdtempSync(join(tmpdir(), 'mettlegate-ponytail-'));
  try {
    const beforeText = JSON.stringify({ name: 'app', dependencies: {} });
    const afterText = JSON.stringify({ name: 'app', dependencies: { pg: '^8.0.0' } });
    assert.equal(dependencyProblem(root, 'package.json', beforeText, afterText, 'uses pg client for Postgres queries', { ponytail: 'full' }), null);
    saveApprovedDep(root, 'pg', 'native Postgres wire protocol driver required');
    assert.equal(dependencyProblem(root, 'package.json', beforeText, afterText, '', { ponytail: 'full' }), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
