// mettlegate declared: every new name says what it holds, in the language's own style, and one that looks like a name the
// project already has is questioned. Pure functions only: gate.mjs reads the files and decides what a finding does.
import { isExcused, isField, isName, isShorthand, parametersOf } from './code.mjs';
import { definedName, isFixedByLibrary, languageOf, MIN_NAME_LENGTH, replacedWord, wordsOf } from './names.mjs';
import { COMMON_NAMES, CONVENTION, SAME_VERB } from './usual.mjs';

const MIN_ANSWER_WORDS = 4;
const MIN_TEXT_VALUE = 8; // a shorter text, such as 'open', is a common value and no sign of a copy
const SHORT_WORDS = new Set(['id', 'db', 'ui', 'io', 'ip', 'os', 'to', 'me', 'no']); // whole words, not abbreviations of one
const IMPORT_SHORT = new Set(['np', 'pd', 'plt', 'tf']); // the names these packages' own guides give them
const FRAMEWORK_WORDS = new Set(['self', 'cls', 'args', 'kwargs', 'this', 'super', 'err']);
const VAGUE = new Set(['data', 'tmp', 'temp', 'foo', 'baz', 'qux', 'thing', 'things', 'stuff', 'misc',
  'var', 'variable', 'dummy', 'blah', 'abc', 'xyz', 'aaa', 'xxx']);
const FULL_WORDS = {
  acc: 'account', addr: 'address', amt: 'amount', arr: 'array, or what it lists', bal: 'balance', bk: 'booking', btn: 'button', cb: 'callback',
  cfg: 'config', chk: 'check', cnt: 'count', col: 'column', conf: 'config', ctx: 'context', cur: 'current, or currency', cust: 'customer', def: 'default',
  desc: 'description', dest: 'destination', dict: 'what it maps', diff: 'difference', dt: 'date', elem: 'element', emp: 'employee', evt: 'event',
  fld: 'field', fmt: 'format', fn: 'function', grp: 'group', hdr: 'header', idx: 'index', img: 'image', inv: 'invoice', len: 'length', lst: 'list',
  mgr: 'manager', msg: 'message', num: 'number', obj: 'object, or what it is', opts: 'options', param: 'parameter', pct: 'percent', pos: 'position',
  prev: 'previous', prop: 'property', pwd: 'password', qry: 'query', qty: 'quantity', recs: 'records', ref: 'reference', req: 'request',
  res: 'result, or what it holds', resp: 'response', ret: 'result, or what it returns', sel: 'selected', src: 'source', srv: 'server', str: 'text',
  svc: 'service', sz: 'size', tbl: 'table', tmpl: 'template', tot: 'total', txn: 'transaction', usr: 'user', val: 'value', vals: 'values',
};
// Real words or fixed terms inside a longer name, such as "diffFiles" or "ref_doctype"; they are judged only on their own.
const FINE_IN_LONGER = new Set(['col', 'conf', 'def', 'desc', 'dict', 'diff', 'inv', 'len', 'param', 'pos', 'prev', 'prop',
  'ref', 'res', 'src', 'val', 'acc', 'cur', 'num', 'str']);
const NOT_METHODS = new Set(['if', 'for', 'while', 'switch', 'catch', 'with', 'return', 'function', 'constructor', 'super', 'await', 'typeof']);
const TYPE_WORDS = { python: ['class'], javascript: ['class', 'interface', 'enum', 'type'], go: ['type'], kotlin: ['class', 'interface', 'object'] };
const VALUE_WORDS = { javascript: ['const', 'let', 'var'], kotlin: ['val', 'var'], go: ['var', 'const'] };
const PYTHON_KEYWORDS = new Set(['else', 'try', 'finally', 'lambda', 'except', 'match', 'case', 'return', 'if', 'elif', 'while', 'with', 'for', 'class',
  'def', 'assert', 'del', 'global', 'nonlocal', 'yield', 'raise', 'import', 'from', 'pass', 'None', 'True', 'False']);

