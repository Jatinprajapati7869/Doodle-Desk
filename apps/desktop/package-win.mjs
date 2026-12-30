import { packager } from "@electron/packager"
import { execFileSync } from "node:child_process"
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import sharp from "sharp"
const require = createRequire(import.meta.url)
const root = import.meta.dirname
const { version, optionalDependencies } = require("./package.json")
const { downloadYtDlp } = require("./media-binaries.cjs")
async function findFile(dir, name) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const at = join(dir, entry.name)
    if (entry.isDirectory()) {
      const found = await findFile(at, name)
      if (found) return found
    } else if (entry.name === name) return at
  }
}
if (process.platform !== "win32" || process.arch !== "x64")
  throw Error("Build on Windows x64")
const temp = await mkdtemp(join(tmpdir(), "chop-win-"))
const dir = join(temp, "app")
const chopCloud = ""
try {
  execFileSync("bun", ["run", "build"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, VITE_CONVEX_URL: chopCloud },
  })
  await mkdir(dir)
  for (const file of await readdir(root)) {
    if (
      ["skills", "agent-skills", "presets"].includes(file) ||
      file.endsWith(".cjs") ||
      ["dist", "style-name.mjs", "panel.html"].includes(file)
    )
      await cp(join(root, file), join(dir, file), { recursive: true })
  }
  await cp(resolve(root, "../../LICENSE"), join(dir, "LICENSE"))
  await cp(
    resolve(root, "../../docs/THIRD_PARTY_NOTICES.md"),
    join(dir, "THIRD_PARTY_NOTICES.md")
  )
  const dependencies = Object.fromEntries(
    [
      "@hyperframes/sdk",
      "@hyperframes/player",
      "hyperframes",
      "parse5",
      "smol-toml",
      "roughjs",
      "lottie-web",
      "kokoro-js",
    ].map((name) => [
      name,
      require("./node_modules/" + name + "/package.json").version,
    ])
  )
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({
      name: "doodle-desk",
      author: "Doodle Desk contributors",
      productName: "Doodle Desk",
      version,
      main: "main.cjs",
      chopCloud,
      dependencies: { ...dependencies, ...optionalDependencies },
    })
  )
  execFileSync(
    "bun",
    ["install", "--production", "--ignore-scripts", "--linker", "hoisted"],
    { cwd: dir, stdio: "inherit" }
  )
  console.log("Bundling yt-dlp...")
  const ytdlp = join(dir, "media", "bin", "yt-dlp.exe")
  await mkdir(dirname(ytdlp), { recursive: true })
  if (process.env.CHOP_YTDLP_PATH)
    await cp(resolve(process.env.CHOP_YTDLP_PATH), ytdlp)
  else await downloadYtDlp(ytdlp, { platform: "win32", arch: "x64" })
  const browserTarget = join(dir, "media", "browser")
  if (process.env.CHOP_HEADLESS_DIR) {
    const browser = resolve(process.env.CHOP_HEADLESS_DIR)
    if (!(await readdir(browser)).includes("chrome-headless-shell.exe"))
      throw Error("Expected Chrome Headless Shell in CHOP_HEADLESS_DIR")
    await cp(browser, browserTarget, {
      recursive: true,
      filter: (file) => !file.endsWith(".log"),
    })
  } else {
    console.log("Bundling Chrome Headless Shell...")
    const cache = join(temp, "hyperframes-cache")
    const hyperframes = join(
      dirname(require.resolve("hyperframes/package.json")),
      "bin/hyperframes.mjs"
    )
    const browserEnv = {
      ...process.env,
      HYPERFRAMES_CACHE_DIR: cache,
      DO_NOT_TRACK: "1",
    }
    delete browserEnv.HYPERFRAMES_BROWSER_PATH
    delete browserEnv.PRODUCER_HEADLESS_SHELL_PATH
    delete browserEnv.PUPPETEER_EXECUTABLE_PATH
    execFileSync(process.execPath, [hyperframes, "browser", "ensure"], {
      cwd: root,
      stdio: "inherit",
      env: browserEnv,
    })
    const executable = await findFile(
      join(cache, "chrome"),
      "chrome-headless-shell.exe"
    )
    if (!executable)
      throw Error("Expected chrome-headless-shell.exe after browser ensure")
    await cp(dirname(executable), browserTarget, {
      recursive: true,
      filter: (file) => !file.endsWith(".log"),
    })
  }
  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const header = Buffer.alloc(6 + sizes.length * 16)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  const parts = [header]
  let offset = header.length
  for (const [i, size] of sizes.entries()) {
    const png = await sharp(join(root, "art/doodle-desk.svg"))
      .resize(size, size)
      .png()
      .toBuffer()
    const at = 6 + 16 * i
    header[at] = header[at + 1] = size % 256
    header.writeUInt16LE(1, at + 4)
    header.writeUInt16LE(32, at + 6)
    header.writeUInt32LE(png.length, at + 8)
    header.writeUInt32LE(offset, at + 12)
    parts.push(png)
    offset += png.length
  }
  const icon = join(temp, "Doodle Desk.ico")
  await writeFile(icon, Buffer.concat(parts))
  const [folder] = await packager({
    name: "Doodle Desk",
    dir,
    icon,
    platform: "win32",
    arch: "x64",
    appVersion: version,
    out: resolve(root, process.env.DESK_PACKAGE_OUT || "../../release"),
    overwrite: true,
    prune: false,
    asar: false,
    electronVersion: require("electron/package.json").version,
  })
  console.log(join(folder, "Doodle Desk.exe"))
} finally {
  await rm(temp, { recursive: true, force: true, maxRetries: 4 })
}
