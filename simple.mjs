// mettlegate simple: new code does not repeat code that exists, and is no longer or deeper than it needs to be.
// Pure functions only: gate.mjs reads the files and decides whether a finding warns or blocks.
import { isArgumentName, isExcused, isField, isGenerated, isShorthand, localNames, newIn } from './code.mjs';
import { FIXED_FIXTURES } from './names.mjs';

export const LINE_LIMIT = 160;
const LIMITS = { lines: 60, depth: 4, decisions: 20 };
const MIN_BODY_LENGTH = 40; // shorter bodies, such as "return 1;", are alike by chance
const MIN_RENAMED_TOKENS = 25; // with the names left out, short bodies look alike even more easily
const BLOCK_LINES = 8;
const CONTROL = /^\}?\s*(if|elif|else|for|while|do|try|except|finally|catch|with|switch|match|when)\b/;
const DECISIONS = new Set(['if', 'elif', 'for', 'while', 'case', 'catch', 'except', '?']);
const JOINED_TESTS = new Set(['and', 'or', '&&', '||']); // count inside a test; elsewhere they only fill in a default

// ---------- copies ----------
const withoutNames = (text, numbered) => text.replace(/\{[^{}]*\}/g, (part) =>
  part.replace(/(?<![.\w$])[A-Za-z_$][\w$]*/g, (word) => (numbered.has(word) ? numbered.get(word) : word)));
const holdsCode = (token) => token.kind === 'text' && (token.value.startsWith('`') || /^[rb]?f/i.test(token.value));

// A function's text with its own local names replaced by numbers, in the order they appear. Fields, argument names, texts
// and everything it calls stay as written, so functions that do different things stay different.
function fingerprint(found) {
  if (found.tokens.length < MIN_RENAMED_TOKENS) return null;
  const locals = localNames(found);
  const numbered = new Map();
  return found.tokens.map((token, i) => {
    if (holdsCode(token)) return withoutNames(token.value, numbered);
    const isLocal = token.kind === 'name' && locals.has(token.value) && !isField(found.tokens, i)
      && !isShorthand(found.tokens, i) && !(isArgumentName(found.tokens, i, found.language) && token.line !== found.line);
    if (!isLocal) return token.value;
    if (!numbered.has(token.value)) numbered.set(token.value, `$${numbered.size}`);
    return numbered.get(token.value);
  }).join(' ');
}

const describeCopy = (copy, original) =>
  `${copy.file}:${copy.line}: "${copy.name}" repeats "${original.name}" at ${original.file}:${original.line}; use that one`;

// Every function that repeats one listed before it, as { copy, original }.
export function copiesAmong(functions) {
  const firstWith = new Map();
  return functions.filter(({ name }) => !FIXED_FIXTURES.has(name)).flatMap((found) => {
    const keys = [found.body.length >= MIN_BODY_LENGTH && `body ${found.body}`, fingerprint(found)].filter(Boolean);
    const original = keys.map((key) => firstWith.get(key)).find(Boolean);
    keys.filter((key) => !firstWith.has(key)).forEach((key) => firstWith.set(key, found));
    return original ? [{ copy: found, original }] : [];
  });
}

// Runs of equal lines in two different functions, as { at, name, count, original }; whole copies are left to copiesAmong.
export function repeatedBlocks(functions, wholeCopies = new Set()) {
  const firstWith = new Map(), blocks = [];
  for (const found of functions) {
    if (wholeCopies.has(found) || FIXED_FIXTURES.has(found.name)) continue;
    const lines = found.lines.filter(({ code }) => /[A-Za-z]/.test(code));
    let last = null;
    for (let i = 0; i + BLOCK_LINES <= lines.length; i++) {
      const key = lines.slice(i, i + BLOCK_LINES).map(({ code }) => code).join('\n');
      const original = firstWith.get(key);
      if (!original) { firstWith.set(key, { file: found.file, line: lines[i].line, name: found.name, start: found.line, end: found.end }); continue; }
      const isSamePlace = original.file === found.file && original.start <= found.end && found.line <= original.end;
      if (isSamePlace) continue;
      if (last && last.next === i) { last.next = i + 1; last.count++; last.lines.push(lines[i + BLOCK_LINES - 1].line); continue; }
      last = { next: i + 1, file: found.file, line: lines[i].line, name: found.name, count: BLOCK_LINES, original, lines: lines.slice(i, i + BLOCK_LINES).map(({ line }) => line) };
      blocks.push(last);
    }
  }
  return blocks;
}
const describeBlock = ({ file, line, name, count, original }) =>
  `${file}:${line}: ${count} lines of "${name}" repeat "${original.name}" at ${original.file}:${original.line}; share them in one function`;

