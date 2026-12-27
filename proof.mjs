// mettlegate proof: what people use is proven on a screen, and a money figure is checked against a worked example.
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

// isScreenTest is null for a project without screens.
export function proofProblems(id, fn, isScreenTest) {
  if (fn.status === 'shipped') return [];
  return [['spec.screen', isScreenTest && screenProblem(id, fn, isScreenTest)], ['spec.expected', expectedProblem(id, fn)]];
}
