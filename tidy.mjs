// mettlegate tidy: for a project that already has code. Counts what is untidy, plans the cleaning safest first, and makes the
// two changes that can be made without judgement: imports nothing uses, and names that differ inside one function.
import { posix } from 'node:path';
import { isArgumentName, isField, isShorthand, parametersOf } from './code.mjs';
import { extraItems, everyExtraCode, importsIn } from './extra.mjs';
import { everyProblem } from './simple.mjs';
import { unusualNames } from './usual.mjs';

// Safest first: the later the kind, the more judgement and testing it takes.
export const KINDS = [
  { key: 'imports', title: 'Imports nothing uses', how: 'gate tidy fix imports removes the safe ones; then run the tests' },
  { key: 'unused', title: 'Code nothing uses', how: 'check that nothing outside the project calls it, then delete it; git keeps it' },
  { key: 'copies', title: 'Copies', how: 'keep one, make the others call it, and test each caller' },
  { key: 'names', title: 'Different names for one thing',
    how: 'gate tidy fix names renames the certain ones; agree on the rest and write them in docs/GLOSSARY.md' },
  { key: 'complex', title: 'Code more complex than it needs to be', how: 'cover it with tests first, then return early and split it by job' },
];
const EXAMPLES = 3;

export function untidyPlaces(files, texts, nameProblems) {
  const { imports, functions, comments, stops, doubles, unread } = everyExtraCode(files, texts);
  const { copies, complex } = everyProblem(files);
  return { imports, unused: [...functions, ...comments, ...stops, ...doubles, ...unread], copies, names: nameProblems, complex };
}
export const countsOf = (places) => Object.fromEntries(KINDS.map(({ key }) => [key, places[key].length]));
const sum = (counts) => Object.values(counts).reduce((total, count) => total + count, 0);

function change(now, before) {
  if (before === undefined || before === now) return '';
  return ` (${before} when planned, ${Math.abs(before - now)} ${now < before ? 'fewer' : 'more'})`;
}

export function tidyReport(places, planned) {
  const counts = countsOf(places);
  const total = sum(counts);
  if (!total) return [`nothing to clean: no unused code, copies, mixed names or needless complexity found${planned ? change(0, sum(planned.counts)) : ''}`];
  const lines = KINDS.filter(({ key }) => counts[key] || planned?.counts[key]).flatMap(({ key, title, how }) => [
    `${title}: ${counts[key]}${change(counts[key], planned?.counts[key])}`,
    ...(counts[key] ? [`  how: ${how}`, ...places[key].slice(0, EXAMPLES).map((place) => `  ${place}`)] : []),
    ...(counts[key] > EXAMPLES ? [`  all of them: gate tidy ${key}`] : []),
  ]);
  return [...lines, `${total} place(s) to tidy${change(total, planned ? sum(planned.counts) : undefined)}`,
    planned ? 'clean one kind per task, from the top, and run the tests after each'
      : 'next: gate tidy plan writes the order to clean them in and remembers these counts'];
}

export function tidyPlan(places, day) {
  const counts = countsOf(places);
  const left = KINDS.filter(({ key }) => counts[key]);
  const steps = left.map(({ key, title, how }, i) => [
    `## ${i + 1}. ${title}: ${counts[key]}`, '', `How: ${how}.`, `List: \`gate tidy ${key}\``, '', ...places[key].slice(0, 10).map((place) => `- ${place}`),
    ...(counts[key] > 10 ? [`- and ${counts[key] - 10} more`] : []), ''].join('\n'));
  return [`# Tidy plan`, '', `Written by \`gate tidy plan\` on ${day}. ${sum(counts)} place(s), safest first.`, '',
    ...(left.length ? ['Make each step a task of its own, or several if it is long (at most three functions each). '
      + 'Run the tests after each and commit it alone.',
      '`gate tidy` shows how many are left. The gate checks new code as it is written, so this list only gets shorter.', '', ...steps]
      : ['Nothing to clean.', ''])].join('\n');
}

// ---------- changing files ----------
const applied = (text, edits) => [...edits].sort((a, b) => b.from - a.from)
  .reduce((code, { from, to, put }) => code.slice(0, from) + put + code.slice(to), text);
const endOf = (token) => token.at + token.value.length;

// ---------- imports ----------
const STANDARD = new Set(('abc argparse array ast asyncio base64 bisect calendar collections concurrent configparser contextlib copy '
  + 'csv ctypes dataclasses datetime '
  + 'decimal difflib email enum errno fnmatch fractions functools gc getpass glob gzip hashlib heapq hmac html http importlib '
  + 'inspect io ipaddress itertools json '
  + 'keyword logging math mimetypes multiprocessing numbers operator os pathlib pickle platform pprint queue random '
  + 're secrets select shlex shutil signal socket '
  + 'sqlite3 ssl stat statistics string struct subprocess sys tempfile textwrap threading time timeit traceback types typing unicodedata unittest urllib uuid '
  + 'warnings weakref xml zipfile zlib zoneinfo').split(' '));
