// node --test test/onerepo.test.mjs : 0.17.0 one gate serves one repo (paths outside it are refused), and gate drop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = mkdtempSync(join(tmpdir(), 'fwhome-'));
process.env.GATE_HOME = HOME;
const GATE = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'gate.mjs');
const fw = await import('../gate.mjs');

function project() {
  const R = mkdtempSync(join(tmpdir(), 'fwproj-'));
  const git = (...a) => spawnSync('git', a, { cwd: R, encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 'fw@test.invalid'); git('config', 'user.name', 'fw');
  mkdirSync(join(R, 'src'), { recursive: true }); writeFileSync(join(R, 'src/a.js'), 'export const a = 1;\n');
  fw.init(R); git('add', '-A'); git('commit', '-qm', 'one');
  return R;
}
const gate = (R, ...args) => { const r = spawnSync('node', [GATE, ...args], { cwd: R, encoding: 'utf8', env: { ...process.env, GATE_HOME: HOME } }); return { code: r.status, out: r.stdout + r.stderr }; };
const reg = (R) => JSON.parse(readFileSync(join(R, 'docs/gate/registry.json'), 'utf8'));
const put = (p, body) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body); };
const other = () => { const O = mkdtempSync(join(tmpdir(), 'fwother-')); writeFileSync(join(O, 'b.js'), 'export const b = 2;\n'); return O.replace(/\\/g, '/'); };
const TXT = 'text=Given a user When they act Then it works';
const withTask = (R) => { gate(R, 'spec', 'x.b', 'feature=f', 'title=t'); gate(R, 'task', 't1', 'group=g', 'fn=x.b', 'title=T'); };

test('one-repo: outside paths are refused and not stored', () => {
  const R = project(), O = other(); withTask(R);
  for (const args of [['spec', 'x.a', 'feature=f', 'title=t', `code=${O}/b.js`], ['spec', 'x.c', 'feature=f', 'title=t', 'code=../elsewhere/c.js'],
    ['criterion', 'x.b', 'kind=happy', TXT, `test=node-test:${O}/b.test.mjs::n`], ['set', 'x.b', 'mapped', `code=${O}/b.js`],
    ['study', 't1', `files=${O}/**`, 'notes=it edits a file in another project folder']]) {
    const r = gate(R, ...args); assert.equal(r.code, 1, args.join(' ')); assert.match(r.out, /refused by rule one-repo/, args.join(' '));
  }
  const g = reg(R); assert.equal(g.functions['x.a'], undefined); assert.equal(g.functions['x.c'], undefined);
  assert.deepEqual(g.functions['x.b'].criteria || [], []); assert.deepEqual(g.functions['x.b'].code || [], []);
  assert.equal(g.features.flatMap((f) => f.groups || []).flatMap((x) => x.tasks).find((t) => t.id === 't1').study, undefined);
});

test('one-repo: inside paths are accepted', () => {
  const R = project(); withTask(R);
  assert.equal(gate(R, 'spec', 'x.b', 'code=src/a.js').code, 0);
  assert.match(gate(R, 'criterion', 'x.b', 'kind=happy', TXT, 'test=node-test:test/a.test.mjs::n').out, /added x\.b\.c1/);
  assert.match(gate(R, 'study', 't1', 'files=src/**', 'notes=src/a.js exports one constant for the app').out, /studied t1/);
  assert.deepEqual(reg(R).functions['x.b'].code, ['src/a.js']);
});

test('one-repo: check lists an outside path already stored', () => {
  const R = project(), O = other(); withTask(R);
  const g = reg(R); g.functions['x.b'].code = [`${O}/b.js`]; put(join(R, 'docs/gate/registry.json'), JSON.stringify(g));
  const r = gate(R, 'check'); assert.match(r.out, /x\.b: outside this repo \(one gate serves one repo\): .*b\.js/);
});

const activate = (R, id) => { const ctx = fw.load(R); ctx.state.active = { id }; put(ctx.statePath, JSON.stringify(ctx.state)); };
const taskIds = (R) => reg(R).features.flatMap((f) => f.groups || []).flatMap((x) => x.tasks).map((t) => t.id);

test('drop: an unproven task is removed and logged', () => {
  const R = project(); withTask(R); activate(R, 't1');
  const r = gate(R, 'drop', 't1', 'why=opened in the wrong repo, it never ships here');
  assert.equal(r.code, 0, r.out); assert.match(r.out, /dropped t1 and x\.b/);
  assert.ok(!taskIds(R).includes('t1')); assert.equal(reg(R).functions['x.b'], undefined);
  assert.equal(fw.load(R).state.active, undefined);
  assert.match(readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8'), /drop t1 \(x\.b\): opened in the wrong repo/);
});

test('drop: a task with proven work is refused', () => {
  const R = project(); withTask(R);
  const g = reg(R); g.functions['x.b'].status = 'proven'; put(join(R, 'docs/gate/registry.json'), JSON.stringify(g));
  const r = gate(R, 'drop', 't1', 'why=opened in the wrong repo, it never ships here');
  assert.equal(r.code, 1); assert.match(r.out, /refused by rule drop: x\.b is proven or shipped/);
  assert.ok(taskIds(R).includes('t1')); assert.equal(reg(R).functions['x.b'].status, 'proven');
  assert.ok(!existsSync(join(R, 'docs/gate/excuses.log')) || !/ drop /.test(readFileSync(join(R, 'docs/gate/excuses.log'), 'utf8')));
});

test('drop: a reason is required', () => {
  const R = project(); withTask(R);
  for (const extra of [[], ['why=short']]) { const r = gate(R, 'drop', 't1', ...extra); assert.equal(r.code, 1); assert.match(r.out, /gate drop <task> why=/); }
  assert.ok(taskIds(R).includes('t1')); assert.ok(reg(R).functions['x.b']);
});
