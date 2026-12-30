// mettlegate leftover: a function that a later one with the same name replaces, and a variable nothing reads.
// Pure functions only, for Python and JavaScript. When it can't be sure that a name is unused, it stays silent.
import { indentOf, isArgumentName, isDecorated, isField, isName, mentions, startsStatement } from './code.mjs';

const ACCESSOR = /^\s*(static\s+)?(get|set)\s/;
const NOT_A_VARIABLE = /^(else|try|except|finally|lambda|case|match|default)$/;
const READS_BY_TEXT = /\b(locals|vars|globals|eval|exec)\s*\(/; // these can read any variable
const DECLARES = ['const', 'let', 'var'];

// True when the line holds the definition itself, not a text that looks like one.
const isRealCode = (tokens, { name, line }) => tokens.some((token) => token.line === line && isName(token) && token.value === name);

// The first of the two is out of reach: same block, no other branch between them, and nothing used it before the second.
function replaces(lines, first, second) {
  const between = lines.slice(first.end, second.line - 1).filter((line) => line.trim());
  return first.indent === second.indent && between.every((line) => indentOf(line) >= first.indent)
    && !between.some((line) => indentOf(line) === first.indent && mentions(line, first.name));
}

// Every function that replaces an earlier one of the same name: { name, line, first }.
export function doubledFunctions({ text, tokens, functions }) {
  const lines = text.split(/\r?\n/);
  const latest = new Map();
  return functions.filter((found) => isRealCode(tokens, found)).flatMap((found) => {
    const first = latest.get(found.name);
    latest.set(found.name, found);
    const isAllowed = !first || [first, found].some((each) => ACCESSOR.test(each.head) || isDecorated(lines, each) || !each.lines.length);
    return !isAllowed && replaces(lines, first, found) ? [{ name: found.name, line: found.line, first: first.line }] : [];
  });
}

// Whether the block around a line, inside its function, is a class: what is set there is a field.
function isInClass(lines, line, functionLine) {
  let indent = indentOf(lines[line - 1]);
  for (const above of lines.slice(functionLine, line - 1).reverse()) {
    if (!above.trim() || indentOf(above) >= indent) continue;
    if (/^\s*class\b/.test(above)) return true;
    indent = indentOf(above);
  }
  return false;
}

// "total = 1" and "note: str = 'x'" in Python, "const total = 1" and "let total;" in JavaScript.
function setsVariable(tokens, index, language) {
  const next = tokens[index + 1]?.value;
  if (!isName(tokens[index])) return false;
  if (language === 'javascript') return DECLARES.includes(tokens[index - 1]?.value) && tokens[index].inside !== '(' && ['=', ':', ';'].includes(next);
  if (tokens[index].inside || !startsStatement(tokens, index) || NOT_A_VARIABLE.test(tokens[index].value)) return false;
  return next === '=' || (next === ':' && tokens.slice(index + 2).some((token) => token.line === tokens[index].line && token.value === '=' && !token.inside));
}

// A text reads a variable when it fills it in: an f-string, a template, or "@name" in a query.
const fillsIn = (text, name) => (/^([rb]?f|`)/i.test(text) || /[{@]/.test(text)) && mentions(text, name);

// Whether anything uses the variable: setting it again, or a field or argument of the same name, does not count.
function isRead(tokens, name, language) {
  return tokens.some((token, index) => {
    if (token.kind === 'text') return fillsIn(token.value, name);
    if (token.value !== name || isField(tokens, index) || isArgumentName(tokens, index, language) || setsVariable(tokens, index, language)) return false;
    return !(startsStatement(tokens, index) && tokens[index + 1]?.value === '=');
  });
}

// Variables a function sets and nothing reads: { name, line }. What follows the function, up to the next one beside it,
// is searched too, because a text at the left edge can make a function look shorter than it is.
export function unreadVariables({ text, tokens, functions, language }) {
  const lines = text.split(/\r?\n/);
  const shared = new Set([...text.matchAll(/^\s*(?:global|nonlocal)\s+(.+)$/gm)].flatMap(([, names]) => names.split(/\W+/)));
  const reported = new Map();
  for (const found of functions.filter((each) => isRealCode(tokens, each))) {
    const next = functions.find((other) => other.line > found.line && other.indent <= found.indent);
    const own = tokens.filter(({ line }) => line >= found.line && (!next || line < next.line));
    if (READS_BY_TEXT.test(lines.slice(found.line - 1, next ? next.line - 1 : undefined).join('\n'))) continue;
    own.forEach((token, index) => {
      const { value: name, line } = token;
      if (line > found.end || line === found.line || !setsVariable(own, index, language) || name.startsWith('_') || shared.has(name)) return;
      if (reported.has(`${line} ${name}`) || isInClass(lines, line, found.line) || isRead(own, name, language)) return;
      reported.set(`${line} ${name}`, { name, line });
    });
  }
  return [...reported.values()];
}