const CONTINUES = new Set([')', ']', '}', '.', '?.', '&&', '||', '??', '?', ':', '+']); // a line that starts so goes on with the one before
const CONSTANTS = new Set(['true', 'false', 'null', 'undefined', 'True', 'False', 'None']);

// A name the rest of the project can meet: a function, type or value that is not inside anything.
const isTopLevel = ({ owner, token, kind, name }) => token.depth === 0 && (!owner || (kind === 'function' && owner.name === name && owner.indent === 0));

// ---------- which names a file declares ----------
const closingOf = (tokens, start) => tokens.findIndex((token, position) => position > start
  && token.depth === tokens[start].depth && ')]}'.includes(token.value));
const openingOf = (tokens, end) => tokens.findLastIndex((token, position) => position < end
  && token.depth === tokens[end].depth && '([{'.includes(token.value));

// The names bound between two places: "a, { b, c: d } = {}" binds a, b and d.
function namesGiven(tokens, start, end) {
  const depth = tokens[start]?.depth ?? 0;
  let skipped = null; // the depth of a default value or a type, whose names are not bound here
  let angles = 0;
  return tokens.slice(start, end).flatMap((token, offset) => {
    const position = start + offset, before = tokens[position - 1]?.value, after = tokens[position + 1]?.value;
    const isType = token.value === ':' && !(token.inside === '{' && token.depth > depth);
    if (skipped === null && (token.value === '=' || isType)) { skipped = token.depth; angles = 0; return []; }
    angles += { '<': 1, '>': -1 }[token.value] || 0;
    if (skipped !== null && (token.depth < skipped || (token.value === ',' && token.depth === skipped && angles <= 0))) skipped = null;
    if (skipped !== null || !isName(token) || isField(tokens, position)) return [];
    const isBound = offset === 0 || ['(', ',', '*', '**', '...', '{', '['].includes(before) || (before === ':' && token.inside === '{' && token.depth > depth);
    const isKey = token.inside === '{' && after === ':';
    return isBound && !isKey ? [position] : [];
  });
}

const endOfTarget = (tokens, start, stops) => {
  const end = tokens.findIndex((token, position) => position >= start && token.depth <= tokens[start].depth && stops.includes(token.value));
  return end < 0 ? start + 1 : end;
};

// Where "const a = 1, b = 2" ends: at a semicolon, at "of" or "in", or where a new line starts something else.
function endOfDeclaration(tokens, start) {
  const { depth } = tokens[start] || {};
  const end = tokens.findIndex((token, position) => {
    if (position <= start || token.depth > depth) return false;
    if (token.depth < depth || [';', 'of', 'in'].includes(token.value)) return true;
    const before = tokens[position - 1];
    const goesOn = before.kind === 'sign' && !')]}'.includes(before.value);
    return token.line !== before.line && !CONTINUES.has(token.value) && !goesOn;
  });
  return end < 0 ? tokens.length : end;
}

function arrowParameters(tokens, arrow) {
  if (isName(tokens[arrow - 1])) return [arrow - 1];
  return tokens[arrow - 1]?.value === ')' ? namesGiven(tokens, openingOf(tokens, arrow - 1) + 1, arrow - 1) : [];
}

// "name(...) {" inside a class or an object is a method; everywhere else it is a call.
function isMethodHead(tokens, position) {
  if (tokens[position].inside !== '{' || tokens[position + 1]?.value !== '(' || NOT_METHODS.has(tokens[position].value)) return false;
  if (!['{', '}', ';', ',', '*', 'async', 'static', 'get', 'set', 'private', 'public', 'protected'].includes(tokens[position - 1]?.value)) return false;
  const after = tokens[closingOf(tokens, position + 1) + 1]?.value;
  return after === '{' || after === ':';
}

