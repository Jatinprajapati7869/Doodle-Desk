# Changelog

All notable changes to Doodle Desk are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and version numbers
follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The desktop app version lives in `apps/desktop/package.json`.

## [Unreleased]

### Added

- Contributor setup: code of conduct, changelog, Dependabot, EditorConfig,
  and issue/PR templates aimed at this repo instead of upstream Chop.
- Linux CI job `ci` on every push and pull request to `main` (lint, typecheck,
  unit tests, production build).

### Changed

- Dropped the Chop CLA checkbox and workflow so outside PRs are not stuck on
  an agreement that belongs to [ReedG20/chop](https://github.com/ReedG20/chop).

## [0.1.0] - 2026-12-26

### Added

- First public Doodle Desk tree: Windows x64 port of Chop, portable unsigned
  package (`bun run package:win`) with bundled FFmpeg and FFprobe.
- 50 built-in editing skills plus Director, non-destructive skill previews,
  timeline keyframes, and optional NVIDIA hardware encoding with CPU fallback.
- Sample project and local skills that run without Codex or Claude Code.
- Chop project import on Windows (copy media into Doodle Desk, leave originals
  in place).

[Unreleased]: https://github.com/Jatinprajapati7869/Doodle-Desk/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/Jatinprajapati7869/Doodle-Desk/releases/tag/v0.1.0
