// mettlegate extra: code nothing uses, imports nothing uses, code left commented out, and stops left in for the debugger.
// Python and JavaScript only. A name found anywhere else, even in a settings file or a text, counts as used: when unsure, stay silent.
import { indentOf, isExcused, isField, newIn } from './code.mjs';

const EXCUSE = 'extra-ok';
const READ = ['python', 'javascript'];
const isMarkup = (file) => /\.(vue|svelte)$/i.test(file);
const stemOf = (path) => path.split(/[\\/]/).at(-1).replace(/\.\w+$/, '');
const kebab = (name) => name.replace(/([a-z\d])([A-Z])/g, '$1-$2').toLowerCase();
const mentions = (text, name) => new RegExp(`(?<!\\w)${name.replace(/\$/g, '\\$')}(?!\\w)`).test(text);

// ---------- imports ----------
const startsStatement = (tokens, i) => i === 0 || tokens[i - 1].line < tokens[i].line || tokens[i - 1].value === ';';

function endOfPythonStatement(tokens, start) {
  let at = start;
  while (at + 1 < tokens.length) {
    const [last, next] = [tokens[at], tokens[at + 1]];
    if (next.value === ';' || (next.line > last.line && next.depth <= tokens[start].depth && next.value !== ')' && last.value !== '\\')) break;
    at++;
  }
  return at;
}

function namesBetween(tokens, from, to, ends) {
  const names = [];
  for (let i = from; i <= to; i++) {
    if (tokens[i].kind !== 'name' || (i < to && !ends.includes(tokens[i + 1].value))) continue;
    const renamed = tokens[i - 1]?.value === 'as';
    names.push({ name: tokens[i].value, original: renamed ? tokens[i - 2].value : tokens[i].value, renamed, line: tokens[i].line });
  }
  return names;
}

function pythonImport(tokens, i) {
  const end = endOfPythonStatement(tokens, i);
  const own = tokens.slice(i, end + 1);
  if (own[0].value === 'from') {
    const at = own.findIndex(({ value }) => value === 'import');
    if (at < 0) return null;
    const module = own.slice(1, at).map(({ value }) => value).join('');
    const names = namesBetween(own, at + 1, own.length - 1, [',', ')', '\\']);
    return { module, names, everything: own.at(-1).value === '*', last: own.at(-1).line, end };
  }
  const names = [];
  let part = [];
  for (const token of [...own.slice(1), { value: ',' }]) {
    if (token.value !== ',') { part.push(token); continue; }
    const renamed = part.at(-2)?.value === 'as';
    const module = part.slice(0, renamed ? -2 : undefined).map(({ value }) => value).join('');
    const shown = renamed ? part.at(-1) : part[0];
    if (shown) names.push({ name: shown.value, original: module, renamed, line: shown.line, module });
    part = [];
  }
  return { module: names[0]?.module || '', names, whole: true, last: own.at(-1).line, end };
}

function javascriptImport(tokens, i) {
  if (tokens[i + 1]?.kind === 'text' || ['(', '.'].includes(tokens[i + 1]?.value)) return null;
  const end = tokens.findIndex((token, at) => at > i && token.kind === 'text');
  if (end < 0) return null;
  const names = namesBetween(tokens, i + 1, end - 2, [',', '}', 'from']);
  return { module: tokens[end].value.slice(1, -1), names, last: tokens[end].line, end };
}

// Every import statement in a file: { module, names: [{ name, original, renamed, line }], first, last }.
export function importsIn({ tokens, language }) {
  const starts = language === 'python' ? ['import', 'from'] : ['import'];
  const read = language === 'python' ? pythonImport : javascriptImport;
  return tokens.flatMap(({ value, line }, i) => {
    if (!starts.includes(value) || !startsStatement(tokens, i)) return [];
    const found = read(tokens, i);
    return found ? [{ ...found, first: line }] : [];
  });
}

const isTried = (lines, line) => {
  const indent = indentOf(lines[line - 1]);
  for (let at = line - 2; indent && at >= 0; at--) if (lines[at].trim() && indentOf(lines[at]) < indent) return /^\s*(try|except|finally|else)\b/.test(lines[at]);
  return false;
};

// "module.name" for everything a file takes from another one, so an import that is only passed on counts as used.
function passedOn(files, texts) {
  const taken = new Set(texts.flatMap(({ text }) => text.match(/\w+(?=\.(\w+))\.\w+/g) || []));
  for (const file of files.filter(({ language }) => language === 'python')) {
    for (const { module, names, everything, whole } of importsIn(file)) {
      const source = module.split('.').at(-1);
      if (everything) taken.add(`${source}.*`);
      for (const { name, original, renamed } of names) {
        if (!whole) taken.add(`${source}.${original}`);
        if (renamed) for (const [, used] of file.text.matchAll(new RegExp(`\\b${name}\\.(\\w+)`, 'g'))) taken.add(`${original.split('.').at(-1)}.${used}`);
      }
    }
  }
  return taken;
}

