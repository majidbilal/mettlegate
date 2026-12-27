// Files given as text, for rules that are plain functions and need no project on disk.
import { readCode } from '../../code.mjs';

export const files = (texts) => Object.entries(texts).map(([file, text]) => readCode({ file, text }));

// A commit that adds whole new files: [the changed lines, the project after it].
export function adding(old, fresh) {
  const changes = Object.entries(fresh).flatMap(([file, text]) =>
    text.split('\n').map((line, i) => ({ file, line: i + 1, text: line, added: true })));
  return [changes, files({ ...old, ...fresh })];
}
