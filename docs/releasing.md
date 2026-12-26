# Releasing Doodle Desk

Doodle Desk does not use Chop's macOS notarization pipeline. That workflow
lives upstream at [ReedG20/chop](https://github.com/ReedG20/chop) and publishes
to `ReedG20/chop-releases`. The scripts under `.github/scripts/` (`release.mjs`,
`signing.sh`) are leftover from that process and are not wired up here.

## Windows portable build

On a Windows x64 machine, from a clean checkout:

```powershell
bun install --frozen-lockfile
bun run lint
bun run typecheck
bun run test:unit
bun run package:win
```

The output is `release\Doodle Desk-win32-x64\`. Keep that folder together. The
build is unsigned and bundles FFmpeg and FFprobe.

Bump `version` in `apps/desktop/package.json` before you tag. Add a
`CHANGELOG.md` entry under `[Unreleased]`, then move it into a version heading
when you ship.

Tag and attach the portable folder (zipped) on
[GitHub Releases](https://github.com/Jatinprajapati7869/Doodle-Desk/releases)
when you are ready. There is no auto-updater feed for Doodle Desk yet —
`apps/desktop/updates.cjs` still describes Chop's Mac ZIP. Do not point Windows
users at `ReedG20/chop-releases`.

Optional env when packaging:

- `CHOP_HEADLESS_DIR` — unpacked Windows Chrome Headless Shell so HyperFrames
  does not download it on first export.
- `CHOP_APP` — absolute path to `Doodle Desk.exe` for `bun run test:desktop`.
- `CHOP_RENDER_TEST=1` — include MP4 export checks in the desktop suite.

## CI

Every push and pull request to `main` runs the **`ci`** job (lint, typecheck,
unit tests). That job name is the one to require in branch protection.

## macOS from this repo

`bun run package:mac` still exists for local source builds. It is not a signed
or notarized Chop release. For the official Mac app, use
[trychop.dev](https://trychop.dev).
