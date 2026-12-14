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
