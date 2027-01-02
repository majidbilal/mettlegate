// mettlegate lifecycle (v0.13.0): the handoff drafted by gate done, the services doc rule, the paid-build guard,
// routines (scheduled checks written as cron, Task Scheduler or GitHub Actions entries, with no daemon), human approve
// criteria and group goals. Pure helpers: gate.mjs wires them into its commands and hooks. Nothing runs at load time.
import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

const norm = (p) => String(p).replace(/\\/g, '/');
const readJ = (p, d) => { try { return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : d; } catch { return d; } };
const writeJ = (p, v) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(v, null, 2) + '\n'); };
// the shell segments of a command, quotes blanked, each with its leading VAR=x assignments and npx dropped
const segments = (cmd) => String(cmd).replace(/"[^"]*"|'[^']*'/g, '""').split(/&&|\|\||;|\||\n/)
  .map((s) => s.trim().replace(/^(?:\w+=(?:""|\S*)\s+)+/, '').replace(/^npx\s+(?:-y\s+)?/, '')).filter(Boolean);

// ---------- handoff from gate done ----------
// one dated line from the What parts of the task summary ("1. What: x. Why: ..."), at most 400 characters
export function handoffLine(summary, task, day = new Date().toISOString().slice(0, 10)) {
  const whats = String(summary || '').split('\n').map((l) => /What:\s*(.+?)(?:\.\s+Why:|\s+Why:|$)/i.exec(l)?.[1]?.trim().replace(/\.$/, '')).filter(Boolean);
  const body = whats.length ? whats.join('; ') : String(summary || '').split('\n')[0].replace(/^\d+\.\s*/, '').trim();
  const line = `- ${day} ${task}: ${body}`;
  return line.length > 400 ? line.slice(0, 397) + '...' : line;
}
// the handoff file gate done writes to: the adapter's, else docs/HANDOFF.md when it exists; null when there is none
export function handoffFile(R, adapter = {}) {
  if (adapter.handoff) return adapter.handoff;
  return existsSync(join(R, 'docs/HANDOFF.md')) ? 'docs/HANDOFF.md' : null;
}
// appends the line unless that task already has a line for that day; true when it wrote
export function appendHandoff(R, file, line) {
  const p = join(R, file); const text = existsSync(p) ? readFileSync(p, 'utf8') : '';
  const key = /^- (\d{4}-\d{2}-\d{2} [^:]+):/.exec(line)?.[1];
  if (key && text.split('\n').some((l) => l.startsWith(`- ${key}:`))) return false;
  mkdirSync(dirname(p), { recursive: true });
  appendFileSync(p, (text && !text.endsWith('\n') ? '\n' : '') + line + '\n');
  return true;
}

// ---------- services doc (rule docs.services) ----------
// a known service CLI, the service it talks to, and the words that count as listing it in the doc
export const SERVICES = [
  ['gh', 'GitHub', /github/i], ['vercel', 'Vercel', /vercel/i], ['firebase', 'Firebase', /firebase/i], ['eas', 'Expo EAS', /\beas\b|expo/i],
  ['supabase', 'Supabase', /supabase/i], ['netlify', 'Netlify', /netlify/i], ['fly', 'Fly.io', /\bfly(?:\.io|ctl)?\b/i], ['flyctl', 'Fly.io', /\bfly(?:\.io|ctl)?\b/i],
  ['wrangler', 'Cloudflare', /cloudflare|wrangler/i], ['heroku', 'Heroku', /heroku/i], ['aws', 'AWS', /\baws\b|amazon web services/i],
  ['gcloud', 'Google Cloud', /google cloud|gcloud|\bgcp\b/i], ['az', 'Azure', /azure/i], ['stripe', 'Stripe', /stripe/i],
  ['railway', 'Railway', /railway/i], ['doctl', 'DigitalOcean', /digitalocean|doctl/i], ['render', 'Render', /render\.com|\brender\b/i],
];
export function servicesFile(R, adapter = {}) {
  if (adapter.services) return adapter.services;
  return ['docs/SERVICES.md', 'docs/TOOLS_AND_SERVICES.md'].find((f) => existsSync(join(R, f))) || null;
}
// the note for a command that uses a service the doc does not name, or null
export function servicesProblem(R, adapter, cmd) {
  const file = servicesFile(R, adapter); if (!file || !existsSync(join(R, file))) return null;
  const doc = readFileSync(join(R, file), 'utf8'); const missing = [];
  for (const seg of segments(cmd)) { const bin = seg.split(/\s+/)[0];
    const s = SERVICES.find(([cli]) => cli === bin); if (s && !s[2].test(doc) && !missing.includes(s[1])) missing.push(s[1]); }
  return missing.length ? `This uses ${missing.join(', ')}, which ${norm(file)} does not list. Add a row for each: what it is for, the account, and where its keys live (names only, never values).` : null;
}

