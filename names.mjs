// mettlegate names: new functions and classes use the project's agreed words. The words live in the project's own
// glossary, never here. Pure functions only: gate.mjs reads the files and decides whether a finding warns or blocks.

export const MIN_NAME_LENGTH = 3;

const DEFINITIONS = {
  python: [/^\s*(?:async\s+)?def\s+(\w+)/, /^\s*class\s+(\w+)/],
  javascript: [
    /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function(?:\s+|\s*\*\s*)([\w$]+)/,
    /^\s*(?:export\s+)?(?:default\s+)?class\s+([\w$]+)/,
    /^\s*(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>/,
  ],
  go: [/^func\s+(?:\([^)]*\)\s*)?(\w+)/, /^type\s+(\w+)\s+(?:struct|interface)/],
  kotlin: [/^\s*(?:[a-z]+\s+)*fun\s+(?:<[^>]*>\s*)?(?:\w+\.)?(\w+)/, /^\s*(?:[a-z]+\s+)*class\s+(\w+)/],
};
const LANGUAGE_BY_EXTENSION = {
  py: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'javascript',
  tsx: 'javascript', vue: 'javascript', svelte: 'javascript', go: 'go', kt: 'kotlin', kts: 'kotlin',
};

export const languageOf = (file) => LANGUAGE_BY_EXTENSION[file.split('.').pop().toLowerCase()];

export function definedName(line, file) {
  for (const pattern of DEFINITIONS[languageOf(file)] || []) {
    const match = pattern.exec(line);
    if (match) return match[1];
  }
  return null;
}

// Names a library calls or reads by itself, so the project can't choose them: unittest, http.server, ast and logging.
export const FIXED_FIXTURES = new Set(['setUp', 'tearDown', 'setUpClass', 'tearDownClass',
  'asyncSetUp', 'asyncTearDown', 'setUpModule', 'tearDownModule', 'setUpTestData']);
const FIXED_NAMES = new Set([...FIXED_FIXTURES, 'maxDiff', 'longMessage', 'runTest', 'shortDescription',
  'formatTime', 'formatException', 'formatStack', 'formatMessage']);
export const isFixedByLibrary = (name) => FIXED_NAMES.has(name) || /^do_[A-Z]+$/.test(name) || /^(visit|depart)_[A-Z]\w*$/.test(name);

export function wordsOf(name) {
  return name
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z\d]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

const phrases = (cell = '') => cell.split(',').map((phrase) => wordsOf(phrase)).filter((words) => words.length);
const cellsOf = (row) => row.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());

// A glossary is a markdown table with the columns Word and Instead of, plus an optional Allowed in for phrases that
// keep the old word (an outside system's own name, such as "sales invoice").
export function readGlossary(markdown) {
  const entries = [];
  let columns = null;
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) { columns = null; continue; }
    const cells = cellsOf(line);
    if (!columns) {
      const headings = cells.map((cell) => cell.toLowerCase());
      columns = { word: headings.indexOf('word'), instead: headings.indexOf('instead of'), allowed: headings.indexOf('allowed in') };
      continue;
    }
    if (columns.word < 0 || columns.instead < 0 || /^:?-+:?$/.test(cells[0])) continue;
    entries.push({ word: cells[columns.word], replaces: phrases(cells[columns.instead]), allowedIn: phrases(cells[columns.allowed]) });
  }
  return entries;
}

const sameWord = (word, wanted) => word === wanted || word === `${wanted}s` || word === `${wanted}es`;
const startsAt = (words, phrase, at) => phrase.every((wanted, i) => words[at + i] !== undefined && sameWord(words[at + i], wanted));

function withoutPhrases(words, allowed) {
  const kept = [...words];
  for (const phrase of allowed) {
    for (let at = 0; at < kept.length; at++) if (startsAt(kept, phrase, at)) kept.fill('', at, at + phrase.length);
  }
  return kept;
}

export function nameProblem(name, glossary) {
  if (name.replace(/[_$]/g, '').length < MIN_NAME_LENGTH) return `"${name}" is too short to say what it does`;
  return replacedWord(name, glossary);
}

export function replacedWord(name, glossary) {
  const words = wordsOf(name);
  for (const { word, replaces, allowedIn } of glossary) {
    const checked = withoutPhrases(words, allowedIn);
    const found = replaces.find((phrase) => checked.some((_, at) => startsAt(checked, phrase, at)));
    if (found) return `"${name}" says "${found.join(' ')}"; the agreed word is "${word}"`;
  }
  return null;
}

// Changed lines of a unified diff, as { file, line, text, added }.
export function changedLines(diff) {
  const changes = [];
  let file = '', line = 0, inHeader = true;
  for (const text of diff.split(/\r?\n/)) {
    if (text.startsWith('diff --git ')) { inHeader = true; continue; }
    const hunk = /^@@ -\S+ \+(\d+)/.exec(text);
    if (hunk) { inHeader = false; line = Number(hunk[1]); continue; }
    if (inHeader) {
      const path = /^(?:---|\+\+\+) [ab]\/(.*?)\t?$/.exec(text);
      if (path) file = path[1];
    } else if (text.startsWith('+')) changes.push({ file, line: line++, text: text.slice(1), added: true });
    else if (text.startsWith('-')) changes.push({ file, line, text: text.slice(1), added: false });
  }
  return changes;
}

// Only names a change introduces: a definition that was moved or edited keeps its old name without a warning.
export function newNameProblems(changes, glossary, isCode) {
  const definitions = changes.filter((change) => isCode(change.file))
    .map((change) => ({ ...change, name: definedName(change.text, change.file) }))
    .filter((change) => change.name);
  const existing = new Set(definitions.filter((change) => !change.added).map((change) => change.name));
  return definitions
    .filter((change) => change.added && !existing.has(change.name) && !/name-ok:\s*\S+/.test(change.text))
    .map((change) => ({ at: `${change.file}:${change.line}`, problem: nameProblem(change.name, glossary) }))
    .filter((found) => found.problem)
    .map((found) => `${found.at}: ${found.problem}`);
}
