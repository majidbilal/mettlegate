# Security audit

## 2026-12-11: 0.0.1 (name reservation)

Shipped files, from `npm pack --dry-run`: `LICENSE`, `README.md`, `package.json`. No code, no `bin`, no install scripts and no dependencies.

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. No keys, tokens, env values or local paths in the three files. `.gitignore` keeps `docs/*.private.md`, `node_modules/` and `*.tgz` out of git. | package.json `files` limits the tarball to the three files |
| 2 Personal data flow | Pass. The package collects, logs and sends nothing. The author email is the same public one used on the owner's other npm packages. | package.json `author` |
| 3 Production | Not applicable: nothing runs. | |
| 4 Auth, payments, input | Not applicable: no code. | |
| 5 Attacker review | Pass. No install or postinstall scripts, nothing executes on install, and there are no dependencies to hijack. | package.json `scripts` holds only `test` |

The code release (fw core, packs, hooks) needs its own full audit before `files` is widened.

## 2026-12-12: 0.13.0 (the first code release audited; it covers 0.11.0 to 0.13.0, which were never on npm)
The audit ran on the 26 files `npm pack` lists from a clean export of tag v0.13.0.

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. The only key-shaped strings are the redaction patterns themselves. The package has no env values and no owner paths or email. `.gitignore` keeps out `*.private.md`, `node_modules/` and `*.tgz`. | gate.mjs:896, tokens.mjs:37 |
| 2 Personal data flow | Pass. Nothing is sent off the machine: there is no network code (no fetch, http or net calls). Output that is saved (gate squeeze copies, the runs log) is redacted first. The spend log keeps model, agent and token counts on disk; in team mode it also keeps the git user name, in the repo the team already shares. | tokens.mjs redact(); budgets.mjs spend rows |
| 3 Production | Pass. There are no install or postinstall scripts and no dependencies. Child processes have timeouts. | package.json scripts holds only test |
| 4 Auth, payments, input | Not applicable: no accounts, payments or server. Hook input is JSON from the local agent, read and never evaluated. There is no eval or new Function. | gate.mjs hook dispatch |
| 5 Attacker review | Pass with a note. `shell: true` runs only commands the repo owner configured: pack test commands, gate.json checks and routines. This is the same trust as `npm test` in a cloned repo, so do not run gate prove in a repo you don't trust. No input from a hook payload reaches a shell. The tokens rewrite wraps the agent's own command, which the agent was already going to run. | gate.mjs:774, 869, 1319, 1488, 1522, 1551, 1749; tokens.mjs:119 |

## 2026-12-14: 0.15.0 (covers 0.14.0 and 0.15.0; 0.14.0 was never on npm)
The audit ran on the 27 files `npm pack` lists from a clean export of tag v0.15.0, and on the code diff from v0.13.0.

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. The only key-shaped strings are the redaction patterns. No env values, keys or owner paths. The author name and email in package.json are the same public ones as on 0.13.0. | gate.mjs:907, tokens.mjs:37, package.json author |
| 2 Personal data flow | Pass. Still no network code. New local files only: `grants.json` (repo, rule, HEAD, time of an owner grant) and `hooked.json` (which agents have hooks), both under ~/.claude/gate. The excuse log marks who skipped a gate (agent or owner) in the repo's own docs/gate. | gate.mjs allow(), noteHooked() |
| 3 Production | Pass. No install or postinstall scripts, no dependencies; scripts holds only test. | package.json |
| 4 Auth, payments, input | Not applicable: no accounts, payments or server. No eval or new Function. `gate allow` needs an interactive terminal outside an agent and the typed rule id; it is a speed bump against agents, not an authentication. | gate.mjs allow() |
| 5 Attacker review | Pass with a note. No new `shell: true` since 0.13.0; the one new child process is `git merge-base` with fixed arguments. The self-guard and agent detection read hook input and env vars only; an agent that edits files outside its hooks (or a runtime that hides its env marker) can still get past them, so they raise the cost of tampering, not make it impossible. The 0.13.0 note on `shell: true` still holds. | gate.mjs selfGuard(), agentRuntime(), ledger merge-base |

## 2026-12-17: 0.18.1 (covers 0.18.0, never on npm)