const isStandard = (module, language) => (language === 'python' ? STANDARD.has(module.split('.')[0]) : module.startsWith('node:'));

// The comma-separated parts of an import: { first, last } are token positions, { from, to } places in the text.
function partsBetween(tokens, start, end) {
  const depth = tokens[start]?.depth, parts = [];
  let first = start;
  for (let i = start; i <= end + 1; i++) {
    if (i <= end && !(tokens[i].value === ',' && tokens[i].depth === depth)) continue;
    if (i > first) parts.push({ first, last: i - 1, from: tokens[first].at, to: endOf(tokens[i - 1]) });
    first = i + 1;
  }
  return parts;
}

// The same text without some of its parts; a kept part keeps the spacing it had.
function withoutParts(text, parts, isGone) {
  const kept = parts.filter((part) => !isGone(part));
  return kept.map((part, i) => (i ? text.slice(parts[parts.indexOf(part) - 1].to, part.from) : '') + text.slice(part.from, part.to)).join('');
}

function listsIn(tokens, statement, language) {
  const { end } = statement;
  const start = tokens.findIndex(({ line, value }) => line === statement.first && (value === 'import' || value === 'from'));
  if (language === 'python') {
    let from = tokens.findIndex(({ value }, i) => i >= start && value === 'import') + 1, to = end;
    if (tokens[from]?.value === '(') { from++; to--; }
    return [partsBetween(tokens, from, to)];
  }
  const from = tokens.findLastIndex(({ value }, i) => i > start && i < end && value === 'from');
  const lists = [partsBetween(tokens, start + 1, from - 1)];
  const open = tokens.findIndex(({ value }, i) => i > start && i < end && value === '{');
  if (open > 0) lists.push(partsBetween(tokens, open + 1, tokens.findIndex(({ value }, i) => i > open && value === '}') - 1));
  return lists;
}

// The name a part of an import gives this file: b in "a as b", a in "a.c", nothing for a list in braces.
function localName(part) {
  if (part.some(({ value }) => value === '{')) return null;
  const names = part.filter(({ kind }) => kind === 'name').map(({ value }) => value);
  return names.includes('as') || names[0] === 'type' ? names.at(-1) : names[0];
}

function smallerImport(file, statement, gone) {
  const { text, tokens, language } = file;
  const lists = listsIn(tokens, statement, language);
  const isGone = (part) => gone.some(({ name }) => name === localName(tokens.slice(part.first, part.last + 1)));
  const [outer, inner] = lists;
  if (inner && inner.every(isGone)) return edit(outer, (part) => isGone(part) || tokens[part.last].value === '}');
  if (inner && inner.some(isGone) && outer.some(isGone)) return null; // two lists at once is rare: a person does it
  return inner?.some(isGone) ? edit(inner, isGone) : edit(outer, isGone);
  function edit(parts, isOut) { return { from: parts[0].from, to: parts.at(-1).to, put: withoutParts(text, parts, isOut) }; }
}

function wholeStatement(file, statement) {
  const { text, tokens, language } = file;
  const start = tokens.find(({ line, value }) => line === statement.first && ['import', 'from'].includes(value)).at;
  const from = text.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = text.indexOf('\n', endOf(tokens[statement.end]));
  const to = lineEnd < 0 ? text.length : lineEnd + 1;
  const isAlone = !text.slice(from, start).trim() && /^\s*[;)]?\s*$/.test(text.slice(endOf(tokens[statement.end]), to));
  return isAlone && (language !== 'python' || from === start) ? { from, to, put: '' } : null; // an indented one may be all its block has
}