// Imports nothing in the file uses, each with its statement: { name, line, statement }.
export function unusedImports(file, taken) {
  const python = file.language === 'python';
  const stem = stemOf(file.file);
  if (python && (['__init__', 'conftest'].includes(stem) || taken.has(`${stem}.*`))) return [];
  const lines = file.text.split(/\r?\n/);
  const statements = importsIn(file);
  const inImport = new Set(statements.flatMap(({ first, last }) => Array.from({ length: last - first + 1 }, (_, i) => first + i)));
  const rest = lines.filter((_, i) => !inImport.has(i + 1)).join('\n');
  const isUsed = ({ name, original, renamed }) => name === 'React' || mentions(rest, name) || (renamed && name === original)
    || (isMarkup(file.file) && mentions(rest, kebab(name))) || (python && taken.has(`${stem}.${name}`));
  return statements
    .filter(({ module, first }) => module !== '__future__' && !/#\s*noqa/i.test(lines[first - 1]) && !(python && isTried(lines, first)))
    .flatMap((statement) => statement.names
      .filter((each) => !isUsed(each) && !/#\s*noqa/i.test(lines[each.line - 1]))
      .map(({ name, line }) => ({ name, line, statement })));
}

// ---------- functions ----------
// Names a framework or a test runner calls by itself.
const CALLED_BY_NAME = new RegExp(`^(${[
  '__\\w+__', 'test\\w*', 'pytest_\\w+', 'main', 'setUp\\w*', 'tearDown\\w*', 'setup\\w*', 'teardown\\w*', 'upgrade', 'downgrade', 'execute',
  'GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS', 'loader', 'action', 'load', 'middleware', 'register', 'handler', 'default',
  'generate(Metadata|StaticParams)', 'get(ServerSideProps|StaticProps|StaticPaths)', 'get_context'].join('|')})$`);

function isDecorated(lines, { line, indent }) {
  for (let at = line - 2; at >= 0 && lines[at].trim(); at--) {
    if (indentOf(lines[at]) > indent) continue;
    if (lines[at].trim().startsWith('@')) return true;
    if (!lines[at].trim().startsWith(')')) return false;
  }
  return false;
}
const isMethod = (lines, { line, indent }) => {
  for (let at = line - 2; indent && at >= 0; at--) if (lines[at].trim() && indentOf(lines[at]) < indent) return /^\s*class\b/.test(lines[at]);
  return false;
};

// Files a package offers to others: what they export is used by people the project can't see.
function offeredFiles(texts) {
  return new Set(texts.filter(({ file }) => /(^|\/)package\.json$/.test(file)).flatMap(({ file, text }) => {
    try {
      const { main, module, exports, bin } = JSON.parse(text);
      const paths = JSON.stringify([main, module, exports, bin]).match(/"[^"]+\.[cm]?[jt]sx?"/g) || [];
      return paths.map((path) => file.replace(/package\.json$/, '') + JSON.parse(path).replace(/^\.\//, ''));
    } catch { return []; }
  }));
}

function unusedFunctions(files, texts) {
  const seen = new Map();
  for (const { text } of texts) for (const word of text.match(/[\w$]+/g) || []) seen.set(word, (seen.get(word) || 0) + 1);
  const offered = offeredFiles(texts);
  return files.filter(({ file }) => !offered.has(file)).flatMap(({ text, functions, language }) => {
    const alone = functions.filter(({ name, head }) => seen.get(name) === 1 && !CALLED_BY_NAME.test(name)
      && (language === 'python' ? /^\s*(async\s+)?def\s/ : /^\s*(export\s+)?(async\s+)?(function|const|let|var)\b/).test(head));
    if (!alone.length) return [];
    const lines = text.split(/\r?\n/);
    return alone.filter((found) => !isDecorated(lines, found) && !(language === 'python' && isMethod(lines, found)));
  });
}

// ---------- commented-out code and debugger stops ----------
const LEAST_LINES = 3;
const KEYWORDS = new Set(('and as assert async await break case catch class const continue def del delete do elif else except export extends finally for from '
  + 'function global if import in instanceof is lambda let new nonlocal not of or pass raise return static switch throw try typeof var void while with yield').split(' '));
const EXAMPLE = /\b(examples?|usage|e\.g|i\.e|such as|like this|for instance)\b|:$/i;
const CODE_LINES = {
  python: [/^(if|for|while|with|elif|def|class|except)\b.*:$/, /^(else|try|finally|except):$/, /^(import \w|from \S+ import )/, /^(return|raise|yield|await|assert|del)\b/, /^[\w.]+\(.*[),([{]$/],
  javascript: [/^(\}\s*)?(if|for|while|switch|catch)\s*\(.*[{;)]$/, /^(\}\s*)?(else|try|finally)\b.*\{$/, /^(const|let|var)\s+[\w${[].*=/, /^(return|throw|await|import|export|break)\b.*;$/, /^(async\s+)?function\b.*\{$/, /^[\w$.?]+\(.*[;{]$/],
};
const PLAIN_LINES = { // code only when a surer line stands beside it
  python: [/^[\w.[\]'", ]+\s[-+*/|]?=\s\S/, /^[)\]}]+,?$/, /^(pass|break|continue)$/],
  javascript: [/^[\w$.[\]'"]+\s*[-+*/|&?]*=\s*[^=].*;$/, /^[)\]}]+[;,)]*$/],
};
// Two plain words side by side are a sentence, not code.
function readsAsProse(line) {
  const words = line.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
  return [...words.matchAll(/([A-Za-z]\w*)(?= +([A-Za-z]\w*))/g)].some(([, one, next]) => !KEYWORDS.has(one) && !KEYWORDS.has(next));
}

function commentedCode({ text, language, comments }) {
  const lines = text.split(/\r?\n/);
  const mark = language === 'python' ? /^#+\s?/ : /^\/\/+\s?/;
  const alone = comments.filter(({ value, line }) => mark.test(value) && lines[line - 1].trim() === value.trim());
  const blocks = [];
  let block = null, isExample = false, before = 0;
  for (const { value, line } of alone) {
    const code = value.trim().replace(mark, '').trim();
    if (line !== before + 1) { block = null; isExample = false; }
    before = line;
    const isSure = CODE_LINES[language].some((form) => form.test(code));
    const isCode = code && !readsAsProse(code) && (isSure || PLAIN_LINES[language].some((form) => form.test(code)));
    if (!isCode) { block = null; isExample ||= EXAMPLE.test(code); continue; }
    if (isExample) continue;
    if (!block) blocks.push(block = { line, count: 0, isSure: false });
    block.count++;
    block.isSure ||= isSure;
  }
  return blocks.filter(({ count, isSure }) => isSure && count >= LEAST_LINES);
}

function debuggerStops({ tokens, language }) {
  return tokens.filter((token, i) => {
    const next = tokens[i + 1];
    if (token.kind !== 'name') return false;
    if (language === 'javascript') return token.value === 'debugger' && startsStatement(tokens, i) && (!next || next.value === ';' || next.line > token.line);
    if (token.value === 'breakpoint') return !isField(tokens, i) && startsStatement(tokens, i) && next?.value === '(';
    return token.value === 'set_trace' && /^i?pdb$/.test(tokens[i - 2]?.value || '');
  });
}

// ---------- reports ----------
const ADVICE = {
  imports: ({ name }) => `"${name}" is imported and never used; remove it`,
  functions: ({ name }) => `nothing in the project uses "${name}"; remove it`,
  comments: ({ count }) => `${count} lines of commented-out code; remove them, git keeps the old version`,
  stops: () => 'a stop for the debugger was left in; remove it',
};

// Everything extra, by kind: { imports, functions, comments, stops }, each item with its file and line.
export function extraItems(files, texts, only = files) {
  const read = (list) => list.filter(({ language }) => READ.includes(language));
  const taken = passedOn(files, texts);
  const each = (find) => read(only).flatMap((file) => find(file).filter(({ line }) => !isExcused(file, line, EXCUSE)).map((found) => ({ ...found, file: file.file })));
  const unused = unusedFunctions(read(only), texts);
  return {
    imports: each((file) => unusedImports(file, taken)),
    functions: each((file) => unused.filter((found) => found.file === file.file)),
    comments: each(commentedCode),
    stops: each(debuggerStops),
  };
}

const inOrder = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line);
const say = (kind) => (item) => ({ ...item, text: `${item.file}:${item.line}: ${ADVICE[kind](item)}` });

export function newExtraCode(changes, files, texts) {
  const added = newIn(changes);
  const changed = new Set(changes.map(({ file }) => file));
  const items = extraItems(files, texts, files.filter(({ file }) => changed.has(file)));
  const isNew = {
    functions: (item) => added.hasFunction(item),
    comments: ({ file, line, count }) => Array.from({ length: count }, (_, i) => line + i).filter((at) => added.hasLine(file, at)).length >= LEAST_LINES,
  };
  return Object.entries(items)
    .flatMap(([kind, list]) => list.filter(isNew[kind] || ((item) => added.hasLine(item.file, item.line))).map(say(kind)))
    .sort(inOrder).map(({ text }) => text);
}

export function everyExtraCode(files, texts) {
  return Object.fromEntries(Object.entries(extraItems(files, texts)).map(([kind, list]) => [kind, list.map(say(kind)).sort(inOrder).map(({ text }) => text)]));
}
