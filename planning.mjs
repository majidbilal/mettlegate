// mettlegate planning: a task is questioned before it is built, and small enough to finish in one go.
// Pure functions on a registry task: gate.mjs saves the registry and decides whether a finding warns or refuses.

export const FUNCTION_LIMIT = 3;
const MIN_REASON_LENGTH = 12;

const isOpen = (question) => !question.answer;
const describe = (question, index) => `${index + 1}. ${question.ask} (recommended: ${question.rec})`;

export const listQuestions = (task) =>
  (task.questions || []).map((question, index) => `${describe(question, index)}${isOpen(question) ? '' : `: ${question.answer}`}`);

// Each of the two below changes the task and returns null, or returns what is wrong and changes nothing.
export function addQuestion(task, { ask, rec, none }) {
  if (none !== undefined) {
    if (none.trim().length < MIN_REASON_LENGTH) return 'none= says why this task needs no questions, in a few words';
    task.noQuestions = none.trim();
    return null;
  }
  if (!ask?.trim() || !rec?.trim()) return 'a question needs ask="<the question>" and rec="<the answer you recommend>"';
  (task.questions ||= []).push({ ask: ask.trim(), rec: rec.trim() });
  return null;
}

export function answerQuestion(task, number, answer) {
  const question = (task.questions || [])[number - 1];
  if (!question) return `task ${task.id} has no question ${number}`;
  if (!answer.trim()) return 'give the answer, or yes for the recommended one';
  question.answer = answer.trim().toLowerCase() === 'yes' ? question.rec : answer.trim();
  return null;
}

function questionProblem(task) {
  const open = (task.questions || []).map(describe).filter((_, index) => isOpen(task.questions[index]));
  if (open.length) return `task ${task.id} has open questions; ask the owner, then gate answer ${task.id} <n> yes|"<answer>":\n  ${open.join('\n  ')}`;
  if (task.questions?.length || task.noQuestions) return null;
  return `task ${task.id} has no questions. Question the plan first: gate question ${task.id} ask="..." rec="...", or none="<why none>"`;
}

function sizeProblem(task) {
  const count = (task.functions || []).length;
  return count > FUNCTION_LIMIT ? `task ${task.id} has ${count} functions; split it into tasks of ${FUNCTION_LIMIT} or fewer` : null;
}

// Without criteria nobody has said when a function is right, so no test can be seen failing first.
function criteriaProblem(task, functions) {
  const bare = (task.functions || []).filter((id) => !functions[id]?.criteria?.length);
  if (!bare.length) return null;
  const commands = bare.map((id) => `gate criterion ${id}`).join(', ');
  return `${bare.join(', ')} ${bare.length > 1 ? 'have' : 'has'} no criteria: write what must be true before the code: ${commands}`;
}

export const startProblems = (task, functions = {}) =>
  [['start.questions', questionProblem(task)], ['start.size', sizeProblem(task)], ['start.criteria', criteriaProblem(task, functions)]];

export const STUDY_USAGE = 'gate study <task> files=<glob,glob> notes="<who calls it, what data it moves, what could break; 20+ chars>" '
  + 'reuse="<what it uses that already exists>"; add=<glob> widens it; gate study <task> alone shows it';
export const planUsage = (group) => `${group ? `unknown group ${group}\n` : ''}gate plan <group> budget=<tokens> model=<model> effort=<effort> tools=<a,b>`;

// The recorded study as it is read back: what may be edited, what depends on it and what it reuses.
export function describeStudy({ id, study }) {
  if (!study) return `${id} has no study yet: gate study ${id} files=<globs> notes="<callers, data, what could break>" reuse="<what it uses that exists>"`;
  return [`files: ${study.files.join(', ')}`, `notes: ${study.notes}`, ...(study.reuse ? [`reuse: ${study.reuse}`] : [])].join('\n');
}
