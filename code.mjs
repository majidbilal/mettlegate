// mettlegate code: reads source text into tokens and functions, for the rules on copies, names, length and unused code.
// Pure functions only. It is not a full parser: when it can't be sure what a name is, it says so and the rules stay silent.
import { definedName, languageOf } from './names.mjs';

const WORD = '[A-Za-z_$][\\w$]*';
const NUMBER = '\\d[\\w.]*';
const SIGN = '===|!==|=>|\\?\\?|\\?\\.|\\.\\.\\.|\\*\\*|&&|\\|\\||[=!<>+\\-*/%&|^:]=|[^\\s\\w]';
const SCANNERS = {
  python: new RegExp(`(?<comment>#[^\\n]*)|(?<text>[A-Za-z]{0,2}(?:"""[\\s\\S]*?"""|'''[\\s\\S]*?'''|"(?:\\\\[\\s\\S]|[^"\\\\\\n])*"|'(?:\\\\[\\s\\S]|[^'\\\\\\n])*'))|(?<name>${WORD})|(?<number>${NUMBER})|(?<sign>${SIGN})`, 'g'),
  other: new RegExp(`(?<comment>//[^\\n]*|/\\*[\\s\\S]*?\\*/)|(?<text>"(?:\\\\[\\s\\S]|[^"\\\\\\n])*"|'(?:\\\\[\\s\\S]|[^'\\\\\\n])*'|\`(?:\\\\[\\s\\S]|[^\`\\\\])*\`)|(?<name>${WORD})|(?<number>${NUMBER})|(?<sign>${SIGN})`, 'g'),
};
const PATTERN_LITERAL = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/y;
const BEFORE_PATTERN = /^(?:return|typeof|case|of|in|=>|&&|\|\||[=!<>+\-*%&|^:]=|===|!==|[(,=:[!&|?{};+\-*%<>~^])$/;
const OPENING = '([{';
const CLOSING = ')]}';

export const indentOf = (line) => line.length - line.trimStart().length;
export const isComment = (line) => /^(#|\/\/|\*|\/\*)/.test(line);
const isMarkup = (file) => /\.(vue|svelte)$/i.test(file);

// The script of a page that mixes markup and code; everything else is blanked so line numbers stay the same.
function scriptOnly(text, file) {
  if (!isMarkup(file)) return text;
  const blank = (part) => part.replace(/[^\n]/g, ' ');
  let kept = '', from = 0;
  for (const match of text.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)) {
    const start = match.index + match[1].length;
    kept += blank(text.slice(from, start)) + match[2];
    from = start + match[2].length;
  }
  return kept + blank(text.slice(from));
}

// Tokens as { kind, value, line, at, inside, depth }: inside is the innermost open bracket.
export function tokensOf(text, file) {
  const language = languageOf(file);
  const code = scriptOnly(text, file);
  const scanner = new RegExp(SCANNERS[language === 'python' ? 'python' : 'other'].source, 'g');
  const tokens = [], open = [];
  let line = 1, seen = 0, before = null;
  for (let match = scanner.exec(code); match; match = scanner.exec(code)) {
    let [kind, value] = Object.entries(match.groups).find(([, found]) => found !== undefined);
    if (value === '/' && language === 'javascript' && (!before || BEFORE_PATTERN.test(before.value))) {
      PATTERN_LITERAL.lastIndex = match.index;
      const pattern = PATTERN_LITERAL.exec(code);
      if (pattern) { kind = 'text'; value = pattern[0]; scanner.lastIndex = match.index + value.length; }
    }
    while (seen < match.index) if (code[seen++] === '\n') line++;
    if (kind === 'sign' && CLOSING.includes(value)) open.pop();
    const token = { kind, value, line, at: match.index, inside: open.at(-1) || '', depth: open.length };
    if (kind === 'sign' && OPENING.includes(value)) open.push(value);
    tokens.push(token);
    if (kind !== 'comment') before = token;
  }
  return tokens;
}

// Every function and class in a file, as { file, name, isType, line, end, indent, body, lines }. The body is the lines indented deeper than
// the definition, which holds for Python and for formatted brace languages, so no parser is needed.
export function definitionsIn(text, file) {
  const lines = text.split(/\r?\n/);
  const definitions = [];
  lines.forEach((line, start) => {
    const name = definedName(line, file);
    if (!name) return;
    const isType = /^\s*(export\s+)?(default\s+)?class\b/.test(line);
    const body = [];
    let end = start + 1;
    for (let at = start + 1; at < lines.length; at++) {
      const code = lines[at].trim();
      if (code && indentOf(lines[at]) <= indentOf(line) && !code.startsWith(')')) break;
      if (!code) continue;
      end = at + 1;
      if (!isComment(code)) body.push({ line: at + 1, indent: indentOf(lines[at]), code });
    }
    const text = body.map(({ code }) => code).join('\n');
    definitions.push({ file, name, isType, line: start + 1, end, indent: indentOf(line), head: line, lines: body, body: text });
  });
  return definitions;
}
export const functionsIn = (text, file) => definitionsIn(text, file).filter(({ isType }) => !isType);

// One read of a file, shared by every rule: { file, text, language, tokens, comments, functions }, each function with its own tokens.
export function readCode({ file, text }) {
  const everything = tokensOf(text, file);
  const tokens = everything.filter(({ kind }) => kind !== 'comment');
  const comments = everything.filter(({ kind }) => kind === 'comment');
  let from = 0;
  const functions = functionsIn(text, file).map((found) => {
    while (from < tokens.length && tokens[from].line < found.line) from++;
    let to = from;
    while (to < tokens.length && tokens[to].line <= found.end) to++;
    const own = tokens.slice(from, to);
    const name = own.findIndex(({ value }) => value === found.name);
    return { ...found, language: languageOf(file), tokens: own.slice(name + 1), before: own.slice(0, name) };
  });
  return { file, text, language: languageOf(file), tokens, comments, functions };
}

// The first of these is true where a statement begins, the second where a text holds the name as a word of its own.
export const startsStatement = (tokens, index) => index === 0
  || tokens[index - 1].line < tokens[index].line || tokens[index - 1].value === ';';
export const mentions = (text, name) => new RegExp(`(?<!\\w)${name.replace(/\$/g, '\\$')}(?!\\w)`).test(text);
export const isName = (token) => token?.kind === 'name';
export const isField = (tokens, i) => ['.', '?.'].includes(tokens[i - 1]?.value);
// { name } in an object is a field name and a variable at once, so it can't be renamed freely.
export const isShorthand = (tokens, i) => tokens[i].inside === '{'
  && ['{', ','].includes(tokens[i - 1]?.value) && [',', '}'].includes(tokens[i + 1]?.value);
export const isArgumentName = (tokens, i, language) => language === 'python' && tokens[i].inside === '(' && tokens[i + 1]?.value === '=';

const closing = (tokens, i) => tokens.findIndex((token, at) => at > i && token.depth === tokens[i].depth && CLOSING.includes(token.value));

// The names a list of parameters or a left-hand side binds: the first name of each part.
function boundNames(tokens) {
  return tokens.filter((token, i) => isName(token) && !isField(tokens, i)
    && (i === 0 || ['(', ',', '*', '**', '...', '{', '['].includes(tokens[i - 1].value))).map(({ value }) => value);
}

export function parametersOf({ tokens }) {
  const start = tokens.findIndex(({ value }) => value === '(' || value === '=>');
  if (start < 0) return [];
  if (tokens[start].value === '=>') return isName(tokens[start - 1]) ? [tokens[start - 1].value] : [];
  return boundNames(tokens.slice(start, closing(tokens, start)));
}

const statementStart = (tokens, i) => {
  let at = i;
  while (at > 0 && tokens[at - 1].line === tokens[i].line && tokens[at - 1].value !== ';') at--;
  return at;
};

// The names a function makes for itself. A name it only reads (another function, a module, a global) is never in here.
export function localNames(found) {
  const { tokens, language } = found;
  const names = new Set(parametersOf(found));
  const addAll = (list) => list.forEach((name) => names.add(name));
  tokens.forEach((token, i) => {
    const { value } = token;
    if (value === '=>' && tokens[i - 1]?.value === ')') {
      const start = tokens.findLastIndex((other, at) => at < i && other.value === '(' && other.depth === tokens[i - 1].depth);
      addAll(boundNames(tokens.slice(Math.max(start, 0), i)));
    } else if (value === '=>' && isName(tokens[i - 1])) names.add(tokens[i - 1].value);
    else if (['const', 'let', 'var'].includes(value)) {
      const end = tokens.findIndex((other, at) => at > i && ['=', 'of', 'in', ';'].includes(other.value) && other.depth === token.depth);
      addAll(boundNames(tokens.slice(i + 1, end < 0 ? i + 2 : end)));
    } else if (value === 'catch' && tokens[i + 1]?.value === '(' && isName(tokens[i + 2])) names.add(tokens[i + 2].value);
    else if (language !== 'python') return;
    else if (value === 'for') {
      const end = tokens.findIndex((other, at) => at > i && other.value === 'in');
      addAll(boundNames(tokens.slice(i + 1, end)));
    } else if (value === 'as' && isName(tokens[i + 1])) names.add(tokens[i + 1].value);
    else if (value === '=' && token.inside === '') {
      const left = tokens.slice(statementStart(tokens, i), i);
      if (left.every((part) => isName(part) || [',', '='].includes(part.value))) addAll(boundNames(left).concat(isName(left.at(-1)) ? left.at(-1).value : []));
    }
  });
  return names;
}

// What a set of changed lines brought in. A function or line that was only moved or edited is not new.
export function newIn(changes) {
  const removed = changes.filter((change) => !change.added);
  const added = changes.filter((change) => change.added);
  const oldNames = new Set(removed.map(({ text, file }) => definedName(text, file)));
  const oldLines = new Set(removed.map(({ text }) => text.trim()));
  const names = new Set(added.map(({ text, file }) => [file, definedName(text, file)]).filter(([, name]) => name && !oldNames.has(name)).map(String));
  const lines = new Set(added.filter(({ text }) => !oldLines.has(text.trim())).map(({ file, line }) => `${file}:${line}`));
  return { hasFunction: ({ file, name }) => names.has(String([file, name])), hasLine: (file, line) => lines.has(`${file}:${line}`) };
}

// True when a decorator, on one line or several, stands right above a definition.
export function isDecorated(lines, { line, indent }) {
  for (let at = line - 2; at >= 0 && lines[at].trim(); at--) {
    if (indentOf(lines[at]) > indent) continue;
    if (lines[at].trim().startsWith('@')) return true;
    if (!lines[at].trim().startsWith(')')) return false;
  }
  return false;
}

const GENERATED = /@generated\b|\b(do not|don['’]t) edit\b|^\W*(auto-?|automatically )?generated (by|from)\b/i;
const HEAD_LINES = 5;
// A file that says at its top that a tool writes it is nobody's to tidy.
export const isGenerated = (text) => text.split('\n', HEAD_LINES).some((line) => /^\s*(#|\/[/*]|\*|<!--)/.test(line) && GENERATED.test(line));

// True when the line carries the rule's own excuse with a reason, such as "simple-ok: <reason>".
export const isExcused = ({ text }, line, mark) => new RegExp(`${mark}:\\s*\\S+`).test(text.split(/\r?\n/)[line - 1] || '');