// ---------- paid builds (rule build.paid) ----------
// commands that spend paid build minutes or credits; a local build, a listing or a log read does not
export const PAID_BUILDS = [
  ['EAS', /^eas\s+build(?!:)(?![^]*--local\b)/], ['GitHub Actions', /^gh\s+(?:workflow\s+run|run\s+rerun)\b/],
  ['Cloud Build', /^gcloud\s+builds\s+submit\b/], ['Codemagic', /^curl\b.*api\.codemagic\.io\/builds\b/],
  ['Azure Pipelines', /^az\s+pipelines\s+run\b/],
];
export function paidBuild(cmd) {
  const raw = String(cmd); // Codemagic's URL sits inside the curl arguments, so match those on the raw segment
  for (const seg of raw.split(/&&|\|\||;|\n/).map((s) => s.trim().replace(/^(?:\w+=(?:"[^"]*"|'[^']*'|\S*)\s+)+/, '').replace(/^npx\s+(?:-y\s+)?/, ''))) {
    const hit = PAID_BUILDS.find(([, re]) => re.test(seg)); if (hit) return hit[0];
  }
  return null;
}
export const paidBuildMsg = (name) => `Paid build gate refused: this starts a ${name} build, which spends paid build minutes or credits. Check it locally first (tests pass, a local build works, the config and version are right), then run it again with GATE_OK="build: <what you checked>" in the command (logged).`;

// ---------- routines ----------
// scheduled checks kept in docs/gate/routines.json; exported as cron, schtasks or a GitHub Actions workflow
export const EVERY = ['hour', 'day', 'week'], DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const routinesPath = (R, docs = 'docs/gate') => join(R, docs, 'routines.json');
export const readRoutines = (R, docs) => readJ(routinesPath(R, docs), { routines: [] }).routines || [];
export function routineProblem(r) {
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(r.name || '')) return 'name is 2-40 lowercase letters, digits or dashes';
  if (!String(r.cmd || '').trim()) return 'give the command to run, in quotes';
  if (!EVERY.includes(r.every)) return `every is one of ${EVERY.join(', ')}`;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.at)) return 'at is HH:MM, 00:00 to 23:59';
  if (!DAYS.includes(r.day)) return `day is one of ${DAYS.join(', ')}`;
  return null;
}
export function addRoutine(R, docs, o) {
  const r = { name: o.name, cmd: String(o.cmd || '').trim(), every: o.every, at: o.at || '09:00', day: o.day || 'mon' };
  const bad = routineProblem(r); if (bad) return { error: bad };
  const list = readRoutines(R, docs).filter((x) => x.name !== r.name); list.push(r);
  writeJ(routinesPath(R, docs), { routines: list }); return { routine: r };
}
export function removeRoutine(R, docs, name) {
  const list = readRoutines(R, docs); const left = list.filter((x) => x.name !== name);
  if (left.length === list.length) return false; writeJ(routinesPath(R, docs), { routines: left }); return true;
}
export function cronOf(r) {
  const [h, m] = r.at.split(':').map(Number);
  return r.every === 'hour' ? `${m} * * * *` : r.every === 'day' ? `${m} ${h} * * *` : `${m} ${h} * * ${DAYS.indexOf(r.day)}`;
}
export function exportRoutines(list, kind, R) {
  const root = norm(R);
  if (kind === 'cron') return list.map((r) => `${cronOf(r)} cd "${root}" && ${r.cmd} >> .claude/gate/routines.log 2>&1  # gate routine ${r.name}`).join('\n');
  if (kind === 'windows') return list.map((r) => {
    const sc = r.every === 'hour' ? '/SC HOURLY' : r.every === 'day' ? '/SC DAILY' : `/SC WEEKLY /D ${r.day.toUpperCase()}`;
    return `schtasks /Create /F /TN "gate-${r.name}" ${sc} /ST ${r.at} /TR "cmd /c cd /d \\"${root.replace(/\//g, '\\')}\\" && ${r.cmd.replace(/"/g, '\\"')}"`;
  }).join('\n');
  if (kind === 'actions') {
    const crons = [...new Set(list.map(cronOf))];
    return ['# written by gate routine export actions; change routines with gate routine add/rm, then export again', 'name: gate routines', 'on:', '  schedule:',
      ...crons.map((c) => `    - cron: '${c}'`), '  workflow_dispatch: {}', 'jobs:', ...list.flatMap((r) => [
        `  ${r.name}:`, `    if: github.event_name == 'workflow_dispatch' || github.event.schedule == '${cronOf(r)}'`, '    runs-on: ubuntu-latest', '    steps:',
        '      - uses: actions/checkout@v4', '      - uses: actions/setup-node@v4', '        with: { node-version: 20 }', `      - run: ${JSON.stringify(r.cmd)}`])].join('\n') + '\n';
  }
  return null;
}