function pythonPlaces(tokens, position) {
  const { value, line, inside } = tokens[position];
  if (value === 'for') return namesGiven(tokens, position + 1, endOfTarget(tokens, position + 1, ['in']));
  if (value === 'lambda') return namesGiven(tokens, position + 1, endOfTarget(tokens, position + 1, [':']));
  if (value === 'as' && isName(tokens[position + 1])) return [position + 1];
  if (value === 'def') return namesGiven(tokens, position + 3, closingOf(tokens, position + 2));
  if (tokens[position + 1]?.value === ':=') return [position];
  const isFirst = tokens[position - 1]?.line !== line || tokens[position - 1]?.value === ';';
  if (!isFirst || inside || !isName(tokens[position]) || PYTHON_KEYWORDS.has(value)) return [];
  if (tokens[position + 1]?.value === ':' && tokens[position + 2]?.line === line) return [position];
  const equals = tokens.findIndex((token, place) => place > position && (token.line !== line || token.value === '='));
  if (tokens[equals]?.value !== '=' || tokens[equals].line !== line) return [];
  const isPlain = tokens.slice(position, equals).every((token) => isName(token) || [',', '*', '(', ')'].includes(token.value));
  return isPlain ? namesGiven(tokens, position, equals) : [];
}

function bracePlaces(tokens, position, language) {
  const { value } = tokens[position];
  if (isField(tokens, position)) return [];
  if (VALUE_WORDS[language]?.includes(value) && tokens[position + 1]?.value !== '(') {
    return namesGiven(tokens, position + 1, endOfDeclaration(tokens, position + 1));
  }
  if (language === 'go' && value === ':=') {
    const first = tokens.findIndex(({ line }) => line === tokens[position].line);
    const start = ['for', 'if', 'switch'].includes(tokens[first].value) ? first + 1 : first;
    return namesGiven(tokens, start, position);
  }
  if (language !== 'javascript') return [];
  if (value === '=>') return arrowParameters(tokens, position);
  if (value === 'catch' && tokens[position + 1]?.value === '(') return namesGiven(tokens, position + 2, closingOf(tokens, position + 1));
  const isRenamed = value === 'as' && (tokens[position].inside === '{' || tokens[position - 1]?.value === '*');
  if (isRenamed && isName(tokens[position + 1])) return [position + 1];
  if (value === 'function') {
    const open = tokens.findIndex((token, place) => place > position && token.value === '(');
    return open < 0 ? [] : namesGiven(tokens, open + 1, closingOf(tokens, open));
  }
  return isMethodHead(tokens, position) ? namesGiven(tokens, position + 2, closingOf(tokens, position + 1)) : [];
}

// What "name = ..." is given, written out, up to the end of its statement; empty when nothing is given.
function valueAfter(tokens, position) {
  if (tokens[position + 1]?.value !== '=') return [];
  const { depth } = tokens[position];
  const isOver = (token, before) => token.depth < depth || (token.depth === depth
    && ([';', ','].includes(token.value) || (token.line !== before.line && !CONTINUES.has(token.value))));
  let end = position + 2;
  while (end < tokens.length && !isOver(tokens[end], tokens[end - 1])) end++;
  return tokens.slice(position + 2, end);
}

const kindOfWord = (tokens, position, language) => {
  const before = tokens[position - 1]?.value, after = tokens[position + 1]?.value;
  if (!TYPE_WORDS[language]?.includes(before) || isField(tokens, position - 1)) return null;
  if (before === 'type' && language === 'javascript') return ['=', '<'].includes(after) ? 'type' : null;
  return ['=', ':', ',', ')'].includes(after) && language !== 'python' && language !== 'kotlin' ? null : 'type';
};

// "self.total = ..." and "this.total = ..." give an object a field.
const isOwnField = (tokens, position) => tokens[position + 1]?.value === '=' && tokens[position - 1]?.value === '.'
  && ['self', 'this'].includes(tokens[position - 2]?.value);

