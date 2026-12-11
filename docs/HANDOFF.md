# mettlegate handoff

## 2026-12-11: gate now gates itself

mettlegate has its own `.claude/gate.json` (pack `node-test`), `docs/ACTORS.md` and `docs/gate/registry.json`: 16 functions mapped
to the real tests in `test/gate.test.mjs`, all proven by `gate prove --pack node-test --run`. Tests: 54 pass (`npm test`).

Added while doing it (tasks `junit` and `onboard`, summaries in `docs/gate/summaries/`):
- `packs/node-test`: a pack for projects that test with `node --test`, read through a new `junit-xml` parser.
- `gate guide`, shown after init and at session start in a repo not set up; `gate task` to add a task without editing JSON.
- A session notice in git repos that no pack detects.

Not committed yet. Not released (npm still 0.8.1 or 0.8.0; check `npm view mettlegate version`).

## Flaws found by running gate on its own repo

Fixed:
1. No pack for `node --test` projects, so gate could not prove itself or about 15 of the owner's repos.
2. `gate check` called two real tests "not written yet": a test name ending in `)` failed the word-edge match.
3. `prove --run` hid the test command's own error ("no test output") and never made the output folder.
4. A new pack in the repo is invisible to the global hooks until `gate install` is re-run; the refusal only said "copy packs/_template".
5. A new agent got one refusal at a time (init, plan, budget, start, study, summary) with no map of the steps.
6. Repos that no pack detects (about 18 of 34 under D:/Projects) were skipped in silence.
7. Tasks could only be created by hand-editing registry JSON.
8. This repo's `.gitignore` dropped `*.log`, so `docs/gate/reviews.log` and `excuses.log` were never committed.

Still open:
9. An edit made through a Bash or node script is not seen by the edit gate (only Edit/Write tools are).
10. Function fields (spec, perm, criteria) still have no command; they are edited in JSON, with the README as the reference.
11. Only three packs exist (frappe, node-web, node-test); Android/Kotlin, Python without Frappe, Go and static sites have none.
12. Once a node-test or node-web repo is detected, every code edit is refused until init, even a one-line fix.

## 2026-12-11: uninstall and reinstall test (task gaps3)
Removed .claude/gate.json, .claude/gate/, docs/gate/ and docs/ACTORS.md, then worked as a new agent. Backup merged back: 22 functions, all proven, gate check clean, 67 tests pass.
- Fixed: the detect cache held "no pack" for 24h, so the repo stayed ungated after node-test shipped. The cache now keys on the installed pack names.
- Fixed: `cd <repo> && git commit` from another folder skipped every gate, which is how agents usually run. pre-bash now follows a leading cd or git -C.
- Worked: auto-setup on session start, guide printed, Edit and `sed -i` on app code refused, commit refused without HANDOFF, `edge` rejected as a criterion kind, gate check flagged the stale installed copy.
- Open: a fresh registry has no budget history ("median unknown"), so the first budget is a guess. The ledger counts cached context at full price. The app's launch env sets CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000 over settings. There is no `gate uninstall`. A merged-back registry fails on actor names until the old ACTORS.md returns.
- 2026-12-11 second fresh install (fixed build): auto-setup on first session, 9 of 10 probes right. Open hole: a shell write to an absolute app-code path from another folder (sed -i D:/.../gate.mjs) passes, because the root comes from cwd, not the written file.
- Fixed (task abswrite): absolute-path shell writes from another folder now meet the owning repo's gates. Flaky: the v0.8.0 ledger-fold test failed once in a full run, then passed 3 of 3.
- 2026-12-11 third fresh install (abswrite build): auto-setup on first session; 11 of 11 probes right, including absolute-path writes from another folder and edits allowed once an adhoc task opens.
- Open nits from the 0.8.2 review: junit-xml does not decode hex entities (&#x27;); the deny-criterion hint says "someone without undefined" when perm is unset.
- 2026-12-11 ledgerfix: tokens are charged to the repo a session works in (the ledger was 0 for sessions started outside the repo); a push is refused while a task is open; the stop hook asks once to close a finished task. 73/73 tests, installed globally, not yet committed or released.
