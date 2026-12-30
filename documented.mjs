// documented: a document names everything the project says it must (setting "documented", rule commit.documented)
export const DOCUMENTED_HELP = '"documented": [{ "doc": "README.md", "cmd": "a command that prints one name per line" }]';
const NAMES_SHOWN = 30;
const ERROR_LINES = 3;
const escaped = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A name counts only as a whole: "open.late" is not named by "reopen.late" or "open.later". Line breaks count as spaces.
export function namesLeftOut(text, names) {
  const flat = text.replace(/\s+/g, ' ');
  return names.filter((name) => !new RegExp(`(?<![\\w.-])${escaped(name)}(?![\\w-]|\\.\\w)`).test(flat));
}

// What is wrong with the setting itself, or null; a broken setting must not pass as a complete document.
export function settingProblem(entries) {
  if (!Array.isArray(entries)) return `documented: this setting is a list: ${DOCUMENTED_HELP}`;
  return entries.every((entry) => entry?.doc && entry?.cmd) ? null : `documented: each entry needs a doc and a cmd: ${DOCUMENTED_HELP}`;
}

// Judges one document from its text and the finished command; a command that failed or printed nothing proves nothing.
export function documentProblem({ doc, cmd }, text, run) {
  if (text === null) return `${doc} is not in this commit or the project`;
  if (run.status !== 0) {
    const said = `${run.stdout || ''}${run.stderr || ''}${run.error?.message || ''}`.trim().split('\n');
    const reason = said.find((line) => /error/i.test(line)) || said.slice(-ERROR_LINES).join(' ');
    return `${doc} was not checked: "${cmd}" stopped: ${reason.trim()}`;
  }
  const names = [...new Set(run.stdout.split('\n').map((line) => line.trim().replace(/\s+/g, ' ')).filter(Boolean))];
  if (!names.length) return `${doc} was not checked: "${cmd}" printed nothing`;
  const missing = namesLeftOut(text, names);
  if (!missing.length) return null;
  const more = missing.length > NAMES_SHOWN ? ` and ${missing.length - NAMES_SHOWN} more` : '';
  return `${doc} does not name ${missing.length} of ${names.length}: ${missing.slice(0, NAMES_SHOWN).join(', ')}${more}`;
}
