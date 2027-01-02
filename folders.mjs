// mettlegate folders: enforces clean project folder structure, asks why before new folders, and prevents duplicate-purpose files.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { wordsOf } from './names.mjs';

const FOLDERS_STORE = 'docs/gate/folders.json';
const IGNORED_SEGMENTS = new Set(['.git', '.claude', '.ci', '.github', '.vscode', 'node_modules', 'dist', 'build', 'coverage', '.venv', 'venv', '__pycache__', 'graphify-out']);
const GENERIC_STEMS = new Set(['index', 'main', 'app', 'init', 'mod', 'types', 'constants', 'config', 'readme', 'setup', 'entry', 'page', 'layout', 'route', 'error', 'loading']);
const ROLE_SUFFIXES = new Set(['util', 'utils', 'helper', 'helpers', 'service', 'services', 'manager', 'handler', 'handlers', 'controller', 'module', 'lib', 'common', 'shared', 'core', 'tool', 'tools']);
const SYNONYM_GROUPS = [
  ['format', 'parse', 'convert', 'transform', 'normalize', 'sanitize'],
  ['auth', 'login', 'session', 'token', 'credential', 'identity'],
  ['date', 'time', 'clock', 'calendar', 'schedule', 'timestamp'],
  ['store', 'cache', 'storage', 'persist', 'state', 'memory'],
  ['fetch', 'request', 'client', 'http', 'api', 'network'],
  ['validate', 'check', 'verify', 'guard', 'lint', 'assert'],
  ['email', 'mail', 'notify', 'notification', 'alert', 'message'],
  ['file', 'path', 'folder', 'directory', 'disk', 'archive'],
  ['user', 'account', 'profile', 'member', 'person'],
  ['price', 'money', 'currency', 'billing', 'payment', 'invoice'],
];

