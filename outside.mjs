// mettlegate outside: calls to an outside service set a time limit, and someone tested what happens when it never answers.
// Pure functions on text and a registry function: gate.mjs reads the files and decides whether a finding warns or refuses.
// Reads Python and JavaScript. A JavaScript address held in a variable is not seen, because it may be the project's own.

const CALLS = {
  python: { call: /(?<![\w.])(?:requests\.(?:get|post|put|patch|delete|head|options|request)|(?:urllib\.request\.)?urlopen|smtplib\.SMTP(?:_SSL)?)\s*\(/g,
    limit: /\btimeout\s*=/, comment: /^\s*#/ },
  javascript: { call: /(?<![\w.$])(?:(?:fetch|axios(?:\.\w+)?|https?\.(?:get|request))\s*\(\s*(?=['"`]https?:)|https\.(?:get|request)\s*\()/g,
    limit: /\b(?:timeout|signal)\b/, comment: /^\s*(?:\/\/|\*)/ },
};
const languageOf = (file) => (/\.py$/.test(file) ? CALLS.python : /\.(?:[cm]?[jt]sx?|vue|svelte)$/.test(file) ? CALLS.javascript : null);
const EXCUSE = /timeout-ok:\s*\S+/;
const QUOTED = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g;

// the same length and lines, with the inside of quotes blanked, so a bracket or a word in a text is not read as code
const withoutTexts = (text) => text.replace(QUOTED, (quoted) => quoted[0] + ' '.repeat(quoted.length - 2) + quoted[0]);

function endOfCall(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === '(') depth++;
    else if (code[i] === ')' && --depth === 0) return i + 1;
  }
  return code.length;
}

// every outside call in a file: the lines it covers and whether it has a time limit or a stated reason
export function outsideCalls(text, file) {
  const language = languageOf(file);
  if (!language) return [];
  const code = withoutTexts(text), lines = text.split('\n');
  const lineAt = (index) => text.slice(0, index).split('\n').length;
  return [...text.matchAll(language.call)].flatMap((match) => {
    if (code[match.index] !== text[match.index]) return [];
    const end = endOfCall(code, code.indexOf('(', match.index));
    const line = lineAt(match.index), last = lineAt(end - 1);
    if (language.comment.test(lines[line - 1])) return [];
    const excused = lines.slice(line - 1, last).some((covered) => EXCUSE.test(covered));
    const name = match[0].replace(/\s*\([\s\S]*$/, '');
    return [{ name, line, last, limited: excused || language.limit.test(code.slice(match.index, end)) }];
  });
}

const describe = (file, call) => `${file}:${call.line}: ${call.name} calls an outside service with no time limit; set one, or say why not beside it: timeout-ok: <reason>`;
const unlimitedCalls = ({ file, text }) => outsideCalls(text, file).filter((call) => !call.limited);

export const everyUnlimitedCall = (files) => files.flatMap((source) => unlimitedCalls(source).map((call) => describe(source.file, call)));

// only calls with a line the change added
export function newUnlimitedCalls(changes, files) {
  const added = new Set(changes.filter((change) => change.added).map(({ file, line }) => `${file}:${line}`));
  const touched = (file) => ({ line, last }) => Array.from({ length: last - line + 1 }, (_, i) => `${file}:${line + i}`).some((at) => added.has(at));
  return files.flatMap((source) => unlimitedCalls(source).filter(touched(source.file)).map((call) => describe(source.file, call)));
}

// files are the function's own code files
export function outageProblem(id, fn, files) {
  if (fn.status === 'shipped' || fn.nooutage || (fn.criteria || []).some((criterion) => criterion.kind === 'outage')) return null;
  if (!fn.outside && !files.some(({ file, text }) => outsideCalls(text, file).length)) return null;
  return `${id}: it uses an outside service${fn.outside ? ` (${fn.outside})` : ''}. Add a kind=outage criterion where that service never answers, `
    + `or say why not: gate spec ${id} nooutage="<why>"`;
}
