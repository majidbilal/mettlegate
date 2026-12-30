// mettlegate usual: one thing keeps one name. Learns what the project usually calls the thing a call loads, and which
// function names are taken. Pure functions only: gate.mjs reads the files and decides whether a finding warns or blocks.
import { isExcused, isField, newIn } from './code.mjs';
import { wordsOf } from './names.mjs';

const MIN_USES = 3;
const MIN_SHARE = 0.75;
const SHORT_NAME = 3; // a usual name this short, such as bk, is an abbreviation nobody should be told to copy
export const CONVENTION = 3; // a function name that this many files give is a convention, such as one resolver per screen
const LOADERS = new Set(['get', 'load', 'fetch', 'find', 'read', 'retrieve', 'new', 'create', 'make', 'open', 'current', 'lookup']);
// Words that name a role or a shape, never the thing itself. They are fine anywhere.
const NEUTRAL = new Set(('doc document data result results res response reply obj object item items row rows record records value values val temp tmp '
  + 'existing current previous old new first last next one other another it self this found entry entries list out ret copy source target parent child '
  + 'args kwargs params options config state info raw text body payload match name key id').split(' '));
export const SAME_VERB = [['get', 'fetch', 'retrieve'], ['delete', 'remove'], ['create', 'make'], ['update', 'modify'],
  ['calculate', 'calc', 'compute'], ['show', 'display']];
// Names a framework or a tool gives a function; many files may each have one.
export const COMMON_NAMES = new Set(('main init setup run handler execute default validate load save render start stop open close close submit cancel '
  + 'reset toggle test build create update get set add remove list parse format send refresh clear apply check go show hide select back next prev').split(' '));

