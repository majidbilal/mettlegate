# mettlegate: tools and services (started 2026-12-13)

Every outside tool, service and account this project uses: what it's for, which account owns it, and where its key lives.
**Key values never go in this file or in git.** Only the location (an `.env` name, a `secrets/` file, a CI variable).
Add a row **before** adding a package, key, account, remote or service, and update this file in the same change set when you drop or rotate one.
New project? Check the machine catalog first (`%ProgramData%\ClaudeCode\catalog\SERVICES.md`) and reuse what another project already set up.

## Running the product
| Service | What it's for | Account / login | Keys and where they live | Used by |
|---|---|---|---|---|
| _(e.g. **Firebase** (project id))_ | _(sign-in, database)_ | _(which account)_ | _(`FIREBASE_*` in `.env`)_ | _(files or features)_ |

## Building and code
| Service | What it's for | Account / login | Keys and where they live | Used by |
|---|---|---|---|---|
| _(e.g. **GitHub** repo)_ | _(code backup, CI)_ | _(account)_ | _(credential manager)_ | _(remote `origin`)_ |

## Tools and packages that matter
<!-- Not every dependency: only the ones an agent must know about (SDKs, frameworks, CLIs, MCP servers, AI models). -->
| Tool | What it's for | Account / login | Keys and where they live | Used by |
|---|---|---|---|---|
| _(e.g. **Expo / EAS**)_ | _(builds)_ | _(account)_ | _(`EXPO_TOKEN`)_ | _(`eas.json`)_ |
| **three** (npm, dev only) | draws the how-it-works video scene | none | none | `assets/video/scene.js` (added 2026-12-14; `assets/video/package.json`, not shipped in the npm package) |
| **playwright** (npm, dev only) | captures the video frame by frame; uses the installed Chrome (`channel: 'chrome'`), no browser download | none | none | `assets/video/render3d.mjs` (added 2026-12-14) |
| **Fish Audio** (TTS, free model `s2.1-pro-free`) | voices the how-it-works video, one continuous take | the owner's Fish Audio account | `FISH_AUDIO_API_KEY` in the owner's local .env (never printed) | `assets/video/narration.py` (voice 802e3bc2… "Energetic Male") |
| **ffmpeg** | encodes the frames to MP4 | none | none; path `~/ffmpeg/ffmpeg.exe` or `FFMPEG` env | `assets/video/render3d.mjs`, `render.mjs` |