// Every name a file gives to something, as { file, language, line, name, kind, owner, value, isTaken }. isTaken: the name
// is a field of something else, taken over as it is, so its style is not this file's choice.
export function declarationsIn(code) {
  const { file, language, tokens, functions } = code;
  const found = new Map();
  const ownerOf = (line) => functions.filter((each) => each.line < line && line <= each.end || each.line === line).at(-1) || null;
  const add = (position, kind, extra = {}) => {
    const token = tokens[position];
    if (!isName(token) || found.has(position)) return;
    const { line, value: name } = token;
    found.set(position, { file, language, line, name, kind, owner: ownerOf(line), token, value: valueAfter(tokens, position), ...extra });
  };
  const definedAt = new Set(functions.map(({ line, name }) => `${line} ${name}`));
  tokens.forEach((token, position) => {
    if (!isName(token)) return;
    const isDefined = definedAt.has(`${token.line} ${token.value}`) && !isField(tokens, position);
    if (isDefined) { definedAt.delete(`${token.line} ${token.value}`); add(position, 'function'); }
    else if (kindOfWord(tokens, position, language)) add(position, 'type');
    else if (language === 'javascript' && isMethodHead(tokens, position)) add(position, 'method');
    else if (isOwnField(tokens, position)) add(position, 'field');
  });
  tokens.forEach((token, position) => {
    const places = language === 'python' ? pythonPlaces(tokens, position) : bracePlaces(tokens, position, language);
    for (const place of places) {
      const lineText = code.text.split('\n')[token.line - 1];
      const isAlias = token.value === 'as' && !ownerOf(token.line) && /^\s*(import|from)\b/.test(lineText);
      const isTaken = isShorthand(tokens, place) || (tokens[place].inside === '{' && tokens[place + 1]?.value === '=');
      add(place, isAlias ? 'import' : 'variable', { isTaken });
    }
  });
  if (language === 'go' || language === 'kotlin') addParameters(code, add);
  return [...found.values()].sort((one, other) => one.token.at - other.token.at);
}

function addParameters({ tokens, functions }, add) {
  for (const each of functions) {
    const names = new Set(parametersOf(each));
    tokens.forEach((token, position) => {
      if (token.line === each.line && token.inside === '(' && names.has(token.value)) { names.delete(token.value); add(position, 'variable'); }
    });
  }
}

// ---------- the names a change brings in ----------
const countOf = (names) => names.reduce((counts, name) => counts.set(name, (counts.get(name) || 0) + 1), new Map());

// Declarations on new lines whose name occurs more often than before. An edited line keeps its old names.
export function newDeclarations(after, before) {
  const names = countOf(before.flatMap((code) => declarationsIn(code).map(({ name }) => name)));
  const lines = new Set(before.flatMap(({ text }) => text.split(/\r?\n/).map((line) => line.trim())));
  const all = after.flatMap((code) => declarationsIn(code).map((each) => ({ ...each, code })));
  const isOldLine = ({ code, line }) => lines.has(code.text.split(/\r?\n/)[line - 1].trim());
  const spare = countOf(all.map(({ name }) => name));
  return all.filter((each) => {
    if (isOldLine(each) || spare.get(each.name) <= (names.get(each.name) || 0)) return false;
    return !isExcused(each.code, each.line, 'name-ok');
  });
}

// ---------- is the name clear ----------
const pascal = (words) => words.map((word) => word[0].toUpperCase() + word.slice(1)).join('');
const camel = (words) => words[0] + pascal(words.slice(1));
const IS_CONSTANT = /^_*[A-Z][A-Z\d]*(_[A-Z\d]+)*_*$/;

function styleProblem({ name, kind, language, isTaken }) {
  if (isTaken || kind === 'import' || (language === 'python' && isFixedByLibrary(name))) return null;
  const bare = name.replace(/^[_$]+|[_$]+$/g, '');
  const words = wordsOf(bare);
  if (!words.length || (kind !== 'type' && IS_CONSTANT.test(name))) return null;
  const advise = (style, better) => (better === bare ? null
    : `"${name}" is not written the way this language writes ${style}; write ${name.replace(bare, better)}`);
  if (kind === 'type') return bare.includes('_') || /^[a-z]/.test(bare) ? advise('types', pascal(words)) : null;
  if (language === 'python') return /[A-Z]/.test(bare) && !/^[A-Z][a-zA-Z\d]*$/.test(bare) ? advise('names', words.join('_')) : null;
  return bare.includes('_') ? advise('names', camel(words)) : null;
}

