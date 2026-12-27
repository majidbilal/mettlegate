# Finish 0.22.0: tidy code from day one and in existing projects

For whoever picks this up. Read this file first; it is complete on its own. Delete it when 0.22.0 is released.

**Goal (owner, 2026-12-27):** a project that has the gate from the start is kept tidy; a project that installs it late is
shown how to find and fix mixed names, duplicate names, extra code and needless complexity. Ideas come from ponytail (MIT,
credited in README) and tightdiff; neither is installed. Mettlegate's docs stay current.

## State
- Work in `D:/Projects/published/mettlegate`, branch main. The first part is committed locally, not pushed. `VERSION` is still 0.21.0,
  and the installed copy (`~/.claude/gate`) is the old 0.21.0, so `gate check` here reports that the two differ until step 6.
- Done and proven: `code.mjs` (reads code), `simple.mjs` (copies, repeated blocks, complexity, roundabout forms), `usual.mjs`
  (second names, clashing function names, mixed names), and their wiring in `gate.mjs`.
- Open gate task: `lean-code`. Its complexity half is done (3 of 3 tests pass) but not yet marked built.
- `test/lean.test.mjs` is written and untracked on purpose: it imports `extra.mjs`, which does not exist yet.
- Leave these alone, they are not part of this work: `.claude/`, `.gitignore`, `assets/*`, docs/FIX_PLAN.md, PLAN.md, TASKS.md, TOKEN_RULES.md.

## Steps, in order
Each task: tests first, `gate prove` with them failing, code, `gate set <fn> built code=<files>`, prove, summary, `gate done simpler=".."`.
Run `node gate.mjs study <task>` to see what a task may edit; widen it with `files=` and `notes=` if an edit is refused.

1. **`extra.mjs`** (task `lean-code`, function `extra.check`). Exports `newExtraCode(changes, files, texts)` returning messages, and
   `everyExtraCode(files, texts)` returning lists of messages by kind. `texts` is every tracked text file as `{file, text}`.
   The exact messages and silent cases are in `test/lean.test.mjs`.
   - Unused function: its name occurs once in all texts. Python and JavaScript only. Skip decorated functions, class methods,
     `export default`, dunder names, `test_*`, and exports of the files named in package.json main, exports or bin.
   - Unused import: strings, JSDoc and Vue templates (kebab-case too) count as use. Skip `__init__.py`, `# noqa`, `__future__`, `*`,
     imports inside try, React, and names another file imports from this one.
   - Commented-out code: three or more lines in a row that are strictly code. Never prose, dividers, JSDoc or "Example:" blocks.
   - A debugger stop left in. `extra-ok: <reason>` excuses a line. When unsure, stay silent.
   - Then wire it: `python .git/wire23.py`, once, with `extra.mjs` present. It adds rule `commit.extra` (warns), command
     `gate extra [--all]`, the help line and the schema entry. It exists on this computer only; without it, copy how `commit.simple` is wired.
2. **`reuse.mjs`** (task `reuse-first`). `gate find <words>` lists matching functions with place and parameters, across verb synonyms,
   plurals, camelCase and snake_case. `gate study .. reuse=".."` stores what was found. Rule `study.reuse` warns when it is
   missing; older studies stay valid. The session text gets one line about `gate find`.
3. **`tidy.mjs`** (task `tidy`), the path for existing projects.
   - `gate tidy`: counts per kind with places and how to fix, or "nothing to clean". `gate tidy <kind>`: one kind.
   - `gate tidy plan`: writes `TIDY.md` in the gate's docs folder, safest first (unused imports, unused code, copies, names, complex), and
     saves the counts so later reports show progress. `gate init` and the hub point an older project to it until a plan exists.
   - `gate tidy fix imports|names`: shows changes only; `write=yes` writes and needs an open task.
   - Import fix: remove a whole statement only if the module is standard library, `node:` or loaded by another project file.
   - Name fix: rename only inside one function and only when certain. Refuse and list it when the usual name is already in the function, or the
     variable is a parameter, assigned from different things, used in template text, an object key or shorthand, global/nonlocal,
     near locals()/eval/exec, or part of a nested function's signature. Keyword argument names stay (`f(bk=booking)`).
4. **Try it on a real project, read-only** (`D:/Projects/PlazaPilot`): `extra --all` and `tidy`. Sample the findings and tune out false alarms.
   Compare: names 131 findings in 3 s. Do not change that project's code; cleaning it needs the owner's go.
5. **Docs and version.** `VERSION` in gate.mjs and package.json to 0.22.0; add `extra.mjs`, `reuse.mjs`, `tidy.mjs` to package.json `files`; new rules in
   RULES, PRINCIPLES (warn) and the schema; README (the "One name, no copies" part, All commands, Status); PRINCIPLES_PLAN, IMPROVEMENTS, HANDOFF.
6. **Close.** Full proof twice (`node gate.mjs prove --pack node-test --run`; about 2.5 minutes each; after a partial `--from` feed the first
   run shows `media.claims` unproven), security audit entry, commit, `gate review`, push, `node gate.mjs install`, `gate check` in both projects.
   The owner releases to npm; offer it, do not do it unasked.

## Good to know
- Test names must match the criteria in `docs/gate/registry.json` (functions `reuse.first`, `tidy.report`, `tidy.fix`).
- Test Python cases as plain functions with `test/helpers/pieces.mjs`: the sample project in `project.mjs` does not load the Python pack.
- Summary lines: at most 7, each under 320 characters, every one `N. What: .. Why: .. Where: .. How: ..`.
- If a guard refuses something, change the approach. Never disguise a command or a name to get past it.