const normalizeSlash = (rawPath) => String(rawPath || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
const isIgnoredFolder = (folderPath) => normalizeSlash(folderPath).split('/').some((segment) => !segment || IGNORED_SEGMENTS.has(segment));
const canonicalWord = (word) => {
  const lower = String(word || '').toLowerCase().replace(/s$/, '');
  const group = SYNONYM_GROUPS.find((entries) => entries.some((entry) => entry.replace(/s$/, '') === lower));
  return group ? group[0] : lower;
};

// Reads approved custom folders recorded by gate folder approve.
export function readApprovedFolders(projectRoot) {
  const storePath = join(projectRoot, FOLDERS_STORE);
  if (!existsSync(storePath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(storePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

// Records a justified new folder in docs/gate/folders.json so future edits in it pass.
export function saveApprovedFolder(projectRoot, folderPath, entry) {
  const cleanFolder = normalizeSlash(folderPath);
  const storePath = join(projectRoot, FOLDERS_STORE);
  const current = readApprovedFolders(projectRoot);
  current[cleanFolder] = {
    purpose: String(entry.purpose || '').trim(),
    unlike: String(entry.unlike || '').trim(),
    why: String(entry.why || '').trim(),
    recorded: new Date().toISOString().slice(0, 10),
  };
  mkdirSync(dirname(storePath), { recursive: true });
  writeFileSync(storePath, JSON.stringify(current, null, 2) + '\n');
  return { folder: cleanFolder, entry: current[cleanFolder] };
}

// Combines stack pack layout blueprints, repo layout settings, and approved folders.
export function projectLayout(projectRoot, adapter = {}, packs = {}) {
  const merged = {};
  for (const packName of adapter.packs || Object.keys(packs)) {
    const packLayout = packs[packName]?.layout;
    if (packLayout && typeof packLayout === 'object') Object.assign(merged, packLayout);
  }
  if (adapter.layout && typeof adapter.layout === 'object') Object.assign(merged, adapter.layout);
  for (const [folderPath, record] of Object.entries(readApprovedFolders(projectRoot))) {
    merged[normalizeSlash(folderPath)] = record.purpose || 'approved folder';
  }
  return merged;
}

// Walks the repository up to maxDepth and returns existing non-ignored directories.
export function existingFoldersIn(projectRoot, maxDepth = 4) {
  const found = [];
  const walk = (currentDir, prefix, depth) => {
    if (depth > maxDepth || !existsSync(currentDir)) return;
    let entries;
    try { entries = readdirSync(currentDir); } catch { return; }
    for (const entry of entries) {
      if (IGNORED_SEGMENTS.has(entry) || entry.startsWith('.')) continue;
      const fullPath = join(currentDir, entry);
      try { if (!statSync(fullPath).isDirectory()) continue; } catch { continue; }
      const relativeFolder = prefix ? `${prefix}/${entry}` : entry;
      found.push(relativeFolder);
      walk(fullPath, relativeFolder, depth + 1);
    }
  };
  walk(projectRoot, '', 0);
  return found.sort();
}

// Checks whether creating a file or directory introduces an unapproved new folder.
export function folderProblem(projectRoot, relativePath, adapter = {}, packs = {}) {
  const cleanTarget = normalizeSlash(relativePath);
  if (/[[\]*?<>|=;"'`]/.test(cleanTarget) || /^s\/[^/]*\/[^/]*\/?$/.test(cleanTarget)) return null;
  const folderPath = dirname(cleanTarget) === '.' ? '' : normalizeSlash(dirname(cleanTarget));
  if (!folderPath || isIgnoredFolder(folderPath)) return null;
  if (existsSync(join(projectRoot, folderPath))) return null;
  const layout = projectLayout(projectRoot, adapter, packs);
  if (layout[folderPath]) return null;
  const segments = folderPath.split('/');
  const missingTop = segments.find((_, index) => !existsSync(join(projectRoot, segments.slice(0, index + 1).join('/'))))
    ? segments.slice(0, segments.findIndex((_, index) => !existsSync(join(projectRoot, segments.slice(0, index + 1).join('/')))) + 1).join('/')
    : folderPath;
  if (layout[missingTop]) return null;
  const existing = existingFoldersIn(projectRoot);
  const layoutSummary = Object.entries(layout).slice(0, 10).map(([folder, purpose]) => `  - ${folder}: ${purpose}`);
  const existingSummary = existing.slice(0, 12).map((folder) => `  - ${folder}${layout[folder] ? `: ${layout[folder]}` : ''}`);
  return [
    `New folder "${folderPath}" is not in this project's existing folders or approved layout.`,
    'Use an existing folder instead so the repository stays clean.',
    existingSummary.length ? 'Existing folders:\n' + existingSummary.join('\n') : '',
    layoutSummary.length ? 'Recommended layout for this stack:\n' + layoutSummary.join('\n') : '',
    `If "${folderPath}" is genuinely required and no existing folder fits, record why first:`,
    `  gate folder approve ${folderPath} purpose="<what lives here>" unlike="<closest existing folder>" why="<why the existing folder cannot hold this>"`,
  ].filter(Boolean).join('\n');
}

// Extracts directory targets from mkdir shell commands for preBash checking.
export function mkdirTargets(commandText) {
  const targets = [];
  const pattern = /\b(?:mkdir|New-Item\b[^;|&]*-ItemType\s+Directory[^;|&]*-Path)\s+([^|;&\n]+)/gi;
  let match;
  while ((match = pattern.exec(String(commandText || '')))) {
    for (const token of match[1].trim().split(/\s+/)) {
      if (!token || token.startsWith('-')) continue;
      targets.push(token.replace(/^["']|["']$/g, ''));
    }
  }
  return targets;
}

// Extracts meaningful domain words from a source filename, stripping generic role suffixes.
function fileDomainWords(filePath) {
  const stem = basename(filePath, extname(filePath)).replace(/\.(test|spec|d)$/i, '');
  if (GENERIC_STEMS.has(stem.toLowerCase())) return [];
  const rawWords = wordsOf(stem).map((word) => word.toLowerCase()).filter((word) => word.length > 2);
  const domain = rawWords.filter((word) => !ROLE_SUFFIXES.has(word)).map(canonicalWord);
  return [...new Set(domain)];
}

// Collects existing source files in the repository for duplicate-responsibility comparison.
function collectSourceFiles(projectRoot, maxDepth = 5) {
  const sourceFiles = [];
  const walk = (currentDir, prefix, depth) => {
    if (depth > maxDepth || !existsSync(currentDir)) return;
    let entries;
    try { entries = readdirSync(currentDir); } catch { return; }
    for (const entry of entries) {
      if (IGNORED_SEGMENTS.has(entry) || entry.startsWith('.')) continue;
      const fullPath = join(currentDir, entry);
      let stat;
      try { stat = statSync(fullPath); } catch { continue; }
      const relativeFile = prefix ? `${prefix}/${entry}` : entry;
      if (stat.isDirectory()) walk(fullPath, relativeFile, depth + 1);
      else if (/\.(mjs|cjs|js|ts|jsx|tsx|py|go|kt|java|vue|svelte)$/i.test(entry)) sourceFiles.push(relativeFile);
    }
  };
  walk(projectRoot, '', 0);
  return sourceFiles;
}

// Checks whether a newly created source file duplicates the responsibility of an existing file.
export function duplicateFileProblem(projectRoot, relativePath, approvedNames = {}) {
  const cleanTarget = normalizeSlash(relativePath);
  if (existsSync(join(projectRoot, cleanTarget))) return null;
  if (/(^|\/)(test|tests|__tests__|spec|e2e|fixtures?)\//i.test(cleanTarget) || /\.(test|spec)\./i.test(cleanTarget)) return null;
  const candidateStem = basename(cleanTarget, extname(cleanTarget));
  if (approvedNames[candidateStem]) return null;
  const candidateWords = fileDomainWords(cleanTarget);
  if (!candidateWords.length) return null;
  const existingFiles = collectSourceFiles(projectRoot);
  for (const existingFile of existingFiles) {
    if (normalizeSlash(existingFile) === cleanTarget) continue;
    if (/(^|\/)(test|tests|__tests__|spec|e2e|fixtures?)\//i.test(existingFile) || /\.(test|spec)\./i.test(existingFile)) continue;
    const existingWords = fileDomainWords(existingFile);
    if (!existingWords.length) continue;
    const overlap = candidateWords.filter((word) => existingWords.includes(word));
    const exactStemMatch = basename(existingFile, extname(existingFile)).toLowerCase() === candidateStem.toLowerCase();
    const strongOverlap = overlap.length > 0 && overlap.length === Math.min(candidateWords.length, existingWords.length)
      && (candidateWords.length === existingWords.length || overlap.length >= 2 || candidateWords[0] === existingWords[0]);
    if (exactStemMatch || strongOverlap) {
      return `New file "${cleanTarget}" overlaps existing file "${existingFile}" (shared responsibility: ${overlap.join(', ') || candidateStem}). `
        + `Extend "${existingFile}" instead of creating a second file for the same job, or record why it must be separate: `
        + `gate name ${candidateStem} unlike=${basename(existingFile, extname(existingFile))} why="<what differs>"`;
    }
  }
  return null;
}

// Formats the project's recommended and approved folder structure for CLI display.
export function formatLayout(projectRoot, adapter = {}, packs = {}) {
  const layout = projectLayout(projectRoot, adapter, packs);
  const existing = new Set(existingFoldersIn(projectRoot));
  const lines = ['Project folder layout (stack: ' + ((adapter.packs || []).join(', ') || 'custom') + '):'];
  const entries = Object.entries(layout);
  if (!entries.length) {
    lines.push('  (no blueprint defined yet; add "layout": { "folder": "purpose" } in .claude/gate.json)');
  } else {
    for (const [folder, purpose] of entries) {
      lines.push(`  ${existing.has(folder) ? '[exists]' : '[plan]  '} ${folder} — ${purpose}`);
    }
  }
  return lines.join('\n');
}

// Creates any missing folders from the stack's recommended layout.
export function scaffoldLayout(projectRoot, adapter = {}, packs = {}) {
  const layout = projectLayout(projectRoot, adapter, packs);
  const created = [];
  for (const folder of Object.keys(layout)) {
    const fullPath = join(projectRoot, folder);
    if (!existsSync(fullPath)) {
      mkdirSync(fullPath, { recursive: true });
      created.push(folder);
    }
  }
  return created;
}
