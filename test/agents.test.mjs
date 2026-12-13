// node --test test/agents.test.mjs : the v0.14.0 agent adapters (Gemini CLI, Codex, Antigravity) and the git-hook fallback, on throwaway folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = mkdtempSync(join(tmpdir(), 'agenthome-'));
process.env.GATE_HOME = HOME;
process.env.GATE_MANAGED = join(HOME, 'no-managed.json');
delete process.env.GATE_AGENT; delete process.env.GATE_OK;
const G = await import('../gate.mjs');
const A = await import('../agents.mjs');
const GATE = fileURLToPath(new URL('../gate.mjs', import.meta.url));
const SWITCHES = ['CLAUDE_TOKEN_GUARD', 'CLAUDE_HANDOFF_GUARD', 'CLAUDE_SECURITY_GUARD', 'CLAUDE_BUILD_GUARD', 'CLAUDE_DOCS_GUARD', 'GATE_OK'];
const env = (extra = {}) => { const e = { ...process.env, GATE_HOME: HOME, GATE_MANAGED: join(HOME, 'no-managed.json'), ...extra }; for (const k of SWITCHES) if (!(k in extra)) delete e[k]; delete e.GATE_AGENT; return e; };
const cli = (cwd, ...a) => spawnSync(process.execPath, [GATE, ...a], { cwd, encoding: 'utf8', env: env() });
const hookFrom = (from, which, input) => spawnSync(process.execPath, [GATE, 'hook', which, `--from=${from}`], { input: JSON.stringify(input), encoding: 'utf8', env: env() });
const dir = () => mkdtempSync(join(tmpdir(), 'agentdir-'));
function gated() {
  const R = dir(); mkdirSync(join(R, '.git'));
  writeFileSync(join(R, 'package.json'), '{"name":"x","scripts":{"test":"node --test"}}');
  G.init(R); writeFileSync(join(R, 'docs/ACTORS.md'), '| Actor | What they do |\n|---|---|\n| Owner | runs the project |\n'); return R;
}

// ---------- input ----------
test('input: shell calls from each agent read the same', () => {
  const g = A.readCall('gemini', { session_id: 's1', cwd: '/w', tool_name: 'run_shell_command', tool_input: { command: 'npm test', dir_path: 'sub' } });
  assert.deepEqual(g, { cwd: '/w/sub', session_id: 's1', kind: 'shell', command: 'npm test' });
  const c = A.readCall('codex', { session_id: 's2', cwd: '/w', tool_name: 'Bash', tool_input: { command: 'npm test' } });
  assert.deepEqual(c, { cwd: '/w', session_id: 's2', kind: 'shell', command: 'npm test' });
  const a = A.readCall('antigravity', { conversationId: 's3', cwd: '', workspacePaths: ['/w'], toolCall: { id: '1', name: 'run_command', args: { CommandLine: 'npm test', Cwd: '/w' } } });
  assert.deepEqual(a, { cwd: '/w', session_id: 's3', kind: 'shell', command: 'npm test' });
  assert.deepEqual(A.claudeInputs(c), [{ cwd: '/w', session_id: 's2', tool_name: 'Bash', tool_input: { command: 'npm test' } }]);
  assert.equal(A.readCall('gemini', { cwd: 'D:/w', tool_name: 'run_shell_command', tool_input: { command: 'ls', dir_path: 'C:/x' } }).cwd, 'C:/x', 'an absolute dir_path is kept');
});

