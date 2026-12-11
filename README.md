# mettlegate

**Build gates for AI coding agents.** Every function is specified, tested and proven on real test output
before it can be committed, pushed or deployed.

> In development. This early release only reserves the name; the code is not published yet.
> Follow the repository for the first working version.

## What it will do

- Refuse app-code edits until there is an open task whose functions are specified, with Given/When/Then criteria.
- Move a function to "proven" only from real test output, never by hand.
- Gate `git commit`, `git push` and deploys on that proof, plus each stack's secret scan, dependency audit and static analysis.
- Log every one-off override, so repeated overrides show which gate or test needs fixing.
- Stay stack-neutral: stack knowledge lives in small packs (Node web and Frappe to start).

## License

MIT
