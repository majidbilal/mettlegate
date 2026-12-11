# mettlegate

<p align="center">
  <img src="assets/hero.svg" alt="A change moves through seven gates: plan, study, build, prove, review, ship and watch. It is refused at prove until real test output exists, then passes and ships." width="100%">
</p>

**Your AI coding agent says "done, all tests pass". mettlegate makes it prove it.**

mettlegate (command: `gate`) plugs into Claude Code as hooks. It sits between the agent and your repository, and it refuses
an edit, commit, push or deploy until the work behind it is real: planned, understood, tested on actual output, reviewed
and checked for security. No server, no account, no dependencies. One Node file.

## What it looks like

When the agent tries to push work it has not proven, the push simply does not happen:

<p align="center">
  <img src="assets/refusal.svg" alt="The agent runs git push. gate refuses: cart.total is built but not proven, and the commit has no recorded review." width="100%">
</p>

The agent reads the reason, does the missing step, and tries again. You do not have to watch it.

## How it works

Think of it as a line where robots do the work and you only check the receipts:

<p align="center">
  <img src="assets/line.svg" alt="A builder robot makes a change and says it is done. The prove gate stays shut until the robot runs the tests, and the real output becomes a receipt. A reviewer robot and a checker robot add a review receipt and a security receipt. At the end you check the three receipts and approve the change." width="100%">
</p>

Every gate wants evidence, not a claim. By the time a change reaches you, it carries its receipts: the real test
output, the review of the exact commit, and a current security audit. You check those instead of redoing the work.

## The seven gates

| # | Gate | What must be true | When it is checked |
|---|------|-------------------|--------------------|
| 1 | **Plan** | The task exists, with its functions written as *Given / When / Then* and a token budget | Before the first code edit |
| 2 | **Study** | The agent has written down what the change touches and what depends on it | Before the first code edit |
| 3 | **Build** | Edits stay inside the open task and the files it studied; screens wait for an approved design | On every edit |
| 4 | **Prove** | A function is "proven" only from real test output, never by hand | Before commit and push |
| 5 | **Review** | The exact commit being pushed has a recorded review, which answers the decay question: after months of use, what does this change pile up, let go stale, or let quietly become permanent? | Before push |
| 6 | **Ship** | A current security audit covers all five checks; no secrets or `.env` are staged | Before commit and deploy |
| 7 | **Watch** | Production is checked right after a deploy | After deploy |

Every function climbs one ladder, and each step needs evidence:

```
mapped  ->  specced  ->  designed  ->  built  ->  proven  ->  shipped
```

## Install

