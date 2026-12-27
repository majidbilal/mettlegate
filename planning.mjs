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

export const startProblems = (task) => [['start.questions', questionProblem(task)], ['start.size', sizeProblem(task)]];
