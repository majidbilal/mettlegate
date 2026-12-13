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