// ---------- length, depth and decisions ----------
function measure(found, functions) {
  const inner = functions.filter((other) => other !== found && other.file === found.file && other.line > found.line && other.end <= found.end);
  const isOwn = (line) => !inner.some((other) => line > other.line && line <= other.end);
  const tokens = found.tokens.filter(({ line }) => isOwn(line));
  const open = [];
  let depth = 0;
  for (const { line, indent, code } of found.lines.filter((each) => isOwn(each.line))) {
    if (!tokens.some((token) => token.line === line)) continue; // inside a text that spans lines
    while (open.length && open.at(-1) >= indent) open.pop();
    if (CONTROL.test(code)) open.push(indent);
    depth = Math.max(depth, open.length);
  }
  const testLines = new Set(found.lines.filter(({ code }) => CONTROL.test(code)).map(({ line }) => line));
  const isDecision = ({ value, line }) => DECISIONS.has(value) || (JOINED_TESTS.has(value) && testLines.has(line));
  const decisions = tokens.filter((token, i) => token.kind !== 'text' && isDecision(token) && !isField(tokens, i) && tokens[i + 1]?.value !== ':').length;
  return { lines: new Set(tokens.map(({ line }) => line).filter((line) => line > found.line)).size, depth, decisions };
}
const ADVICE = {
  lines: (size) => `is ${size} lines long; keep a function to ${LIMITS.lines}, split it by job`,
  depth: (size) => `is nested ${size} deep; keep a function to ${LIMITS.depth}, return early or split it by job`,
  decisions: (size) => `makes ${size} decisions; keep a function to ${LIMITS.decisions}, split it by job or use a table`,
};

// Functions over a limit, as { found, kind, size, text }. With the functions as they were, one that got no worse passes.
export function complexAmong(functions, earlier = []) {
  return functions.flatMap((found) => {
    const now = measure(found, functions);
    const over = Object.keys(LIMITS).filter((kind) => now[kind] > LIMITS[kind]);
    if (!over.length) return [];
    const old = earlier.find((other) => other.file === found.file && other.name === found.name);
    const was = old ? measure(old, earlier) : { lines: 0, depth: 0, decisions: 0 };
    const worse = over.filter((kind) => now[kind] > was[kind]);
    if (!worse.length) return [];
    return [{ found, text: `${found.file}:${found.line}: "${found.name}" ${worse.map((kind) => ADVICE[kind](now[kind])).join('; it ')}` }];
  });
}

// ---------- roundabout forms ----------
const SAME_TEST = 'this if only turns a test into true or false; return the test itself';
const FORMS = [
  { of: 'python', pattern: /^([ \t]*)if [^\n]+:[ \t]*\n[ \t]+return (True|False)[ \t]*\n(?:\1else:[ \t]*\n[ \t]+|\1)return (True|False)[ \t]*$/gm, say: SAME_TEST, unless: 'chain' },
  { of: 'javascript', pattern: /^([ \t]*)if \([^\n]+\) \{\n\s*return (true|false);?\n\s*\}(?: else \{\n\s*return (?:true|false);?\n\s*\}|\n\s*return (?:true|false);?)$/gm, say: SAME_TEST, unless: 'chain' },
  { of: 'javascript', pattern: /\? (true : false|false : true)\b/g, say: (match) => `"${match[0]}" adds nothing; use the test itself` },
  { of: 'python', pattern: /\bTrue if [^\n]+? else False\b/g, say: '"True if ... else False" adds nothing; use the test itself' },
  { of: 'javascript', pattern: /\.filter\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\[0\]/g, say: 'filter(...)[0] builds a whole list for one item; use find(...)' },
  { of: 'javascript', pattern: /\.indexOf\((?:[^()]|\([^()]*\))*\) ?(?:!==?|===?|>) ?-1/g, say: 'indexOf compared with -1; use includes(...)' },
  { of: 'python', pattern: /^[ \t]*except\b[^\n]*:[ \t]*\n[ \t]+raise[ \t]*(?=\n(?!\s*(?:except|else|finally)\b)|$(?![\s\S]))/gm, say: 'catching an error only to raise it again does nothing; leave it out', unless: 'handled' },
  { of: 'javascript', pattern: /\bcatch \((\w+)\) \{\s*throw \1;?\s*\}/g, say: 'catching an error only to throw it again does nothing; leave it out' },
];

