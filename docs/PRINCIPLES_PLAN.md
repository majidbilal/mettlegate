# Plan: five principles as framework rules (2026-12-27)

Owner: the framework is fixed before the product, everything runs through the gate, tasks are done in this order.
Tasks, specs, criteria and status live in docs/gate/registry.json (feature `principles`); this page gives the why.

| # | Task | Rule | What it does |
|---|---|---|---|
| 1 | names | commit.names | New function and class names use the project's glossary words and are at least three letters |
| 2 | simple | commit.simple | New code does not copy a function that exists, and keeps lines to 160 characters |
| 3 | questions | start.questions, start.size | A task starts with its questions answered (or a reason there are none) and at most three functions |
| 4 | screens | spec.screen, spec.expected | A function people use has a screen test; a money test says where its expected figure comes from |
| 5 | close | close.design | Closing a task records what was made simpler, or why nothing needed it |
| 6 | release | | README, schema and version agree; trial on PlazaPilot; install; push. The owner publishes to npm |
| 7 | testfirst | test.first | A test is seen failing before its function is marked built (owner, 2026-12-27; ships as 0.20.0) |
| 8 | safe-calls | spec.repeat, spec.outage, commit.timeout | Money sent twice moves once; an outside service that never answers is tested and has a time limit (owner, 2026-12-27; ships as 0.21.0) |
| 9 | safe-release | deploy.rollback, deploy.checks, deploy.speed | A deploy has a way back that was tried, two production checks, and a limit on its slowest 5% (owner, 2026-12-27; ships as 0.21.0) |
| 10 | one-name | commit.names, commit.simple | One name for one thing, no renamed copies (owner, 2026-12-27; ships as 0.22.0) |
| 11 | lean-code | commit.simple, commit.extra | Needless complexity and code nothing uses are reported (ships as 0.22.0) |
| 12 | reuse-first | study.reuse | gate find shows what exists; a study says what it uses again (ships as 0.22.0) |
| 13 | tidy | | gate tidy finds, plans and fixes old code in a project that installs the gate late (ships as 0.22.0) |
| 14 | clear-names | edit.names, commit.names | Every new name says what it holds and names one thing; both rules block (owner, 2026-12-30; ships as 0.23.0) |
| 15 | clear-styles | edit.styles, commit.styles, edit.comments, commit.comments | Style names are clear, nothing is styled twice, and new code has a short comment; all four block (owner, 2026-12-30; ships as 0.24.0) |
| 16 | documented | commit.documented | A document names everything the project says it must; runs only where the setting is present, and then blocks (owner, 2026-12-30; ships as 0.25.0) |
| 17 | true-checks | commit.study, start.criteria | Reports say what they know: no alarm for names a library fixes or for generated files, failed told apart from not run, and code written by a script is held to the study (owner, 2026-12-30; ships as 0.26.0) |
| 18 | long-logs | none | A session log of any size can be read: every check that looks into it goes line by line (0.26.1) |
| 19 | hook-errors | none | An error inside gate refuses the call it could not check, and names the error (0.26.1) |

Held for every task
- Tests come first and fail first. A task is done only on `gate prove` output.
- Every rule warns by default, except the name, style, comment and document rules (owner, 2026-12-30). A project turns it to block after a real task raised no false alarm.
- Only new or changed code is checked. Work already shipped is left alone until someone changes it.
- Each rule's logic sits in its own small file, away from gate.mjs.
- Project words stay in the project's glossary, never in the framework.