// ---------- variables ----------
function callAt(tokens, start) {
  let i = start;
  while (['await', 'new', 'yield'].includes(tokens[i]?.value)) i++;
  const path = [];
  while (tokens[i]?.kind === 'name') {
    path.push(tokens[i].value);
    if (!['.', '?.'].includes(tokens[i + 1]?.value)) break;
    i += 2;
  }
  if (!path.length || tokens[i + 1]?.value !== '(') return null;
  const open = i + 1;
  let close = open + 1;
  while (close < tokens.length && !(tokens[close].value === ')' && tokens[close].depth === tokens[open].depth)) close++;
  const after = tokens[close + 1];
  if (close >= tokens.length || (after && after.value !== ';' && after.line === tokens[close].line)) return null; // more follows, so the name holds something else
  const texts = tokens.slice(open + 1, close).filter((token) => token.kind === 'text' && token.depth === tokens[open].depth + 1);
  return { callee: path.at(-1), texts: texts.map(({ value }) => value.replace(/^\w*["'`]+|["'`]+$/g, '')) };
}

// What a call loads, without its verb, so getting and creating a booking are the same thing. Null when it can't be told.
function thingOf(call, language) {
  const words = wordsOf(call.callee);
  if (!LOADERS.has(words[0])) return null;
  const rest = words.slice(1).filter((word) => word !== 'cached');
  if (rest.includes('value') || (!call.texts.length && (!rest.length || NEUTRAL.has(rest[0])))) return null; // one field, or first/last/next of something
  return [language, rest.join(' '), ...call.texts].join('|');
}

const isStatement = (tokens, i, language) => (language === 'python'
  ? tokens[i].inside === '' && tokens[i - 1]?.line !== tokens[i].line
  : ['const', 'let', 'var'].includes(tokens[i - 1]?.value));

// Every "name = loader(...)", as { file, line, at, name, thing, owner }; owner is the innermost function around it.
export function loadedNames({ file, language, tokens, functions }) {
  return tokens.flatMap((token, i) => {
    if (token.kind !== 'name' || tokens[i + 1]?.value !== '=' || isField(tokens, i) || !isStatement(tokens, i, language)) return [];
    const call = callAt(tokens, i + 2);
    const thing = call && thingOf(call, language);
    if (!thing) return [];
    const owner = functions.filter((found) => found.line <= token.line && token.line <= found.end).at(-1) || null;
    return [{ file, line: token.line, at: token.at, name: token.value, thing, owner }];
  });
}

const withoutNumber = (name) => name.replace(/_?\d+$/, '');
const isNeutral = (name) => name.length === 1 || wordsOf(name).every((word) => NEUTRAL.has(word));
const holdsWord = (name, usual) => { const words = wordsOf(withoutNumber(name)); return wordsOf(usual).some((word) => words.includes(word)); };
const byKey = (list, keyOf) => list.reduce((groups, each) => groups.set(keyOf(each), [...(groups.get(keyOf(each)) || []), each]), new Map());
const sizes = (groups) => [...groups].map(([name, places]) => [name, places.length]).sort((a, b) => b[1] - a[1]);
const isFitToCopy = (name, thing) => !isNeutral(name) && (name.length > SHORT_NAME || wordsOf(thing).includes(name.toLowerCase()));

// The project's usual name per thing, as Map(thing -> { name, uses, total }); a thing with no clear usual name is left out.
export function usualNames(loaded) {
  const usual = new Map();
  for (const [thing, places] of byKey(loaded, (each) => each.thing)) {
    const [name, uses] = sizes(byKey(places, (each) => each.name))[0];
    if (uses >= MIN_USES && uses / places.length >= MIN_SHARE && isFitToCopy(name, thing)) usual.set(thing, { name, uses, total: places.length });
  }
  return usual;
}

// Places that call a thing something other than its usual name. Two of the same thing in one function need two names.
export function unusualNames(files, known = files) {
  const usual = usualNames(known.flatMap(loadedNames));
  return files.flatMap((file) => {
    const loaded = loadedNames(file);
    return loaded.filter((place) => {
      const expected = usual.get(place.thing);
      if (!expected || holdsWord(place.name, expected.name) || isNeutral(place.name) || isExcused(file, place.line, 'name-ok')) return false;
      return !loaded.some((other) => other !== place && other.thing === place.thing && other.owner === place.owner && other.name !== place.name);
    }).map((place) => ({ ...place, usual: usual.get(place.thing) }));
  });
}
export const describeUnusual = ({ file, line, name, usual }) =>
  `${file}:${line}: "${name}" holds what the project calls "${usual.name}" (${usual.uses} of ${usual.total} places); use that name`;

// Things the project never settled on a name for, one line each, with every name in use.
export function mixedNames(files) {
  const loaded = files.flatMap(loadedNames);
  const usual = usualNames(loaded);
  return [...byKey(loaded.filter(({ thing }) => !usual.has(thing)), (each) => each.thing)].flatMap(([thing, places]) => {
    const named = places.filter(({ name }) => !isNeutral(name));
    const names = sizes(byKey(named, ({ name }) => withoutNumber(name)));
    const differ = names.filter(([name]) => !names.some(([other]) => other !== name && holdsWord(name, other)));
    if (named.length <= MIN_USES || differ.length < 2) return [];
    const { file, line } = named[0];
    const label = thing.split('|').slice(1).join(' ').split(' ').filter((word) => word && !NEUTRAL.has(word)).join(' ');
    return [`${file}:${line}: "${label}" goes by ${names.map(([name, uses]) => `${name} (${uses})`).join(', ')}; agree on one name and add it to the glossary`];
  });
}

// ---------- functions ----------
// Only a name other files can call can clash: exported in JavaScript, without a leading underscore in Python.
const isShared = ({ indent, name, head, language }) => indent === 0 && !COMMON_NAMES.has(name) && wordsOf(name).length > 1
  && (language === 'python' ? !name.startsWith('_') : /\bexport\b(?!\s+default)/.test(head));
const bodyOf = ({ tokens }) => tokens.map(({ value }) => value).join(' ');
const uses = (found, name) => found.tokens.some(({ kind, value }) => kind === 'name' && value === name);

function meaningOf(name) {
  const [verb, ...rest] = wordsOf(name);
  const group = SAME_VERB.find((verbs) => verbs.includes(verb));
  return group && rest.length ? `${group[0]} ${rest.join(' ')}` : null;
}

// Functions whose name is taken, or says the same as another, as { found, other, text }.
export function clashingFunctions(functions) {
  const named = new Map(), meant = new Map();
  const files = new Map([...byKey(functions.filter(isShared), ({ name }) => name)].map(([name, all]) => [name, new Set(all.map(({ file }) => file)).size]));
  return functions.filter(isShared).flatMap((found) => {
    const nameKey = `${found.language} ${found.name}`;
    const meaning = meaningOf(found.name) && `${found.language} ${meaningOf(found.name)}`;
    const twin = named.get(nameKey), alike = meant.get(meaning);
    if (!twin) named.set(nameKey, found);
    if (meaning && !alike) meant.set(meaning, found);
    const at = (other) => `${other.file}:${other.line}`;
    if (twin && twin.file !== found.file && files.get(found.name) < CONVENTION && bodyOf(twin) !== bodyOf(found)) {
      return [{ found, other: twin, text: `${at(found)}: "${found.name}" already names another function at ${at(twin)}; use that one, or name what differs` }];
    }
    if (!twin && alike && !uses(found, alike.name) && !uses(alike, found.name)) {
      return [{ found, other: alike, text: `${at(found)}: "${found.name}" reads like "${alike.name}" at ${at(alike)}; use that one, or name what differs` }];
    }
    return [];
  });
}

export function newUnusualNames(changes, files, isAnswered = () => false) {
  const fresh = newIn(changes);
  const changed = files.filter(({ file }) => changes.some((change) => change.file === file));
  const byAge = files.flatMap((file) => file.functions).sort((a, b) => fresh.hasFunction(a) - fresh.hasFunction(b));
  const older = files.map((file) => ({ ...file, tokens: file.tokens.filter(({ line }) => !fresh.hasLine(file.file, line)) }));
  const isExcusedAt = ({ file, line }) => isExcused(files.find((each) => each.file === file), line, 'name-ok');
  return [
    ...unusualNames(changed, older).filter(({ file, line }) => fresh.hasLine(file, line)).map(describeUnusual),
    ...clashingFunctions(byAge).filter(({ found }) => fresh.hasFunction(found) && !isExcusedAt(found))
      .filter(({ found, other }) => !isAnswered({ name: found.name, unlike: other.name })).map(({ text }) => text)];
}

export function everyUnusualName(files) {
  const isExcusedAt = ({ file, line }) => isExcused(files.find((each) => each.file === file), line, 'name-ok');
  return [...unusualNames(files).map(describeUnusual), ...mixedNames(files),
    ...clashingFunctions(files.flatMap((file) => file.functions)).filter(({ found }) => !isExcusedAt(found)).map(({ text }) => text)];
}
