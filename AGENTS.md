# Doodle Desk development

Keep automated checks offscreen by default. Use `bun run test:desktop` from the repository root for the isolated, hidden Electron window. Set `CHOP_SHOTS` to an existing absolute directory to capture screenshots. Avoid opening or reloading the user's window for testing unless the behavior genuinely requires a visible window.

Exercise the affected workflow end to end, including keyboard input, empty states, navigation and restoration. Inspect UI changes in both appearances and at the minimum window size. Keep regression coverage in the desktop tests.

Use HugeIcons for interface icons, including disclosure chevrons, add, playback and close controls. Avoid text characters or default disclosure triangles as stand-ins for icons. Keep keyboard shortcut notation as text. On Windows the UI should show `Ctrl` / `Alt` via `apps/desktop/src/keybindings.ts`, not leftover ⌘ labels.

Prefer inline actions and workspace pages for multi-step tasks. Keep drafts intact. Use native menus or anchored platform controls for brief contextual changes. Settings belongs in its own nonmodal window. Keep test windows and native popovers offscreen.

Windows is the primary packaged target (`bun run package:win`). macOS packaging from this tree is source-only; signed Mac builds belong to upstream Chop.