// The file or package an import loads, the same for every file that loads it.
function loadedBy(file, { module }) {
  const folder = posix.dirname(file.file);
  if (/^\.\.?\//.test(module)) return posix.join(folder, module);
  const [, dots, rest] = file.language === 'python' && module.match(/^(\.+)(.*)$/) || [];
  return dots ? posix.join(folder, '../'.repeat(dots.length - 1), rest.replaceAll('.', '/')) : module;
}

// { files: [{ file, text }], done, left }: done and left are lines for the person reading.
export function importFixes(files, texts) {
  const { imports } = extraItems(files, texts);
  const isUnused = (file, statement) => statement.names.length > 0
    && statement.names.every(({ name }) => imports.some((each) => each.file === file.file && each.name === name && each.statement.first === statement.first));
  const stillLoaded = new Set(files.flatMap((file) => importsIn(file)
    .filter((statement) => !isUnused(file, statement)).map((statement) => loadedBy(file, statement))));
  const done = [], left = [], changed = [];
  for (const file of files) {
    const unused = imports.filter((each) => each.file === file.file);
    const edits = [];
    for (const statement of new Set(unused.map((each) => each.statement))) {
      const gone = unused.filter((each) => each.statement === statement);
      const what = `${file.file}:${statement.first}: ${gone.map(({ name }) => name).join(', ')}`;
      const isWhole = gone.length === statement.names.length;
      const hasNote = file.comments.some(({ line }) => line >= statement.first && line <= statement.last);
      const mayAct = isWhole && !isStandard(statement.module, file.language) && !stillLoaded.has(loadedBy(file, statement));
      const isCrowded = importsIn(file).filter(({ first, last }) => first <= statement.last && last >= statement.first).length > 1;
      const reason = hasNote ? 'there is a comment in it' : isCrowded ? 'another import is on its line'
        : mayAct ? 'loading it may do something by itself' : null;
      const edit = reason ? null : isWhole ? wholeStatement(file, statement) : smallerImport(file, statement, gone);
      if (edit) { edits.push(edit); done.push(`${what} removed`); }
      else left.push(`${what} left for you: ${reason || 'it shares its line or block with other code'}`);
    }
    if (edits.length) changed.push({ file: file.file, text: applied(file.text, edits) });
  }
  return { files: changed, done, left };
}

// ---------- names ----------
const isAssigned = (tokens, i, language) => {
  const next = tokens[i + 1]?.value || '', before = tokens[i - 1]?.value;
  if (isArgumentName(tokens, i, language)) return false;
  return /^([-+*/%&|^@:]|\*\*|\/\/|>>|<<|&&|\|\||\?\?)?=$/.test(next) || ['++', '--'].includes(next) || ['++', '--', 'for', 'as', 'del'].includes(before)
    || (language === 'python' && tokens[i].inside === '' && [before, next].includes(','));
};
const isFilledText = ({ kind, value }) => kind === 'text' && (value[0] === '`' || /^[a-z]*[ft][a-z]*["']/i.test(value));

// Why a variable can't be renamed with certainty, or null when it can.
function doubt(file, { name, usual, owner, at }, uses) {
  const { tokens, functions, language } = file;
  const own = tokens.filter(({ line }) => line >= owner.line && line <= owner.end);
  const holds = (value) => own.some((token) => token.kind === 'name' && token.value === value);
  if (holds(usual)) return `"${usual}" is already used there`;
  if (parametersOf(owner).includes(name)) return 'it is a parameter';
  if (uses.filter((i) => isAssigned(tokens, i, language)).length !== 1) return 'it is not given a value in exactly one place';
  if (own.some((token) => isFilledText(token) && new RegExp(`(?<!\\w)(${name}|${usual})(?!\\w)`).test(token.value))) return 'it is used inside a text';
  if (own.some(({ value }) => ['locals', 'vars', 'eval', 'exec', 'global', 'nonlocal'].includes(value))) return 'the function reaches variables by name';
  if (functions.some((inner) => inner !== owner && inner.line > owner.line && inner.end <= owner.end
    && parametersOf(inner).includes(name))) return 'a function inside it takes the same name';
  if (language === 'python') return null;
  const start = tokens.findIndex((token) => token.at === at);
  const close = tokens.findIndex((token, i) => i > start && token.depth < tokens[start].depth);
  if (tokens[start - 1]?.value !== 'const') return 'it can be given another value';
  if (uses.some((i) => i < start || (close > 0 && i > close))) return 'the same name is used outside its block';
  if (uses.some((i) => isShorthand(tokens, i) || (tokens[i + 1]?.value === ':' && tokens[i].inside === '{'))) return 'it is a field name too';
  return null;
}

export function nameFixes(files) {
  const done = [], left = [], changed = [];
  const unusual = unusualNames(files);
  for (const file of files) {
    const edits = [], renamed = [];
    for (const { line, name, usual: { name: usual }, owner, at } of unusual.filter((place) => place.file === file.file)) {
      const what = `${file.file}:${line}: ${name} to ${usual}`;
      const uses = owner ? file.tokens.flatMap((token, i) => (token.value === name && token.kind === 'name'
        && token.line >= owner.line && token.line <= owner.end
        && !isField(file.tokens, i) && !isArgumentName(file.tokens, i, file.language) ? [i] : [])) : [];
      const isTaken = renamed.some((other) => other.usual === usual && other.owner.line <= owner?.end && other.owner.end >= owner?.line);
      const reason = !owner ? 'it is not inside a function' : isTaken ? `"${usual}" is already used there` : doubt(file, { name, usual, owner, at }, uses);
      if (reason) { left.push(`${what} left for you: ${reason}`); continue; }
      renamed.push({ owner, usual });
      edits.push(...uses.map((i) => ({ from: file.tokens[i].at, to: endOf(file.tokens[i]), put: usual })));
      done.push(`${what}, ${uses.length} place(s)`);
    }
    if (edits.length) changed.push({ file: file.file, text: applied(file.text, edits) });
  }
  return { files: changed, done, left };
}
