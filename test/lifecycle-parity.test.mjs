// Tests for lifecycle parity: manifest services enforcement, cross-project catalog sync, and single-author commit enforcement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ensureServicesDoc, manifestServicesProblem, syncServicesCatalog, authorProblem } from '../lifecycle.mjs';

test('lifecycle: updated services doc passes and syncs catalog', () => {
  const root = mkdtempSync(join(tmpdir(), 'mettlegate-lifecycle-'));
  try {
    const created = ensureServicesDoc(root, {});
    assert.equal(created, 'docs/TOOLS_AND_SERVICES.md');
    assert.equal(manifestServicesProblem(root, {}, ['package.json', 'docs/TOOLS_AND_SERVICES.md']), null);
    const catalogPath = join(root, 'catalog', 'services-catalog.md');
    assert.equal(syncServicesCatalog(root, {}, catalogPath), true);
    assert.match(readFileSync(catalogPath, 'utf8'), /Tools, Applications & Services/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('lifecycle: manifest edit without services doc update is refused', () => {
  const root = mkdtempSync(join(tmpdir(), 'mettlegate-lifecycle-'));
  try {
    ensureServicesDoc(root, {});
    const refusal = manifestServicesProblem(root, {}, ['package.json', 'src/index.js']);
    assert.ok(refusal);
    assert.match(refusal, /TOOLS_AND_SERVICES\.md/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('lifecycle: clean commit by configured author passes', () => {
  assert.equal(authorProblem('git commit -m "Add feature"', 'majidbilal', 'majidbilal'), null);
});

test('lifecycle: Co-Authored-By trailer or wrong author is refused', () => {
  const coAuthorRefusal = authorProblem('git commit -m "Fix\n\nCo-Authored-By: Claude <noreply@anthropic.com>"', 'majidbilal', 'majidbilal');
  assert.ok(coAuthorRefusal);
  assert.match(coAuthorRefusal, /Co-Authored-By/);
  const wrongAuthorRefusal = authorProblem('git commit -m "Fix"', 'majidbilal', 'Other Dev');
  assert.ok(wrongAuthorRefusal);
  assert.match(wrongAuthorRefusal, /majidbilal/);
});
