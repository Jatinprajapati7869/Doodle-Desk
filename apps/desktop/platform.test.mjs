import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs/promises")
const { tmpdir } = require("node:os")
const { join, delimiter, sep } = require("node:path")

// platform.cjs reads process.platform once at load time, so load a fresh
// copy per platform to cover the Windows lookup rules on any CI machine.
function loadPlatform(platform) {
  const path = require.resolve("./platform.cjs")
  delete require.cache[path]
  const original = Object.getOwnPropertyDescriptor(process, "platform")
  Object.defineProperty(process, "platform", { value: platform })
  try {
    return require("./platform.cjs")
  } finally {
    Object.defineProperty(process, "platform", original)
    delete require.cache[path]
  }
}

async function fixture(t, files) {
  const root = await fs.mkdtemp(join(tmpdir(), "doodle-platform-"))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  for (const file of files) {
    await fs.mkdir(join(root, file, ".."), { recursive: true })
    await fs.writeFile(join(root, file), "")
  }
  return root
}

test("findTool finds the bare name off Windows", async (t) => {
  const { findTool } = loadPlatform("linux")
  const root = await fixture(t, ["codex"])
  assert.equal(findTool("codex", root), join(root, "codex"))
})

test("findTool finds name.exe on Windows", async (t) => {
  const { findTool } = loadPlatform("win32")
  const root = await fixture(t, ["codex.exe"])
  assert.equal(findTool("codex", root), join(root, "codex.exe"))
})

test("findTool finds the npm entry point for codex and claude on Windows", async (t) => {
  const { findTool } = loadPlatform("win32")
  const root = await fixture(t, [
    "node_modules/@openai/codex/bin/codex.js",
    "node_modules/@anthropic-ai/claude-code/cli.js",
  ])
  assert.equal(
    findTool("codex", root),
    join(root, "node_modules/@openai/codex/bin/codex.js")
  )
  assert.equal(
    findTool("claude", root),
    join(root, "node_modules/@anthropic-ai/claude-code/cli.js")
  )
})

test("findTool skips relative PATH entries", async (t) => {
  const { findTool } = loadPlatform("linux")
  const root = await fixture(t, ["codex"])
  assert.equal(findTool("codex", ["relative/bin", root].join(delimiter)), join(root, "codex"))
  assert.equal(findTool("codex", "relative/bin"), undefined)
})

test("findTool returns nothing when the tool is not there", async (t) => {
  const { findTool } = loadPlatform("win32")
  const root = await fixture(t, ["other.exe"])
  assert.equal(findTool("codex", root), undefined)
  assert.equal(findTool("codex", ""), undefined)
})

test("inside accepts the folder itself and its children", () => {
  const { inside } = require("./platform.cjs")
  const dir = join(tmpdir(), "a", "b")

  assert.equal(inside(dir, dir), true)
  assert.equal(inside(dir, join(dir, "c")), true)
})

test("inside rejects a sibling with the same prefix, a parent and a traversal out", () => {
  const { inside } = require("./platform.cjs")
  const parent = join(tmpdir(), "a")
  const dir = join(parent, "b")

  assert.equal(inside(dir, join(parent, "bc")), false)
  assert.equal(inside(dir, parent), false)
  // path.join would normalize away the ".." before inside sees it.
  assert.equal(inside(dir, [dir, "..", "c"].join(sep)), false)
})

test("Settings reports local tools without starting a download", async (t) => {
  // Exercise the same IPC handler as the panel without launching Electron.
  const electron = require.resolve("electron")
  const handlers = new Map()
  require.cache[electron] = {
    loaded: true,
    exports: {
      app: { getPath: tmpdir, on() {} },
      ipcMain: { handle: (name, fn) => handlers.set(name, fn), on() {} },
      protocol: { registerSchemesAsPrivileged() {}, handle() {} },
    },
  }
  t.after(() => delete require.cache[electron])
  const files = new Set()
  t.mock.method(require("node:fs"), "existsSync", (file) => files.has(file))
  const binaries = require("./media-binaries.cjs")
  const ensure = t.mock.method(binaries, "ensureYtDlp", () =>
    assert.fail("unexpected installation")
  )
  const fetch = t.mock.method(globalThis, "fetch", () =>
    assert.fail("unexpected download")
  )
  require("./library.cjs").register(true)
  const frame = {}
  const event = { senderFrame: frame, sender: { mainFrame: frame } }
  const tools = () => handlers.get("chop:tools")(event)

  const commands = new Set()
  t.mock.method(require("./platform.cjs"), "findTool", (cmd) =>
    commands.has(cmd)
  )
  const bundled = join(
    import.meta.dirname,
    "media/bin",
    process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp"
  )

  const empty = await tools()
  assert.equal(empty.Whisper, true, "in-app transcription")
  assert.equal(empty["yt-dlp"], false)
  for (const file of [
    bundled,
    binaries.managedYtDlp(),
    require("./media-tools.cjs").python,
  ]) {
    files.add(file)
    assert.equal((await tools())["yt-dlp"], true, file)
    files.clear()
  }
  commands.add("yt-dlp")
  assert.equal((await tools())["yt-dlp"], true)
  commands.clear()
  commands.add(process.platform === "win32" ? "python" : "python3")
  assert.equal((await tools())["yt-dlp"], false)
  files.add(join(import.meta.dirname, "node_modules/chop-downloader/yt_dlp"))
  assert.equal((await tools())["yt-dlp"], true)
  assert.equal(ensure.mock.callCount(), 0)
  assert.equal(fetch.mock.callCount(), 0)
})
