// mettlegate token rules (v0.11.0): keep command output, big files, images and browser pages from flooding an agent's
// context. A rule fixes the call where it can (the hook hands back the changed input, never a permission decision, so
// the user's own permission rules still apply), and refuses only where no fix exists. Output that is cut is saved first,
// redacted, so nothing is lost: gate out <id> greps or slices it. Every decision is logged per session for learn and stats.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, readdirSync, statSync, unlinkSync, openSync, readSync, closeSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { HOME_GATE, SECRET_RULES, mergeLayers, DEFAULTS, managedPath, findRoot, ruleAction, TOKEN_PARAMS } from './gate.mjs';
export { TOKEN_RULES, REWRITABLE, TOKEN_DEFAULTS, TOKEN_PARAMS, paramsProblem } from './gate.mjs';

const norm = (p) => String(p).replace(/\\/g, '/');
export const outDir = () => join(HOME_GATE, 'out');
export const runsDir = () => join(HOME_GATE, 'runs');
export const tokensOf = (s) => Math.ceil(String(s ?? '').length / 4);
// the wrapped command calls this very file's gate.mjs, so a repo checkout and an installed copy both work
export const selfCmd = () => `node "${norm(fileURLToPath(new URL('./gate.mjs', import.meta.url)))}"`;
const SAFE_ID = /^[\w-]{1,80}$/;

export const paramsOf = (adapter, id) => { const v = (adapter.rules || {})[id]; return { ...(TOKEN_PARAMS[id] || {}), ...(v && typeof v === 'object' && v.params ? v.params : {}) }; };

// settings for a token rule: defaults < managed < user, then the repo's layers when the call runs inside a gated repo.
// Read straight from the JSON files (no packs), so the hook stays fast and works outside any repo.
export function tokenAdapter(cwd = process.cwd()) {
  const opt = (p) => { try { return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null; } catch { return null; } };
  const R = findRoot(cwd); const name = R && existsSync(join(R, '.claude', 'gate.json')) ? 'gate' : 'fw';
  const layers = [['defaults', DEFAULTS], ['managed', opt(managedPath())], ['user', opt(join(HOME_GATE, 'config.json'))]];
  if (R) layers.push(['repo', opt(join(R, '.claude', name + '.json'))], ['local', opt(join(R, '.claude', name + '.local.json'))]);
  return mergeLayers(layers);
}