Requires [Claude Code](https://claude.com/claude-code) and Node.js 20.15 or newer.

```bash
npm install -g mettlegate
gate install
```

`install` copies gate to `~/.claude/gate` and adds its hooks to `~/.claude/settings.json` (the old file is kept as
`settings.json.bak-gate`). It also sets `CLAUDE_CODE_AUTO_COMPACT_WINDOW` there if you have not set it, so long
sessions compact earlier. From then on it runs in every Claude Code session, in every project that has been set up.

## Use it in a project

```bash
cd your-project
gate init                    # detects your stack, writes .claude/gate.json
```

Then the day-to-day loop is:

```bash
gate next                    # the most valuable open task, and what each function still needs
gate start <task>            # open it (needs a token plan: gate plan <group> budget=... model=... effort=... tools=...)
gate study <task> files="src/cart/**" notes="who calls it, what data it moves, what could break"
# ... the agent writes tests and code ...
gate prove --pack node-web --run       # run the tests; statuses move only on what they print
gate review tool=code-review findings=2 fixed=2 decay="nothing new is stored"
gate renew why="deny test still to write"   # a task open over 7 days, or idle 48 hours, must be renewed or closed
git push                     # allowed now
gate watch                   # after a deploy: run your production checks
```

The review's `decay` answer says what the change piles up, lets go stale, or lets quietly become permanent over months,
and who notices. If the change adds files, an answer starting with "nothing" must name the files it checked. The review
log also records the diff size.

You mostly do not type these yourself. The agent sees each refusal, and the refusal says which command comes next.

## See everything at once: `gate hub`

`gate hub` is one board for the project, built only from what gate already records. `gate hub --all` shows every
project gate has seen, and `--json` gives the same data to other tools. Example:

```
bookings  ~/code/bookings
  work: open t4; next t5 (Refunds); functions specced 3, built 2, proven 6, shipped 14
  tokens: t4 182000/300000, 410000 this week; excuses this week 1 (review 1)
  release: audit current; deploy 2026-12-10T16:02; production ok 2026-12-10T16:05; handoff 0d old
  needs action:
  - 2 commit(s) not reviewed
```

**Connectors** put your own alerts on the same board: crash reports, billing mail, support tickets. A connector is any
command that prints JSON, `[{"title": "...", "severity": "high", "url": "...", "project": "bookings"}]`. List connectors in
`.claude/gate.json` under `hub.connectors`, or in `~/.claude/gate/hub.json` for all projects:

```json
{ "hub": { "connectors": [ { "name": "crashes", "cmd": "node scripts/crash-feed.mjs" } ] } }
```

## When you really need to skip a gate

Sometimes a gate is wrong for the moment. You can skip it once, with a reason, and the reason is written to
`docs/excuses.log`:

| To skip | Put this in the command | Note |
|---------|------------------------|------|
| A build gate (plan, proof, review) | `GATE_OK="<reason>"` | Does not skip the security gate |
| The security gate | `SECURITY_OK="<reason>"` | For a deploy that ships no code |
| A task, for small one-off work | `gate start adhoc "<reason>"` | |

A skip covers that one command only; the next command meets the gate again.
Each logged skip names an owner: `GATE_OWNER="<name>"` in the command, otherwise your git `user.name`.

Each `GATE_OK` line also records which checks it overrode (`refused=review,proof`; `none` if the skip was not needed).

`gate hub` counts excuses per check, not across the repo. A check skipped 3 or more times in a week, or 4 or more times
in 30 days, is flagged by name: that check or its test needs fixing. A task that needed 3 or more skips is flagged too.

## What else the hub flags over time

- **A stale task.** A task open over 7 days, or idle over 48 hours, refuses edits until `gate renew why="..."` (logged)
  or `gate done`, so its budget and ledger do not quietly collect unrelated work.
- **A stale audit.** The audit goes stale when security-relevant files change after its last commit (lockfiles,
  manifests, `.env`, Dockerfiles, rules files, and paths with auth, session, token, payment and the like), or when its
  newest date is older than `maxDays`. Saving the audit file without changing it no longer renews it.
- **A stale handoff.** The handoff file older than 7 days (`handoffDays`).
- **Findings left too long.** Review findings kept with `left=` over 30 days ago. Fix them, or acknowledge them with
  `gate left ok why="..."` (logged).
- **A long ledger.** Past 2,000 lines, rows older than 30 days are folded into one total per task, and the raw rows move
  to `ledger.old.jsonl`. Totals stay the same. A torn line from a crash is skipped instead of breaking every hook.

## Settings

`gate init` writes `.claude/gate.json`. The parts you are most likely to change:

| Key | What it does | Default |
|-----|--------------|---------|
| `study` | Gate 2 on or off | `true` |
| `review` | Gate 5 on or off | `true` |
| `handoff` | A commit with app code must also update this file | `"docs/HANDOFF.md"` |
| `standards` | `[{ "doc": "docs/UI_STANDARDS.md", "cmd": "npm run a11y", "msg": "..." }]`: docs that must exist, commands run before push and deploy | `[]` |
| `screenCode` | Globs for screen code; a screen cannot be edited until its functions are marked designed | `[]` |
| `watch` | `[{ "cmd": "curl -fsS https://your.site/health", "msg": "site up" }]`: production checks for `gate watch` | `[]` |
| `audit` | Security audit file and age, e.g. `{ "doc": "docs/SECURITY_AUDIT.md", "maxDays": 30 }` | as shown |
| `staleTask` | When an open task needs renewing, e.g. `{ "openDays": 7, "idleHours": 48 }`; `openDays: 0` turns it off | as shown |
| `handoffDays` | Age at which the hub flags the handoff | `7` |
| `hub.connectors` | Commands that feed `gate hub` | `[]` |

## Stacks

All knowledge about a stack lives in a small **pack**: where its code and tests are, how to run them, how to read
their results, and which security scanners to run. Packs ship for **Node web apps** (Vue, React, Svelte, Next, Nuxt,
Angular) and **Frappe**. To add yours, copy `packs/_template/pack.json`.

## Status

Early. Its predecessor gates the author's own projects every day. 37 tests: `npm test`.

## License

MIT
