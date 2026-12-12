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
- Open from the 0.8.3 review: a turn that works in two repos charges all its tokens to the repo it touched last.
- 2026-12-12 adhoc: transcriptTokens reads from the last saved byte offset (tcache.json); 100 MB transcript 225 ms first read, 2 ms after. Not released yet (would be 0.8.4).
- 2026-12-12 teams plan: decisions final in PLAN-teams.md (gitignored draft), tested with two-clone sims + git layout test, reviewed with Gemini (2 rounds). Not built yet; would ship as 0.9.0. 0.8.4 (transcript tail read) still unreleased.
- 2026-12-12 teams build (via gate, feature teams, groups teams-files/teams-mode/teams-ci, 10 tasks): teamfacts DONE (merged teamevidence + critedit): evidence.jsonl facts, union .gitattributes, readLog/readFacts, gate compact (default branch only), gate criterion fn cN edit/drop; 80/80 tests. Decision 2 narrowed: excuses.log/reviews.log stay text (union merge), only evidence is jsonl. Known limit: same function moved to different statuses in two clones conflicts in registry.json. Next: teamadhoc, then teams-mode. Installed ~/.claude/gate copy is older until release (0.9.0, needs yes).

## 2026-12-12: teams support built (0.9.0, not committed, not released)

All 10 decisions in PLAN-teams.md built as gate tasks (teamfacts, teammode, teamadhoc, teamclaims, teamspend, teamci
with teamversion merged in, teame2e), each studied, scaffolded, proven by the full suite and closed with a summary in
`docs/gate/summaries/`. README has a "Working in a team" section. VERSION and package.json say 0.9.0. Tests: 97 pass.

Gate flaws found while building and fixed: a second adhoc on the same day reused the first one's summary (now
`adhoc-<day>-<who>[-N].md`, picked at start); "undefined" in two checkFn messages; `prove --run` inside a node test
run wrote no JUnit file (NODE_TEST_CONTEXT is now dropped); `gate ci` cut pack errors to one line.
Not fixed (known limit): a script file that writes app code bypasses the edit hook.

Next, all on the owner's yes: a review of the change and `gate review`, commit (sole author majidbilal), push, tag
v0.9.0, the npm release, then `gate install` so the older global copy matches. The transcriptTokens tail read meant
for 0.8.4 is in this tree and goes out with 0.9.0.

## 2026-12-12 P0 rules engine in progress (task rulecore open)
- Registered feature rules (8 functions, group rules-core, tasks rulecore and rulecustom). Fixed gate spec not adding a new feature (adhoc, tests 98/98).
- gate.mjs: rules block added after GATE/INIT consts (RULES, PROFILES, ruleAction, rule(), namedExcuse). NOT yet wired: preEdit edit (prepared, refused by context stop), preBash, stopHook, hook warn notes as additionalContext, config layers in load(), CLI. Tests for rules.* not written yet.
- Flaws to log: planned gate set/status/budget collide with existing commands (use gate config set, extend status); warn/observe had no channel; later checks depend on earlier ones; batch hint always fires in a one-file repo.
- rulecore CLOSED (4 functions proven, tests 104/104): rules + actions, 5 config layers, 6 profiles, named GATE_OK, context stop now warn by default. Not committed; not installed to ~/.claude/gate (still 0.9.0). Next: task rulecustom (repo rules, fixtures, gate rules/rule/profile/config, schema). Flaws logged in docs/gate/IMPROVEMENTS.md.
- rulecustom CLOSED (4 functions proven + build.prove.c4, tests 111/111): repo rules in gate.json, broken-rule reports, gate rules test, gate rule/profile/config, schema/gate.schema.json, prove names specced-but-passing functions. Not committed; installed copy is the rulecore build (rerun gate install for these commands). Flaws logged in docs/gate/IMPROVEMENTS.md.
- 2026-12-12 companions CLOSED: contrib gistline/graphify add-ons, gate addon, when.exists, check names missing tools, plan seeds one-task budget. 118 tests pass. Not installed to ~/.claude/gate; nothing committed.
- 2026-12-12 flaws3 CLOSED: all open flaws fixed and proven (openFlaws blocks check --push and ship; hard stop lets the task close; study shapes; batch hint; buildSchema + gate schema; gate task open-task refusal; help lists task/schema/addon). Claude Guard heredoc fix in claude-guard guard-kit/guard.mjs (not yet installed to Program Files; needs admin install.ps1). 124 tests pass, 0 open flaws. Not installed to ~/.claude/gate; nothing committed.
- 2026-12-12 INSTALLED to ~/.claude/gate (gate.mjs identical to the repo, contrib/ and schema/ copied, hooks registered). Re-proved after the help-line edit: check --push 0 problems, 53 functions. Still at VERSION 0.9.0 in code; 0.10.0 release and commit wait for the owner.
- 2026-12-12 RELEASED 0.10.0 on GitHub: commit 3f12f57 on main and annotated tag v0.10.0 pushed; installed copy is 0.10.0; 124 tests pass, check --push 0 problems, review recorded (the reviews.log line is committed with the next release, as after 0.9.0). On npm: the owner published it after the one-time password; latest = 0.10.0, 22 files (checked on the registry). Left out of the commit on purpose: assets/gates.svg, assets/make-gates.mjs, assets/video/ (P4 README animation).
- 2026-12-12 P1 tokens BUILT (0.11.0): tokens.mjs + 7 tokens.* rules (rewrite action, params), gate squeeze/run/out, runs log, gate learn/stats, gate setup + install flags, status lines, bench/run.mjs (92% on its replay). Tasks tokout, tokrules, toklearn, toksetup closed; 21 functions proven; 153 tests pass. Repo rules can't use rewrite. Next: P2 budgets (0.12.0).
- 2026-12-12 RELEASED 0.11.0 on GitHub: commit dad993a and review d04e047 on main, tag v0.11.0 pushed. The npm release waits for the owner's one-time password.
- 2026-12-12 0.12.0 (P2 budgets and governance): budgets.mjs adds the spend log (Stop and SubagentStop rows with model, agent, dollars), gate budget set/show, the spend rule, context percent, the managed floor in load(), gate import guard, and commandNot in repo rules. Tasks budcore and budgov; 166 tests pass. Next: P3 lifecycle (0.13.0).
- 2026-12-12 lifedocs: gate done drafts the handoff line; services doc rule; paid build guard
- 2026-12-12 lifegov: gate routine add, rm and export; gate approve for human criteria; group goals
- 2026-12-12 0.13.0 (P3 lifecycle): lifecycle.mjs adds the handoff line from gate done (union-merged), rules build.paid (block) and docs.services (warn), gate routine add/rm/export (cron, schtasks, Actions), gate approve with kind=approve criteria (terminal only, kept by ci), gate goal. package.json files now lists budgets.mjs and lifecycle.mjs (0.12.0 on npm would have failed to load). 178 tests. Next: P4 adapters (Gemini CLI, Codex, git-hook fallback) and the README animation, then Claude Guard thin managed config.
