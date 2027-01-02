# Tools, Applications & Services

List every external service, cloud account, SDK, and tool used by this project (key names only, never values).

| Service / App | Purpose | Account / Owner | Key Env Vars (names only) | Used By |
|---|---|---|---|---|
| GitHub | Source repository, issues, and releases | majidbilal | none (local git auth) | `git`, `gh` |
| npm | Package registry for publishing `mettlegate` (`v0.27.0`) | majidbilal | `NPM_TOKEN` (CI / local npm login) | `npm publish` |
| Node.js (>=20.15) | Runtime and built-in `node:test` runner (zero runtime dependencies) | local | none | `gate.mjs`, `npm test` |
| Graphify | Knowledge graph for cheap codebase and resource search | local | none | `tokens.graphify` |
