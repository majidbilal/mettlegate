// mettlegate closing: before a task closes, its code is read once more for what can be made simpler.
// Pure functions: gate.mjs keeps the note with the task and decides whether a missing one warns or refuses.

const MIN_NOTE_LENGTH = 12;

export function designNoteProblem(note = '') {
  if (note.trim().length >= MIN_NOTE_LENGTH) return null;
  return 'read the task\'s code once more for copies, unclear names and parts nobody needs, then close with '
    + 'gate done simpler="<what you made simpler, or why nothing needed it>"';
}