// ---------- redaction ----------
const KV = /\b(password|passwd|pwd|secret|client_?secret|api_?key|apikey|access_?token|auth_?token|refresh_?token|private_?key|token)(["']?\s*[:=]\s*["']?)([^\s"'`,;]{6,})/gi;
export function redact(text) {
  let t = String(text ?? '');
  t = t.replace(/-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY( BLOCK)?-----|$)/g, '[redacted private key]');
  for (const [re] of SECRET_RULES) t = t.replace(new RegExp(re.source, re.flags.replace('g', '') + 'g'), '[redacted]');
  t = t.replace(KV, (m, k, sep, v) => (/^(\[redacted|\$|<|\*+$|process\.env)/.test(v) ? m : k + sep + '[redacted]'));
  return t.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]{16,}=*/g, '$1 [redacted]');
}

// ---------- squeeze ----------
export const ERR = /\b(error|errors|err!|fail|failed|failing|failure|fatal|panic|exception|traceback|not ok|assertionerror|cannot|could not|denied|refused|unable to|segmentation fault)\b|✗|✖/i;
const shape = (l) => l.replace(/\d+/g, '#').trim();
// head, tail and every error line with one line of context; similar lines in a row fold into one
export function shorten(lines, { head = 40, tail = 60, errCap = 200 } = {}) {
  const keep = new Set(); let errs = 0;
  for (let i = 0; i < Math.min(head, lines.length); i++) keep.add(i);
  for (let i = Math.max(0, lines.length - tail); i < lines.length; i++) keep.add(i);
  for (let i = 0; i < lines.length && errs < errCap; i++) if (ERR.test(lines[i])) { errs++; for (let j = i - 1; j <= i + 1; j++) if (j >= 0 && j < lines.length) keep.add(j); }
  const out = []; let gap = 0, last = null, rep = 0;
  const flushRep = () => { if (rep) out.push(`  [${rep} more line(s) like the one above]`); rep = 0; };
  for (let i = 0; i < lines.length; i++) {
    if (!keep.has(i)) { gap++; continue; }
    if (gap) { flushRep(); out.push(`... [${gap} line(s) cut]`); gap = 0; last = null; }
    const l = lines[i].length > 400 ? lines[i].slice(0, 400) + ' ...[line cut]' : lines[i];
    if (last !== null && shape(l) === last && !ERR.test(l)) { rep++; continue; }
    flushRep(); out.push(l); last = shape(l);
  }
  flushRep(); if (gap) out.push(`... [${gap} line(s) cut]`);
  return out;
}
export function compact(text, budget = 2000) {
  const lines = String(text).replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  let body = shorten(lines);
  for (const o of [{ head: 20, tail: 40, errCap: 60 }, { head: 10, tail: 20, errCap: 25 }]) if (tokensOf(body.join('\n')) > budget * 1.5) body = shorten(lines, o);
  return { lines, body };
}
function readIndex() {
  const p = join(outDir(), 'index.jsonl'); if (!existsSync(p)) return [];
  return readFileSync(p, 'utf8').split('\n').filter(Boolean).slice(-2000).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
export function logRun(session, rec) {
  try { const s = SAFE_ID.test(String(session || '')) ? session : 'cli'; mkdirSync(runsDir(), { recursive: true });
    appendFileSync(join(runsDir(), s + '.jsonl'), JSON.stringify({ at: new Date().toISOString().slice(0, 19), ...rec }) + '\n'); } catch { /* a log never breaks a call */ }
}
// redact, then pass short output through; save long output and return its shortened form with a footer naming the copy
export function squeeze(text, { label = 'output', budget = 2000, session = null } = {}) {
  const clean = redact(text); const before = tokensOf(clean);
  if (before <= budget) return { text: clean, id: null, before, after: before, repeat: false };
  const hash = createHash('sha1').update(label + '\0' + clean).digest('hex').slice(0, 16);
  const prior = readIndex().reverse().find((x) => x.hash === hash && existsSync(join(outDir(), x.id + '.txt')));
  const { lines, body } = compact(clean, budget); let id, shown;
  if (prior) { id = prior.id; shown = [`[gate] identical to run ${id} (${label}, ${lines.length} lines); its last lines:`, ...lines.slice(-8)]; }
  else {
    id = Date.now().toString(36) + hash.slice(0, 6); mkdirSync(outDir(), { recursive: true });
    writeFileSync(join(outDir(), id + '.txt'), clean);
    appendFileSync(join(outDir(), 'index.jsonl'), JSON.stringify({ id, hash, label, lines: lines.length, tokens: before, at: new Date().toISOString().slice(0, 16) }) + '\n');
    shown = body;
  }
  const foot = `[gate ${label}] ${lines.length} lines, ~${before} tokens shown as ~${tokensOf(shown.join('\n'))}. Full copy (redacted): ${selfCmd()} out ${id} grep <regex> | slice <from>:<to>`;
  const out = shown.join('\n') + '\n' + foot + '\n';
  logRun(session, { rule: label, action: 'squeeze', before, after: tokensOf(out), repeat: !!prior });
  return { text: out, id, before, after: tokensOf(out), repeat: !!prior };
}
function readAllStdin() {
  const parts = []; const b = Buffer.alloc(1 << 16);
  for (;;) { let n; try { n = readSync(0, b, 0, b.length, null); } catch (e) { if (e.code === 'EAGAIN') continue; if (e.code === 'EOF') break; throw e; } if (!n) break; parts.push(Buffer.from(b.subarray(0, n))); }
  return Buffer.concat(parts).toString('utf8');
}
function flags(args, names) {
  const o = {}; const rest = [...args];
  while (rest.length && names.includes(rest[0])) { const k = rest.shift().slice(2); o[k] = rest.shift(); }
  if (rest[0] === '--') rest.shift();
  return { o, rest };
}
export function squeezeCmd(args) {
  const { o } = flags(args, ['--label', '--budget', '--run']);
  const s = squeeze(readAllStdin(), { label: o.label || 'output', budget: Number(o.budget) || 2000, session: o.run });
  process.stdout.write(s.text.endsWith('\n') || !s.text ? s.text : s.text + '\n'); return 0;
}
// gate run [--label L] -- <cmd>: run, squeeze, and exit with the command's own code. --ps <base64> runs PowerShell.
export function runCmd(args) {
  const { o, rest } = flags(args, ['--label', '--budget', '--run', '--ps']); const cmd = rest.join(' ');
  if (!o.ps && !cmd) { console.log('gate run [--label <name>] -- <command>   (runs it, squeezes the output, keeps its exit code)'); return 1; }
  const opts = { encoding: 'utf8', maxBuffer: 1 << 29, windowsHide: true };
  const r = o.ps ? spawnSync(process.platform === 'win32' ? 'powershell.exe' : 'pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', o.ps], opts)
    : spawnSync(cmd + ' 2>&1', { ...opts, shell: true });
  if (r.error) { console.log(`gate run: could not start the command: ${r.error.message}`); return 127; }
  const s = squeeze((r.stdout || '') + (r.stderr || ''), { label: o.label || 'run', budget: Number(o.budget) || 2000, session: o.run });
  process.stdout.write(s.text.endsWith('\n') || !s.text ? s.text : s.text + '\n');
  return r.status ?? 1;
}
// gate out [list] | <id> [grep <regex> | slice <a>:<b>] | prune [mb]
export function outCmd(args) {
  const [id, op, ...rest] = args;
  if (!id || id === 'list') { const ix = readIndex().slice(-15); console.log(ix.length ? ix.map((x) => `${x.id}  ${x.at}  ${x.label}  ${x.lines} lines, ~${x.tokens} tokens`).join('\n') : 'no saved output yet'); return 0; }
  if (id === 'prune') { const r = pruneOut(Number(op) || undefined); console.log(`gate out prune: removed ${r.removed}, ${r.mb.toFixed(1)} MB kept (cap ${r.cap} MB)`); return 0; }
  const f = join(outDir(), id + '.txt');
  if (!/^[a-z0-9]{4,40}$/.test(id) || !existsSync(f)) { console.log(`no saved output ${id}; gate out lists the recent ones`); return 1; }
  const lines = readFileSync(f, 'utf8').replace(/\r\n/g, '\n').split('\n'); const num = (i) => `${i + 1}: ${lines[i]}`;
  if (!op) { console.log(compact(lines.join('\n')).body.join('\n') + `\n[${lines.length} lines; grep <regex> or slice <from>:<to> for more]`); return 0; }
  if (op === 'grep') {
    let re; try { re = new RegExp(rest.join(' '), 'i'); } catch (e) { console.log('not a valid regular expression: ' + e.message); return 1; }
    const hits = []; lines.forEach((l, i) => { if (re.test(l)) hits.push(i); });
    console.log(hits.slice(0, 200).map(num).join('\n') + `\n[${hits.length} matching line(s)${hits.length > 200 ? ', first 200 shown' : ''}]`); return 0;
  }
  if (op === 'slice') {
    const m = /^(\d+):(\d+)$/.exec(rest[0] || ''); if (!m) { console.log('gate out <id> slice <from>:<to> (line numbers, at most 400 lines)'); return 1; }
    const a = Math.max(1, +m[1]), b = Math.min(lines.length, +m[2], a + 399);
    for (let i = a - 1; i < b; i++) console.log(num(i)); return 0;
  }
  console.log('gate out <id> [grep <regex> | slice <from>:<to>]'); return 1;
}
// keep the store under its cap, oldest copies first; called by gate done, gate hub and gate out prune, never in a hook
export function pruneOut(capMB) {
  const cap = capMB || Number(tokenAdapter().adapter.outMaxMB) || 200; const d = outDir();
  if (!existsSync(d)) return { removed: 0, mb: 0, cap };
  const files = readdirSync(d).filter((f) => f.endsWith('.txt')).map((f) => { const s = statSync(join(d, f)); return { f, size: s.size, t: s.mtimeMs }; }).sort((a, b) => a.t - b.t);
  let total = files.reduce((n, x) => n + x.size, 0), removed = 0; const gone = new Set();
  for (const x of files) { if (total <= cap * 1048576) break; try { unlinkSync(join(d, x.f)); total -= x.size; removed++; gone.add(x.f.slice(0, -4)); } catch { /* in use: next time */ } }
  if (removed) writeFileSync(join(d, 'index.jsonl'), readIndex().filter((x) => !gone.has(x.id)).map((x) => JSON.stringify(x)).join('\n') + '\n');
  return { removed, mb: total / 1048576, cap };
}

// ---------- outline ----------
const SYMBOL = [
  /^\s{0,4}(export\s+)?(default\s+)?(async\s+)?function\*?\s+[\w$]+/, /^\s{0,4}(export\s+)?(default\s+)?(abstract\s+)?class\s+[\w$]+/,
  /^(export\s+)?(const|let|var)\s+[\w$]+\s*=\s*(async\s*)?(\([^)]*\)|[\w$]+)\s*=>/, /^(export\s+)?(const|let|var)\s+[\w$]+\s*=\s*(async\s+)?function/,
  /^(export\s+)?(declare\s+)?(interface|type|enum|namespace)\s+[\w$]+/, /^\s{0,4}(async\s+)?def\s+\w+/, /^class\s+\w+/,
  /^func\s+(\([^)]*\)\s*)?\w+/, /^type\s+\w+\s+(struct|interface)/, /^\s{0,4}(pub(\([\w:]+\))?\s+)?(async\s+)?(fn|struct|enum|trait|impl|mod)\b/,
  /^\s{0,4}((public|private|protected|internal|static|final|abstract|override|open|suspend|sealed|data)\s+)*(fun|class|interface|object|enum class|struct|protocol|extension|func)\s+\w+/,
  /^\s{0,4}(public|private|protected|internal)\s+[\w<>[\],\s]+\s+\w+\s*\(/, /^#{1,4}\s+\S/, /^\s{0,2}(function|Function|filter)\s+[\w-]+/,
];
// limits count lines and symbols, never time, so a busy computer gives the same outline; a cut-short outline ends its last range where it stopped
export function outline(text, { maxLines = 200000, max = 80 } = {}) {
  const lines = String(text).split(/\r?\n/); const starts = [];
  const limit = Math.min(lines.length, maxLines);
  for (let i = 0; i < limit && starts.length <= max; i++) if (SYMBOL.some((re) => re.test(lines[i]))) starts.push(i);
  const end = starts.length > max ? starts.pop() : limit; // one symbol past the maximum only marks where the last one ends
  const stopped = end === lines.length ? '' : end < limit ? ` (first ${max} symbols)` : ` (stopped at line ${limit} of ${lines.length})`;
  if (!starts.length) return `no symbols found; ${lines.length} lines${stopped}`;
  const range = (start, k) => `  L${start + 1}-${starts[k + 1] ?? end}  ${lines[start].trim().slice(0, 100)}`;
  return starts.map(range).join('\n') + stopped;
}

// ---------- files and images ----------
const LOG = /\.(log|out|err|trace)$|(^|\/)logs?\//i;
const DATA = /\.(json|jsonl|ndjson|csv|tsv|xml|ya?ml|sql|lock|txt|geojson|har|svg|map)$|\.min\.(js|css)$|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|poetry\.lock|Gemfile\.lock|composer\.lock)$/i;
const CODE = /\.(m?[jt]sx?|c[jt]s|py|go|rs|java|kts?|swift|dart|rb|php|cs|c|cc|cpp|h|hpp|mm?|vue|svelte|scala|lua|sh|bash|ps1|psm1|r|ex|exs|erl|hs|clj|md|mdx|rst)$/i;
const IMG = /\.(png|jpe?g|gif|webp)$/i;
export const fileKind = (p) => { const f = norm(p); return LOG.test(f) ? 'log' : DATA.test(f) ? 'data' : CODE.test(f) ? 'code' : 'other'; };
function countLines(fp, cap = 64 << 20) {
  const fd = openSync(fp, 'r'); const b = Buffer.alloc(1 << 20); let n = 0, pos = 0, got;
  try { while (pos < cap && (got = readSync(fd, b, 0, b.length, pos)) > 0) { for (let i = 0; i < got; i++) if (b[i] === 10) n++; pos += got; } } finally { closeSync(fd); }
  const size = statSync(fp).size; return pos < size ? Math.round(n * size / pos) : n + 1;
}
export function imageWidth(fp) {
  let b, n; const fd = openSync(fp, 'r'); try { b = Buffer.alloc(65536); n = readSync(fd, b, 0, b.length, 0); } finally { closeSync(fd); }
  if (n >= 24 && b.readUInt32BE(0) === 0x89504e47) return b.readUInt32BE(16);
  if (n >= 10 && b.toString('latin1', 0, 4) === 'GIF8') return b.readUInt16LE(6);
  if (n >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const k = b.toString('latin1', 12, 16);
    if (k === 'VP8 ') return b.readUInt16LE(26) & 0x3fff; if (k === 'VP8L') return (b.readUInt32LE(21) & 0x3fff) + 1; if (k === 'VP8X') return 1 + b.readUIntLE(24, 3);
  }
  if (n >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < n) {
      if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return b.readUInt16BE(i + 7);
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}
const readSeen = (session, key) => {
  const p = join(runsDir(), (SAFE_ID.test(String(session || '')) ? session : 'cli') + '.jsonl'); if (!existsSync(p)) return false;
  return readFileSync(p, 'utf8').split('\n').some((l) => l.includes(`"key":"${key}"`) && l.includes('"outline":true'));
};
const keyOf = (s) => createHash('sha1').update(String(s)).digest('hex').slice(0, 10);

// ---------- shell ----------
const HEAVY = [
  /^(npm|pnpm|yarn|bun)\s+(test|t|ci|install|i|add|audit|outdated|ls|exec|build|run\s+\S*(test|build|lint|e2e|check|typecheck)\S*)\b/,
  /^npx\s+(-y\s+)?(jest|vitest|mocha|playwright|tsc|eslint|next\s+build|vite\s+build|prisma)\b/,
  /^(pytest|python3?\s+-m\s+(pytest|unittest|pip\s+install)|pip3?\s+install|jest|vitest|mocha|tsc|eslint|webpack|cargo\s+(test|build|check|clippy)|go\s+(test|build|vet)|mvn|gradle|\.\/gradlew|gradlew(\.bat)?|dotnet\s+(test|build|restore)|make|cmake\s+--build|ctest|bundle\s+(install|exec\s+rspec)|rspec|composer\s+install|flutter\s+(test|build|analyze|pub\s+get)|dart\s+(test|analyze)|swift\s+(build|test)|xcodebuild)\b/,
  /^git\s+(-C\s+\S+\s+)?(diff|log|show|blame|reflog)\b/, /^node\s+--test\b/,
  /^(adb\s+(-s\s+\S+\s+)?logcat|gh\s+(api|run\s+view|pr\s+diff)|curl|docker\s+(logs|build)|kubectl\s+logs|journalctl)\b/,
];
const STRUCTURED = /--json\b|--porcelain|--format[= ]?["']?(json|%)|--pretty[= ]["']?format|\s-o\s*(json|yaml|jsonpath)|--output[= ](json|yaml)|\bjq\b|--jq\b|\s-z\b|--name-only|--name-status|--stat\b|--shortstat|--numstat|\s(-n\s*|-)\d{1,2}\b|ConvertTo-Json/i;
const CUT = /\|\s*(head|tail|grep|egrep|rg|wc|gistline|less|more|tee|sort|uniq|awk|sed|cut|jq|Select-Object|Select-String|Out-File|Out-Null|Measure-Object|ConvertFrom-Json)\b|(^|[^0-9&>])>>?\s*[^&\s]|\bgate(\.mjs"?)?\s+(run|squeeze)\b|gistline|&\s*$|\bnohup\b|--watch\b|\bcurl\b[^|;&]*\s(-o|-O|--output)\b|\bexport\s|\bsource\s/i;
const segments = (cmd) => cmd.split(/&&|\|\||;|\n/).map((s) => s.trim().replace(/^(\w+=\S*\s+)+/, '')).filter(Boolean);
export const isHeavy = (cmd) => !STRUCTURED.test(cmd) && !CUT.test(cmd) && segments(cmd).some((s) => HEAVY.some((re) => re.test(s)));
export function wrapBash(cmd, budget, session) {
  return `{ ${cmd}\n} 2>&1 | ${selfCmd()} squeeze --label tokens.shell.heavy --budget ${budget}${SAFE_ID.test(String(session || '')) ? ' --run ' + session : ''}; ( exit \${PIPESTATUS[0]} )`;
}
export function wrapPwsh(cmd, budget, session) {
  const script = `$global:LASTEXITCODE = $null\n${cmd}\n$ok = $?\nif ($null -ne $LASTEXITCODE -and $LASTEXITCODE -ne 0) { exit $LASTEXITCODE } elseif (-not $ok) { exit 1 }`;
  return `${selfCmd()} run --label tokens.shell.heavy --budget ${budget}${SAFE_ID.test(String(session || '')) ? ' --run ' + session : ''} --ps ${Buffer.from(script, 'utf16le').toString('base64')}`;
}

const BINARY_DOC = /\.(pdf|docx|doc|xlsx|xls|pptx|ppt|odt|odp)$/i;
const MARKDOWN_DOC = /\.(md|markdown)$/i;
const PHONE_SHOT = /\b(?:adb\b[^|;&\n]*\b(?:screencap|screenrecord)\b|screencap\b|screenrecord\b)/i;
const RECURSIVE_GREP = /^\s*(?:grep\s+(?:-\w*[rR]\w*\s|--recursive)|rg\s|git\s+grep\s)/;
const GRAPHIFY_QUERY = /\bgraphify\s+(?:query|path|explain)\b/i;

// Tracks per-session markers in tmpdir for graphify recency, session reuse, and browser call counts.
function markerFile(kind, scopeKey) {
  const safeKey = createHash('sha1').update(String(scopeKey || 'default')).digest('hex').slice(0, 12);
  return join(tmpdir(), `mettlegate-${kind}-${safeKey}`);
}

export function recordGraphifyQuery(projectRoot) {
  try { writeFileSync(markerFile('graphify', resolve(projectRoot)), String(Date.now())); } catch { /* ignore */ }
}

// Returns true when graphify query/path/explain ran in this repo within recencyMinutes.
export function graphifyRecentlyUsed(projectRoot, recencyMinutes = 30) {
  const marker = markerFile('graphify', resolve(projectRoot));
  if (!existsSync(marker)) return false;
  try {
    const timestamp = Number(readFileSync(marker, 'utf8').trim());
    return Number.isFinite(timestamp) && (Date.now() - timestamp) <= recencyMinutes * 60000;
  } catch { return false; }
}

export function recordSessionList(sessionId) {
  try { writeFileSync(markerFile('session-list', sessionId), String(Date.now())); } catch { /* ignore */ }
}

export function sessionListSeen(sessionId) {
  return existsSync(markerFile('session-list', sessionId));
}

// Increments and returns the interactive browser tool call count for this session.
function nextBrowserCount(sessionId) {
  const marker = markerFile('browser-count', sessionId);
  let current = 0;
  try { if (existsSync(marker)) current = Number(readFileSync(marker, 'utf8').trim()) || 0; } catch { /* ignore */ }
  const updated = current + 1;
  try { writeFileSync(marker, String(updated)); } catch { /* ignore */ }
  return updated;
}

// ---------- the decision ----------
// findings: { rule, message, fix?(input) -> new input, before?, after?, key?, outline? }. No fix means the rule can only refuse.
export function findings(input, adapter) {
  const tool = String(input.tool_name || ''); const ti = input.tool_input || {}; const cwd = input.cwd || process.cwd();
  const P = (id) => paramsOf(adapter, id); const out = [];
  const repoRoot = findRoot(cwd) || cwd;
  const hasGraphify = existsSync(join(repoRoot, 'graphify-out', 'graph.json'));
  const big = (fp) => { try { const s = statSync(fp); return s.isFile() ? Math.ceil(s.size / 4) : 0; } catch { return 0; } };
  if (tool === 'Bash' || tool === 'PowerShell') {
    const cmd = String(ti.command || '');
    if (GRAPHIFY_QUERY.test(cmd)) recordGraphifyQuery(repoRoot);
    if (PHONE_SHOT.test(cmd) && !/\bSCREENSHOT_OK=/.test(cmd)) {
      out.push({ rule: 'tokens.phone.shot', key: keyOf(cmd), message: 'phone screenshot/screenrecord blocked: check state via UI dump or logs first; if truly needed, pass SCREENSHOT_OK="<why>"' });
    }
    if (hasGraphify && !/\bGRAPHIFY_SKIP=/.test(cmd) && segments(cmd).some((segment) => RECURSIVE_GREP.test(segment))) {
      const recency = P('tokens.graphify').recencyMinutes || 30;
      if (!graphifyRecentlyUsed(repoRoot, recency)) {
        out.push({ rule: 'tokens.graphify', key: keyOf(cmd), message: 'graphify-out/graph.json exists: query the knowledge graph first (`graphify query "<question>"` or `graphify explain "<name>"`) before recursive grep so resource search stays cheap (or pass GRAPHIFY_SKIP="<why>").' });
      }
    }
    const cat = /^\s*(?:cat|type|Get-Content)\s+("[^"]+"|'[^']+'|[^\s|;&<>]+)\s*$/i.exec(cmd);
    if (cat) {
      const fp = resolve(cwd, cat[1].replace(/^(["'])(.*)\1$/, '$2'));
      if (BINARY_DOC.test(fp)) {
        out.push({ rule: 'tokens.binary.read', key: keyOf(fp), message: `${basename(fp)} is a binary document; convert and compress it first (e.g. npx gistline --file "${basename(fp)}") instead of dumping raw bytes.` });
      }
      const tok = big(fp); const p = P('tokens.read.size');
      if (tok > p.fileTokensOver) { const n = p.sliceLines; const swap = `${fileKind(fp) === 'log' ? 'tail' : 'head'} -n ${n} ${cat[1]}`;
        out.push({ rule: 'tokens.read.size', key: keyOf(fp), before: tok, after: Math.min(tok, n * 12), message: `${basename(fp)} is ~${tok} tokens; ran ${swap} instead of cat (head, tail, grep or sed -n for other parts)`, fix: (i) => ({ ...i, tool_input: { ...i.tool_input, command: swap } }) }); }
    } else if (!ti.run_in_background && cmd.length < 10000 && isHeavy(cmd)) {
      const b = P('tokens.shell.heavy').budget;
      out.push({ rule: 'tokens.shell.heavy', key: keyOf(cmd), message: 'its output goes through gate squeeze: errors and both ends kept, full redacted copy saved (the footer names it); exit code unchanged',
        fix: (i) => ({ ...i, tool_input: { ...i.tool_input, command: tool === 'Bash' ? wrapBash(cmd, b, input.session_id) : wrapPwsh(cmd, b, input.session_id) } }) });
    }
  }
  if (tool === 'Grep' && hasGraphify) {
    const recency = P('tokens.graphify').recencyMinutes || 30;
    if (!graphifyRecentlyUsed(repoRoot, recency)) {
      out.push({ rule: 'tokens.graphify', key: keyOf(String(ti.pattern || 'grep')), message: 'graphify-out/graph.json exists: run `graphify query "<question>"` or `graphify explain "<name>"` before broad Grep searches.' });
    }
  }
  if (tool === 'Read' && ti.file_path) {
    const fp = resolve(cwd, String(ti.file_path));
    if (BINARY_DOC.test(fp) && ti.pages === undefined) {
      out.push({ rule: 'tokens.binary.read', key: keyOf(fp), message: `${basename(fp)} is a binary document; extract only what you need (npx gistline --file "${basename(fp)}" or Read with pages).` });
    } else if (/\.html?$/i.test(fp) && ti.offset === undefined && ti.limit === undefined && existsSync(fp)) {
      const lineTotal = countLines(fp);
      const maxHtml = P('tokens.binary.read').maxHtmlLines || 200;
      if (lineTotal > maxHtml) {
        out.push({ rule: 'tokens.binary.read', key: keyOf(fp), message: `${basename(fp)} is ${lineTotal} lines of HTML (over ${maxHtml}); compress it with npx gistline --file "${basename(fp)}" or Read with offset and limit.` });
      }
    } else if (MARKDOWN_DOC.test(fp) && ti.offset === undefined && ti.limit === undefined && existsSync(fp)) {
      const lineTotal = countLines(fp);
      const maxMarkdown = P('tokens.doc.sections').maxLines || 120;
      if (lineTotal > maxMarkdown) {
        const stem = basename(fp).replace(MARKDOWN_DOC, '');
        out.push({ rule: 'tokens.doc.sections', key: keyOf(fp), message: `${basename(fp)} has ${lineTotal} lines (over ${maxMarkdown}); read only the section you need: gate docsec "<words>" -f ${stem} (or --list), or Read with offset and limit.` });
      }
    } else if (IMG.test(fp)) {
      const w = (() => { try { return imageWidth(fp); } catch { return null; } })(); const mx = P('tokens.image.size').maxWidth;
      if (w && w > mx) out.push({ rule: 'tokens.image.size', key: keyOf(fp), message: `${basename(fp)} is ${w} px wide (over ${mx}); read a smaller copy, e.g. magick "${basename(fp)}" -resize ${mx}x small.png` });
    } else if (ti.offset === undefined && ti.limit === undefined && ti.pages === undefined && !/\.(pdf|ipynb)$/i.test(fp)) {
      if (hasGraphify && fileKind(fp) === 'code') {
        const recency = P('tokens.graphify').recencyMinutes || 30;
        if (!graphifyRecentlyUsed(repoRoot, recency) && existsSync(fp) && countLines(fp) > 120) {
          out.push({ rule: 'tokens.graphify', key: keyOf(fp), message: `graphify-out/graph.json exists: query the graph (\`graphify explain "${basename(fp)}"\` or \`graphify query\`) or Read with offset+limit instead of reading whole source files.` });
        }
      }
      const tok = big(fp); const p = P('tokens.read.size');
      if (tok > p.fileTokensOver) {
        const kind = fileKind(fp); const n = p.sliceLines; const name = basename(fp); const key = keyOf(fp);
        if (kind === 'code') {
          if (!readSeen(input.session_id, key)) {
            let ol; try { const fd = openSync(fp, 'r'); const b = Buffer.alloc(Math.min(statSync(fp).size, 8 << 20)); readSync(fd, b, 0, b.length, 0); closeSync(fd); ol = outline(b.toString('utf8')); } catch (e) { ol = 'no outline: ' + e.message; }
            out.push({ rule: 'tokens.read.size', key, outline: true, before: tok, after: tokensOf(ol), message: `${name} is ~${tok} tokens (over ${p.fileTokensOver}). Outline:\n${ol}\nRead the part you need with offset and limit. The same whole-file read again in this session is let through.` });
          }
        } else {
          const lines = countLines(fp); const off = kind === 'log' ? Math.max(1, lines - n + 1) : undefined;
          out.push({ rule: 'tokens.read.size', key, before: tok, after: Math.min(tok, Math.ceil(tok * n / Math.max(lines, 1))),
            message: `${name} is ~${tok} tokens, ${lines} lines; reading its ${kind === 'log' ? 'last' : 'first'} ${n} lines. Use offset and limit for another part.`,
            fix: (i) => ({ ...i, tool_input: { ...i.tool_input, ...(off ? { offset: off } : {}), limit: n } }) });
        }
      }
    }
  }
  const leaf = tool.split('__').pop();
  const isMcp = tool.startsWith('mcp__');
  if (isMcp && leaf === 'list_sessions') recordSessionList(input.session_id);
  if (isMcp && leaf === 'start_session' && input.hook_event_name !== 'PostToolUse' && !ti.proposal_id && !sessionListSeen(input.session_id)) {
    out.push({ rule: 'tokens.session.reuse', key: keyOf(input.session_id || 'session'), message: 'reuse an existing session before starting a new one: call list_sessions first and send work to the session that already has context.' });
  }
  const rd = P('tokens.browser.read').maxChars, sc = P('tokens.browser.shot').maxScale;
  const fixRead = (x) => (typeof x.max_chars === 'number' && x.max_chars <= rd ? null : { ...x, max_chars: rd });
  const fixShot = (x) => (!['screenshot', 'zoom'].includes(x.action) || (typeof x.scale === 'number' && x.scale <= sc) ? null : { ...x, scale: sc });
  if (isMcp && ['get_page_text', 'read_page', 'computer', 'browser_batch'].includes(leaf) && !existsSync(join(repoRoot, '.claude', 'browser_ok'))) {
    const cap = P('tokens.browser.cap').maxCalls || 30;
    const count = nextBrowserCount(input.session_id || 'session');
    if (count > cap) {
      out.push({ rule: 'tokens.browser.cap', key: keyOf(input.session_id || 'session'), message: `interactive browser call ${count} exceeds cap (${cap} per session): script the remaining flow with Playwright instead of clicking step by step.` });
    }
  }
  if (isMcp && ['get_page_text', 'read_page'].includes(leaf) && fixRead(ti)) out.push({ rule: 'tokens.browser.read', message: `page text capped at ${rd} characters (read_page ref_id or find for a part)`, fix: (i) => ({ ...i, tool_input: fixRead(i.tool_input) || i.tool_input }) });
  if (isMcp && leaf === 'computer' && fixShot(ti)) out.push({ rule: 'tokens.browser.shot', message: `screenshot at scale ${sc} (zoom a region for detail)`, fix: (i) => ({ ...i, tool_input: fixShot(i.tool_input) || i.tool_input }) });
  if (isMcp && leaf === 'browser_batch' && Array.isArray(ti.actions)) {
    const each = (kind, f) => (i) => ({ ...i, tool_input: { ...i.tool_input, actions: i.tool_input.actions.map((a) => (kind.includes(a?.name) && a.input && f(a.input) ? { ...a, input: f(a.input) } : a)) } });
    if (ti.actions.some((a) => ['get_page_text', 'read_page'].includes(a?.name) && a.input && fixRead(a.input))) out.push({ rule: 'tokens.browser.read', message: `page text in the batch capped at ${rd} characters`, fix: each(['get_page_text', 'read_page'], fixRead) });
    if (ti.actions.some((a) => a?.name === 'computer' && a.input && fixShot(a.input))) out.push({ rule: 'tokens.browser.shot', message: `screenshots in the batch at scale ${sc}`, fix: each(['computer'], fixShot) });
  }
  if (tool === 'WebFetch' || tool === 'WebSearch') out.push({ rule: 'tokens.web', message: `${tool} puts the whole page in context; fetch it with curl -sL "<url>" | gate squeeze --label page (or gate run --label page -- curl -sL "<url>"): squeezed, full copy saved` });
  if (tool === 'Agent' || tool === 'Task') out.push({ rule: 'tokens.agents', message: 'a subagent spends its own context and hands back a summary you cannot check; do this work in this session' });
  return out;
}
// apply each finding's rule action. Returns { refuse, input (changed tool_input or null), notes }
export function decide(input, adapter = tokenAdapter(input.cwd).adapter) {
  const ctx = { adapter }; const notes = []; let cur = input, changed = false; const session = input.session_id; const tool = input.tool_name;
  for (const f of findings(input, adapter)) {
    const act = ruleAction(ctx, f.rule); const how = `(${f.rule}; change it: gate rule ${f.rule} warn|off)`;
    const rec = { rule: f.rule, tool, before: f.before ?? null, after: f.after ?? null, key: f.key, ...(f.outline ? { outline: true } : {}) };
    if (act === 'off') continue;
    if (act === 'observe') { logRun(session, { ...rec, action: 'observe' }); continue; }
    if (act === 'warn') { logRun(session, { ...rec, action: 'warn' }); notes.push(`[${f.rule}, warn] ${f.message}`); continue; }
    if (act === 'rewrite' && f.fix) { cur = f.fix(cur); changed = true; logRun(session, { ...rec, action: 'rewrite' }); notes.push(`[${f.rule}] ${f.message} ${how}`); continue; }
    logRun(session, { ...rec, action: 'block' });
    return { refuse: `${f.message} ${how}`, input: null, notes };
  }
  return { refuse: null, input: changed ? cur.tool_input : null, notes };
}
// the PreToolUse hook: { code, out, err }. A rewrite carries no permission decision, so the user's permission rules still apply.
export function tokensHook(input) {
  let d; try { d = decide(input); } catch { return { code: 0, out: '' }; } // a broken token rule never blocks work
  if (d.refuse) return { code: 2, err: d.refuse + '\n' };
  if (!d.input && !d.notes.length) return { code: 0, out: '' };
  return { code: 0, out: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...(d.input ? { updatedInput: d.input } : {}), ...(d.notes.length ? { additionalContext: d.notes.join('\n') } : {}) } }) };
}

