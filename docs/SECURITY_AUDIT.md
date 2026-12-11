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
