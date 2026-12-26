# Doodle Desk

Free, open-source AI video editor for **Windows** (macOS from source). Drop in your footage, pick one of 50 editing skills or describe the cut, preview the change without touching the original, then finish it on the timeline.

It runs the **Claude Code** or **Codex CLI** you already have, locally, on your own plan.

[Report a bug](https://github.com/Jatinprajapati7869/Doodle-Desk/issues/new/choose) · [Contribute](CONTRIBUTING.md) · [User guide](docs/guide.md) · [50 skills](docs/Doodle-Desk-verification.md) · [Good first issues](https://github.com/Jatinprajapati7869/Doodle-Desk/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)

## What you get

- **Windows x64.** Native window chrome, Windows Settings, `Ctrl` shortcuts, and a portable unsigned build with bundled FFmpeg, FFprobe, and an MP4 renderer.
- **50 editing skills.** Intelligent editing, storytelling, motion graphics, color and audio, delivery and QC. See [what each tool actually does](docs/Doodle-Desk-verification.md) — including the current limits.
- **Director.** Turn a brief into a multi-skill plan, with per-project saved plans and protected ranges.
- **Non-destructive previews.** Preview a skill, then save it as a separate library cut. Originals stay put.
- **Timeline keyframes and GPU encoding.** Set, remove, and undo motion keyframes in the timeline. Optional hardware encoding (`h264_nvenc`) with CPU fallback and post-export MP4 checks.
- **Edit by asking or by hand.** Describe a change, comment on a frame or a range, or trim, split, and restyle the same cut yourself.
- **Local files.** Projects, footage, and drafts live in folders on your machine. Your videos are yours.

## Quick start

Needs **Node.js 22.19+** and **Bun 1.4.4**.

```sh
git clone https://github.com/Jatinprajapati7869/Doodle-Desk.git
cd Doodle-Desk
bun install --frozen-lockfile
bun run dev
```

Restart Electron after you change the main process or preload scripts.

### Windows portable build

From PowerShell, on Windows x64:

```powershell
bun run package:win
& ".\release\Doodle Desk-win32-x64\Doodle Desk.exe"
```

Keep the whole `Doodle Desk-win32-x64` folder together. The build is unsigned and bundles FFmpeg and FFprobe. HyperFrames downloads its headless browser on first export unless you set `CHOP_HEADLESS_DIR` to an unpacked Windows Chrome Headless Shell folder before packaging.

- **Transcription and URL downloads:** put `whisper-cli.exe` and `yt-dlp.exe` on `PATH`.
- **AI agents:** sign in to Codex or Claude Code separately. The sample project and local skills work without either agent.
- **Shortcuts:** `Ctrl+K` for commands, `Ctrl+,` for Settings, `Alt` for the menu bar.

### Checks

```sh
bun run lint
bun run typecheck
bun run test:unit
bun run build
```

On Windows, `bun run test:desktop` runs the isolated hidden Electron suite. To test a packaged build, set `CHOP_APP` to the absolute path of `Doodle Desk.exe`. Set `CHOP_RENDER_TEST=1` to include MP4 export checks, and `CHOP_SHOTS` to an existing absolute directory for screenshots.

Production build from source: `bun run build` then `bun run start`.

macOS packages from this repo: `bun run package:mac` (Xcode, FFmpeg/ffprobe, uv, CMake, pkg-config). For a signed Mac app, use the original project at [trychop.dev](https://trychop.dev).

## Repo layout

| Path | What it is |
| --- | --- |
| `apps/desktop/` | Electron app — main process, preload, React UI |
| `apps/desktop/skills/` | The 50 skills, Director, and their tests |
| `apps/desktop/src/` | Renderer UI |
| `packages/ui/` | Shared UI kit |
| `docs/` | User guide and skill verification notes |
| `.github/` | CI, issue templates, Dependabot |

## Contributing

PRs and bug reports for the Windows port and the skills are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Security issues go [privately](SECURITY.md), not in a public issue.

New here? Look at [`good first issue`](https://github.com/Jatinprajapati7869/Doodle-Desk/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) and [`help wanted`](https://github.com/Jatinprajapati7869/Doodle-Desk/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22).

## License

Doodle Desk is [AGPL-3.0](LICENSE). Independent community fork of [Chop](https://github.com/ReedG20/chop) by Reed Grenager — not affiliated or endorsed. The Chop name, logo, and icon stay with Reed; see [TRADEMARK.md](TRADEMARK.md).