// The code with texts and comments blanked, so a rule never reads prose as code.
function bareCode({ text, tokens, comments }) {
  const parts = [...tokens.filter(({ kind }) => kind === 'text'), ...comments].sort((a, b) => a.at - b.at);
  let bare = '', from = 0;
  for (const { at, value } of parts) {
    bare += text.slice(from, at) + value.replace(/[^\n]/g, '_');
    from = at + value.length;
  }
  return bare + text.slice(from);
}
const lineAt = (text, index) => text.slice(0, index).split('\n').length;
const isExpected = { chain: (before) => /\breturn\b[^\n]*\n(?:\s*\}\n)?\s*$/.test(before), handled: (before) => /\n[ \t]*except\b(?![\s\S]*\n[ \t]*try:)[\s\S]*$/.test(before) };

export function roundaboutForms(file) {
  const forms = FORMS.filter((form) => form.of === file.language);
  if (!forms.length || /\.(vue|svelte)$/i.test(file.file)) return [];
  const bare = bareCode({ ...file, text: file.text.replace(/\r(?=\n)/g, ' ') });
  return forms.flatMap(({ pattern, say, unless }) => [...bare.matchAll(pattern)]
    .filter((match) => !unless || !isExpected[unless](bare.slice(0, match.index)))
    .map((match) => ({ file: file.file, line: lineAt(bare, match.index), say: typeof say === 'string' ? say : say(match) })))
    .filter(({ line }) => !isExcused(file, line, 'simple-ok'))
    .sort((a, b) => a.line - b.line);
}
const describeForm = ({ file, line, say }) => `${file}:${line}: ${say}`;

// ---------- lines ----------
function longLines(changes) {
  const removed = new Set(changes.filter((change) => !change.added).map((change) => change.text.trim()));
  return changes
    .filter(({ added, text }) => added && text.length > LINE_LIMIT && !removed.has(text.trim()))
    .filter(({ text }) => !text.trim().startsWith('<') && !/simple-ok:\s*\S+/.test(text))
    .map(({ file, line, text }) => `${file}:${line}: ${text.length} characters; keep a line to ${LINE_LIMIT}`);
}

const isExcusedFunction = (files) => ({ file, line }) => isExcused(files.find((each) => each.file === file), line, 'simple-ok');

// What a commit adds. files is the whole project as it is now, earlier the changed files as they were.
export function newCodeProblems(changes, files, earlier = []) {
  const fresh = newIn(changes);
  const functions = files.flatMap((file) => file.functions);
  const byAge = [...functions].sort((a, b) => fresh.hasFunction(a) - fresh.hasFunction(b)); // an older original is named before a newer copy
  const copies = copiesAmong(byAge);
  const changed = files.filter(({ file }) => changes.some((change) => change.file === file));
  const generated = new Set(files.filter(({ text }) => isGenerated(text)).map(({ file }) => file)); // its lines are a tool's
  const excused = isExcusedFunction(files);
  const isNewLine = ({ file, line }) => fresh.hasLine(file, line);
  const byNewLines = [...functions].sort((a, b) => fresh.hasLine(a.file, a.lines[0]?.line) - fresh.hasLine(b.file, b.lines[0]?.line));
  return [
    ...copies.filter(({ copy }) => fresh.hasFunction(copy) && !excused(copy)).map(({ copy, original }) => describeCopy(copy, original)),
    ...repeatedBlocks(byNewLines, new Set(copies.map(({ copy }) => copy)))
      .filter((block) => block.lines.every((line) => fresh.hasLine(block.file, line)) && !excused(block)).map(describeBlock),
    ...complexAmong(changed.flatMap((file) => file.functions), earlier.flatMap((file) => file.functions))
      .filter(({ found }) => !excused(found)).map(({ text }) => text),
    ...changed.flatMap(roundaboutForms).filter(isNewLine).map(describeForm),
    ...longLines(changes.filter((change) => !generated.has(change.file)))];
}

// The same rules over the whole project, by kind.
export function everyProblem(files) {
  const functions = files.flatMap((file) => file.functions);
  const excused = isExcusedFunction(files);
  const copies = copiesAmong(functions);
  return {
    copies: [...copies.filter(({ copy }) => !excused(copy)).map(({ copy, original }) => describeCopy(copy, original)),
      ...repeatedBlocks(functions, new Set(copies.map(({ copy }) => copy))).filter((block) => !excused(block)).map(describeBlock)],
    complex: [...complexAmong(functions).filter(({ found }) => !excused(found)).map(({ text }) => text), ...files.flatMap(roundaboutForms).map(describeForm)],
  };
}
