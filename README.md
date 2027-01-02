# mettlegate

<p align="center">
  <img src="assets/hero.svg" alt="A change moves through seven gates: plan, study, build, prove, review, ship and watch. It is refused at prove until real test output exists, then passes and ships." width="100%">
</p>

**Your AI coding agent says "done, all tests pass". mettlegate makes it prove it.**

<p align="center">
  <a href="assets/video/mettlegate-how-it-works.mp4"><img src="assets/video/poster.png" alt="How it works, a 72-second narrated video: proof before done, no way around the gates, only you can skip one, token control, and shipping with a review and a security audit. Click to play." width="720"></a><br>
  <sub>How it works in 72 seconds, narrated, with captions. Every claim in it cites a proven function; <code>test/media.test.mjs</code> checks that.</sub>
</p>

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

Requires [Claude Code](https://claude.com/claude-code) and Node.js 20.15 or newer. The current version is 0.27.1 (`gate --version`); 0.27.1 validates `gate config set` array/object types (preventing PowerShell-stripped strings from corrupting `packs` and locking out a repo); 0.27.0 adds clean folder/file structure enforcement (`gate layout`, `gate folder approve`), Ponytail lazy-senior-dev discipline (`gate ponytail`, `gate dep approve`), full token-guard consolidation (`gate docsec`, binary/screenshot/browser-cap/session-reuse guards), mandatory Graphify resource search (`tokens.graphify`), services/handoff parity (`commit.services`, `stop.services`, `stop.handoff`), single-author commit enforcement (`commit.author`), and blocking failing-test-first (`test.first`); 0.26.0 makes its reports say exactly what they know (see [True reports](#true-reports-0260)); 0.25.0 refuses a commit
while a document leaves out something the project has (see [Complete documents](#complete-documents-0250)); 0.24.0 checks style code for unclear names and repeats and asks for one short comment on new code; 0.23.0 checks every new name as it is written and asks when one looks like a name that exists (see [Clear names](#clear-names-one-per-thing-0230)); 0.22.0 finds copies, mixed names and unused code, and cleans a project that had code before the gate; 0.21.0 adds four checks for repeated payments, silent outside services, a tried way back and slow requests, 0.20.0 checks that tests failed before the code was written, and 0.19.0 adds five working principles as rules that warn first (see [Five working principles](#five-working-principles-0190)); 0.18.0 tracks audit findings until proof closes them, and in owner mode a `gate-ok:` line marker counts only once you approved that line; 0.17.0 makes one gate serve one repo (paths outside it are refused) and adds `gate drop` for a task that never shipped; 0.16.0 makes every refusal name its rule and makes an agent hand over proof the gate checks before it may skip one; 0.15.0 decides who may skip a gate and on what evidence (see "Who may skip"); 0.14.0 added hooks for other coding agents
(see [Other agents](#other-agents-gemini-cli-codex-antigravity)).

```bash
npm install -g mettlegate
gate install
```

In a terminal, `install` first asks three short questions: your profile, whether the token rules should act now or only
watch, and a daily token budget. Answer them as flags to skip the questions, for example
`gate install --yes --profile team --tokens watch --budget day=3M`. `gate setup` asks them again later without touching
the hooks.

`install` copies gate to `~/.claude/gate` and adds its hooks to `~/.claude/settings.json` (the old file is kept as
`settings.json.bak-gate`). It also sets `CLAUDE_CODE_AUTO_COMPACT_WINDOW` there if you have not set it, so long
sessions compact earlier. From then on it runs in every Claude Code session, in every project that has been set up.

### Other agents: Gemini CLI, Codex, Antigravity

gate can hook other coding agents too, with the same gates and token rules:

```bash
gate install --agent=gemini,codex,antigravity   # or --agent=all: Claude Code plus each agent found
gate agents                                     # each agent, its hook file, and whether gate is in it
```

| Agent | Hook file |
| --- | --- |
| Claude Code | `~/.claude/settings.json` |
| Gemini CLI | `~/.gemini/settings.json` |
| Codex | `~/.codex/hooks.json` |
| Antigravity | `~/.gemini/config/hooks.json` |

Codex runs a hook only once you trust it: open `/hooks` in Codex and trust the mettlegate entries.

For an agent with no hooks at all, `gate githooks` adds git `pre-commit` and `pre-push` hooks to the project that run
gate's checks; `gate githooks --remove` takes them out again.

## Use it in a project

```bash
cd your-project
gate init                    # detects your stack, writes .claude/gate.json
```

Then the day-to-day loop is:

```bash
gate next                    # the most valuable open task, and what each function still needs
gate start <task>            # open it (needs a token plan: gate plan <group> budget=... model=... effort=... tools=...)
gate find cart total         # what the project already has for it
gate study <task> files="src/cart/**" notes="who calls it, what data it moves, what could break" reuse="cartTotal in src/cart.js"
# ... the agent writes tests and code ...
gate prove --pack node-web --run       # run the tests; statuses move only on what they print
gate review tool=code-review findings=2 fixed=2 decay="nothing new is stored"
gate renew why="deny test still to write"   # a task open over 7 days, or idle 48 hours, must be renewed or closed
git push                     # allowed now
gate watch                   # after a deploy: run your production checks
gate deploy clear            # a deploy mark that was only a mention: recheck it and clear it (logged)
```

The review's `decay` answer says what the change piles up, lets go stale, or lets quietly become permanent over months,
and who notices. If the change adds files, an answer starting with "nothing" must name the files it checked. The review
log also records the diff size.

You mostly do not type these yourself. The agent sees each refusal, and the refusal says which command comes next.

## Describe the work: actors and the registry

One gate serves one repo. Run it from the project it gates: a code, test or study path outside that repo is refused
(`Refused by rule one-repo`), and `gate check` lists any that an older registry still holds. Another project gets its
own gate (`gate init` there). A task opened by mistake that never shipped leaves with `gate drop <task> why="..."`.

Two files tell gate what the app is. Both are plain files in your repository, so the agent can write them and you can
review them like code.

**`docs/ACTORS.md`** lists who uses the app, as a table whose first column is `Actor`. Every function must name one of
these rows, so nothing gets built for a user nobody defined:

```markdown
| Actor | What they do |
|-------|--------------|
| Shopper | Buys from the store |
| Store admin | Runs the store |
```

**`docs/gate/registry.json`** holds the features, the tasks that build them, and every function with its acceptance
criteria. `gate init` writes it empty; `gate map` adds a function. A function ready to build looks like this:

```json
{
  "version": 1,
  "features": [
    { "id": "cart", "title": "Cart", "value": "high",
      "groups": [ { "id": "cart-1", "order": 1,
        "tasks": [ { "id": "t1", "title": "Cart total", "functions": ["cart.total"] } ] } ] }
  ],
  "functions": {
    "cart.total": {
      "feature": "cart", "title": "Show the cart total", "status": "specced",
      "actor": "Shopper", "workspace": "store",
      "perm": "signed-in shopper", "scope": "own cart",
      "spec": "Total = sum of line prices x quantity, less discounts",
      "data": ["money"], "packs": ["node-web"],
      "criteria": [
        { "id": "c1", "kind": "happy", "text": "Given a cart with 2 items When the shopper opens it Then the total is their sum",
          "test": "node-web:tests/cart.spec.ts::total sums lines" },
        { "id": "c2", "kind": "deny", "text": "Given a signed-out visitor When they ask for a cart total Then they are refused",
          "test": "node-web:tests/cart.spec.ts::signed out is refused" },
        { "id": "c3", "kind": "scope", "text": "Given two shoppers When one asks for the other's cart Then it is refused",
          "test": "node-web:tests/cart.spec.ts::other cart refused" },
        { "id": "c4", "kind": "audit", "text": "Given a discount is applied When the total changes Then the change is logged",
          "test": "node-web:tests/cart.spec.ts::discount logged" }
      ]
    }
  }
}
```

`gate check` enforces the security baseline before a function counts as `specced`:

- Every criterion is written as *Given ... When ... Then ...* and reserves a test as `<pack>:<test file>::<test name>`.
- Criterion kinds are `happy`, `deny`, `scope`, `audit`, `validation` and `state`.
- A function that is not `"perm": "public"` needs a `deny` criterion: someone without the permission is refused.
- A `scope` other than `none` needs a `scope` criterion.
- `data` lists what it touches (`none`, `money`, `personal`, `secret`); money, personal or secret data needs an `audit`
  criterion.
- A screen (a function with a `route`) lists its `states` and needs a `state` criterion, and a `design` file before
  it counts as `designed`.
- `built` needs `code`: the files that implement it.

`gate next` picks the next task by the feature's `value` (`high`, `medium`, `low`), then by order. `gate scaffold
cart.total` writes failing test stubs for the reserved tests.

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

## Spend fewer tokens

Seven `tokens.*` rules cut what the agent reads without lowering what it learns. Most of them **rewrite** the tool call
instead of refusing it, so the agent never has to retry:

| Rule | Default | What it does |
|------|---------|--------------|
| `tokens.shell.heavy` | rewrite | A test run, build or install is piped through `gate squeeze`: errors, head and tail are kept, the rest is saved |
| `tokens.read.size` | rewrite | A big log is read from its last 400 lines; a big code file is refused once with an outline of its symbols and line ranges |
| `tokens.image.size` | block | An image over 1600 px wide is refused; read a smaller copy |
| `tokens.browser.read` | rewrite | Browser page reads get `max_chars` 4000 |
| `tokens.browser.shot` | rewrite | Browser screenshots get scale 0.5 |
| `tokens.web` | off | WebFetch and WebSearch; on block it points to `curl -sL "<url>" \| gate squeeze` |
| `tokens.agents` | off | Subagents, which start with an empty context and reread everything |

Commands already cut by the agent (`| tail`, `--porcelain`, `--jq`, a redirect to a file) are left alone. Every rule
takes the usual actions, and `gate rule` sets its numbers too: `gate rule tokens.read.size rewrite fileTokensOver=30000`.

```bash
npm test 2>&1 | gate squeeze --label test   # or: gate run --label test -- npm test (keeps the exit code)
gate out <id> grep "Error"                  # look inside a saved run instead of running it again
gate out <id> slice 120:180
```

Saved output has secrets removed before it is written, and the oldest copies are pruned once the folder passes
`outMaxMB` (50 MB). Not sure yet? Install with `--tokens watch`: the rules only log what they would have saved. After
five sessions `gate learn` sums it up and prints the one command to turn them on, and `gate stats` shows the savings
per rule and any refusal the agent never got past. `node bench/run.mjs` replays fixed outputs through the rules
(92% fewer tokens on its synthetic cases, every error line kept).

## Budgets and governance

Set a budget in tokens or dollars for a day, a week, a session, a project, one model or one agent. Gate warns at each
mark once and, past the stop mark, refuses edits and writes until you close what is shipped or raise the budget.
Read-only commands and `gate` itself still run.

```bash
gate budget set day 3M warn=50,80 stop=150%    # tokens across every gated project today
gate budget set week $100                       # dollars, priced per model from the "prices" table
gate budget set agent:reviewer 500k             # one subagent type, on its own
gate budget set context 70%                     # past 70% of the window: write the handoff, start fresh
gate budget show                                # each budget with its spend, then today by agent and model
```

Every turn and every subagent adds a row to `~/.claude/gate/spend.jsonl` with its model, agent, tokens and dollars.
The prices are list prices per million tokens; put your own in a `prices` key in any layer. The rule is `spend`:
`light` only warns, `ci` turns it off, and `GATE_OK="spend: why"` lifts it for one call.

An organisation's managed layer is a floor. A repo or a user can make a rule stricter, pick a stricter profile or set a
lower budget, but never loosen one; `gate status` lists what the floor kept. Moving from Claude Guard? `gate import
guard` reads `.claude/guard.json` and the `CLAUDE_*_GUARD=off` switches, prints what maps to gate rules and what does
not, and `--write` adds the rules to `.claude/gate.json`.

## Lifecycle: handoff, builds, services, routines, approvals and goals

- **Handoff.** `gate done` adds one dated line to the handoff file (`docs/HANDOFF.md`, or the `handoff` setting) from
  the What parts of the task summary, once per task and day. The file merges line by line, so two clones never conflict.
- **Paid builds.** `eas build`, `gh workflow run`, `gh run rerun`, `gcloud builds submit`, `az pipelines run` and
  Codemagic's build API spend paid minutes. The `build.paid` rule refuses them until you name what you checked locally:
  `GATE_OK="build: tests pass and a local build works" eas build -p android`. Local builds and listings pass.
- **Services.** When `docs/SERVICES.md` (or `docs/TOOLS_AND_SERVICES.md`, or the `services` setting) exists, a command
  using a service CLI it does not name (vercel, firebase, supabase, stripe, aws, gcloud and others) gets a note to add a
  row. The rule is `docs.services` and only warns unless you make it block.
- **Routines.** Scheduled checks, with no daemon: gate writes the entries and your scheduler runs them.

```bash
gate routine add audit "gate check" every=day at=09:30
gate routine add deps "npm audit" every=week day=mon
gate routine export cron            # lines for crontab -e
gate routine export windows         # schtasks commands for Task Scheduler
gate routine export actions --write # .github/workflows/gate-routines.yml
```

- **Approvals.** A criterion can need a person instead of a test: `gate criterion <fn> kind=approve text="..."
  test=approve:owner::copy reads right`. After the function is built, the owner runs `gate approve <fn> by=<name>` at a
  terminal; the signature is a fact on that code, so a later change to the code needs a new approval. An agent's shell
  has no terminal, so it cannot approve.
- **Goals.** `gate goal <group> "ship the export before the audit"` prints the goal in `gate next` and `gate start`.

## When you really need to skip a gate

Sometimes a gate is wrong for the moment. You can skip it once, with a reason, and the reason is written to
`docs/gate/excuses.log`:

| To skip | Put this in the command | Note |
|---------|------------------------|------|
| One rule | `GATE_OK="<rule>: <reason>"` | Lifts that rule only; `gate rules` lists the names |
| A build gate (plan, proof, review), any rule | `GATE_OK="<reason>"` | Refused in the `strict` profile; never lifts secrets, audit or budget |
| The security gate | `SECURITY_OK="<reason>"` | For a deploy that ships no code |
| A task, for small one-off work | `gate start adhoc "<reason>"` | |

A skip covers that one command only; the next command meets the gate again.
Each logged skip names an owner: `GATE_OWNER="<name>"` in the command, otherwise your git `user.name`.

Each `GATE_OK` line also records which checks it overrode (`refused=review,proof`; `none` if the skip was not needed).

### Who may skip (0.15.0)

By default a coding agent may skip a gate, but only with evidence. Its `GATE_OK` has to name the rule, give a reason of
at least four words, and come after it read that rule (`gate rules <rule>`). Without these, the gate tells the agent what
is missing. Each skip by an agent is marked `by=agent` in the log. The next session start lists them, and so does the hub,
until you run `gate excuses --seen`.

Since 0.16.0, every refusal names its rule and how to lift it (`Refused by rule push.review: ...`). An agent may excuse only a
rule that refused it in this session, and must hand over proof that the gate checks itself:

```
GATE_OK="ship.scan: npm audit needs a lockfile and there are no dependencies proof: json package.json dependencies empty; missing package-lock.json"
```

The checks are `exists`, `missing`, `has`, `lacks`, `json`, `unchanged <ref> <paths>` and `output <text>`; `gate rules proof`
lists them. Proof is checked against the repo files, git and this session's real tool output. Nothing the agent writes is run.
Paths must stay inside the repo, and `output` text only counts if it came from a command that did not print it itself. A
false or missing check pushes the excuse back, naming each one. The checks that passed are kept in the log (`proofs=`).

If you want to approve every skip yourself, choose owner mode in `gate setup` (`excuses: owner`). Then an agent's
`GATE_OK` is refused, and the agent has to explain the block to you. You lift it in your own terminal:

```
gate allow push.review
```

You type the rule name to confirm. The skip then works once, for this repo and the current commit, within 30 minutes.
It does not work when run inside an agent or without a terminal. A repo's own config cannot switch owner mode off.

In owner mode a `gate-ok:` (or `fw-ok:`) marker on a source line lifts a scan rule only after you approved that exact
line (0.18.0). Run `gate allow lines` in your own terminal: it lists each marker line not yet approved and you type
`approve N`. A changed line needs approving again. Approvals live in `~/.claude/gate/approved-lines.json`.

An agent also cannot switch gate off. It may not write gate's state or the owner's grants, remove gate's hooks from an
agent's settings, or uninstall gate. A push is refused if an agent's hooks were removed since `gate install`.

`gate hub` counts excuses per check, not across the repo. A check skipped 3 or more times in a week, or 4 or more times
in 30 days, is flagged by name: that check or its test needs fixing. A task that needed 3 or more skips is flagged too.

## Audit findings (0.18.0)

An audit, a QA run or a review finds flaws. They are tracked by the gate, not in a loose notes file:

```
gate finding add j-save-bill sev=high src="write journeys 2026-12-10" text="Save on Add bill does nothing"
gate findings
gate finding fix j-save-bill proof='output "journey save-bill passed"'
```

A finding belongs to a task: the open one, or `task=<id>` for a planned one (`gate finding move` hands it on).
`gate done` is refused while the task has an open finding. A push is refused while any open finding has no open task to
fix it, and a deploy also while any `high` finding is open. A finding closes only on proof the gate checks (the same checks
as a skip). `gate finding reopen <id> why=...` opens it again. Calling a finding "not a flaw" is the owner's call: `gate
finding drop <id> why=...` works only in your own terminal, typing the id. The log is `<docs>/findings.jsonl`, append-only,
and an agent may not write it by hand.

## Five working principles (0.19.0)

Tests show that code works. They do not show that it was worth building, that people can reach it, or that the next
person can read it. Thirteen rules cover that. The two name rules (since 0.23.0) and the four for styles and comments (since
0.24.0) block; each of the others only warns until a project sets it to `block`. Only new and changed code is checked, so old code stays as it is until someone touches it.

| Principle | Rule | What it reports |
|---|---|---|
| Question the plan | `start.questions` | A task started with open questions, or with none asked and no reason given |
| Small steps | `start.size` | A task with more than three functions |
| Shared names (0.23.0) | `edit.names` | Before an edit is written: a new name that does not say what it holds, or one that looks like a name that exists |
| Shared names | `commit.names` | The same check on everything in the commit, so code written another way is covered too |
| Clear styles (0.24.0) | `edit.styles`, `commit.styles` | Style code with an unclear name, or that styles again what is styled already |
| Short comments (0.24.0) | `edit.comments`, `commit.comments` | A new file, type or longer function without one short comment that says what it does or why |
| Simple code | `commit.simple` | A new function that copies one the project already has, needless complexity, and new lines over 160 characters |
| Simple code (0.22.0) | `commit.extra` | New imports and functions nothing uses, code left in as comments, a debugger stop |
| Simple code (0.22.0) | `study.reuse` | A study that does not say what the task uses again |
| Proof where people work | `spec.screen` | A function in a project with screens that no browser or device test proves |
| Test first (0.20.0) | `test.first` | A function marked built, or a task closed, with a test that was never seen failing |
| Independent figures | `spec.expected` | A money function that does not name the worked example its expected figures come from |
| Design check at the end | `close.design` | A task closed without saying what was made simpler |

```bash
gate question pay-rent ask="Who can pay?" rec="Only the tenant"
gate answer pay-rent 1 yes                     # yes takes the recommended answer
gate spec rent.pay expected=docs/rent-example.md
gate prove --pack node-test --run               # before the code: records the tests that fail
gate spec rent.pay nofail="the code was here before the gate"
gate names && gate simple && gate extra        # check the change before you commit
gate done simpler="one helper replaces three copies"
gate rule start.questions block                # once the project is ready for it
```

`test.first` looks for a real failure. While a function is not built yet, `gate prove` notes each of its tests that ran
and failed. A skipped test, a missing test and a scaffold stub nobody filled in do not count, and a criterion that
changes has to fail again. This shows that the test could fail before the function was marked built; it cannot show the
minute each line was typed. The note needs a runner that reports failed tests by name.

**One name, no copies (0.22.0).** Before writing, `gate find send reminder` lists the functions the project already has for
that, by name, with other verbs and plurals counted, and `gate study ... reuse="..."` records what the task uses again.
While writing, `gate simple` also finds a copy whose variables were renamed, eight equal lines shared by two functions,
functions that are too long, too deep or have too many decisions, and roundabout forms with a shorter one. `gate names`
also reports a second name for something the project already names, and a function name that is taken or says the same as
another. `gate extra` reports imports and functions nothing uses, code left in as comments, and a debugger stop; when it is
not sure it says nothing, and `extra-ok: <reason>` keeps a line. Only new code is checked; `--all` lists old code too.
These checks read Python, JavaScript, TypeScript and Vue.

### True reports (0.26.0)

A check that raises false alarms, or stays quiet about a gap, stops being read. This version removes the ones found on a real project.

- `gate extra` and `gate tidy` also report a function defined twice in one file, where the second silently replaces the first, and a variable that is set and never read.
- `gate names` accepts the names a Python test or logging library fixes for you (`setUp`, `tearDown`, `maxDiff`). They cannot be renamed.
- `gate simple` skips long lines in a file whose first lines say it is generated.
- `gate find` reads what a function says about itself as well as its name, and shows that line.
- `gate prove` tells a test that failed in this run from one that did not run.
- `gate prove --from <file>` with the results of a few tests leaves the proof of the other tests alone while their code has not changed. A failed
  or skipped test, changed code, or a full run without the test still takes the proof away.
- A list of test results may arrive on a line that starts with `GATERESULT`, followed by JSON: `{"passed": [...], "failed": [...]}`, each entry
  written `file::test name`. A test the line calls passed counts as failed when unittest or pytest prints it as failed in the same output.
- `gate study <task>` shows what was studied. `gate study <task> add=<glob>` widens it and keeps the note.
- `commit.study` checks at the commit that every changed code file is one the task studied, so a file written by a script is covered too.
- `start.criteria` says when a task starts with a function that has no criteria.
- In this repo, `gate check` compares every module and pack file with the installed copy. A pack you added there for another stack is not a difference.
- The session log is read line by line (0.26.1), so a session of any length can be searched and counted. Before, a log past 512 MB stopped
  `gate finding fix` with an `output` proof, an excuse, and the token count. A single line over 64 MB is passed over.
- If gate itself fails while it checks an edit or a command (0.26.1), the call is refused and the error shown. Before, the call went through
  unchecked: with a task open and a log past 512 MB, that was every call. Reading commands, `gate done` and `gate budget` still work then.
  At the end of a turn the error is shown and the session goes on.

What it still does not see: code a script writes is checked at the commit, not while it is written; a name used in a Vue template and defined
nowhere is left to your linter; and a short name that was already in a function you change is listed only by `gate names --all`.

**A project that already has code.** `gate init` says so, and `gate hub` keeps saying it until there is a plan:

```bash
gate tidy                    # what there is to clean, counted by kind, with places
gate tidy copies             # every place of one kind: imports, unused, copies, names or complex
gate tidy plan               # writes TIDY.md, safest kind first, and remembers the counts, so the next run shows progress
gate tidy fix imports        # shows what it would change; write=yes changes it, and needs an open task
gate tidy fix names          # renames a variable inside one function, only where nothing else can notice
```

A fix that is not certain is left for a person, with the reason. Copies, long functions and unused functions are listed, never
changed for you. Run the tests after each step and commit it alone. The ideas of reusing before writing and keeping code
lean come from [ponytail](https://github.com/DietrichGebert/ponytail) (MIT).

The glossary is the project's own file, `docs/GLOSSARY.md`: a table with the columns `Word` and
`Instead of`, plus an optional `Allowed in` for phrases that keep the old word. gate brings no words of its own. A screen test is a test file in an `e2e`, `journeys`,
`playwright` or `androidTest` folder, or one named `*.e2e.*`; add your own folders with `screenTests`. A function that
has no screen says so with `gate spec <fn> noscreen="<why>"`. Projects that do not set `screenCode` are not asked. Ad
hoc tasks are not asked for questions.

## Clear names, one per thing (0.23.0)

Every name a change brings in is checked before the edit is written: functions, methods, classes and types, parameters,
variables, constants, fields, imported names and new files, in Python, JavaScript, TypeScript and Vue. An edit is refused when a
new name

- does not say what it holds: one or two letters, a code such as `t6`, a cut word such as `cur` or `btn`, or a word that
  fits anything, such as `data` or `tmp`;
- uses a word the glossary replaced;
- is not in the language's usual form (`snake_case` in Python, `camelCase` in JavaScript, `PascalCase` for types);
- names something the project already calls something else.

When a new name looks like one that exists, because the words are the same, in another order or under another verb, or because it is given the same value,
gate asks: use the one that exists, or say how the new one differs. The answer is kept in `docs/gate/names.json`, so
nobody is asked twice:

```bash
gate name openUnit unlike=getUnit why="opens the unit's page, reads nothing"
gate name                    # the answers so far
```

Names in old code are left alone until a line brings them in again; `gate names --all` lists them. Names from outside, such
as the keys taken out of an object, are not judged for form. `name-ok: <reason>` on a line keeps a name that a library asks
for. To go gently, set `"edit.names": "warn"` and `"commit.names": "warn"` under `rules`; the `light` profile does. The check
reads source text, not types: it finds names that look alike, not every pair that means the same.

## Styles and short comments (0.24.0)

**Styles.** CSS, SCSS and Less files and the style blocks of Vue, Svelte and HTML pages are checked before an edit is written
and again at the commit. The check covers classes, ids, custom properties and `$` or `@` variables, keyframes, mixins,
functions and placeholders. It refuses

- a new name that is a code (`t6`), too short (`ab`), cut (`card-hdr`) or not written in the usual form (`rent-card`, with
  `rent-card__title--open` allowed, and `rentCard` in a CSS module);
- the same selector styled in two places of one file, under the same conditions;
- a rule with three or more declarations that repeats all of another rule, in any file of the project.

It asks, as for other names, when a new name looks like one that exists or a new variable holds the same colour or long
value as another. `gate names --all` lists what older styles have. Files made by a build are skipped, and so are files
outside the folders the packs look after. An `.html` page is compared only with itself. `style-ok: <reason>` or
`name-ok: <reason>` on the line keeps one. The indented `.sass` form and classes that exist only in markup are not read.

**Comments.** A new code file or stylesheet of ten lines or more, a new type, and a new function with five lines or more in
its body need a comment: above it, on its first line, or as a docstring. It says what the code does or why, in one or two
lines; one that only repeats the name does not count, and more than four lines is too long. Short functions, tests and old
code are left alone; `gate comments --all` lists the old code without one. `comment-ok: <reason>` on the line keeps an
exception. The check sees that a comment is there and says something, not that it is true.

## Repeats, outages, a way back and slow requests (0.21.0)

Six more rules for the cases that go wrong in production. They also only warn until a project sets them to `block`.

| Case | Rule | What it reports |
|---|---|---|
| The same request arrives twice | `spec.repeat` | A money function with no `kind=repeat` criterion |
| An outside service never answers | `spec.outage` | A function that calls one with no `kind=outage` criterion |
| No time limit | `commit.timeout` | A new call to an outside service that could wait forever |
| A bad deploy | `deploy.rollback` | No way back to the last good version, or one not tried in the last 90 days |
| Nobody looks after a deploy | `deploy.checks` | Fewer than two `watch` checks: the health address and one key page |
| Some people wait | `deploy.speed` | Requests whose slowest 5% are over the limit, or not measured since the last deploy |

```bash
gate criterion rent.pay kind=repeat text="Given a payment, When it is sent twice, Then one entry exists" test=node-test:test/pay.test.mjs::twice
gate spec rent.pay norepeat="it only reads"    # or nooutage="...", outside="<service>" for a call gate cannot see
gate timeouts --all                            # every outside call with no time limit
gate rollback                                  # tries the way back on a test copy
gate speed                                     # times requests, judges the slowest 5%
```

```json
{
  "rollback": { "cmd": "sh scripts/rollback.sh", "test": "sh scripts/rollback.sh --on staging" },
  "speed": { "cmd": "node scripts/timings.mjs", "limitMs": 150 }
}
```

`speed.cmd` prints one `<request> <ms>` line per request, at least 20 for each. An average hides the slow ones, so gate
compares the time that 95 of 100 requests stay within. gate runs `rollback.test`; it never runs `rollback.cmd` itself.
The time limit check reads Python (`requests`, `urlopen`, `smtplib`) and JavaScript (`fetch`, `axios`, `http`, `https`).
It does not see a call made through a project's own helper, a limit given by position, or a JavaScript address held in a
variable. Excuse one call with `timeout-ok: <reason>` beside it.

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

## Working in a team

Solo is the default and needs nothing new. For a repo several people (or agents) share, run `gate team on` once and
commit `.claude/gate.json`; `gate status` shows the mode. Team mode adds:

- **Protected branches.** A push to the default branch (or the `protect` list) is refused; work on a branch and merge by
  pull request.
- **Claims.** `gate start` writes `docs/gate/claims/<task>`, naming who took it, and `gate done` removes it. Starting a
  task someone else claimed, on any branch, is refused unless you add `take=yes why="..."` (logged).
- **Shared spend.** `gate done` adds the task's tokens to `docs/gate/spend.jsonl`, so task and group budgets, `gate
  status` and `gate report` count what teammates spent.
- **Clean merges.** Evidence, spend, reviews and excuses are append-only lines that git's union driver merges (`gate
  init` writes `.gitattributes`). Ad hoc summaries are named `adhoc-<date>-<who>.md`. `gate compact` drops superseded
  proofs, on the default branch only.

**CI.** `gate ci` runs every pack's tests itself, ignores committed evidence, writes nothing and exits 1 when a built
function has a failing criterion (`--json` for machines). `gate init --ci` writes `.github/workflows/gate.yml`, pinned
to the installed version. The registry carries `schemaVersion`: an older gate refuses a newer registry instead of
misreading it, and a `minVersion` key makes older gates warn with the update command.

## Settings

`gate init` writes `.claude/gate.json`. The parts you are most likely to change:

| Key | What it does | Default |
|-----|--------------|---------|
| `study` | Gate 2 on or off | `true` |
| `review` | Gate 5 on or off | `true` |
| `handoff` | A commit with app code must also update this file | `"docs/HANDOFF.md"` |
| `standards` | `[{ "doc": "docs/UI_STANDARDS.md", "cmd": "npm run a11y", "msg": "..." }]`: docs that must exist, commands run before push and deploy | `[]` |
| `documented` | `[{ "doc": "README.md", "cmd": "node scripts/list.mjs" }]`: at a commit the document must name every line the command prints (see below) | `[]` |
| `designDoc` | Where the design system is, for a project with screens | `DESIGN.md`, also in `docs/` or `design/` |
| `screenCode` | Globs for screen code; a screen cannot be edited until its functions are marked designed | `[]` |
| `screenTests` | More globs for tests that use a screen, next to the built-in ones | `[]` |
| `glossary` | The project's agreed words | `"docs/GLOSSARY.md"` |
| `watch` | `[{ "cmd": "curl -fsS https://your.site/health", "msg": "site up" }]`: production checks for `gate watch` | `[]` |
| `rollback` | `{ "cmd": "...", "test": "..." }`: how to go back to the last good version, and how to try it for `gate rollback` | none |
| `speed` | `{ "cmd": "...", "limitMs": 150 }`: request timings and their limit for `gate speed` | none |
| `audit` | Security audit file and age, e.g. `{ "doc": "docs/SECURITY_AUDIT.md", "maxDays": 30 }` | as shown |
| `staleTask` | When an open task needs renewing, e.g. `{ "openDays": 7, "idleHours": 48 }`; `openDays: 0` turns it off | as shown |
| `handoffDays` | Age at which the hub flags the handoff | `7` |
| `layout` | Map of approved folders to their purpose, extending the stack pack blueprint | from stack packs |
| `author` | Required commit author name; commits with `Co-Authored-By:` or another author are refused | none |
| `ponytail` | Ponytail lazy-senior-dev mode: `"off"`, `"lite"`, `"full"` or `"ultra"` | `"full"` |
| `hub` | `{ "connectors": [...] }`: commands that feed `gate hub` | no connectors |
| `actors` | Where the actors table is, e.g. `{ "file": "docs/ACTORS.md" }`; add `workspaces` to check workspace names | as shown |
| `preflight` | `[{ "cmd": "...", "msg": "..." }]`: checks `gate preflight` runs before building | `[]` |
| `traps` | Known mistakes for this project, shown when a task opens | `[]` |
| `team` | Team mode (set by `gate team on`) | off |
| `protect` | Branches a push may not go to in team mode | the default branch |
| `defaultBranch` | The main branch, when git cannot tell | `origin/HEAD`, else `main` or `master` |
| `scanOnCommit` | Run the packs' security scanners at each commit; at a deploy they always run | `true` |
| `deployMatch` | A pattern for the project's own deploy command, next to the ones the gate knows | none |
| `packs` | The stack packs in use | found by `gate init` |
| `bases` | The folders each pack looks after, e.g. `{ "node-web": ["web"] }` | the project root |
| `override` | Changes to one pack: its `code`, `tests`, `ignore`, `results`, `rules` or `security` | `{}` |
| `budgets` | Spend limits, set with `gate budget set` (see "All commands") | none |
| `excuseMode` | Who may lift a gate: `"agent"` or `"owner"` | `"agent"` |
| `stack` | The stack named in `gate setup`; kept as a note, nothing reads it | none |
| `version` | The form of this settings file, written by `gate init` | `1` |
| `registry`, `evidence`, `excuses` | Where those files live | under `docs/gate/` |
| `profile` | Sets every rule's action at once (see below) | `"solo"` |
| `rules` | One rule's action, `"prefix.*"` or `"*"`, or a rule of your own | `{}` |
| `addons` | Add-ons turned on (see below) | `[]` |

`gate init` adds `"$schema"` to `gate.json`, so editors complete and check it as you type (`schema/gate.schema.json`).

### Complete documents (0.25.0)

`documented` keeps a document in step with the project. Give it a document and a command that prints one name per line, such
as every route, command or setting the code has. At each commit the gate runs the command and refuses, under the rule
`commit.documented`, while the text being committed leaves a name out:

```
[commit.documented] README.md does not name 2 of 130: gate tidy, `documented`
```

A name must stand on its own: `reopen.late` does not name `open.late`. A command that stops, prints nothing or takes over a
minute refuses the commit too, because an empty list would make every document look complete. The check sees that a name is
there, not that what is said about it is true. The command runs on the files as they are on disk, the document is read as it
is staged. This repo uses it on this README; its list is `scripts/facilities.mjs`.

### Layers

Settings come in five layers; a later one wins, and rules merge one by one: built-in defaults, organisation
(`managed`), your user file (`~/.claude/gate/config.json`), the repo (`.claude/gate.json`) and a local file that is not
committed (`.claude/gate.local.json`). `gate status` shows the profile and every rule that is not blocking, with the
layer that set it. Change settings with commands rather than by hand; each takes `--local` or `--user`, and unknown
names, actions and keys are refused with the valid list:

```
gate profile light
gate rule context block --local
gate config set handoffDays 3
```

### Rules and profiles

Every gate is a named rule with an action: `block`, `warn` (the agent gets a note and goes on), `observe` (logged
only) or `off`. A profile sets them all: `solo` (the default; each rule as listed below), `team`, `strict`, `light` (workflow
gates only warn; proof and secrets still block), `ci` and `observe`. A rule named in settings beats the profile.

A repo can add its own rules. A rule matches text only and never runs code; a broken one is reported by `gate check`
and never applied:

```json
"rules": {
  "repo.no-rm-rf": {
    "on": "Bash", "when": { "command": "rm\\s+-rf\\s+/" }, "action": "block",
    "message": "no rm -rf on absolute paths",
    "fixtures": { "block": ["rm -rf /tmp/x"], "pass": ["rm -rf build"] }
  }
}
```

`when` takes `command` (a pattern for shell commands), `path` and `pathNot` (patterns for edited files) and `exists`
(the rule applies only in repos that have this file). `gate rules test` runs every rule against its own `fixtures`.

### All rules

The 62 rules of the core and what each does by default (profile `solo`). `gate rules` prints the same list with
your project's own levels and where each one comes from.

| Rule | By default | What it asks |
|---|---|---|
| `budget` | blocks | edit, shell and tool calls stop at the task token budget (gate budget why= lifts it, GATE_OK does not) |
| `spend` | blocks | day, week, session, project, agent and model budgets warn at their marks and stop calls at the stop mark |
| `context` | warns | a long context is flagged once per 25k (warn by default) |
| `edit.task` | blocks | app code needs an open task |
| `edit.stale` | blocks | a task open 7 days or idle 48 hours is renewed or closed |
| `edit.spec` | blocks | the open task's functions are specced before code |
| `edit.study` | blocks | a task is studied before its first code edit |
| `study.reuse` | warns | a study says what the task reuses |
| `edit.design` | blocks | screens come after design |
| `commit.secrets` | blocks | no secrets in a commit (SECURITY_OK only) |
| `commit.handoff` | blocks | a commit updates the handoff file |
| `commit.services` | blocks | a commit changing manifests or service configs updates the services doc |
| `commit.author` | blocks | commits stay under the configured owner with no Co-Authored-By trailers |
| `stop.handoff` | blocks | ending a turn after code edits updates the handoff file |
| `stop.services` | blocks | ending a turn after manifest changes updates the services doc |
| `edit.names` | blocks | every new name says what it holds, and one like an existing name is questioned (gate name) |
| `commit.names` | blocks | the same check on every name a commit brings in, however it was written |
| `edit.folders` | blocks | every new folder is justified against existing folders or the stack layout (gate folder approve) |
| `commit.folders` | blocks | the same folder check on every new directory a commit brings in |
| `edit.files` | blocks | no second source file is created for a responsibility an existing file already handles |
| `commit.files` | blocks | the same duplicate-responsibility file check on every new file a commit brings in |
| `edit.deps` | blocks | a new dependency is justified against stdlib and existing code (gate dep approve) |
| `commit.deps` | blocks | the same dependency check on every new dependency a commit brings in |
| `edit.styles` | blocks | style code has clear names, and styles nothing that is styled already |
| `commit.styles` | blocks | the same check on every style a commit brings in |
| `edit.comments` | blocks | new files, types and longer functions carry one short comment |
| `commit.comments` | blocks | the same check on all code a commit brings in |
| `commit.simple` | warns | new code repeats no function that exists and keeps lines readable |
| `commit.extra` | warns | new code is used, and nothing is left commented out |
| `commit.timeout` | warns | a new call to an outside service sets a time limit |
| `commit.study` | blocks | the code a commit changes is what the open task studied |
| `commit.documented` | blocks | a document names everything the setting "documented" asks of it |
| `start.questions` | warns | a task starts with its questions answered |
| `start.criteria` | warns | every function of a task has criteria before the task starts |
| `start.size` | warns | a task has at most three functions |
| `spec.screen` | warns | what people use is proven on a screen |
| `spec.expected` | warns | a money figure is checked against a worked example |
| `spec.repeat` | warns | a money function sent twice gives one result |
| `spec.outage` | warns | an outside service that never answers is tested |
| `close.design` | warns | a task closes with its design check recorded |
| `test.first` | blocks | a test is seen failing before its code counts as built |
| `ship.registry` | blocks | the registry checks out |
| `ship.proof` | blocks | statuses are backed by proof |
| `push.review` | blocks | a push needs a review of HEAD |
| `push.findings` | blocks | every open finding has an open task to fix it |
| `ship.findings` | blocks | a deploy has no open high finding and none without a task |
| `push.hooks` | blocks | a push needs gate's hooks still in every agent it was installed for |
| `push.protect` | blocks | team mode: no push to a protected branch |
| `push.open-task` | blocks | a push closes the open task first |
| `ship.standards` | blocks | project standards pass before a push or deploy |
| `ship.scan` | blocks | the packs' security scanners pass |
| `deploy.uncommitted` | blocks | a deploy ships committed code only |
| `deploy.preflight` | blocks | the adapter's preflight checks pass before a deploy |
| `deploy.audit` | blocks | the five security checks are current before a deploy (SECURITY_OK only) |
| `deploy.rollback` | warns | a way back to the last good version was tried |
| `deploy.checks` | warns | production has a health check and one key page check |
| `deploy.speed` | warns | the slowest 5% of requests stay inside the limit |
| `stop.watch` | blocks | after a deploy, check production |
| `stop.budget80` | blocks | a task at 80% of its budget is told once |
| `stop.task-over` | blocks | a task over budget logs why |
| `build.paid` | blocks | a paid build (EAS, Actions, Cloud Build, Codemagic) names what was checked locally: GATE_OK="build: ..." |
| `docs.services` | warns | a command using an external service the services doc does not list gets a note |
| `stop.group-over` | blocks | a group over budget logs why |
| `stop.retro` | blocks | a shipped feature gets a retro |
| `stop.close` | blocks | a finished task is closed |
| `tokens.shell.heavy` | rewrites the call | test, build, install, git log/diff/show, logcat, gh api and curl output is squeezed (errors kept, full copy saved) |
| `tokens.read.size` | rewrites the call | a file read over 20k tokens gets an outline (code) or a slice (logs, data); cat of it becomes head or tail |
| `tokens.image.size` | blocks | an image over 1600 px wide is refused with its size |
| `tokens.browser.read` | rewrites the call | browser page text and page trees are capped at 4000 characters |
| `tokens.browser.shot` | rewrites the call | browser screenshots are taken at scale 0.5 or less |
| `tokens.browser.cap` | blocks | interactive browser calls are capped per session so multi-step flows are scripted |
| `tokens.doc.sections` | blocks | markdown docs over 120 lines are read by section (`gate docsec`) instead of whole |
| `tokens.binary.read` | blocks | binary documents and large HTML files are compressed or extracted instead of dumped raw |
| `tokens.phone.shot` | blocks | phone screenshots and screen recordings need `SCREENSHOT_OK` |
| `tokens.session.reuse` | blocks | check linked sessions (`list_sessions`) before starting a new session |
| `tokens.graphify` | blocks | when `graphify-out/graph.json` exists, query `graphify` before recursive grep or whole source reads |
| `tokens.web` | off | WebFetch and WebSearch point to curl \| gate squeeze (off by default) |
| `tokens.agents` | off | subagents are refused: do the work in this session (off by default) |

### Add-ons

Add-ons are ready-made rules for tools gate does not ship, off until you turn them on:

| Add-on | What it does | Needs |
|--------|--------------|-------|
| `gistline` | Warns when a test run, build, or long `git` or `gh` output is not piped or written to a file | `npm i -g gistline` |
| `graphify` | Warns on a recursive search in a repo that has a graphify knowledge graph | `pip install graphifyy` |

`gate addon` lists them; `gate addon on gistline` turns one on. Their rules sit under your own settings, so
`gate rule gistline.heavy off` still wins. `gate check` reports an add-on whose tool is not installed.

## Stacks

All knowledge about a stack lives in a small **pack**: where its code and tests are, how to run them, how to read
their results, and which security scanners to run. Packs ship for **Node web apps** (Vue, React, Svelte, Next, Nuxt,
Angular), **Node libraries** (`node --test`), **Python** (pytest), **Gradle** (Android, Kotlin, Java), **Go** and
**Frappe**. To add yours, copy `packs/_template/pack.json`.

On a detected stack you don't run `gate init` yourself: the first session, code edit or commit in that repo sets it up
(`.claude/gate.json`, the registry and a starter `docs/ACTORS.md`) and prints the steps. Writes to app code through the
shell (`sed -i`, `>`, `tee`, `cp`, one-line `node -e`/`python -c` scripts) meet the same gate as the Edit tool; a script
file that writes code is not seen.

## All commands

| Command | What it does |
|---------|--------------|
| `gate --version` | Print the installed version |
| `gate rules [test]` | List every rule with its action and the layer that set it / test repo rules against their fixtures |
| `gate rules <rule>` | One rule: what it checks, its action, and where gate.mjs applies it |
| `gate allow <rule>` | Owner only, in your own terminal: lift one rule once for this repo and commit (30 minutes) |
| `gate allow lines` | Owner only, in your own terminal: approve the `gate-ok:` marker lines (owner mode) |
| `gate finding add\|fix\|move\|reopen\|drop <id> ...` | Track an audit finding until proof closes it (drop: owner only) |
| `gate findings [--all]` | List open findings (or all) |
| `gate question <task> ask=".." rec=".."` | Add a question to settle before the task starts (`none="why"` when there are none) |
| `gate answer <task> <n> yes\|".."` | Record the owner's answer |
| `gate name <new> unlike=<old> why=".."` | Says how a new name differs from one it looks like; with no words, lists the answers |
| `gate folder [approve <path> purpose=".." unlike=".." why=".."]` | List the approved folder layout or record why a new folder is required |
| `gate layout [--init]` | Show the recommended folder layout for the detected stack (`--init` creates missing folders) |
| `gate ponytail [off\|lite\|full\|ultra]` | Show or set the Ponytail lazy-senior-dev ladder level |
| `gate dep [approve <pkg> why=".."]` | List approved dependencies or justify adding a new package |
| `gate docsec "<words>" [-f NAME] [--list]` | Search project markdown documentation by section within a token budget |
| `gate names [--all]` | Names to change in the current change (or everywhere) |
| `gate simple [--all]` | Copies, needless complexity and overlong lines in the current change (or everywhere) |
| `gate extra [--all]` | Code nothing uses, in the current change (or everywhere) |
| `gate find <words>` | Functions the project already has for something, by name and by what they say they do |
| `gate tidy [<kind>]` | What there is to clean in existing code; kinds: imports, unused, copies, names, complex |
| `gate tidy plan` | Write TIDY.md with the order to clean in, and remember the counts |
| `gate tidy fix imports\|names [write=yes]` | Show the certain fixes, or make them (needs an open task) |
| `gate timeouts [--all]` | Outside calls with no time limit in the current change (or everywhere) |
| `gate rollback` | Try the way back to the last good version |
| `gate speed` | Time requests and judge the slowest 5% |
| `gate excuses [--seen]` | Gates an agent skipped that you have not seen yet / mark them seen |
| `gate rule <id> block\|rewrite\|warn\|observe\|off [key=value]` | Set one rule's action, and its numbers |
| `gate setup [--yes] [--profile p] [--tokens on\|watch] [--budget day=3M]` | Ask the setup questions again (hooks untouched) |
| `<cmd> \| gate squeeze [--label l]` / `gate run [--label l] -- <cmd>` | Shorten long output and save the full copy |
| `gate out [<id> [grep <re>\|slice a:b] \| prune]` | List, search or prune saved output |
| `gate learn` / `gate stats` | What the token rules would save / did save |
| `gate profile <name>` | Pick a profile |
| `gate config set <key> <value>` | Set any other key (value is JSON or plain text) |
| `gate addon [on\|off <name>]` | List the add-ons, or turn one on or off |
| `gate schema` | Rewrite `schema/gate.schema.json` from the code |
| `gate init [--ci]` | Detect the stack, write `.claude/gate.json` and an empty registry (`--ci`: a GitHub workflow too) |
| `gate team on\|off` / `gate status` | Switch team mode / show mode, branch, open task, function counts, profile, token rules, budget and today's savings |
| `gate ci [--json]` | Run every pack's tests, ignore committed evidence, exit 1 on a gap |
| `gate compact` | Drop superseded proof facts (default branch only) |
| `gate guide` | Print every step from an empty repo to a finished task; shown after init and at session start in a repo not set up yet |
| `gate install` | Copy gate to `~/.claude/gate` and register its hooks |
| `gate agents` | Each coding agent, its hook file, and whether gate is in it |
| `gate next` | The most valuable open task, and what each of its functions still needs |
| `gate check [--ship\|--push]` | Registry is valid and every status is backed by what it needs; `--push` also refuses while `docs/gate/IMPROVEMENTS.md` has an entry still marked Open |
| `gate trace [fn]` | One function from criteria to tests, code and proof |
| `gate map <fn> feature=<f> title="..."` | Add a function at `mapped` |
| `gate spec <fn> actor=.. workspace=.. perm=.. scope=.. data=a,b packs=p spec="..."` | Fill a function's fields; unknown fields are refused, and it lists what is still missing |
| `gate criterion <fn> kind=<k> text="Given .. When .. Then .." test=<pack>:<file>::<name>` | Add an acceptance criterion with the test that proves it |
| `gate criterion <fn> <cN> [kind=] [text=] [test=] \| drop` | Change or remove one criterion (it must be proven again) |
| `gate task <task> group=<g> fn=<fn,fn> title="..."` | Add a task to a group (made if missing) without editing the registry by hand; refused if a function is in another open task |
| `gate set <fn> <status> [code=a,b]` | Move a function, and record the files that implement it; refused without the evidence |
| `gate plan <group> budget=... model=... effort=... tools=...` | The token plan a group needs before its first task opens |
| `gate budget set <scope> <amount>` / `gate budget show` | Spend budgets in tokens, dollars or context percent |
| `gate import guard [--write]` | Map a Claude Guard config to gate rules |
| `gate budget <task> <tokens>` | A budget for one task; the stop hook flags overruns |
| `gate start <task>` / `gate start adhoc "<reason>"` | Open a task (ad hoc work is logged) |
| `gate study <task> [files=<globs> notes="..." [reuse="..."] \| add=<globs>]` | Record what the task touches and what depends on it, widen it, or show it; prints the definition of each name the notes mention |
| `gate scaffold <fn>` | Write failing test stubs for its criteria |
| `gate tests <pack> [since=<rev>]` | The test files to run first |
| `gate prove --pack <p> [--run \| --from <file>]` | Record evidence from real test output |
| `gate review tool=... findings=N fixed=N decay="..."` | Record the review of HEAD; a push needs one |
| `gate renew why="..."` | Keep a stale task open (logged) |
| `gate retro <feature>` | Record a shipped feature's retro; needs its dated `Retro <feature>:` line in IMPROVEMENTS.md |
| `gate done [simpler=".."]` | Close the open task, noting what its design check made simpler; needs a short summary in `docs/gate/summaries/<task>.md` |
| `gate merge <keep> <drop>` | Join two tasks of a group that share code and tests |
| `gate drop <task> why="..."` | Retire a task with nothing proven or shipped, and its own functions (logged) |
| `gate scan [--stage commit\|ship]` | Run the packs' security scanners |
| `gate qa <suite> pilot\|full budget=N tool=a,b -- <cmd>` | A test-tool run; a full run is refused until a pilot passes |
| `gate preflight` / `gate traps` | Run the preflight checks / list known traps |
| `gate ship` | Mark every proven function whose evidence is current as `shipped`; refused while a flaw entry is open |
| `gate watch` | Run the production checks after a deploy |
| `gate deploy clear` | Show the recorded deploy, recheck it with the current rules, and clear it only if it was not a deploy (a cut or real one is refused); each clear is logged in excuses.log |
| `gate goal <group> "<text>"` | A goal for a group, shown in every brief of its tasks |
| `gate routine add\|rm\|export` | Scheduled checks written as cron, Task Scheduler or GitHub Actions entries |
| `gate approve <fn> [cN] by=<name>` | A person signs a function's approve criteria (needs a terminal) |
| `gate report` | Function counts by status and token spend per group |
| `gate hub [--all] [--json]` | What needs action, across one project or all |
| `gate left ok why="..."` | Acknowledge review findings left over 30 days (logged) |
| `gate hook <name>` | The Claude Code hooks; `install` wires these up |

## Where gate keeps things

| Path | What it holds | Commit it? |
|------|---------------|------------|
| `.claude/gate.json` | Project settings | Yes |
| `docs/ACTORS.md` | Who uses the app | Yes |
| `docs/gate/registry.json` | Features, tasks, functions, criteria | Yes |
| `docs/gate/evidence.jsonl` | Test results behind each `proven` status | Yes |
| `docs/gate/reviews.log`, `excuses.log`, `summaries/` | Reviews, skips and task summaries | Yes |
| `docs/gate/claims/`, `spend.jsonl` | Team mode: who holds which task, tokens each task cost | Yes |
| `.claude/gate/` | The open task and the token ledger (local state) | No (`gate init` adds it to `.gitignore`) |
| `~/.claude/gate/` | The installed copy and packs; `out/` saved output, `runs/` token rule logs per session | Not in a project |

## Uninstall

Remove the hook entries whose command contains `gate.mjs" hook` from `~/.claude/settings.json` (or put back
`settings.json.bak-gate`), then delete `~/.claude/gate` and run `npm uninstall -g mettlegate`. Project files stay; delete
`.claude/gate.json` to stop gating one project.

## Status

Version 0.27.1. Early. Its predecessor gates the author's own projects every day. Run its tests with `npm test`.

## Contributing

Contributions are welcome, small or large. A bug fix needs no permission: just send it. For a bigger change, open an
[issue](https://github.com/majidbilal/mettlegate/issues) first, so we can agree on the shape before you spend time on
it.

**Good places to start**

- **A pack for your stack** (Rails, .NET, PHP, Rust, anything): copy `packs/_template/pack.json`, fill in where the code
  and tests live and how to run them. See [Stacks](#stacks).
- **Hooks for another coding agent**: see [Other agents](#other-agents-gemini-cli-codex-antigravity).
- **A bug report**: what you ran, what you expected, what happened, and the output of `gate status`. Remove secrets and
  personal data first.
- **Docs**: anything in this README that confused you is worth fixing.

**How to send a change**

1. Fork the repo and clone your fork. You need Node 20.15 or newer. There is nothing to install: mettlegate has no
   dependencies.
2. Make a branch: `git checkout -b my-change`.
3. Make your change, and add a test for it in `test/`.
4. Run `npm test`. Every test must pass.
5. Open a pull request. Say what changed, why, and how you tested it.

**What gets a pull request merged**

- One change per pull request.
- All tests pass, and new behaviour has its own test.
- No new dependencies, unless there is truly no other way.
- Plain words in code comments, messages and docs.

By contributing, you agree that your work is released under the MIT license.

## License

MIT
