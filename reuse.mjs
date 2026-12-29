// mettlegate reuse: look for the function that already does it before writing another one.
import { parametersOf } from './code.mjs';
import { wordsOf } from './names.mjs';

const MOST_SHOWN = 12;
const SHORTEST_NOTE = 10;
const SAME_MEANING = [
  ['get', 'fetch', 'load', 'read', 'retrieve', 'find', 'lookup', 'query', 'list', 'search'],
  ['create', 'make', 'new', 'add', 'insert', 'build', 'generate'], ['update', 'set', 'edit', 'change', 'modify', 'save', 'write', 'store'],
  ['delete', 'remove', 'drop', 'clear', 'clean', 'purge', 'erase'], ['calculate', 'calc', 'compute', 'count', 'sum', 'total'],
  ['send', 'post', 'push', 'publish', 'notify', 'email', 'mail'], ['check', 'validate', 'verify', 'is', 'has', 'can', 'ensure', 'assert'],
  ['format', 'fmt', 'display', 'show', 'render', 'print', 'text', 'label'], ['parse', 'convert', 'to', 'from', 'transform', 'normalize'],
  ['start', 'open', 'begin', 'run'], ['stop', 'close', 'end', 'finish', 'cancel'],
];
const FILLER = new Set(['a', 'an', 'the', 'of', 'for', 'and', 'in', 'on', 'by', 'with', 'all', 'each']);

const singular = (word) => word.replace(/ies$/, 'y').replace(/(ss|x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1');
const groupOf = (word) => SAME_MEANING.findIndex((group) => group.includes(word));

// How well one word of the search fits a name: 1 for the word itself, a little less for a word that means the same.
function fit(word, nameWords) {
  if (nameWords.some((other) => singular(other) === singular(word))) return 1;
  const group = groupOf(word);
  return group >= 0 && nameWords.some((other) => groupOf(other) === group) ? 0.8 : 0;
}

// Functions whose name says what the search asks for, the closest first.
export function functionsLike(search, functions) {
  const words = wordsOf(search).filter((word) => !FILLER.has(word));
  const nouns = words.filter((word) => groupOf(word) < 0);
  const needed = nouns.length ? nouns : words;
  return functions.flatMap((found) => {
    const nameWords = wordsOf(found.name);
    if (!needed.length || !needed.some((word) => fit(word, nameWords) === 1)) return [];
    const score = words.reduce((sum, word) => sum + fit(word, nameWords), 0) / words.length;
    return score >= 0.5 ? [{ ...found, score, spare: nameWords.length + (/^[_#]/.test(found.name) ? 1 : 0) }] : [];
  }).sort((a, b) => b.score - a.score || a.spare - b.spare || (a.file < b.file ? -1 : 1));
}

export function findReport(search, files) {
  const found = functionsLike(search, files.flatMap(({ functions }) => functions));
  if (!found.length) return [`nothing in the project does this yet, going by the names. Try another word, then look in the standard library and the packages you already have`];
  const lines = found.slice(0, MOST_SHOWN).map((each) => `${each.file}:${each.line}: ${each.name}(${parametersOf(each).join(', ')})`);
  if (found.length > MOST_SHOWN) lines.push(`and ${found.length - MOST_SHOWN} more; add a word to narrow it`);
  return [...lines, 'use one of these, or extend it, before writing another'];
}

export function reuseProblem(task, note) {
  if (String(note || '').trim().length >= SHORTEST_NOTE) return null;
  return `${task} does not say what it can reuse. Look first: gate find <words>. Then add it to the study: reuse="<the function, library or built-in it uses, or what you searched for and did not find>"`;
}
