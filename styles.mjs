// mettlegate styles: names in style code say what they style, and nothing is styled twice. Reads .css, .scss and .less
// files and the style blocks of pages. Pure functions only: gate.mjs reads the files and decides what a finding does.
import { isExcused } from './code.mjs';
import { clearProblem, isAnswered, question, sortedMeaning } from './declared.mjs';
import { replacedWord, wordsOf } from './names.mjs';

const STYLE_FILE = /\.(css|scss|less)$/i;
const PAGE_FILE = /\.(vue|svelte|html?)$/i;
const GENERATED = /@generated\b|\bdo not edit\b/i;
const HEAD_LINES = 5;
const PACKED_LINE = 500; // a line this long that holds several rules was written by a build
const PACKED_RULES = 5;
const MIN_DECLARATIONS = 3; // one or two equal lines are alike by chance
const LONG_VALUE = 20;
const SHOWN_SELECTOR = 60;
const UNKNOWN = '\u0001'; // stands for a part that is only known when the styles are built
const CSS_WORDS = ['btn', 'img', 'col', 'bg']; // short forms every stylesheet uses
const COLOUR = /^(#[\da-f]{3,8}|(rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\(.*\))$/i;
const PLAIN_COLOUR = /^#(fff|000|ffffff|000000)$/i; // white and black are shared by chance

export const isGenerated = (text) => GENERATED.test(text.split('\n', HEAD_LINES).join('\n'));
const isPacked = (line) => line.length > PACKED_LINE && line.split('{').length > PACKED_RULES;

// True when a file holds style code written by hand.
export function holdsStyles(file, text) {
  if (!STYLE_FILE.test(file) && !(PAGE_FILE.test(file) && /<style\b/i.test(text))) return false;
  return !/\.min\.css$/i.test(file) && !isGenerated(text) && !text.split('\n').some(isPacked);
}
export const canHoldStyles = (file) => STYLE_FILE.test(file) || PAGE_FILE.test(file);

// ---------- reading ----------
const blanked = (part, filler = ' ') => part.replace(/[^\n]/g, filler);

// The style parts of a file as { text, language, isModule }, each as long as the file so places stay the same.
function sheetsOf({ file, text }) {
  if (STYLE_FILE.test(file)) return [{ text, language: file.split('.').at(-1).toLowerCase(), isModule: /\.module\.\w+$/i.test(file) }];
  return [...text.matchAll(/(<style\b([^>]*)>)([\s\S]*?)<\/style>/gi)].flatMap((match) => {
    const start = match.index + match[1].length;
    const language = /\blang=["']?(\w+)/.exec(match[2])?.[1] || 'css';
    if (!['css', 'postcss', 'scss', 'less'].includes(language)) return [];
    return [{ text: blanked(text.slice(0, start)) + match[3], language, isModule: /\bmodule\b/.test(match[2]) }];
  });
}

// The sheet without comments, and the same with texts and addresses hidden so that a ";" or "{" in them ends nothing.
function plainAndBare({ text, language }) {
  const lineComment = ['scss', 'less'].includes(language) ? '|(?<!:)//[^\\n]*' : '';
  const plain = text.replace(new RegExp(`"(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|url\\([^)"']*\\)|/\\*[\\s\\S]*?\\*/${lineComment}`, 'g'),
    (part) => (part.startsWith('/') ? blanked(part) : part));
  const bare = plain.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|url\([^)"']*\)|\\[{};]/g, (part) => blanked(part, '_'))
    .replace(/[#@]\{[^}\n]{0,200}\}/g, (part) => blanked(part, UNKNOWN));
  return { plain, bare };
}

const tidyText = (text) => text.trim().replace(/\s+/g, ' ').replace(/\s*([,:>])\s*/g, '$1');
const lineCounter = (text) => {
  let reached = 0, line = 1;
  return (index) => { for (; reached < index; reached++) if (text[reached] === '\n') line++; return line; };
};

// Real style code nests a few levels; a broken file can open thousands, and each rule keeps its parents.
const DEEPEST_NESTING = 50;

// Walks the sheet once: every "{" opens a rule, every ";" or "}" ends a declaration of the innermost one.
function readSheet(sheet, file) {
  const { plain, bare } = plainAndBare(sheet);
  const lineOf = lineCounter(plain);
  const root = { file, head: '', selector: '', parents: [], declarations: [], line: 1 };
  const rules = [root], open = [root];
  let from = 0;
  for (const { 0: sign, index } of bare.matchAll(/[{};]/g)) {
    const raw = bare.slice(from, index), start = from + raw.length - raw.trimStart().length;
    const part = { file, line: raw.trim() ? lineOf(start) : 0, start, bare: raw.trim(), text: tidyText(plain.slice(start, index)) };
    from = index + 1;
    if (sign === '{') {
      const parents = open.slice(1, DEEPEST_NESTING + 1).map(({ selector }) => selector);
      const rule = { ...part, head: part.bare, selector: part.text.split(',').sort().join(', '), parents, declarations: [] };
      rules.push(rule);
      open.push(rule);
      continue;
    }
    if (part.bare) open.at(-1).declarations.push(part);
    if (sign === '}' && open.length > 1) open.pop();
  }
  return rules;
}

// ---------- the names style code gives ----------
const AT_NAME = /^@(?:-\w+-)?(keyframes|mixin|function|utility|property)\s+([\w-]+)/;
const VARIABLE_NAME = /^(--|\$|@)([\w-]+)\s*:/;
const SELECTOR_NAME = new RegExp(`([.#%])((?:\\\\.|[\\w-]|[^\\x00-\\x7f]|${UNKNOWN})+)`, 'g');
const isStep = ({ parents }) => /^@(-\w+-)?keyframes\b/.test(parents.at(-1) || '');

// The names one rule gives: its classes and ids, or what its at-rule defines, and the variables set inside it.
function namesOfRule(rule, sheet) {
  const place = { file: rule.file, isModule: sheet.isModule, rule };
  const inside = rule.declarations.flatMap((declaration) => {
    const [, mark, name] = VARIABLE_NAME.exec(declaration.bare) || [];
    const value = declaration.text.slice(declaration.text.indexOf(':') + 1).toLowerCase();
    return name ? [{ ...place, line: declaration.line, name: mark + name, bare: name, kind: 'variable', value }] : [];
  });
  const defined = AT_NAME.exec(rule.head);
  if (defined) return [{ ...place, line: rule.line, name: defined[2], bare: defined[2].replace(/^--/, ''), kind: defined[1] }, ...inside];
  if (!rule.head || rule.head.startsWith('@') || isStep(rule)) return inside;
  const selectors = rule.head.replace(/\[[^\]]*\]/g, (part) => blanked(part));
  const written = [...selectors.matchAll(SELECTOR_NAME)].map(({ 1: mark, 2: name, index }) => ({
    ...place, line: rule.line + selectors.slice(0, index).split('\n').length - 1, name: mark === '%' ? mark + name : name, bare: name, kind: mark }));
  return [...written.filter(({ bare }) => !/[\\\u0001]|^-?\d/.test(bare)), ...inside];
}

// One read of a file's styles: { file, text, rules, names }.
export function readStyles({ file, text }) {
  const sheets = sheetsOf({ file, text }).map((sheet) => ({ ...sheet, rules: readSheet(sheet, file) }));
  const names = sheets.flatMap((sheet) => sheet.rules.flatMap((rule) => namesOfRule(rule, sheet)));
  return { file, text, names, sheets: sheets.map(({ rules }) => rules) };
}

// ---------- is the name clear ----------
const isCamel = (name) => /[a-z][A-Z]/.test(name);
const kebab = (name) => name.split(/(__|--)/).map((part) => (/^(__|--)$/.test(part) ? part : wordsOf(part).join('-'))).join('');

// Why a style name is refused, or null. Project-wide camelCase is a style of its own and stays.
function unclearReason({ name, bare, isModule }, agreed, glossary, isCamelProject) {
  const problem = clearProblem({ name: bare, kind: 'style' }, agreed) || replacedWord(bare, glossary);
  if (problem) return problem.replace(`"${bare}"`, `"${name}"`);
  const isOwnStyle = isCamel(bare) && !bare.includes('_') && (isModule || isCamelProject);
  if (isOwnStyle || (!/[A-Z]/.test(bare) && !/(?<!_)_(?!_)/.test(bare))) return null;
  return `"${name}" is not written the way style code writes names; write ${name.replace(bare, kebab(bare))}`;
}

// ---------- is it styled already ----------
const placeOf = ({ file, line }) => `${file}:${line}`;
const shown = ({ selector }) => (selector.length > SHOWN_SELECTOR ? `${selector.slice(0, SHOWN_SELECTOR)}...` : selector);
const isStyling = (rule) => rule.head && !rule.head.startsWith('@') && !isStep(rule);
const fullPlace = ({ parents, selector }) => [...parents, selector].join(' { ');
const conditions = ({ parents }) => parents.filter((parent) => parent.startsWith('@')).join(' { ');
const contentOf = ({ declarations }) => [...new Set(declarations.map(({ text }) => text))].sort().join('; ');
const rulesOf = (files) => files.flatMap(({ sheets }) => sheets.flat().filter(isStyling));

// The rules that are more often there than before, by whatever keyOf tells them apart.
function freshRules(after, before, keyOf) {
  const spare = before.reduce((counts, rule) => counts.set(keyOf(rule), (counts.get(keyOf(rule)) || 0) + 1), new Map());
  return new Set(after.filter((rule) => {
    const left = spare.get(keyOf(rule)) || 0;
    spare.set(keyOf(rule), left - 1);
    return left <= 0;
  }));
}

// The same selector in the same place of one sheet, as pairs of { copy, original }.
function selectorsTwice(files) {
  return files.flatMap(({ sheets }) => sheets).flatMap((rules) => {
    const first = new Map();
    return rules.filter(isStyling).flatMap((rule) => {
      const original = first.get(fullPlace(rule));
      if (!original) first.set(fullPlace(rule), rule);
      return original && !first.get(rule.parents.join(' { '))?.isRepeated ? [{ copy: rule, original: Object.assign(original, { isRepeated: true }) }] : [];
    });
  });
}

// Rules with the same declarations under the same conditions, anywhere in the project; the older one is the original.
function contentsTwice(rules, fresh) {
  const first = new Map();
  return [...rules].sort((one, other) => fresh.has(one) - fresh.has(other)).flatMap((rule) => {
    if (new Set(rule.declarations.map(({ text }) => text)).size < MIN_DECLARATIONS) return [];
    const key = `${conditions(rule)} { ${contentOf(rule)}`;
    if (!first.has(key)) first.set(key, rule);
    return first.get(key) === rule ? [] : [{ copy: rule, original: first.get(key) }];
  });
}

// Only what the change adds: a repeat that was there before is not this change's fault.
function repeatedStyles(after, before, others) {
  const now = rulesOf(after), was = rulesOf(before);
  const freshSelectors = freshRules(now, was, fullPlace);
  const freshContents = freshRules(now, was, (rule) => `${fullPlace(rule)} { ${contentOf(rule)}`);
  const twice = selectorsTwice(after).filter(({ copy }) => freshSelectors.has(copy));
  const told = new Set(twice.map(({ copy }) => copy));
  const copies = contentsTwice([...rulesOf(others), ...now], freshContents).filter(({ copy }) => freshContents.has(copy) && !told.has(copy));
  const isAllowed = ({ copy }) => isExcused(after.find(({ file }) => file === copy.file), copy.line, 'style-ok');
  return [
    ...twice.filter((pair) => !isAllowed(pair)).map(({ copy, original }) =>
      `${placeOf(copy)}: "${shown(copy)}" is already styled at ${placeOf(original)}; put both in one place`),
    ...copies.filter((pair) => !isAllowed(pair)).map(({ copy, original }) =>
      `${placeOf(copy)}: "${shown(copy)}" repeats all of "${shown(original)}" at ${placeOf(original)}; let one rule style both`)];
}

// ---------- is there a name like it ----------
const isOwnValue = (value = '') => !/\bvar\(|[$@]/.test(value) && !PLAIN_COLOUR.test(value) && (COLOUR.test(value) || value.length >= LONG_VALUE);
const valueKey = ({ kind, value, rule }) => `${kind} ${value} ${fullPlace(rule)}`;
const meaningKey = ({ kind, bare }) => `${kind} ${sortedMeaning(bare)}`;

const groupedBy = (names, keyOf) => names.reduce((groups, name) => {
  const key = keyOf(name);
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(name);
  return groups;
}, new Map());

// All names by the value they hold and by what they mean, so that a big project is still read in a second.
function twinFinder(names) {
  const byValue = groupedBy(names.filter(({ value }) => isOwnValue(value)), valueKey);
  const byMeaning = groupedBy(names, meaningKey);
  return (added) => {
    const isOther = ({ name }) => name !== added.name;
    const same = byValue.get(valueKey(added))?.find(isOther);
    if (same) {
      const asked = question(added, same, 'holds the same value as');
      return { ...asked, text: `${asked.text}; use ${same.name.startsWith('--') ? `var(${same.name})` : same.name}` };
    }
    const words = wordsOf(added.bare);
    if (words.length < 2 || words.some((word) => /^\d+$/.test(word))) return null;
    const alike = byMeaning.get(meaningKey(added))?.find(isOther);
    return alike ? question(added, alike, 'looks like') : null;
  };
}

// What a change adds. after and before are the changed files, others the rest of the project's styles. A page that
// stands alone (.html) can't share its style block, so it is only compared with itself.
export function newStyleProblems({ after, before, others, ...agreements }) {
  const poolOf = ({ file }) => (/\.html?$/i.test(file) ? file : '');
  const found = [...new Set(after.map(poolOf))].map((pool) => {
    const [now, was, rest] = [after, before, others].map((files) => files.filter((styles) => poolOf(styles) === pool));
    return problemsTogether({ after: now, before: was, others: rest, ...agreements });
  });
  return Object.fromEntries(['unclear', 'repeats', 'questions'].map((part) => [part, found.flatMap((each) => each[part])]));
}

// The same for styles that can be used by each other.
function problemsTogether({ after, before, others, glossary, answers }) {
  const agreed = new Set([...CSS_WORDS, ...glossary.map(({ word }) => word.toLowerCase())]);
  const older = [...before, ...others].flatMap(({ names }) => names);
  const known = new Set(older.map(({ name }) => name));
  const isCamelProject = older.filter(({ bare }) => isCamel(bare)).length > older.length / 2;
  const added = after.flatMap((styles) => styles.names.filter(({ name, line }) => {
    if (known.has(name)) return false;
    known.add(name);
    return !isExcused(styles, line, 'name-ok');
  }));
  const twinOf = twinFinder([...others, ...after].flatMap(({ names }) => names));
  const unclear = added.flatMap((name) => {
    const reason = unclearReason(name, agreed, glossary, isCamelProject);
    return reason ? [`${placeOf(name)}: ${reason}`] : [];
  });
  const asked = new Set(); // of two new names that are alike, one question is enough
  const questions = added.flatMap((name) => {
    const twin = asked.has(name.name) ? null : twinOf(name);
    if (twin) asked.add(twin.unlike);
    return twin && !isAnswered(twin, answers) ? [twin] : [];
  });
  return { unclear, repeats: repeatedStyles(after, before, others), questions };
}