const isShort = (name, kind) => name.length < MIN_NAME_LENGTH
  && !(kind !== 'function' && SHORT_WORDS.has(name.toLowerCase())) && !(kind === 'import' && IMPORT_SHORT.has(name));

// Why a name does not say what it holds, or null. agreed: words that are always fine.
export function clearProblem({ name, kind }, agreed) {
  const bare = name.replace(/[_$]/g, '');
  if (!bare || FRAMEWORK_WORDS.has(name) || agreed.has(name.toLowerCase())) return null;
  if (/^[a-z]{1,2}\d+$/i.test(bare)) return `"${name}" is a code, not a name; say what it holds`;
  if (isShort(bare, kind)) return `"${name}" is too short to say what it ${kind === 'function' || kind === 'method' ? 'does' : 'holds'}`;
  const words = wordsOf(name);
  if (words.length === 1 && VAGUE.has(words[0].replace(/\d+$/, ''))) return `"${name}" could be anything; say what it holds`;
  const cut = words.find((word) => Object.hasOwn(FULL_WORDS, word) && !agreed.has(word) && (words.length === 1 || !FINE_IN_LONGER.has(word)));
  return cut ? `"${name}" shortens a word; write "${cut}" out: ${FULL_WORDS[cut]}` : null;
}

// One line per new name that does not say what it is. A word the glossary lists as agreed is always fine.
export function unclearNames(declarations, glossary) {
  const agreed = new Set(glossary.map(({ word }) => word.toLowerCase()));
  return declarations.flatMap((declared) => {
    const problem = clearProblem(declared, agreed) || (declared.isTaken ? null : replacedWord(declared.name, glossary)) || styleProblem(declared);
    return problem ? [`${declared.file}:${declared.line}: ${problem}`] : [];
  });
}

export const newFileName = (file) => ({ file, line: 1, name: file.split('/').at(-1).split('.')[0], kind: 'file', isTaken: true });

// ---------- is there one like it ----------
const VERB_OF = new Map(SAME_VERB.flatMap((verbs) => verbs.map((verb) => [verb, verbs[0]])));
const DIRECTIONS = new Set(['to', 'from', 'before', 'after', 'by', 'of', 'in', 'per']);

// Two names with one meaning give the same text: the same words in any order, whatever verb or style they use.
export function sortedMeaning(name) {
  const [first, ...rest] = wordsOf(name);
  if (!first || !rest.length) return first || '';
  const words = [VERB_OF.get(first) || first, ...rest];
  return (words.some((word) => DIRECTIONS.has(word)) ? words : words.sort()).join(' ');
}

