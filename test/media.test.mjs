import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { SCENES } from '../assets/video/scenes.mjs';
import { checkClaims } from '../assets/video/claims.mjs';

const reg = JSON.parse(readFileSync(new URL('../docs/gate/registry.json', import.meta.url), 'utf8').replace(/^﻿/, ''));

test('media: every scene claim cites a proven function', () => {
  assert.deepEqual(checkClaims(SCENES, reg), []);
});

test('media: an unproven claim is refused', () => {
  const fake = { functions: { 'a.ok': { status: 'proven' }, 'a.built': { status: 'built' } } };
  const p = checkClaims([{ id: 's', claims: ['a.ok', 'a.built', 'a.none'] }, { id: 'e', claims: [] }], fake);
  assert.deepEqual(p, ['s: a.built is built, not proven', 's: a.none is not in the registry', 'e: names no function']);
});

test('media: README poster links to the video', () => {
  const md = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const m = md.match(/<a href="(assets\/video\/[^"]+\.mp4)">\s*<img src="(assets\/video\/[^"]+\.(?:png|jpg))"/);
  assert.ok(m, 'README has <a href="assets/video/*.mp4"><img src="assets/video/*.png">');
  assert.ok(existsSync(new URL('../' + m[1], import.meta.url)), m[1] + ' exists');
  assert.ok(existsSync(new URL('../' + m[2], import.meta.url)), m[2] + ' exists');
});