Shipped files, from `npm pack --dry-run`: same list as 0.17.0 (gate.mjs, agents/budgets/lifecycle/tokens.mjs, bench, packs, schema, contrib, README, LICENSE). Code change since 0.17.0 (6c29de7): gate.mjs only: `gate finding` add/fix/move/drop, owner-approved `gate-ok:` lines (`gate allow lines`), readLines keeping a repeated line's last place, and line grants matching inside a pre-commit index snapshot. `assets/video/*` (spawns ffmpeg, a 127.0.0.1 render server) changed too but is not in `files`, so it does not ship.

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. No keys, tokens or env values added; diff scanned for key/token/secret/password literals: 0. | gate.mjs diff 6c29de7..HEAD |
| 2 Personal data flow | Pass. Findings and line grants stay on disk (`docs/fw/findings.jsonl` in the repo, `~/.claude/gate/approved-lines.json`); a grant holds repo path, file, a line hash and a time, no line content or user identity. Nothing is sent anywhere. | gate.mjs `allowLines`, `LINE_GRANTS` |
| 3 Production | Pass. No network calls, child processes or eval added to shipped code (scan: 0 in gate.mjs). Refusals print short text, no stack data. | gate.mjs |
| 4 Auth/input | Pass. `gate allow lines` and finding drop need the owner at a real terminal (`ownerAtTerminal`) and typed words (`approve N`, exact). A grant is keyed to the exact line text, so an edited line needs approval again. The snapshot match uses the real repo only when GIT_WORK_TREE is the folder being scanned and GIT_DIR is a `.git` folder, as git sets them in a hook. Finding text is stored as JSON, never evaluated. | gate.mjs `allowLines`, `grantRepo`, `lineKey` |
| 5 Attacker review | Pass with a known limit: an agent could hand-write approved-lines.json; it sits outside the repo at the same trust level as the installed gate. An agent setting GIT_DIR/GIT_WORK_TREE gains nothing: the key still needs the owner's grant for that exact repo, file and line. 245/245 tests pass, including test/readlines.test.mjs for both changes. | test/ |

Shipped code: commit f8b9e2f (gate.mjs as of 83721a4). Audit re-read against it before the npm release; nothing changed since the checks above.

## 2026-12-14: 0.17.0
The audit ran on the code diff from v0.16.0 (about 30 added lines in gate.mjs, no pack changes) and on the files `npm pack` lists.

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. No key-shaped strings, env values or owner paths added. package.json changes only the version. | gate.mjs, package.json |
| 2 Personal data flow | Pass. Still no network code. `gate drop` adds one line to the repo's own docs/gate/excuses.log. | gate.mjs dropTask() |
| 3 Production | Pass. No install or postinstall scripts, no dependencies; scripts holds only test. | package.json |
| 4 Auth, payments, input | Not applicable: no accounts, payments or server. No eval or new Function. New input checks only narrow what is accepted: code, design, test and study paths must resolve inside the repo (the same inRepo check proofs use). | gate.mjs outsideRepo(), checkFn() |
| 5 Attacker review | Pass. No new child processes or `shell: true`. `gate drop` deletes registry entries only for a task with nothing proven or shipped, refuses otherwise, and logs who dropped it, so it cannot erase proven work; an agent's drop shows in the hub's lifted-gates notice. | gate.mjs dropTask() |

## 2026-12-14: 0.16.0
The audit ran on the code diff from v0.15.0 (129 added lines in gate.mjs and the two node packs) and on the files `npm pack` lists.

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. No key-shaped strings, env values or owner paths added. package.json changes only the version. | gate.mjs, package.json |
| 2 Personal data flow | Pass. Still no network code. The excuse log gains `proofs=` (the checks an agent handed over) and `deploy-clear` lines, both in the repo's own docs/gate. A deploy mark keeps up to 4000 characters of the command, locally in the repo's gate state. | gate.mjs excuse(), deployClear() |
| 3 Production | Pass. No install or postinstall scripts, no dependencies; scripts holds only test. | package.json |
| 4 Auth, payments, input | Not applicable: no accounts, payments or server. No eval or new Function. Proof checks never run agent text: paths must resolve inside the repo, a git ref must match a plain ref pattern (no leading dash) and `git rev-parse --verify` before use, and git gets an argument array. | gate.mjs checkProof() |
| 5 Attacker review | Pass with notes. No new `shell: true`; the two new child processes are `git rev-parse` and `git diff --quiet` with fixed arguments. An `output` check proves the text appeared in a tool result of the session from a command that did not contain it; an agent that builds the text indirectly (a script that joins pieces) can still produce it, so it raises the cost of a made-up proof rather than making one impossible. `has`/`lacks` only answer yes or no, so they leak no file content. A pack's `unless` can skip its scanner, but packs already define the commands the gate runs, so it gives a pack author nothing new. | gate.mjs checkProof(), scan() |

