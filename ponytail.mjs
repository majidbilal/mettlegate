// mettlegate ponytail: integrates Ponytail (MIT) lazy-senior-dev discipline and blocks speculative dependencies.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const PONYTAIL_LEVELS = ['off', 'lite', 'full', 'ultra'];
const DEPS_STORE = 'docs/gate/deps.json';

// Returns the configured Ponytail level (defaults to full).
export function ponytailLevel(adapter = {}) {
  const level = String(adapter.ponytail || 'full').toLowerCase();
  return PONYTAIL_LEVELS.includes(level) ? level : 'full';
}

// Formats the concise Ponytail 6-rung ladder for SessionStart injection and CLI display.
export function ponytailBanner(level = 'full') {
  const normalized = PONYTAIL_LEVELS.includes(level) ? level : 'full';
  if (normalized === 'off') return '';
  const modeNote = normalized === 'ultra'
    ? 'Mode ultra: push back before building anything the need does not justify.'
    : normalized === 'lite'
      ? 'Mode lite: build what was asked and name the smaller option in one line.'
      : 'Mode full: stop at the first rung that holds; no speculative wrappers, boilerplate, or extra options.';
  return [
    `Ponytail (${normalized}) — best code is code never written. Before writing, take the first rung that works:`,
    '  1) Does it need to exist?  2) Already in this codebase (gate find)?  3) Standard library / native platform?',
    '  4) Installed dependency?   5) One readable line?                     6) Minimum code that works + 1 small test.',
    `  ${modeNote} Never cut validation, error handling, security, or accessibility.`,
  ].join('\n');
}

// Reads approved dependencies recorded via gate dep approve.
export function readApprovedDeps(projectRoot) {
  const storePath = join(projectRoot, DEPS_STORE);
  if (!existsSync(storePath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(storePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

// Records a justified dependency addition so edit.deps and commit.deps allow it.
export function saveApprovedDep(projectRoot, packageName, reason) {
  const cleanName = String(packageName || '').trim();
  const storePath = join(projectRoot, DEPS_STORE);
  const current = readApprovedDeps(projectRoot);
  current[cleanName] = { why: String(reason || '').trim(), recorded: new Date().toISOString().slice(0, 10) };
  mkdirSync(dirname(storePath), { recursive: true });
  writeFileSync(storePath, JSON.stringify(current, null, 2) + '\n');
  return { name: cleanName, entry: current[cleanName] };
}

// Extracts dependency names from package.json text.
function packageJsonDeps(text) {
  try {
    const parsed = JSON.parse(String(text || '{}'));
    return new Set([
      ...Object.keys(parsed.dependencies || {}),
      ...Object.keys(parsed.devDependencies || {}),
      ...Object.keys(parsed.peerDependencies || {}),
    ]);
  } catch { return new Set(); }
}

// Extracts dependency names from requirements.txt text.
function requirementsDeps(text) {
  const names = new Set();
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('-')) continue;
    const match = /^([A-Za-z0-9_.-]+)/.exec(trimmed);
    if (match) names.add(match[1].toLowerCase());
  }
  return names;
}

// Detects newly added packages between beforeText and afterText for supported manifest files.
export function addedDependencies(relativePath, beforeText, afterText) {
  const cleanPath = String(relativePath || '').replace(/\\/g, '/');
  if (/(^|\/)package\.json$/i.test(cleanPath)) {
    const previous = packageJsonDeps(beforeText);
    return [...packageJsonDeps(afterText)].filter((pkg) => !previous.has(pkg));
  }
  if (/(^|\/)requirements[^/]*\.txt$/i.test(cleanPath)) {
    const previous = requirementsDeps(beforeText);
    return [...requirementsDeps(afterText)].filter((pkg) => !previous.has(pkg));
  }
  return [];
}

// Refuses newly added dependencies unless justified in the task study or approved via gate dep approve.
export function dependencyProblem(projectRoot, relativePath, beforeText, afterText, studyText = '', adapter = {}) {
  if (ponytailLevel(adapter) === 'off') return null;
  const added = addedDependencies(relativePath, beforeText, afterText);
  if (!added.length) return null;
  const approved = readApprovedDeps(projectRoot);
  const lowerStudy = String(studyText || '').toLowerCase();
  const unjustified = added.filter((pkg) => !approved[pkg] && !lowerStudy.includes(pkg.toLowerCase()));
  if (!unjustified.length) return null;
  return `Ponytail dependency guard: ${relativePath} adds ${unjustified.join(', ')} without justification. `
    + 'Check rungs 2-4 first (existing codebase, standard library, or already-installed dependencies). '
    + `If truly needed, record why: gate dep approve ${unjustified[0]} why="<why stdlib and existing code cannot do this>"`;
}
