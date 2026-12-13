// mettlegate agents (v0.14.0): the adapter layer. gate's checks read one input shape, Claude Code's
// (tool_input.command or tool_input.file_path, cwd, session_id, stop_hook_active). This file reads Gemini CLI,
// Codex and Antigravity hook calls into that shape and writes gate's answer back in each agent's own form.
// Formats, checked 2026-12-12: Gemini CLI docs/hooks/reference.md (BeforeTool, AfterAgent, exit 2 blocks, JSON-only stdout),
// Codex developers.openai.com/codex/hooks (Claude-style PreToolUse, apply_patch carries the patch in tool_input.command),
// Antigravity antigravity.google/docs/hooks (camelCase toolCall, a JSON decision is required, Stop decision "continue").

export const AGENTS = ['claude', 'gemini', 'codex', 'antigravity'];
export const OTHER = AGENTS.slice(1);
export const NAMES = { claude: 'Claude Code', gemini: 'Gemini CLI', codex: 'Codex', antigravity: 'Antigravity' };

// the tools gate checks, by agent: a shell call or a file write (each a matcher in that agent's hook file)
export const SHELL = { gemini: 'run_shell_command', codex: '^Bash$', antigravity: 'run_command' };
export const EDIT = { gemini: 'write_file|replace', codex: '^apply_patch$', antigravity: 'write_file|edit_file' };
const is = (re, name) => new RegExp('^(?:' + re.replace(/^\^|\$$/g, '') + ')$').test(String(name || ''));

// a Codex patch names its files on "*** Add File:", "*** Update File:", "*** Delete File:" and "*** Move to:" lines
export function patchFiles(patch) {
  return [...String(patch || '').matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+?)\s*$/gm)].map((m) => m[1]);
}
const text = (v) => (Array.isArray(v) ? v.join(' ') : String(v ?? ''));
const joinDir = (cwd, d) => (!d ? cwd : /^([a-zA-Z]:)?[\\/]/.test(d) ? d : (cwd ? cwd.replace(/[\\/]+$/, '') + '/' : '') + d);

// one agent tool call -> { kind: 'shell', command } or { kind: 'edit', files }, with cwd and session_id; null for a tool gate does not check
export function readCall(agent, input) {
  const i = input || {};
  if (agent === 'antigravity') {
    const t = i.toolCall || {}, a = t.args || {}, base = { cwd: i.cwd || (i.workspacePaths || [])[0] || '', session_id: String(i.conversationId || '') };
    if (is(SHELL.antigravity, t.name)) return { ...base, kind: 'shell', command: text(a.CommandLine) };
    if (is(EDIT.antigravity, t.name)) return a.Path ? { ...base, kind: 'edit', files: [String(a.Path)] } : null;
    return null;
  }
  const name = i.tool_name, a = i.tool_input || {}, base = { cwd: i.cwd || '', session_id: String(i.session_id || '') };
  if (agent === 'gemini') {
    if (is(SHELL.gemini, name)) return { ...base, kind: 'shell', command: text(a.command), cwd: joinDir(base.cwd, a.dir_path) };
    if (is(EDIT.gemini, name)) return a.file_path ? { ...base, kind: 'edit', files: [String(a.file_path)] } : null;
    return null;
  }
  if (agent === 'codex') {
    if (is(SHELL.codex, name)) return { ...base, kind: 'shell', command: text(a.command ?? a.cmd) };
    if (is(EDIT.codex, name)) { const files = a.file_path ? [String(a.file_path)] : patchFiles(a.command ?? a.patch ?? a.input); return files.length ? { ...base, kind: 'edit', files } : null; }
    return null;
  }
  return null;
}

// the Claude-shaped inputs gate runs for one call: one per file for an edit
export function claudeInputs(call) {
  if (!call) return [];
  const base = { cwd: call.cwd, session_id: call.session_id };
  if (call.kind === 'shell') return [{ ...base, tool_name: 'Bash', tool_input: { command: call.command } }];
  return call.files.map((f) => ({ ...base, tool_name: 'Write', tool_input: { file_path: f } }));
}
// stop and session calls: the fields gate reads. A non-Claude transcript is left out: gate's token ledger reads Claude's format only
export function claudeEvent(agent, input) {
  const i = input || {};
  if (agent === 'antigravity') return { cwd: i.cwd || (i.workspacePaths || [])[0] || '', session_id: String(i.conversationId || ''), stop_hook_active: !!i.continuationActive };
  return { cwd: i.cwd || '', session_id: String(i.session_id || ''), stop_hook_active: !!i.stop_hook_active };
}

