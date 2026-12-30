// mettlegate test first: a test must be seen failing before its code counts as built, or it may prove nothing.
// Pure functions: gate.mjs reads the test results and the files, and decides whether a finding warns or refuses.

const STUB = 'not written yet'; // what the packs' case templates fail with, two lines below the test's name

export function isStub(source, name) {
  const lines = source.split(/\r?\n/);
  const endsAfterName = (rest) => rest !== undefined && !/^[\w ]/.test(rest); // "pays" is not "pays late"
  const at = lines.findIndex((line) => line.split(name).slice(1).some(endsAfterName));
  return at >= 0 && (lines[at + 2] || '').includes(STUB);
}

// tests: the function's criteria a pack can run, as { id, hash }. The hash changes with the criterion's text or test.
export function testFirstProblem(id, fn, tests) {
  if (fn.nofail || fn.status === 'shipped') return null;
  const unseen = tests.filter((test) => !(fn.failedFirst || []).includes(test.hash)).map((test) => test.id);
  if (!unseen.length) return null;
  return `${id}: never seen failing before the code: ${unseen.join(', ')}. Write the test, run it, gate prove, then write the code; `
    + `or say why it could not fail first: gate spec ${id} nofail="<why>"`;
}

const PRINTED_FAILURES = [/^(?:FAIL|ERROR): (\w+) \(([\w.]+)\)/gm, /^(?:FAILED|ERROR) (\S+?)\.py::(?:\S+::)?(\w+)/gm]; // unittest, pytest

// A runner can count a test as passed although it printed a failure, for example of one case inside it: the failure wins.
export function trustFailures(result, text) {
  const [byUnittest, byPytest] = PRINTED_FAILURES.map((form) => [...text.matchAll(form)]);
  const failures = [...byUnittest.map(([, name, place]) => ({ name, places: place.split('.') })),
    ...byPytest.map(([, path, name]) => ({ name, places: path.split('/') }))];
  const hasFailed = (test) => { const [file, name] = test.split('::'); return failures.some((each) => each.name === name && each.places.includes(file)); };
  const passed = result.passed || [];
  return { ...result, passed: passed.filter((test) => !hasFailed(test)), failed: [...(result.failed || []), ...passed.filter(hasFailed)] };
}
