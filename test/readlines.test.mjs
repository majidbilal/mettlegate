// readLines keeps a repeated line at its last place, so "latest fact wins" survives pass, fail, pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readLines, readFacts, factKey } from '../gate.mjs';

test('a repeated pass after a fail is the latest fact', () => {
  const p = join(mkdtempSync(join(tmpdir(), 'rl-')), 'evidence.jsonl');
  const f = (ok) => JSON.stringify({ fn: 'a.b', c: 'c1', ch: 'x', h: 'y', pack: 'p', ok });
  writeFileSync(p, [f(true), f(false), f(true)].join('\r\n') + '\n');
  assert.deepEqual(readLines(p).map((l) => JSON.parse(l).ok), [false, true]);
  const m = new Map(); for (const x of readFacts(p)) m.set(factKey(x), x);
  assert.equal(m.get('a.b|c1|x|y|p').ok, true);
});