// gate's answer in Claude form { code, out, err } -> the same answer in the agent's form
const json = (o) => JSON.stringify(o);
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
const noteOf = (out) => { const o = parse(out); return o?.hookSpecificOutput?.additionalContext || o?.systemMessage || ''; };
export function answer(agent, which, r, input = {}) {
  const { code = 0, out = '', err = '' } = r || {};
  if (agent === 'claude') return { code, out, err };
  if (which === 'pre-edit' || which === 'pre-bash') {
    const note = code ? '' : noteOf(out), reason = String(err).trim();
    if (agent === 'antigravity') return { code: 0, out: json(code ? { decision: 'deny', reason } : note ? { decision: 'allow', reason: note } : { decision: 'allow' }), err: '' };
    if (code) return { code: 2, out: '', err };
    if (agent === 'gemini') return { code: 0, out: json(note ? { systemMessage: note } : {}), err: '' };
    return { code: 0, out, err: '' }; // Codex reads Claude's PreToolUse JSON
  }
  if (which === 'stop') {
    const o = parse(out) || {}, block = o.decision === 'block' ? String(o.reason || '') : '';
    if (agent === 'antigravity') return { code: 0, out: json(block && !input.continuationActive ? { decision: 'continue', reason: block } : { decision: 'allow' }), err: '' };
    if (agent === 'gemini') return { code: 0, out: json(block ? { decision: 'deny', reason: block } : o.systemMessage ? { systemMessage: o.systemMessage } : {}), err: '' };
    return { code: 0, out, err: '' };
  }
  if (which === 'session') {
    const ctx = String(out).trim();
    if (agent === 'antigravity') return { code: 0, out: json(ctx ? { injectSteps: [{ systemMessage: { systemMessage: ctx } }] } : {}), err: '' };
    return { code: 0, out: json(ctx ? { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: ctx } } : {}), err: '' };
  }
  return { code: 0, out: agent === 'codex' ? out : json({}), err: '' };
}
// several answers for one edit (one per file): the first refusal wins, else the notes are joined
export function firstAnswer(results) {
  const bad = results.find((r) => r.code); if (bad) return bad;
  const notes = results.map((r) => noteOf(r.out)).filter(Boolean);
  return { code: 0, out: notes.length ? json({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: [...new Set(notes)].join('\n') } }) : '', err: '' };
}

// ---------- install (v0.14.0) ----------
// where each agent reads its hooks; home is the user's home folder (GATE_AGENT_HOME in tests)
export function agentPath(agent, home, env = process.env) {
  const j = (...p) => [home, ...p].join('/').replace(/\\/g, '/');
  if (agent === 'gemini') return j('.gemini', 'settings.json');
  if (agent === 'codex') return (env.CODEX_HOME ? env.CODEX_HOME.replace(/\\/g, '/') : j('.codex')) + '/hooks.json';
  if (agent === 'antigravity') return j('.gemini', 'config', 'hooks.json');
  return j('.claude', 'settings.json');
}
// the folder whose presence says the agent is installed (for install --agent=all)
export const agentDir = (agent, home, env = process.env) => agentPath(agent, home, env).replace(/\/(?:config\/)?[^/]+$/, '');
const OURS = /(?:fw|gate)\.mjs" hook /;
const ours = (h) => OURS.test(String(h?.command || '')) || (h?.hooks || []).some((x) => OURS.test(String(x.command)));
const entry = (cmd, timeout, name) => ({ ...(name ? { name } : {}), type: 'command', command: cmd, timeout });
// cfg with gate's hooks for that agent, other hooks kept; node is `node "<gate.mjs>" hook`
export function withHooks(agent, cfg, node) {
  const c = JSON.parse(JSON.stringify(cfg || {})), run = (w) => `${node} ${w} --from=${agent}`;
  if (agent === 'antigravity') {
    c.mettlegate = { PreToolUse: [{ matcher: SHELL.antigravity, hooks: [entry(run('pre-bash'), 900)] }, { matcher: EDIT.antigravity, hooks: [entry(run('pre-edit'), 30)] }],
      Stop: [entry(run('stop'), 30)], SessionStart: [entry(run('session'), 30)] };
    return c;
  }
  // Gemini times hooks in milliseconds, Codex in seconds
  const ms = agent === 'gemini' ? 1000 : 1, nm = (w) => (agent === 'gemini' ? `mettlegate-${w}` : undefined);
  const want = agent === 'gemini'
    ? { BeforeTool: [[SHELL.gemini, 'pre-bash'], [EDIT.gemini, 'pre-edit']], AfterAgent: [[null, 'stop']], SessionStart: [[null, 'session']] }
    : { PreToolUse: [[SHELL.codex, 'pre-bash'], [EDIT.codex, 'pre-edit']], Stop: [[null, 'stop']], SessionStart: [['startup|resume|clear|compact', 'session']] };
  c.hooks = c.hooks || {};
  for (const [ev, list] of Object.entries(want)) {
    c.hooks[ev] = (c.hooks[ev] || []).filter((h) => !ours(h));
    for (const [matcher, w] of list) c.hooks[ev].push({ ...(matcher ? { matcher } : {}), hooks: [entry(run(w), (w === 'pre-bash' ? 900 : 30) * ms, nm(w))] });
  }
  return c;
}
// is gate hooked in this agent's config? (gate agents)
export function hooked(agent, cfg) {
  if (!cfg) return false;
  if (agent === 'antigravity') return Object.values(cfg).some((v) => v && typeof v === 'object' && Object.values(v).some((l) => Array.isArray(l) && l.some(ours)));
  return Object.values(cfg.hooks || {}).some((l) => Array.isArray(l) && l.some(ours));
}

// ---------- git hooks (v0.14.0) ----------
// the fallback for an agent with no hooks: pre-commit and pre-push run gate's commit and push checks
export const GITHOOK_MARK = '# mettlegate githook';
export const githookText = (gate, which) => `#!/bin/sh\n${GITHOOK_MARK}: gate githooks wrote this; gate githooks --remove takes it out\nexec node "${gate}" githook ${which} "$@"\n`;
// the shell command gate checks for a git hook: GATE_OK from the environment rides along as it would on a command line
export function githookCommand(which, env = process.env) {
  const ok = env.GATE_OK || env.FW_OK, git = which === 'pre-push' ? 'git push' : 'git commit';
  return ok ? `GATE_OK=${JSON.stringify(String(ok).replace(/"/g, "'"))} ${git}` : git;
}