// ---------- learn and stats ----------
export function readRuns() {
  const d = runsDir(); const s = {}; if (!existsSync(d)) return s;
  for (const f of readdirSync(d).filter((x) => x.endsWith('.jsonl'))) {
    s[f.slice(0, -6)] = readFileSync(join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  }
  return s;
}
const saved = (x) => (typeof x.before === 'number' && typeof x.after === 'number' ? Math.max(0, x.before - x.after) : 0);
export function learnReport() {
  const runs = readRuns(); const sessions = Object.keys(runs).filter((k) => k !== 'cli' && runs[k].length);
  if (sessions.length < 5) return { ok: false, text: `gate learn: ${sessions.length} session(s) logged; ${5 - sessions.length} more needed before a recommendation. Token rules in watch mode log what they would do without changing anything (gate setup --tokens watch).` };
  const per = {}; let would = 0;
  for (const k of sessions) for (const x of runs[k]) {
    if (!/^tokens\./.test(x.rule)) continue; const p = per[x.rule] = per[x.rule] || { hits: 0, would: 0, saved: 0 };
    p.hits++; if (x.action === 'observe') { p.would += saved(x); would += saved(x); } else p.saved += saved(x);
  }
  const avg = Math.round(would / sessions.length);
  const rec = avg >= 2000 ? `recommend: turn token fixes on (profile solo): gate setup --tokens on --profile solo  (watch mode saw ~${avg} tokens a session to save)`
    : `recommend: profile light with token rules on; little to save so far (~${avg} tokens a session): gate setup --tokens on --profile light`;
  const rows = Object.entries(per).map(([r, p]) => `  ${r.padEnd(22)} ${String(p.hits).padStart(5)} hit(s)  would save ~${p.would}  saved ~${p.saved}`);
  return { ok: true, text: [`gate learn: ${sessions.length} sessions`, ...(rows.length ? rows : ['  no token rule hits yet']), rec].join('\n') };
}
export function statsReport() {
  const runs = readRuns(); const per = {}; let hitSessions = 0, frictionSessions = 0, unrecovered = 0;
  for (const [k, list] of Object.entries(runs)) {
    const tl = list.filter((x) => /^tokens\./.test(x.rule)); if (!tl.length) continue; if (k !== 'cli') hitSessions++;
    const blocks = {}; let bad = 0;
    for (const x of tl) {
      const p = per[x.rule] = per[x.rule] || { rewrites: 0, refusals: 0, observed: 0, squeezed: 0, saved: 0 };
      if (x.action === 'rewrite') p.rewrites++; else if (x.action === 'block') p.refusals++; else if (x.action === 'observe') p.observed++; else if (x.action === 'squeeze') p.squeezed++;
      if (x.action !== 'observe') p.saved += saved(x);
      if (x.action === 'block' && !x.outline) { const b = x.rule + ':' + x.key; blocks[b] = (blocks[b] || 0) + 1; if (blocks[b] === 2) bad++; }
    }
    unrecovered += bad; if (bad && k !== 'cli') frictionSessions++;
  }
  const tfi = hitSessions ? frictionSessions / hitSessions : 0;
  const rows = Object.entries(per).map(([r, p]) => `  ${r.padEnd(22)} rewrites ${p.rewrites}  squeezed ${p.squeezed}  refusals ${p.refusals}  observed ${p.observed}  saved ~${p.saved} tokens`);
  return [`gate stats: ${Object.keys(runs).length} session log(s)`, ...(rows.length ? rows : ['  no token rule events yet']),
    `  refusals not recovered (the same rule refused the same target again in one session): ${unrecovered}`,
    `  Task Friction Index: ${tfi.toFixed(2)} (sessions with an unrecovered refusal / sessions with a token rule hit; goal under 0.20)`].join('\n');
}
export function savedToday() {
  const day = new Date().toISOString().slice(0, 10); let n = 0, tok = 0;
  for (const list of Object.values(readRuns())) for (const x of list) if (String(x.at).startsWith(day) && /^tokens\./.test(x.rule) && x.action !== 'observe') { n++; tok += saved(x); }
  return { events: n, saved: tok };
}