## 2026-12-20: 0.18.2 (gate retro)

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. No keys, env values or owner paths added; package.json changes only the version. | gate.mjs, package.json |
| 2 Personal data flow | Pass. No network code; the command reads IMPROVEMENTS.md and writes one date to the registry. | gate.mjs case retro |
| 3 Production | Pass. No install scripts or dependencies added. | package.json |
| 4 Auth, payments, input | Not applicable: no accounts or payments. The feature id is regex-escaped before it is matched; no eval or child process. | gate.mjs case retro |
| 5 Attacker review | Pass. The flag needs the feature shipped and a dated 80+ character retro line, so it cannot be set to silence the stop hook with nothing written. | gate.mjs, test/gate.test.mjs |

## 2026-12-27: 0.19.0 (five working principles)

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. No keys, env values or owner paths added. Fixed: the staged secret scan skipped a commit whose git output passed 1 MB; it now reads up to 256 MB, proven by a test. | gate.mjs stagedSecrets, test/names.test.mjs |
| 2 Personal data flow | Pass. No network code. Questions, answers and design notes are written only to the project's own registry. | planning.mjs, closing.mjs |
| 3 Production | Pass. No install scripts or dependencies; five modules added to the package files. | package.json |
| 4 Auth, payments, input | Not applicable: no accounts or payments. Glossary words are compared as text, and git runs with fixed arguments and no shell. | names.mjs, gate.mjs gitOutput |
| 5 Attacker review | Pass with a note. The new rules are advice and warn by default, so they guard quality and not security; no existing rule was loosened. | gate.mjs PRINCIPLES |

## 2026-12-27: 0.19.0, last commit before the npm release (5f2d806)

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. Pattern search of every shipped file for tokens, private keys and owner paths: none. | package.json files list |
| 2 Personal data flow | Pass. The commit changes one condition; no data is read or sent. No network calls in the modules. | gate.mjs answerCommand |
| 3 Production | Pass. No install scripts or dependencies; shipped files match the commit. | package.json |
| 4 Auth, payments, input | Pass. An answer without a question number now shows the usage line and changes nothing. | gate.mjs answerCommand, test/planning.test.mjs |
| 5 Attacker review | Pass. The change only refuses more input. | gate.mjs answerCommand |

## 2026-12-27: 0.20.0 (tests seen failing before the code)

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. Pattern search of the change for tokens, private keys and owner paths: none. | gate.mjs, testfirst.mjs |
| 2 Personal data flow | Pass. No network code. Only criterion hashes are written, to the project's own registry. | gate.mjs recordFailedFirst |
| 3 Production | Pass. No install scripts or dependencies; one module added to the package files. | package.json |
| 4 Auth, payments, input | Not applicable: no accounts or payments. Test names are compared as text; no eval or child process added. | testfirst.mjs |
| 5 Attacker review | Pass with a note. The rule warns by default, and shows only that a test could fail before the function was marked built. No existing rule was loosened. | gate.mjs PRINCIPLES |

## 2026-12-27 0.20.0, outline fix (8c5d698)
Pass. Read the whole change: one text function in tokens.mjs and two tests. No secrets, network calls, eval, child processes or new dependencies; no rule loosened. Input is bounded: 8 MB and 200,000 lines; a worst case of two million short lines took about one second, under the 10 second hook limit.

## 2026-12-27 0.21.0, repeats, outages, way back and slow requests
Pass with a note. Read the whole change: outside.mjs and release.mjs (pure text functions), their wiring in gate.mjs, and 23 tests. No secrets, network calls, eval or new dependencies; no existing rule was loosened, and the six new rules warn by default. Note: gate rollback and gate speed run shell commands from the project's own settings file, the same trust as gate watch, with a 10 minute limit. gate never runs rollback.cmd itself. The last lines of their output are saved in the project's state file and docs/gate/watch.log, so those commands must not print secrets.

## 2026-12-27 0.21.0 committed (2c75692)
Pass. Same change as the entry above, checked file by file in the commit: 17 files, none with secrets or private project names.

## 2026-12-29 0.22.0, copies, names, unused code and cleaning an existing project
Pass. Read tidy.mjs and its wiring in gate.mjs, and checked extra.mjs, reuse.mjs, simple.mjs and usual.mjs for file writes, network calls, secrets, eval and new dependencies: none; they work on text only. Only gate tidy fix changes code, and only with write=yes, an open task, and every file passing the same edit check as an agent's edit; paths come from git's own file list. No existing rule was loosened; the new rules warn by default.