test('input: edits from each agent name their files', () => {
  assert.deepEqual(A.readCall('gemini', { cwd: '/w', tool_name: 'replace', tool_input: { file_path: '/w/a.mjs', old_string: 'a', new_string: 'b' } }).files, ['/w/a.mjs']);
  assert.deepEqual(A.readCall('gemini', { cwd: '/w', tool_name: 'write_file', tool_input: { file_path: '/w/b.mjs', content: '' } }).files, ['/w/b.mjs']);
  const patch = '*** Begin Patch\n*** Add File: src/new.mjs\n+x\n*** Update File: src/old.mjs\n*** Move to: src/moved.mjs\n@@\n-a\n+b\n*** Delete File: gone.mjs\n*** End Patch\n';
  const c = A.readCall('codex', { cwd: '/w', tool_name: 'apply_patch', tool_input: { command: patch } });
  assert.deepEqual(c.files, ['src/new.mjs', 'src/old.mjs', 'src/moved.mjs', 'gone.mjs']);
  assert.equal(A.claudeInputs(c).length, 4, 'one gate check per file');
  assert.deepEqual(A.readCall('antigravity', { conversationId: 'c', workspacePaths: ['/w'], toolCall: { name: 'edit_file', args: { Path: '/w/a.mjs', Target: 'a', Replacement: 'b' } } }).files, ['/w/a.mjs']);
  assert.deepEqual(A.readCall('antigravity', { conversationId: 'c', workspacePaths: ['/w'], toolCall: { name: 'write_file', args: { Path: '/w/c.mjs', Content: '' } } }).files, ['/w/c.mjs']);
});

test('input: an unchecked tool gives nothing', () => {
  assert.equal(A.readCall('gemini', { tool_name: 'read_file', tool_input: { file_path: '/w/a' } }), null);
  assert.equal(A.readCall('codex', { tool_name: 'mcp__x__y', tool_input: {} }), null);
  assert.equal(A.readCall('codex', { tool_name: 'apply_patch', tool_input: { command: 'no files here' } }), null);
  assert.equal(A.readCall('antigravity', { toolCall: { name: 'read_file', args: { Path: '/w/a' } } }), null);
  assert.equal(A.readCall('gemini', { tool_name: 'write_file', tool_input: {} }), null);
  assert.deepEqual(A.claudeInputs(null), []);
  const r = hookFrom('gemini', 'pre-edit', { cwd: dir(), tool_name: 'read_file', tool_input: { file_path: 'x' } });
  assert.equal(r.status, 0); assert.deepEqual(JSON.parse(r.stdout), {});
});

// ---------- output ----------
test('output: a refusal in each agent form', () => {
  const no = { code: 2, out: '', err: 'Build framework: no task is open\n' };
  assert.deepEqual(A.answer('gemini', 'pre-edit', no), { code: 2, out: '', err: no.err });
  assert.deepEqual(A.answer('codex', 'pre-bash', no), { code: 2, out: '', err: no.err });
  const ag = A.answer('antigravity', 'pre-edit', no);
  assert.equal(ag.code, 0, 'Antigravity reads a JSON decision, not an exit code');
  assert.deepEqual(JSON.parse(ag.out), { decision: 'deny', reason: 'Build framework: no task is open' });
  const two = A.firstAnswer([{ code: 0, out: '', err: '' }, no]);
  assert.equal(two.code, 2, 'one refused file refuses the whole patch');
});

test('output: allow and session brief in each agent form', () => {
  const note = { code: 0, out: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: 'warn: a note' } }), err: '' };
  assert.deepEqual(JSON.parse(A.answer('gemini', 'pre-bash', note).out), { systemMessage: 'warn: a note' });
  assert.equal(A.answer('codex', 'pre-bash', note).out, note.out, 'Codex reads the Claude form');
  assert.deepEqual(JSON.parse(A.answer('antigravity', 'pre-bash', note).out), { decision: 'allow', reason: 'warn: a note' });
  assert.deepEqual(JSON.parse(A.answer('antigravity', 'pre-bash', { code: 0, out: '', err: '' }).out), { decision: 'allow' });
  assert.deepEqual(JSON.parse(A.answer('gemini', 'pre-edit', { code: 0, out: '', err: '' }).out), {}, 'Gemini stdout is JSON only');
  const brief = { code: 0, out: 'gate: open task t1\n', err: '' };
  for (const a of ['gemini', 'codex']) assert.deepEqual(JSON.parse(A.answer(a, 'session', brief).out), { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: 'gate: open task t1' } });
  assert.deepEqual(JSON.parse(A.answer('antigravity', 'session', brief).out), { injectSteps: [{ systemMessage: { systemMessage: 'gate: open task t1' } }] });
  assert.deepEqual(A.answer('claude', 'session', brief), brief);
  const joined = A.firstAnswer([note, note, { code: 0, out: JSON.stringify({ hookSpecificOutput: { additionalContext: 'second' } }), err: '' }]);
  assert.equal(JSON.parse(joined.out).hookSpecificOutput.additionalContext, 'warn: a note\nsecond');
});

