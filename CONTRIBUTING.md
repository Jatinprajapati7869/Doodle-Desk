# Contributing to Doodle Desk

Thanks for showing up. Doodle Desk is a Windows port and 50-skill fork of [Chop](https://github.com/ReedG20/chop). You do **not** need to sign a CLA here — by opening a PR you license the change under [AGPL-3.0](LICENSE), same as the rest of the repo.

- **Windows port, skills, Director, docs, CI:** open the issue or PR on [Jatinprajapati7869/Doodle-Desk](https://github.com/Jatinprajapati7869/Doodle-Desk).
- **macOS Chop itself:** consider sending that to [ReedG20/chop](https://github.com/ReedG20/chop) (they have their own CLA).

Please read the [code of conduct](CODE_OF_CONDUCT.md). Security problems go [privately](SECURITY.md).

## Before you start

- Small fix: open a PR against `main`.
- Larger feature, new skill, or new dependency: [open an issue](https://github.com/Jatinprajapati7869/Doodle-Desk/issues/new/choose) first so we can agree on the approach.
- One focused change per PR. Leave drive-by refactors out.

## Local setup (Windows, macOS, Linux)

Needs **Node.js 22.19+** and **Bun 1.4.4**.

```sh
git clone https://github.com/Jatinprajapati7869/Doodle-Desk.git
cd Doodle-Desk
bun install --frozen-lockfile
```

Line endings are LF in git (see `.gitattributes`). On Windows, leave `core.autocrlf` alone if you can, or set it to `input`. Don't commit CRLF in source files.

### Run the app

```sh
bun run dev
```

Restart Electron after you change `main.cjs`, preload, or other main-process files.

Windows portable package (Windows x64 only):

```powershell
bun run package:win
```

macOS package from source: `bun run package:mac`.

### Checks to run before you push

```sh
bun run lint
bun run typecheck
bun run test:unit
bun run build
```

CI runs those on every push and pull request to `main` (job name **`ci`**).

`bun run test:unit` needs `ffmpeg` and `ffprobe` on `PATH`. On Windows the packaged FFmpeg under `apps/desktop/node_modules/@cherrystudio/ffmpeg-win32-x64` is used automatically. On macOS/Linux, install FFmpeg yourself.

Desktop / Electron tests (optional locally, not in the default `ci` job):

```sh
bun run test:desktop
```

That suite wants a display-less Electron run. Set `CHOP_APP` to a packaged `Doodle Desk.exe` (or the macOS binary) if you are testing a build instead of `dev`. Set `CHOP_RENDER_TEST=1` for MP4 export checks.

Format (optional): `bun run format` rewrites `*.ts` / `*.tsx`. CI does not require a format pass yet.

Project conventions live in [AGENTS.md](AGENTS.md). AI-written code is fine if you have read it, run it, and can explain it.

## Adding or improving a skill

The catalog is `apps/desktop/skills/registry.cjs` — 50 named skills in five groups of ten. Implementations live next to it (`assembly.cjs`, `effects.cjs`, `engine.cjs`, `director.cjs`, `analysis.cjs`, `translate.cjs`, …).

1. Prefer **improving an existing skill** over adding a 51st. Check [docs/Doodle-Desk-verification.md](docs/Doodle-Desk-verification.md) for the current behavior and the known limit.
2. If you really want a new skill, open an issue first. The IDs, groups, and tests assume a 50-skill catalog.
3. Keep `validate()` bounds in `registry.cjs` (strength, times, text length, color).
4. Add or extend a test in `apps/desktop/skills/engine.test.mjs` and/or `roundtrip.test.mjs`. Those tests build a tiny synthetic MP4 with FFmpeg, so they run on Linux CI.
5. Update the row in `docs/Doodle-Desk-verification.md` so the docs match what the tool actually does.

Skills start from original media. They do not inherit timeline layers, custom scripts, or previous effects. Preview/save writes a separate library cut.

## Community / cloud features

The editor works fully locally. Community features need your own Convex dev deployment (`bunx convex dev --once` from `apps/desktop`). Do not point a test at anybody else's production Convex.

## Pull requests

Use the PR template. Say what changed and how you tested it. For anything visible, include a screenshot (light and dark if the UI changes).

Do not tick a Chop CLA checkbox — that agreement is for [ReedG20/chop](https://github.com/ReedG20/chop), not this repo.

If the same fix belongs upstream, a note in the PR is enough. You don't have to land it in both places yourself.

## License and trademark

Contributions are [AGPL-3.0](LICENSE). Don't ship the Chop name, logo, or icon as if they were ours — [TRADEMARK.md](TRADEMARK.md). Doodle Desk has its own name and `apps/desktop/art/doodle-desk.svg`.