## 2026-12-29 0.22.0 release
Pass. The commit after the entry above changed docs/HANDOFF.md only; the code is the reviewed ef2b7cb. The package lists the gate modules, packs, schema, bench, contrib, README and licence; no secrets, no dependencies.

## 2026-12-30 0.23.0, every new name is checked before it is written
Pass. Read declared.mjs whole and its wiring in gate.mjs: it works on text only, with no network call, secret, eval or new dependency. The one new file it writes is docs/gate/names.json, from the words of gate name. Rules got tighter, not looser: commit.names now blocks and edit.names is new and blocks. A project without a git repository gets no commit check, because it can commit nothing; a repository git can't read is still refused. The four limits before an edit (budget, context, spend, own rules) moved into one helper in the same order.

## 2026-12-30 0.24.0, styles and short comments are checked
Pass. Read styles.mjs and comments.mjs whole and their wiring in gate.mjs: both work on text only, with no file access, network call, secret, eval or new dependency. The files they judge are read by gate.mjs, inside the project. Rules got tighter, not looser: edit.styles, commit.styles, edit.comments and commit.comments are new and block; the light profile warns. Tried with 189 malformed inputs of 60,000 characters: endless nesting used up the memory and an unclosed "#{" took 4 seconds. Both are bounded now, the first has a test, nothing throws and the slowest takes 1.0 second.

## 2026-12-30 0.24.0 release (921d7ee, carries 0.23.0 too)
Checked on the 43 files npm would pack (183.5 kB, shasum 8e6abadb6a1326200249ddf7dc46eae14b18df6e), all equal to the commit.

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. A scan for keys and tokens found only the two patterns that look for private keys. | gate.mjs 985, tokens.mjs 37 |
| 2 Personal data flow | Pass. No network call in any file; no private project, user or server name. The new modules only read text of the project they run in. | scan of all 43 files |
| 3 Production | Pass. No dependency and no install script; the only script is `test`. | package.json |
| 4 Auth, payments, input | Not applicable to sign-in and payments. Input: 189 malformed style and code texts, none throws, slowest 1.0 second. | styles.mjs, comments.mjs |
| 5 Attacker review | Pass. No eval. Git is called with a list of arguments, not through a shell, so a file name cannot run a command. Commands that do go through a shell come from the project's own settings, as in 0.22.0. | gate.mjs |

## 2026-12-30 0.25.0, a document must name everything
Pass. Read documented.mjs and scripts/facilities.mjs whole and their wiring in gate.mjs. documented.mjs works on text only. gate.mjs now runs one command per entry of the setting "documented" at a commit: it comes from the project's own .claude/gate.json, as the commands under "standards" and "hub" already do, so a project that is not trusted should not be committed to; it stops after 60 seconds, and nothing runs without the setting or with the rule off. The document's name goes to git as an argument, never through a shell. Names are escaped before they become a pattern. No network call, secret or new dependency. The rule only adds a refusal; none got looser.

## 2026-12-30 0.25.0 release (e4813ab)
Checked on the 44 files npm would pack (187.1 kB, shasum 4b2d3ca3a4c561f69ac28a0a76e958888650b65d), all equal to the commit.

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. A scan for keys and tokens found none. | scan of all 44 files |
| 2 Personal data flow | Pass. No network call in any file; no private project, user or server name. | scan of all 44 files |
| 3 Production | Pass. No dependency and no install script; the only script is `test`. Installed offline in an empty project, it runs and says 0.25.0; the new rule's 8 tests pass on the packed files. | package.json |
| 4 Auth, payments, input | Not applicable to sign-in and payments. Input: names are escaped before they become a pattern. | documented.mjs |
| 5 Attacker review | Pass. No eval. The new setting runs a command through a shell at a commit; it comes from the project's own settings, as "standards" and "hub" do, and stops after 60 seconds. | gate.mjs |

## 2026-12-30 0.26.0, reports that say what they know
Pass. Read leftover.mjs whole and the diff of gate.mjs, code.mjs, names.mjs, planning.mjs, testfirst.mjs and reuse.mjs. 1 Secrets: none. 2 Personal data: none is read or sent; no network call. 3 Production: no dependency and no install script added. 4 Input: the result line is parsed as JSON only, and a test it calls passed is turned to failed when the output around it says so, so a result is never made better than it was; names are compared as text. 5 Attacker review: no new command is run and no path outside the project is accepted (gate study add= goes through the same check as files=). Two checks were loosened for false alarms: fixed library names (a closed list of 17 plus the forms do_GET, visit_X and depart_X, Python only) and long lines in files whose first five lines say they are generated; a file marked that way still has its names, secrets and copies checked. The copy check now reads every shipped module and pack file, so an old or changed installed module is seen; packs added by the user are not judged. The proof rule was corrected too: results of one file no longer touch the proof of tests that file does not mention, and only while the code hash is the same, so changed code can never keep an old proof. Two were added: commit.study blocks, start.criteria warns.

