# Doodle Desk

Doodle Desk is a free, open-source AI video editor and desktop app for Windows, and it also runs from source on macOS. Drop in your footage, then pick one of 50 editing skills or describe the cut you want. You can preview the change without touching the original, then finish it on the timeline.

It runs the Claude Code or Codex CLI you already have, locally, on your own plan.

[Report a bug](https://github.com/Jatinprajapati7869/Doodle-Desk/issues/new/choose) · [Contribute](CONTRIBUTING.md) · [User guide](docs/guide.md) · [50 skills](docs/Doodle-Desk-verification.md) · [Good first issues](https://github.com/Jatinprajapati7869/Doodle-Desk/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)

## What you get

- Windows x64 build with native window chrome, Windows Settings, and Ctrl shortcuts. The portable build is unsigned and bundles FFmpeg, FFprobe, and an MP4 renderer.
- 50 skills for editing, storytelling, motion graphics, color and audio, and delivery and QC. That includes dynamic captions, filler-word removal, and subtitle translation. The [skill notes](docs/Doodle-Desk-verification.md) describe what each tool does and list its current limits.
- Director, which turns a brief into a multi-skill plan. It saves plans per project and keeps protected ranges.
- Non-destructive previews. You can preview a skill, then save it as a separate library cut. Originals stay put.
- Timeline keyframes and GPU encoding. You can set, remove, and undo motion keyframes in the timeline editor. Export can use hardware encoding with h264_nvenc and falls back to the CPU. Doodle Desk checks the MP4 after export.
- Editing by asking or by hand. Describe a change, comment on a frame or a range, or trim, split, and restyle the same cut yourself.
- Local files. Projects, footage, and drafts live in folders on your machine.

## Quick start

You need Node.js 22.19 or newer and Bun 1.4.4.

```sh
git clone https://github.com/Jatinprajapati7869/Doodle-Desk.git
cd Doodle-Desk
bun install --frozen-lockfile
bun run dev
```

Restart Electron after you change the main process or preload scripts.

### Windows portable build

Run these commands in PowerShell on Windows x64:

```powershell
bun run package:win
& ".\release\Doodle Desk-win32-x64\Doodle Desk.exe"
```

Keep the whole `Doodle Desk-win32-x64` folder together. The build is unsigned and bundles FFmpeg and FFprobe. HyperFrames downloads its headless browser on first export unless you set `CHOP_HEADLESS_DIR` to an unpacked Windows Chrome Headless Shell folder before packaging.

- Transcription and URL downloads need `whisper-cli.exe` and `yt-dlp.exe` on PATH.
- Automatic subtitle translation (skill 47) needs Python on PATH with Argos Translate and a language pack for your pair. In PowerShell:

  ```powershell
  python --version
  python -m pip install argostranslate
  argospm update
  argospm install translate-en_es
  ```

  Replace `en_es` with your source and target codes (for example `en_fr`). If `python` is not recognized, install Python from python.org and tick "Add python.exe to PATH", then reopen PowerShell. Without Argos or the pack, the skill still lets you enter translated lines manually.
- AI agents need a separate sign-in to Codex or Claude Code. The sample project and local skills work without either agent.
- Shortcuts are Ctrl+K for commands, Ctrl+, for Settings, and Alt for the menu bar.

### Checks

```sh
bun run lint
bun run typecheck
bun run test:unit
bun run build
```

On Windows, `bun run test:desktop` runs the isolated hidden Electron suite. To test a packaged build, set `CHOP_APP` to the absolute path of `Doodle Desk.exe`. Set `CHOP_RENDER_TEST=1` to include MP4 export checks, and set `CHOP_SHOTS` to an existing absolute directory for screenshots.

`bun run test:golden` renders every built-in skill in Chromium from a synthetic fixture and compares each frame against the baselines in `apps/desktop/skills/golden/`. After an intentional visual change, update them with `bun run test:update-golden`. CI runs the same check on Linux, and a scheduled workflow runs the Windows desktop smoke suite plus `bun run test:bench -- --seconds 120 --check` for long-video timings.

For a production build from source, run `bun run build` and then `bun run start`.

To package for macOS from this repo, run `bun run package:mac`. It needs Xcode, FFmpeg, ffprobe, uv, CMake, and pkg-config.

## Repo layout

| Path | What it is |
| --- | --- |
| `apps/desktop/` | Electron app, including the main process, preload, and React UI |
| `apps/desktop/skills/` | The 50 skills, Director, and their tests |
| `apps/desktop/src/` | Renderer UI |
| `packages/ui/` | Shared UI kit |
| `docs/` | User guide and skill verification notes |
| `.github/` | CI, issue templates, Dependabot |

## Contributing

PRs and bug reports are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Report security issues privately through [SECURITY.md](SECURITY.md), not in a public issue.

New here? Look at the [good first issue](https://github.com/Jatinprajapati7869/Doodle-Desk/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) and [help wanted](https://github.com/Jatinprajapati7869/Doodle-Desk/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22) lists.

## License

Doodle Desk is licensed under [AGPL-3.0](LICENSE). Originally based on [Chop](https://github.com/ReedG20/chop) by Reed Grenager; see [TRADEMARK.md](TRADEMARK.md) for trademark notes.
