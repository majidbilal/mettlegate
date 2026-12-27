// mettlegate simple: new code does not repeat a function that exists and stays readable line by line.
// Pure functions only: gate.mjs reads the files and decides whether a finding warns or blocks.
import { definedName } from './names.mjs';

export const LINE_LIMIT = 160;
const MIN_BODY_LENGTH = 40; // shorter bodies, such as "return 1;", are alike by chance

const indentOf = (line) => line.length - line.trimStart().length;
const isComment = (line) => /^(#|\/\/|\*|\/\*)/.test(line);

// Every function in a file, as { file, name, line, body }. The body is the lines indented deeper than the definition,
// which holds for Python and for formatted brace languages, so no parser is needed.
export function functionsIn(text, file) {
  const lines = text.split(/\r?\n/);
  const functions = [];
  lines.forEach((line, start) => {
    const name = definedName(line, file);
    if (!name || /^\s*(export\s+)?(default\s+)?class\b/.test(line)) return;
    const body = [];
    for (const next of lines.slice(start + 1)) {
      const code = next.trim();
      if (code && indentOf(next) <= indentOf(line) && !code.startsWith(')')) break;
      if (code && !isComment(code)) body.push(code);
    }
    functions.push({ file, name, line: start + 1, body: body.join('\n') });
  });
  return functions;
}

function copyOf(added, functions) {
  if (added.body.length < MIN_BODY_LENGTH) return null;
  return functions.find((other) => other !== added && other.body === added.body);
}

const describeCopy = (copy, original) =>
  `${copy.file}:${copy.line}: "${copy.name}" repeats "${original.name}" at ${original.file}:${original.line}; use that one`;

function copiedFunctions(changes, functions) {
  const removedNames = new Set(changes.filter((change) => !change.added).map((change) => definedName(change.text, change.file)));
  const addedNames = new Set(changes.filter((change) => change.added)
    .map((change) => [change.file, definedName(change.text, change.file)])
    .filter(([, name]) => name && !removedNames.has(name)).map(String));
  const isNew = (found) => addedNames.has(String([found.file, found.name]));
  const byAge = [...functions].sort((a, b) => isNew(a) - isNew(b)); // an older original is named before a newer copy
  return byAge.filter(isNew).flatMap((added) => {
    const original = copyOf(added, byAge.slice(0, byAge.indexOf(added)));
    return original ? [describeCopy(added, original)] : [];
  });
}

function longLines(changes) {
  const removed = new Set(changes.filter((change) => !change.added).map((change) => change.text.trim()));
  return changes
    .filter(({ added, text }) => added && text.length > LINE_LIMIT && !removed.has(text.trim()))
    .filter(({ text }) => !text.trim().startsWith('<') && !/simple-ok:\s*\S+/.test(text))
    .map(({ file, line, text }) => `${file}:${line}: ${text.length} characters; keep a line to ${LINE_LIMIT}`);
}

export const newCodeProblems = (changes, functions) => [...copiedFunctions(changes, functions), ...longLines(changes)];

export function everyCopy(functions) {
  const firstWith = new Map();
  return functions.filter(({ body }) => body.length >= MIN_BODY_LENGTH).flatMap((found) => {
    const original = firstWith.get(found.body);
    if (original) return [describeCopy(found, original)];
    firstWith.set(found.body, found);
    return [];
  });
}
