// node --test test/longlogs.test.mjs : 0.26.1 a session log is read line by line, so its size never stops a check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, openSync, writeSync, closeSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.GATE_HOME = mkdtempSync(join(tmpdir(), 'fwhome-'));
const gate = await import('../gate.mjs');
const folder = mkdtempSync(join(tmpdir(), 'longlog-'));
const entry = (type, content, more = {}) => JSON.stringify({ type, message: { content, ...more } });
const call = (id, command) => ({ type: 'tool_use', id, name: 'Bash', input: { command } });

test('longlogs: a log too big for one text is still searched', () => {
  const log = join(folder, 'big.jsonl'), file = openSync(log, 'w');
  try {
    // the gap is one empty stretch of 600 MB: more than Node holds in one text, and quick to write
    const early = [entry('assistant', [call('a', 'gate rules commit.study'), call('b', 'run the suite')], { id: 'm1', usage: { input_tokens: 5 } }),
      entry('user', [{ type: 'tool_result', tool_use_id: 'b', content: 'suite: 12 passed' }]), ''].join('\n');
    const late = ['', entry('user', [{ type: 'tool_result', tool_use_id: 'b', is_error: true, content: 'Refused by rule commit.study: x' }]),
      entry('assistant', [], { id: 'm2', usage: { input_tokens: 7, cache_read_input_tokens: 90 } }), ''].join('\n');
    writeSync(file, early); writeSync(file, late, 600 * 1024 * 1024);
  } finally { closeSync(file); }
  try {
    assert.ok(statSync(log).size > 0x1fffffe8);
    assert.equal(gate.checkProof(folder, 'output "suite: 12 passed"', log), null);
    assert.match(gate.checkProof(folder, 'output "suite: 13 passed"', log), /no tool result/);
    assert.equal(gate.refusedInSession(log, 'commit.study'), true);
    assert.equal(gate.readRule(log, 'commit.study'), true);
    assert.equal(gate.lastContext(log), 97);
    const whole = gate.transcriptTokens(log, 0);
    assert.equal(whole.lines, 5); assert.equal(whole.t.input, 12);
  } finally { rmSync(log); }
});

test('longlogs: a line cut by a block comes out whole', () => {
  const log = join(folder, 'cut.jsonl'), lines = ['é€😀 one', '', 'two', 'last, no line end'];
  writeFileSync(log, lines.join('\n'));
  for (const block of [1, 2, 3, 5, 7, 4096]) {
    const read = [...gate.logLines(log, { block })];
    assert.deepEqual(read.map((line) => line.text), lines);
    const second = Buffer.byteLength(lines[0]) + 1;
    assert.deepEqual(read.map((line) => line.next), [second, second + 1, second + 5, null]);
    assert.deepEqual([...gate.logLines(log, { from: second, block })].map((line) => line.text), lines.slice(1));
  }
});

test('longlogs: a line past the limit is passed over', () => {
  const log = join(folder, 'wide.jsonl'); writeFileSync(log, `short\n${'x'.repeat(50)}\nafter\n`);
  for (const block of [4, 4096]) assert.deepEqual([...gate.logLines(log, { block, longest: 20 })].map((line) => line.text), ['short', '', 'after']);
});
