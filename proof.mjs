// mettlegate proof: what people use is proven on a screen, a money figure is checked against a worked example,
// and money sent twice moves once.
// Pure functions on a registry function: gate.mjs decides whether a finding warns or refuses.

export const SCREEN_TESTS = ['**/e2e/**', '**/journeys/**', '**/playwright/**', '**/androidTest/**', '**/*.e2e.*'];

const testFile = (criterion) => String(criterion.test || '').split('::')[0].replace(/^[^:]*:/, '');

function screenProblem(id, fn, isScreenTest) {
  if (fn.noscreen || (fn.criteria || []).some((criterion) => isScreenTest(testFile(criterion)))) return null;
  return `${id}: no criterion is proven on a screen. Add one a browser or device test proves, or say why not: gate spec ${id} noscreen="<why>"`;
}

function expectedProblem(id, fn) {
  if (!(fn.data || []).includes('money') || fn.expected) return null;
  return `${id}: name the worked example its expected figures come from, not the code: gate spec ${id} expected="<file or document>"`;
}

function repeatProblem(id, fn) {
  if (!(fn.data || []).includes('money') || fn.norepeat || (fn.criteria || []).some((criterion) => criterion.kind === 'repeat')) return null;
  return `${id}: show that the same request sent twice gives one result: add a kind=repeat criterion, or say why not: gate spec ${id} norepeat="<why>"`;
}

// isScreenTest is null for a project without screens.
export function proofProblems(id, fn, isScreenTest) {
  if (fn.status === 'shipped') return [];
  return [['spec.screen', isScreenTest && screenProblem(id, fn, isScreenTest)], ['spec.expected', expectedProblem(id, fn)], ['spec.repeat', repeatProblem(id, fn)]];
}
