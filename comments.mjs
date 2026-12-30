// mettlegate comments: new code says in one short line what it does or why. Old code is left alone.
// Pure functions only: gate.mjs reads the files and decides what a finding does.
import { definitionsIn, isExcused, readCode } from './code.mjs';
import { languageOf, wordsOf } from './names.mjs';
import { isGenerated } from './styles.mjs';

const MIN_BODY_LINES = 5; // a shorter function shows what it does
const MIN_FILE_LINES = 10;
const FIRST_LINES = 5; // where a file's own comment is looked for
const MAX_COMMENT_LINES = 4;
const MIN_WORDS = 3;
const MARKUP = /\.(vue|svelte|html?)$/i;
const STYLES = /\.(css|scss|less)$/i;
const DIRECTIVE = /^\W*(eslint|prettier|biome|istanbul|c8|v8|webpack|@ts-|ts-|noqa|type:|pylint|mypy|ruff|fmt:|isort|nolint|go:|[a-z]+-ok:|coding[:=])/i;
const DIVIDER = /[-=*#]{5,}/;
const FILLER = new Set(('a an the this that it its is are of for to in on and or with function method class component helper type file '
  + 'does do will').split(' '));

// ---------- reading the comments ----------
const textOf = (value) => value.split('\n').map((line) => line.replace(/^\s*(\/\*+|\*+\/?|\/\/+|#+|<!--|["']{3})?\s*|\s*(\*+\/|-->|["']{3})\s*$/g, ''));

// The first paragraph of a comment: what comes before an empty line, a tag such as @param, or "Args:".
function firstParagraph(value) {
  const lines = textOf(value);
  const start = lines.findIndex((line) => line);
  const rest = lines.slice(Math.max(start, 0));
  const end = rest.findIndex((line) => !line || /^(@\w|:\w+|[A-Z]\w+:$)/.test(line));
  return end < 0 ? rest : rest.slice(0, end);
}

// Every comment as { line, end, value }: line comments that follow each other are one, and a Python text that stands alone counts.
function remarksIn({ file, text }) {
  const found = [];
  if (languageOf(file)) {
    const { tokens, comments } = readCode({ file, text });
    const isAlone = (token, position) => token.kind === 'text' && /^\w?("""|''')/.test(token.value)
      && tokens[position - 1]?.line !== token.line;
    found.push(...comments, ...(languageOf(file) === 'python' ? tokens.filter(isAlone) : []));
  }
  const others = [MARKUP.test(file) && /<!--[\s\S]*?-->/g, STYLES.test(file) && /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g].filter(Boolean);
  others.forEach((pattern) => [...text.matchAll(pattern)].forEach(({ 0: value, index }) =>
    found.push({ value, line: text.slice(0, index).split('\n').length })));
  const lines = text.split('\n');
  const isWholeLine = ({ line, value }) => lines[line - 1].trim() === value.split('\n')[0].trim();
  return found.sort((one, other) => one.line - other.line).reduce((remarks, { value, line }) => {
    if (DIRECTIVE.test(value) || value.startsWith('#!') || DIVIDER.test(value.replace(/^\/\*+|\*+\/$/g, ''))) return remarks;
    const last = remarks.at(-1);
    const goesOn = last && last.end === line - 1 && last.isWhole && isWholeLine({ line, value }) && !/^(\/\*|<!--|["'])/.test(value);
    if (goesOn) { last.value += `\n${value}`; last.end = line; return remarks; }
    return [...remarks, { value, line, end: line + value.split('\n').length - 1, isWhole: isWholeLine({ line, value }) }];
  }, []);
}

// ---------- which comment belongs to a definition ----------
// The line above a definition and the decorators on it, which may run over several lines.
function lineAbove(lines, { line, indent }) {
  let above = line - 1;
  while (above > 0 && lines[above - 1].trim()) {
    let start = above;
    while (start > 0 && lines[start - 1].trim() && !/^\s*@\w/.test(lines[start - 1])) start--;
    const isDecorator = start > 0 && lines[start - 1].search(/\S/) === indent && /^\s*@\w/.test(lines[start - 1])
      && lines.slice(start, above).every((each) => each.search(/\S/) > indent || /^\s*\)/.test(each));
    if (!isDecorator) return above;
    above = start - 1;
  }
  return above;
}

// Where the head of a definition ends: the line of the bracket that closes its parameters.
function endOfHead(code, { line, name }) {
  const found = code.functions.find((each) => each.line === line && each.name === name);
  const open = found?.tokens.findIndex(({ value }) => value === '(') ?? -1;
  if (open < 0) return line;
  const { depth } = found.tokens[open];
  return found.tokens.find((token, position) => position > open && token.value === ')' && token.depth === depth)?.line || line;
}

const stem = (word) => word.replace(/(es|s)$/, '');

// What is wrong with a definition's comment, or null when it says something in a few lines.
function commentProblem(name, remark) {
  if (!remark) return 'has no comment; add one short line above it that says what it does or why';
  const paragraph = firstParagraph(remark.value);
  const words = wordsOf(paragraph.join(' '));
  if (paragraph.length > MAX_COMMENT_LINES) return `has a comment of ${paragraph.length} lines; say it in one or two`;
  const own = new Set(wordsOf(name).map(stem));
  if (words.every((word) => FILLER.has(word) || own.has(stem(word)))) return 'has a comment that only repeats the name; say what it does or why';
  return words.length < MIN_WORDS ? 'has a comment too short to explain it; say what it does or why' : null;
}

// New types and longer functions of one file; short ones show what they do.
function definitionProblems(file, isKnown) {
  if (!languageOf(file.file)) return [];
  const code = readCode(file), lines = file.text.split('\n'), remarks = remarksIn(file);
  const asked = definitionsIn(file.text, file.file)
    .filter((each) => each.lines.length >= MIN_BODY_LINES && !isKnown(each.name) && !isExcused(file, each.line, 'comment-ok'));
  return asked.flatMap((each) => {
    const above = lineAbove(lines, each), last = endOfHead(code, each) + 1;
    const remark = remarks.find(({ end, isWhole }) => isWhole && end === above) || remarks.find(({ line }) => line >= each.line && line <= last);
    const problem = commentProblem(each.name, remark);
    return problem ? [`${file.file}:${each.line}: "${each.name}" ${problem}`] : [];
  });
}

function fileProblems(file) {
  if (file.text.split('\n').filter((line) => line.trim()).length < MIN_FILE_LINES || isExcused(file, 1, 'comment-ok')) return [];
  const says = remarksIn(file).some(({ line, value }) => line <= FIRST_LINES && wordsOf(firstParagraph(value).join(' ')).length >= MIN_WORDS);
  return says ? [] : [`${file.file}:1: the file has no comment; start it with one short line that says what it is for`];
}

export const canHoldComments = (file) => !!languageOf(file) || STYLES.test(file);

// What a change adds without a comment. after and before are the changed files as { file, text }.
export function missingComments(after, before) {
  const clean = after.map(({ file, text }) => ({ file, text: text.replace(/\r\n/g, '\n') })).filter(({ text }) => !isGenerated(text));
  const names = new Set(before.flatMap(({ file, text }) => definitionsIn(text, file).map(({ name }) => name)));
  const oldFiles = new Set(before.map(({ file }) => file));
  return clean.flatMap((file) => [
    ...(oldFiles.has(file.file) ? [] : fileProblems(file)),
    ...definitionProblems(file, (name) => names.has(name))]);
}