const written = (value) => value.map((token) => token.value).join(' ');
const TOP_LINE = /^(?:export\s+)?(?:const|let|var|val)?\s*([A-Za-z_$][\w$]*)\s*=\s*(["'`][^"'`]+["'`]);?\s*(?:(?:\/\/|#).*)?$/;
const TYPE_LINE = /^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(?:class|interface|enum|type)\s+([\w$]+)/;

// The names other code can meet, found line by line, which is quick enough to do for a whole project at every edit.
export function sharedNames({ file, text }) {
  if (!languageOf(file)) return [];
  return text.split(/\r?\n/).flatMap((line, index) => {
    if (!line || /^\s/.test(line)) return [];
    const place = { file, line: index + 1, language: languageOf(file) };
    const type = TYPE_LINE.exec(line);
    if (type) return [{ ...place, name: type[1], kind: 'type' }];
    const called = definedName(line, file);
    if (called) return [{ ...place, name: called, kind: 'function' }];
    const given = TOP_LINE.exec(line);
    return given ? [{ ...place, name: given[1], kind: 'variable', value: given[2] }] : [];
  });
}

const placeOf = ({ file, line }) => `${file}:${line}`;
export const question = (declared, other, says) => ({
  name: declared.name,
  unlike: other.name,
  text: `${placeOf(declared)}: "${declared.name}" ${says} "${other.name}" at ${placeOf(other)}`,
});

function sharedTwin(declared, shared) {
  const { kind, language, name, file } = declared;
  const wrapped = new Set(kind === 'function' && declared.owner ? declared.owner.tokens.slice(1).map((token) => token.value) : []);
  const isItself = (other) => other.file === file && other.name === name;
  const others = shared.filter((other) => other.kind === kind && other.language === language && !wrapped.has(other.name) && !isItself(other));
  const value = written(declared.value || []);
  const sameValue = kind === 'variable' && value.length >= MIN_TEXT_VALUE + 2 && declared.value.length === 1 && others.find((other) => other.value === value);
  if (sameValue) return question(declared, sameValue, 'holds the same value as');
  if (kind === 'variable' || COMMON_NAMES.has(name) || wordsOf(name).length < 2) return null;
  const same = others.filter((other) => other.name === name);
  if (new Set(same.map((other) => other.file)).size >= CONVENTION - 1) return null;
  const alike = same[0] || others.find((other) => sortedMeaning(other.name) === sortedMeaning(name));
  return alike ? question(declared, alike, same[0] ? 'is already the name of' : 'looks like') : null;
}

// Worth asking about: a value worked out from something. An empty list or a fresh ref(false) is a new thing each time.
function isWorkedOut(value) {
  const names = value.filter((token) => isName(token) && !CONSTANTS.has(token.value));
  return value.length > 2 && names.length > 1 && !['new', 'await', 'yield', 'function', 'async', 'lambda'].includes(value[0].value)
    && !value.some((token) => token.value === '=>');
}

function localTwin(declared, siblings) {
  if (declared.kind !== 'variable' || !declared.owner) return null;
  const isEarlier = (other) => other.owner === declared.owner && other.token.at < declared.token.at;
  const earlier = siblings.filter((other) => other.kind === 'variable' && other.name !== declared.name && isEarlier(other));
  const value = written(declared.value);
  const same = isWorkedOut(declared.value) && earlier.find((other) => written(other.value) === value);
  if (same) return question(declared, same, 'holds the same value as');
  const alike = wordsOf(declared.name).length > 1 && earlier.find((other) => sortedMeaning(other.name) === sortedMeaning(declared.name));
  return alike ? question(declared, alike, 'looks like') : null;
}

export function isAnswered({ name, unlike }, answers) {
  const pair = [name, unlike].sort().join(' ');
  return answers.some((answer) => [answer.name, answer.unlike].sort().join(' ') === pair);
}

// The questions a set of new names raises, each { name, unlike, text }. shared: the names of the whole project.
export function lookalikes(declarations, shared, answers) {
  const siblings = new Map([...new Set(declarations.map(({ code }) => code))].map((code) => [code, declarationsIn(code)]));
  return declarations.flatMap((declared) => {
    const twin = isTopLevel(declared) ? sharedTwin(declared, shared) : localTwin(declared, siblings.get(declared.code));
    return twin && !isAnswered(twin, answers) ? [twin] : [];
  });
}

// The files worth reading to learn what the project calls the things these names were loaded with.
export function filesAbout(loaded, files) {
  const words = loaded.map((found) => found.thing.split('|').slice(1).filter(Boolean).at(-1).split(' ').at(-1).toLowerCase());
  return files.filter(({ text }) => { const lower = text.toLowerCase(); return words.some((word) => lower.includes(word)); });
}

export function answerProblem({ name, unlike, why }) {
  if (!name || !unlike) return 'gate name <new name> unlike=<the name it looks like> why="<what differs>"';
  if (wordsOf(String(why || '')).length >= MIN_ANSWER_WORDS) return null;
  return `say what ${name} does or holds that ${unlike} does not: why="<${MIN_ANSWER_WORDS} words or more>"`;
}
