// mettlegate token bench (v0.11.0). A replay, not a live agent run: it builds the same synthetic tool outputs every time,
// passes each one through the token rules' pure parts (compact for shell output, the read slice, the browser cap) and
// reports how many tokens they save and whether every error line survived. Run: node bench/run.mjs
import { compact, tokensOf, isHeavy, ERR } from '../tokens.mjs';
import { pathToFileURL } from 'node:url';

let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const words = (n) => Array.from({ length: n }, () => ['alpha', 'build', 'module', 'render', 'cache', 'route', 'value', 'token'][Math.floor(rnd() * 8)]).join(' ');
export function cases() {
  seed = 7;
  const testLog = []; for (let i = 0; i < 1800; i++) testLog.push(i % 600 === 299 ? `not ok ${i} - checkout total ${i}: AssertionError expected 12 got 13` : `ok ${i} - ${words(6)} ${i}`);
  const gitLog = []; for (let i = 0; i < 900; i++) gitLog.push(`commit ${(i * 7919).toString(16).padStart(8, '0')}\nAuthor: dev <dev@example.invalid>\n\n    ${words(8)}\n`);
  const bigLog = []; for (let i = 0; i < 5000; i++) bigLog.push(i === 4990 ? `2026-01-01T00:00:${i % 60} ERROR payment webhook failed: timeout` : `2026-01-01T00:00:${i % 60} INFO ${words(7)}`);
  return [
    { name: 'test run with 3 failures', kind: 'shell', cmd: 'npm test', text: testLog.join('\n') },
    { name: 'long git log', kind: 'shell', cmd: 'git log', text: gitLog.join('\n') },
    { name: 'big log file read', kind: 'read', text: bigLog.join('\n'), slice: 400 },
    { name: 'short command', kind: 'shell', cmd: 'npm run build', text: 'built in 1.2s\n' },
    { name: 'porcelain status', kind: 'shell', cmd: 'git status --porcelain', text: Array.from({ length: 400 }, (_, i) => ` M src/file${i}.js`).join('\n') },
    { name: 'browser page read', kind: 'page', text: words(6000), cap: 4000 },
  ];
}
export function runBench() {
  const rows = []; let before = 0, after = 0, errorsKept = true;
  for (const c of cases()) {
    const b = tokensOf(c.text); let out = c.text;
    if (c.kind === 'shell' && isHeavy(c.cmd) && b > 2000) out = compact(c.text, 2000).body.join('\n');
    if (c.kind === 'read') out = c.text.split('\n').slice(-c.slice).join('\n');
    if (c.kind === 'page') out = c.text.slice(0, c.cap);
    const errs = c.text.split('\n').filter((l) => ERR.test(l));
    const kept = errs.every((l) => out.includes(l));
    if (!kept) errorsKept = false;
    before += b; after += tokensOf(out);
    rows.push({ name: c.name, before: b, after: tokensOf(out), errors: errs.length, kept });
  }
  return { rows, before, after, saved: before ? 1 - after / before : 0, errorsKept };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const r = runBench();
  for (const x of r.rows) console.log(`${x.name.padEnd(28)} ${String(x.before).padStart(7)} -> ${String(x.after).padStart(6)} tokens  errors ${x.errors}${x.errors ? (x.kept ? ' kept' : ' LOST') : ''}`);
  console.log(`replay of synthetic cases: ${r.before} -> ${r.after} tokens, ${(r.saved * 100).toFixed(0)}% saved; every error line kept: ${r.errorsKept ? 'yes' : 'no'}`);
}