## 2026-12-30 0.26.0 release check
Pass. The packed file (45 files, shasum a466d545) equals commit 2973e57 file by file. 1 Secrets: a scan for keys and tokens found none. 2 Personal data: no network call in any file, no private project, user or server name. 3 Production: no dependency, no install script; installed offline in an empty project it says 0.26.0. 4 Input: unchanged since the entry above. 5 Attacker review: no eval; the split of prove was read line by line and runs the same commands as before.

## 2026-12-31 0.26.1, a gate error refuses the call
Pass. Read the whole diff of gate.mjs since 2931f87. 1 Secrets: gitleaks found none. 2 Personal data: the session log is read on the machine only, in blocks; nothing new is stored or sent. 3 Production: no dependency and no install script added; the check for a published package is still to run on the packed file. 4 Input: call text that cannot be read is refused, not taken for an empty call; one log line past 64 MB is skipped, so memory stays bounded. 5 Attacker review: an error can no longer be used to get past a check. What stays open: a hook the agent stops for being too slow lets the call through, a hook called with no input at all counts as no call, and errors for the end of a turn are shown, not enforced.

## 2026-12-31 0.26.1 release check
Pass. The packed file (45 files, shasum 6ec038e7) equals commit 708de6b file by file. 1 Secrets: gitleaks found none. 2 Personal data: no network call in any file, no private project, user or server name. 3 Production: no dependency, no install script; installed offline in an empty project it says 0.26.1. 4 Input: in that install a call holding only null and a call that is cut off are both refused. 5 Attacker review: no eval; the diff since 0.26.0 was read whole in the entry above.

## 2027-01-02: 0.27.0 (folder/file gates, Ponytail, token-guard, mandatory Graphify, services parity, single-author, blocking test-first)

Audited new modules (`folders.mjs`, `docsec.mjs`, `ponytail.mjs`) and edits in `gate.mjs`, `tokens.mjs`, `lifecycle.mjs`, `package.json`, and `packs/*/pack.json`.

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. Zero secrets, tokens, or personal paths in shipped files. `syncServicesCatalog` reads only `docs/TOOLS_AND_SERVICES.md` (which lists env var names only, never values). | `package.json`, `lifecycle.mjs`, `tokens.mjs` |
| 2 Personal data flow | Pass. Zero network calls and zero dependencies. Per-session markers in `tmpdir()` store only hashed keys and timestamps/counts (`graphify`, `session-list`, `browser-count`). | `tokens.mjs` (`markerFile`), `docsec.mjs` |
| 3 Production | Pass. Zero runtime dependencies (`package.json` has no `dependencies`), no install/postinstall scripts, and all regex/file scans are bounded (`maxDepth` 4-5, character caps in `docsec.mjs`). | `folders.mjs`, `docsec.mjs`, `ponytail.mjs`, `package.json` |
| 4 Auth, payments, input | Pass. Hook payloads are parsed as JSON and never passed to `eval` or a shell. `folderProblem` filters invalid path/regex characters; `authorProblem` inspects commit text only. | `folders.mjs`, `lifecycle.mjs`, `ponytail.mjs` |
| 5 Attacker review | Pass. No new `shell: true` call sites added; `commit.author` blocks `Co-Authored-By:` spoofing; `edit.deps`/`commit.deps` blocks unapproved supply-chain additions; `test.first` blocks unproven builds. | `gate.mjs`, `ponytail.mjs`, `lifecycle.mjs` |

## 2027-01-02: 0.27.1 (config set type validation and load() packs guard)

Audited `configValueProblem()` and `Array.isArray(adapter.packs)` guard in `gate.mjs`.

| Check | Result | Where |
|---|---|---|
| 1 Secrets | Pass. No secrets or tokens added. | `gate.mjs` |
| 2 Personal data flow | Pass. No data collected or transmitted. | `gate.mjs` |
| 3 Production | Pass. Zero dependencies; rejects malformed config before writing to disk. | `gate.mjs` (`configValueProblem`) |
| 4 Auth, payments, input | Pass. Strict type validation for array/object config keys and installed pack names. | `gate.mjs` (`configValueProblem`, `load`) |
| 5 Attacker review | Pass. Prevents malformed shell-stripped strings from locking out gated repositories. | `gate.mjs` |
