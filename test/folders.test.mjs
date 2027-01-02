// Tests for folders.mjs: clean folder structure enforcement, approval registry, and duplicate-responsibility file detection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { folderProblem, saveApprovedFolder, duplicateFileProblem, mkdirTargets, formatLayout, scaffoldLayout } from '../folders.mjs';

function makeTempProject() {
  const root = mkdtempSync(join(tmpdir(), 'mettlegate-folders-'));
  mkdirSync(join(root, 'src'), { recursive: true });
  mkdirSync(join(root, 'tests'), { recursive: true });
  writeFileSync(join(root, 'src/dateFormatter.js'), 'export const formatDate = (value) => String(value);\n');
  return root;
}

test('folders: existing or approved layout folder passes', () => {
  const root = makeTempProject();
  try {
    const packs = { 'node-web': { layout: { 'src/components': 'reusable UI components' } } };
    assert.equal(folderProblem(root, 'src/newModule.js', { packs: ['node-web'] }, packs), null);
    assert.equal(folderProblem(root, 'src/components/Button.js', { packs: ['node-web'] }, packs), null);
    const formatted = formatLayout(root, { packs: ['node-web'] }, packs);
    assert.match(formatted, /src\/components/);
    const created = scaffoldLayout(root, { packs: ['node-web'] }, packs);
    assert.deepEqual(created, ['src/components']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('folders: unapproved new folder is refused until approved', () => {
  const root = makeTempProject();
  try {
    const refusal = folderProblem(root, 'randomBucket/helper.js', {}, {});
    assert.ok(refusal);
    assert.match(refusal, /randomBucket/);
    assert.match(refusal, /gate folder approve/);
    assert.deepEqual(mkdirTargets('mkdir -p randomBucket/sub'), ['randomBucket/sub']);
    saveApprovedFolder(root, 'randomBucket', {
      purpose: 'isolated plugin fixtures',
      unlike: 'src',
      why: 'fixtures must stay separate from production bundle',
    });
    assert.equal(folderProblem(root, 'randomBucket/helper.js', {}, {}), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('folders: distinct new file passes', () => {
  const root = makeTempProject();
  try {
    assert.equal(duplicateFileProblem(root, 'src/invoiceCalculator.js', {}), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('folders: duplicate responsibility file is refused', () => {
  const root = makeTempProject();
  try {
    const refusal = duplicateFileProblem(root, 'src/dateUtils.js', {});
    assert.ok(refusal);
    assert.match(refusal, /dateFormatter\.js/);
    assert.match(refusal, /Extend/);
    assert.equal(duplicateFileProblem(root, 'src/dateUtils.js', { dateUtils: { unlike: 'dateFormatter', why: 'separate' } }), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