test('output: end of turn in each agent form', () => {
  const block = { code: 0, out: JSON.stringify({ decision: 'block', reason: 'prove t1 first' }), err: '' };
  assert.deepEqual(JSON.parse(A.answer('gemini', 'stop', block).out), { decision: 'deny', reason: 'prove t1 first' });
  assert.equal(A.answer('codex', 'stop', block).out, block.out);
  assert.deepEqual(JSON.parse(A.answer('antigravity', 'stop', block).out), { decision: 'continue', reason: 'prove t1 first' });
  assert.deepEqual(JSON.parse(A.answer('antigravity', 'stop', block, { continuationActive: true }).out), { decision: 'allow' }, 'no second forced turn');
  assert.deepEqual(JSON.parse(A.answer('gemini', 'stop', { code: 0, out: '', err: '' }).out), {});
  assert.deepEqual(A.claudeEvent('antigravity', { conversationId: 'c', workspacePaths: ['/w'], continuationActive: true, transcriptPath: '/t' }), { cwd: '/w', session_id: 'c', stop_hook_active: true });
  assert.deepEqual(A.claudeEvent('gemini', { session_id: 's', cwd: '/w', stop_hook_active: false, transcript_path: '/t' }), { cwd: '/w', session_id: 's', stop_hook_active: false }, 'another agent\'s transcript is not read');
});

