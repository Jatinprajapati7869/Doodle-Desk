# Releasing Doodle Desk

## Windows portable build (GitHub Release)

Push a tag that matches `apps/desktop/package.json` (for example `v0.1.0`)
to run the **Release** workflow (`.github/workflows/release.yml`). It runs
lint, typecheck and unit tests, packages the Windows x64 portable build with
`bun run package:win`, zips `Doodle Desk-win32-x64`, writes `SHA256SUMS` and
creates the GitHub Release with both files attached.

Before you tag, bump `version` in `apps/desktop/package.json` and move the
`CHANGELOG.md` entry from `[Unreleased]` under a version heading. Then:

```powershell
git tag v0.1.0
git push origin v0.1.0
```

The build is unsigned and bundles FFmpeg and FFprobe.

## Windows portable build (local)

On a Windows x64 machine, from a clean checkout:

```powershell
bun install --frozen-lockfile
bun run lint
bun run typecheck
bun run test:unit
bun run package:win
```

The output is `release\Doodle Desk-win32-x64\`. Keep that folder together.

Optional env when packaging:

- `CHOP_HEADLESS_DIR` — unpacked Windows Chrome Headless Shell so HyperFrames
  does not download it on first export.
- `CHOP_APP` — absolute path to `Doodle Desk.exe` for `bun run test:desktop`.
- `CHOP_RENDER_TEST=1` — include MP4 export checks in the desktop suite.

## Updates

`apps/desktop/updates.cjs` describes a macOS-only Squirrel update feed that
points at
[this repository's Releases](https://github.com/Jatinprajapati7869/Doodle-Desk/releases):
a signed `bun run release:mac` writes `releases.json` with
`Doodle-Desk-mac-arm64.zip` as the feed. Windows builds never check the macOS
feed; they get a **View Releases…** item that opens the Releases page instead.

## CI

Every push and pull request to `main` runs the **`ci`** job (lint, typecheck,
unit tests). That job name is the one to require in branch protection.

## macOS from this repo

`bun run package:mac` still exists for local source builds. It produces an
unsigned app for your Mac; macOS packaging from this tree is source-only. For
the upstream Chop Mac app, use [trychop.dev](https://trychop.dev).