// ---------- approve criteria ----------
// a criterion of kind approve carries test=approve:<role>::<name>; gate approve records a signed fact for it on the
// function's current code hash. Only a person at a terminal can sign: an agent's shell has no terminal.
export const APPROVE_PACK = 'approve';
export function approveProblem({ fn, id, by, tty, crit }) {
  if (!fn) return `unknown function ${id}`;
  if (!tty) return 'gate approve is signed by a person at a terminal; an agent cannot approve. Ask the owner to run it.';
  if (String(by || '').trim().length < 2) return 'say who approves: gate approve <fn> [cN] by=<name>';
  if (!['built', 'proven', 'shipped'].includes(fn.status)) return `${id} is ${fn.status}; approve comes after it is built`;
  if (!crit.length) return `${id} has no approve criteria${crit === null ? '' : ' to sign'} (add one: kind=approve test=approve:<role>::<name>)`;
  return null;
}

// ---------- goals ----------
export function goalProblem(text) { return String(text || '').trim().length < 8 ? 'a goal is a sentence of 8+ characters: gate goal <group> "<what this group is for>"' : null; }

// ---------- manifest services, cross-project catalog, stop handoff, and commit author ----------
const MANIFEST_PATTERN = /(^|\/)(package\.json|pubspec\.yaml|pyproject\.toml|requirements[^/]*\.txt|app\.json|firebase\.json|wrangler\.toml|vercel\.json|go\.mod|Cargo\.toml|Gemfile|composer\.json|\.env\.example|supabase\/config\.toml|\.github\/workflows\/[^/]+\.ya?ml)$/i;

// Scaffolds docs/TOOLS_AND_SERVICES.md when a project has no services doc yet.
export function ensureServicesDoc(projectRoot, adapter = {}) {
  const targetFile = adapter.services || 'docs/TOOLS_AND_SERVICES.md';
  const fullPath = join(projectRoot, targetFile);
  if (existsSync(fullPath)) return null;
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, [
    '# Tools, Applications & Services',
    '',
    'List every external service, cloud account, SDK, and tool used by this project (key names only, never values).',
    '',
    '| Service / App | Purpose | Account / Owner | Key Env Vars (names only) | Used By |',
    '|---|---|---|---|---|',
    '',
  ].join('\n'));
  return targetFile;
}

// Checks whether a manifest/config change updated the services doc alongside it.
export function manifestServicesProblem(projectRoot, adapter = {}, changedFiles = []) {
  const normalized = changedFiles.map((filePath) => norm(filePath));
  const touchedManifests = normalized.filter((filePath) => MANIFEST_PATTERN.test(filePath));
  if (!touchedManifests.length) return null;
  const docFile = servicesFile(projectRoot, adapter) || adapter.services || 'docs/TOOLS_AND_SERVICES.md';
  if (normalized.includes(norm(docFile))) return null;
  return `Manifest or service config changed (${touchedManifests.slice(0, 4).join(', ')}) without updating ${norm(docFile)}. `
    + `Add or update the row (service/app, purpose, account, env var names only) before proceeding.`;
}

// Aggregates this project's services doc into a shared user-level catalog for reuse across projects.
export function syncServicesCatalog(projectRoot, adapter = {}, catalogPath = '') {
  const docFile = servicesFile(projectRoot, adapter);
  if (!docFile || !catalogPath || !existsSync(join(projectRoot, docFile))) return false;
  const projectLabel = norm(projectRoot).split('/').pop() || 'project';
  const sourceBody = readFileSync(join(projectRoot, docFile), 'utf8').trim();
  const markerStart = `<!-- project:${projectLabel} -->`;
  const markerEnd = `<!-- /project:${projectLabel} -->`;
  const block = `${markerStart}\n## ${projectLabel}\n\n${sourceBody}\n${markerEnd}`;
  const existing = existsSync(catalogPath) ? readFileSync(catalogPath, 'utf8') : '# Shared Services Catalog\n\nCheck here before creating a new account or service.\n';
  const sectionPattern = new RegExp(`${markerStart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${markerEnd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  const updated = sectionPattern.test(existing) ? existing.replace(sectionPattern, block) : `${existing.trimEnd()}\n\n${block}\n`;
  mkdirSync(dirname(catalogPath), { recursive: true });
  writeFileSync(catalogPath, updated);
  return true;
}

// Checks whether a commit command injects Co-Authored-By trailers or violates the configured single author.
export function authorProblem(commandText, expectedAuthor = '', configuredName = '') {
  const rawCommand = String(commandText || '');
  if (/Co-Authored-By:/i.test(rawCommand)) {
    return 'Commit message contains a Co-Authored-By trailer. Remove Co-Authored-By so commits stay under the repository owner only.';
  }
  const cleanExpected = String(expectedAuthor || '').trim();
  if (!cleanExpected) return null;
  const authorFlag = /--author(?:=|\s+)(?:"([^"]+)"|'([^']+)'|(\S+))/i.exec(rawCommand);
  const effectiveAuthor = (authorFlag?.[1] || authorFlag?.[2] || authorFlag?.[3] || configuredName || '').trim();
  if (effectiveAuthor && !effectiveAuthor.toLowerCase().includes(cleanExpected.toLowerCase())) {
    return `Commit author "${effectiveAuthor}" does not match configured owner "${cleanExpected}". Set git config user.name "${cleanExpected}" and retry.`;
  }
  return null;
}