// ---------- hook ----------
test('hook: an untasked code edit is refused under each agent', () => {
  const R = gated(); writeFileSync(join(R, 'a.mjs'), 'export const a = 1;\n');
  const claude = spawnSync(process.execPath, [GATE, 'hook', 'pre-edit'], { input: JSON.stringify({ cwd: R, tool_input: { file_path: join(R, 'a.mjs') } }), encoding: 'utf8', env: env() });
  assert.equal(claude.status, 2, claude.stdout + claude.stderr);
  const g = hookFrom('gemini', 'pre-edit', { cwd: R, tool_name: 'replace', tool_input: { file_path: join(R, 'a.mjs'), old_string: '1', new_string: '2' } });
  assert.equal(g.status, 2); assert.equal(g.stderr, claude.stderr, 'the same refusal as Claude Code');
  const c = hookFrom('codex', 'pre-edit', { cwd: R, tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Update File: a.mjs\n@@\n-1\n+2\n*** End Patch' } });
  assert.equal(c.status, 2); assert.equal(c.stderr, claude.stderr, 'a relative patch path resolves from cwd');
  const a = hookFrom('antigravity', 'pre-edit', { conversationId: 'c', cwd: '', workspacePaths: [R], toolCall: { name: 'edit_file', args: { Path: join(R, 'a.mjs') } } });
  assert.equal(a.status, 0); const d = JSON.parse(a.stdout);
  assert.equal(d.decision, 'deny'); assert.equal(d.reason, claude.stderr.trim());
  const u = hookFrom('nobody', 'pre-edit', {}); assert.equal(u.status, 0); assert.match(u.stderr, /unknown agent nobody/);
});

test('hook: a harmless shell call passes under Codex', () => {
  const R = gated();
  const c = hookFrom('codex', 'pre-bash', { cwd: R, session_id: 's', tool_name: 'Bash', tool_input: { command: 'git status' } });
  assert.equal(c.status, 0, c.stderr); assert.equal(c.stderr, '');
  const a = hookFrom('antigravity', 'pre-bash', { conversationId: 'c', workspacePaths: [R], toolCall: { name: 'run_command', args: { CommandLine: 'git status' } } });
  assert.equal(JSON.parse(a.stdout).decision, 'allow');
  const s = hookFrom('codex', 'session', { cwd: R, session_id: 's', source: 'startup' });
  assert.equal(s.status, 0); assert.equal(JSON.parse(s.stdout).hookSpecificOutput.hookEventName, 'SessionStart');
  const st = hookFrom('gemini', 'stop', { cwd: R, session_id: 's', stop_hook_active: false });
  assert.equal(st.status, 0); JSON.parse(st.stdout);
});

// ---------- install ----------
const AH = () => mkdtempSync(join(tmpdir(), 'agentuser-'));
const inst = (home, ...a) => spawnSync(process.execPath, [GATE, 'install', ...a, '--yes'], { cwd: dir(), encoding: 'utf8', env: { ...env(), GATE_AGENT_HOME: home, CODEX_HOME: '' } });
const rd = (p) => JSON.parse(readFileSync(p, 'utf8'));
test('install: each agent gets its hooks', () => {
  const home = AH(); const r = inst(home, '--agent=gemini,codex,antigravity');
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /trust the mettlegate entries/);
  const g = rd(join(home, '.gemini/settings.json')).hooks;
  assert.deepEqual(g.BeforeTool.map((h) => h.matcher), ['run_shell_command', 'write_file|replace']);
  assert.match(g.BeforeTool[0].hooks[0].command, /gate\.mjs" hook pre-bash --from=gemini$/);
  assert.equal(g.BeforeTool[0].hooks[0].timeout, 900000, 'Gemini times in ms'); assert.ok(g.AfterAgent && g.SessionStart);
  const c = rd(join(home, '.codex/hooks.json')).hooks;
  assert.deepEqual(c.PreToolUse.map((h) => h.matcher), ['^Bash$', '^apply_patch$']); assert.equal(c.PreToolUse[0].hooks[0].timeout, 900);
  assert.match(c.Stop[0].hooks[0].command, /hook stop --from=codex$/);
  const a = rd(join(home, '.gemini/config/hooks.json')).mettlegate;
  assert.deepEqual(a.PreToolUse.map((h) => h.matcher), ['run_command', 'write_file|edit_file']);
  assert.match(a.Stop[0].command, /hook stop --from=antigravity$/); assert.match(a.SessionStart[0].command, /--from=antigravity$/);
  const s = spawnSync(process.execPath, [GATE, 'agents'], { encoding: 'utf8', env: { ...env(), GATE_AGENT_HOME: home, CODEX_HOME: '' } }).stdout;
  assert.match(s, /Gemini CLI\s+hooked/); assert.match(s, /Codex\s+hooked/); assert.match(s, /Antigravity\s+hooked/); assert.match(s, /Claude Code\s+no config/);
  assert.equal(inst(home, '--agent=cursor').status, 1, 'an unknown agent is refused');
  const all = AH(); mkdirSync(join(all, '.codex'));
  assert.equal(inst(all, '--agent=all').status, 0);
  assert.ok(existsSync(join(all, '.claude/settings.json')) && existsSync(join(all, '.codex/hooks.json')));
  assert.ok(!existsSync(join(all, '.gemini')), 'all skips an agent that is not there');
});

test('install: a rerun keeps other hooks and does not duplicate', () => {
  const home = AH(); mkdirSync(join(home, '.gemini/config'), { recursive: true }); mkdirSync(join(home, '.codex'));
  writeFileSync(join(home, '.gemini/settings.json'), JSON.stringify({ theme: 'dark', hooks: { BeforeTool: [{ matcher: 'read_file', hooks: [{ type: 'command', command: 'mine.sh' }] }] } }));
  writeFileSync(join(home, '.codex/hooks.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'notify.sh' }] }] } }));
  writeFileSync(join(home, '.gemini/config/hooks.json'), JSON.stringify({ other: { Stop: [{ type: 'command', command: 'x.sh' }] } }));
  for (let i = 0; i < 2; i++) assert.equal(inst(home, '--agent=gemini,codex,antigravity').status, 0);
  const g = rd(join(home, '.gemini/settings.json'));
  assert.equal(g.theme, 'dark'); assert.equal(g.hooks.BeforeTool.length, 3); assert.equal(g.hooks.BeforeTool[0].hooks[0].command, 'mine.sh');
  const c = rd(join(home, '.codex/hooks.json')).hooks.Stop; assert.equal(c.length, 2); assert.equal(c[0].hooks[0].command, 'notify.sh');
  const a = rd(join(home, '.gemini/config/hooks.json')); assert.deepEqual(a.other, { Stop: [{ type: 'command', command: 'x.sh' }] }); assert.equal(a.mettlegate.Stop.length, 1);
  assert.ok(existsSync(join(home, '.gemini/settings.json.bak-gate')), 'a backup first');
});

// ---------- git hooks ----------
function withBuilt() {
  const R = gated(); writeFileSync(join(R, 'a.mjs'), 'export const a = 1;\n');
  const reg = JSON.parse(readFileSync(join(R, 'docs/gate/registry.json'), 'utf8'));
  reg.functions['x.a'] = { feature: 'x', title: 'One thing', status: 'built', actor: 'Owner', workspace: 'terminal', perm: 'public', scope: 'none', spec: 'does one thing for the owner', data: ['none'], packs: ['node-test'], code: ['a.mjs'],
    criteria: [{ id: 'c1', kind: 'happy', text: 'Given a When b Then c happens', test: 'node-test:test/a.test.mjs::a works' }] };
  writeFileSync(join(R, 'docs/gate/registry.json'), JSON.stringify(reg)); return R;
}
test('githooks: a commit with an unproven function is refused', () => {
  const R = withBuilt(); const r = cli(R, 'githooks'); assert.equal(r.status, 0, r.stdout + r.stderr);
  const f = join(R, '.git/hooks/pre-commit'); assert.match(readFileSync(f, 'utf8'), /mettlegate githook[\s\S]*githook pre-commit/);
  assert.ok(existsSync(join(R, '.git/hooks/pre-push')));
  const run = (extra = {}) => spawnSync(process.execPath, [GATE, 'githook', 'pre-commit'], { cwd: R, encoding: 'utf8', env: env(extra) });
  const no = run(); assert.equal(no.status, 1); assert.match(no.stderr, /refused/);
  const ok = run({ GATE_OK: 'githook test excuse' }); assert.equal(ok.status, 0, ok.stderr);
  assert.equal(A.githookCommand('pre-push', { GATE_OK: 'say "hi" now' }), 'GATE_OK="say \'hi\' now" git push');
  assert.equal(cli(R, 'githooks', '--remove').status, 0); assert.ok(!existsSync(f));
});

test('githooks: a foreign hook is left alone', () => {
  // core.hooksPath is honoured: read through git, so use a real repo
  const real = dir(); spawnSync('git', ['init', '-q'], { cwd: real }); mkdirSync(join(real, 'hooks')); writeFileSync(join(real, 'hooks/pre-commit'), '#!/bin/sh\nnpx lint-staged\n');
  spawnSync('git', ['config', 'core.hooksPath', 'hooks'], { cwd: real });
  const r = G.githooks(real); assert.deepEqual(r.kept, ['pre-commit']); assert.deepEqual(r.wrote, ['pre-push']);
  assert.equal(readFileSync(join(real, 'hooks/pre-commit'), 'utf8'), '#!/bin/sh\nnpx lint-staged\n');
  assert.match(readFileSync(join(real, 'hooks/pre-push'), 'utf8'), /githook pre-push/);
  const out = cli(real, 'githooks').stdout; assert.match(out, /left pre-commit alone[\s\S]*githook pre-commit \|\| exit 1/);
  assert.deepEqual(G.githooks(real, { remove: true }).removed, ['pre-push']); assert.ok(existsSync(join(real, 'hooks/pre-commit')));
});
