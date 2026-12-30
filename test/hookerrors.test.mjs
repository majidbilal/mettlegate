// node --test test/hookerrors.test.mjs : 0.26.1 an error inside gate never lets a call through unchecked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { G, project } from './helpers/project.mjs';

// a folder in place of the session log: it exists, and reading it is an error
function brokenLog() {
  const root = project({});
  const context = G.load(root);
  context.state.active = { id: 'adhoc', at: '2026-01-01T00:00', budget: 1000 };
  mkdirSync(dirname(context.statePath), { recursive: true });
  writeFileSync(context.statePath, JSON.stringify(context.state));
  return { cwd: root, session_id: 's1', transcript_path: root };
}

test('hookerrors: an edit or command gate could not check is refused with the error', () => {
  const input = brokenLog();
  const command = G.hookCore('pre-bash', { ...input, tool_input: { command: 'npm run build' } });
  assert.equal(command.code, 2); assert.match(command.err, /could not check this call: .*EISDIR/);
  const edit = G.hookCore('pre-edit', { ...input, tool_input: { file_path: `${input.cwd}/src/a.js`, content: 'x' } });
  assert.equal(edit.code, 2); assert.match(edit.err, /could not check this call/);
});

test('hookerrors: reading and gate itself still work so the fault can be mended', () => {
  const input = brokenLog();
  for (const command of ['git status', 'gate status']) assert.equal(G.hookCore('pre-bash', { ...input, tool_input: { command } }).code, 0);
});

test('hookerrors: a turn end that could not be counted says so and does not hold the session', () => {
  const ended = G.hookCore('stop', brokenLog());
  assert.equal(ended.code, 0); assert.match(JSON.parse(ended.out).systemMessage, /could not finish its stop check: .*EISDIR/);
});

test('hookerrors: a call that arrives as broken text is refused, for every agent', () => {
  const gateFile = fileURLToPath(new URL('../gate.mjs', import.meta.url));
  const send = (input, agent) => spawnSync(process.execPath, [gateFile, 'hook', 'pre-bash', `--from=${agent}`], { input, encoding: 'utf8', env: process.env });
  for (const input of ['{"tool_input": {"comm', 'null']) {
    const claude = send(input, 'claude');
    assert.equal(claude.status, 2); assert.match(claude.stderr, /could not check this call/);
    for (const agent of ['gemini', 'codex', 'antigravity']) {
      const answer = send(input, agent);
      assert.match(answer.stdout + answer.stderr, /could not check this call/, agent);
    }
  }
});
