// A throwaway project with one planned task, for tests that run the gate command the way a person does.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const GATE = join(import.meta.dirname, '..', 'gate.mjs');
const HOME = mkdtempSync(join(tmpdir(), 'gatehome-'));
const REGISTRY = 'docs/gate/registry.json';
const { GATE_OK, GATE_AGENT, ...PLAIN_ENV } = process.env;
const ENV = { ...PLAIN_ENV, GATE_HOME: HOME, GATE_MANAGED: join(HOME, 'no-managed.json') };

export function gate(root, ...args) {
  const run = spawnSync(process.execPath, [GATE, ...args], { cwd: root, encoding: 'utf8', env: ENV });
  return { code: run.status, out: run.stdout + run.stderr };
}
export const readTask = (root) => JSON.parse(readFileSync(join(root, REGISTRY), 'utf8')).features[0].groups[0].tasks[0];

const specced = (id) => ({
  feature: 'pay', title: id, status: 'specced', actor: 'Developer', workspace: 'terminal', perm: 'public', scope: 'none',
  data: ['none'], packs: ['node-test'], spec: 'pays',
  criteria: [{ id: 'c1', kind: 'happy', text: 'Given a bill When it is paid Then it closes', test: 'node-test:test/pay.test.mjs::pays' }],
});

export function newProject({ functions = { pay: {} }, task = {}, settings = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'gateproject-'));
  const write = (path, text) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text); };
  spawnSync('git', ['init', '-q'], { cwd: root });
  write('package.json', '{"name":"x","scripts":{"test":"node --test"}}');
  gate(root, 'init');
  write('docs/ACTORS.md', '# Who uses it\n\n| Actor | What they do |\n|---|---|\n| Developer | builds |\n');
  const config = JSON.parse(readFileSync(join(root, '.claude/gate.json'), 'utf8'));
  write('.claude/gate.json', JSON.stringify({ ...config, ...settings }));
  const tasks = [{ id: 't1', title: 'pay', functions: Object.keys(functions), budget: 1000, ...task }];
  const plan = { budget: 1000, model: 'any', effort: 'low', tools: ['shell'] };
  write(REGISTRY, JSON.stringify({
    features: [{ id: 'pay', title: 'pay', value: 'high', groups: [{ id: 'g1', order: 1, plan, tasks }] }],
    functions: Object.fromEntries(Object.entries(functions).map(([id, fields]) => [id, { ...specced(id), ...fields }])),
  }));
  return root;
}
