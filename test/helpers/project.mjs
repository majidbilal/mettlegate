// A throwaway git project for the tests that read whole files and commits.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = mkdtempSync(join(tmpdir(), 'gatehome-'));
process.env.GATE_HOME = HOME;
process.env.GATE_MANAGED = join(HOME, 'no-managed.json');
delete process.env.GATE_AGENT;
delete process.env.GATE_OK;
export const G = await import('../../gate.mjs');
const GATE = fileURLToPath(new URL('../../gate.mjs', import.meta.url));
const git = (R, ...args) => execFileSync('git',
  ['-c', 'user.name=t', '-c', 'user.email=t@test.invalid', '-c', 'core.autocrlf=false', ...args], { cwd: R, encoding: 'utf8' });

export function write(R, files) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(R, file)), { recursive: true });
    writeFileSync(join(R, file), text);
  }
  git(R, 'add', '-A');
}
export function emptyProject(files) {
  const R = mkdtempSync(join(tmpdir(), 'gateproject-'));
  git(R, 'init', '-q');
  write(R, { 'package.json': '{"name":"x","scripts":{"test":"node --test"}}', 'pyproject.toml': '[project]\nname = "x"\n', ...files });
  return R;
}
export function commit(R) { git(R, 'add', '-A'); git(R, 'commit', '-qm', 'base'); return R; }
export function project(files) { const R = emptyProject(files); G.init(R); return commit(R); }
export const read = (R, file) => readFileSync(join(R, file), 'utf8');
export function gate(R, ...args) {
  const run = spawnSync(process.execPath, [GATE, ...args], { cwd: R, encoding: 'utf8', env: process.env });
  return { status: run.status, text: run.stdout + run.stderr };
}
export function commitNotes(R, rule, level) {
  const ctx = G.load(R);
  if (level) ctx.adapter.rules = { ...ctx.adapter.rules, [rule]: level };
  const refusal = G.preBash(ctx, { tool_input: { command: 'git commit -m x' } });
  return { refusal, notes: (ctx.notes || []).join('\n') };
}
