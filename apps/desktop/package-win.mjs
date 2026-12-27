import { packager } from "@electron/packager"
import { execFileSync } from "node:child_process"
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import sharp from "sharp"
const require = createRequire(import.meta.url)
const root = import.meta.dirname
const { version, optionalDependencies } = require("./package.json")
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
      file === "skills" ||
      file.endsWith(".cjs") ||
      ["dist", "style-name.mjs", "panel.html"].includes(file)
    )
      await cp(join(root, file), join(dir, file), { recursive: true })
  }
  await cp(resolve(root, "../../LICENSE"), join(dir, "LICENSE"))
  const dependencies = Object.fromEntries(
    [
      "@hyperframes/sdk",
      "@hyperframes/player",
      "hyperframes",
      "parse5",
      "smol-toml",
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
  if (process.env.CHOP_HEADLESS_DIR) {
    const browser = resolve(process.env.CHOP_HEADLESS_DIR)
    if (!(await readdir(browser)).includes("chrome-headless-shell.exe"))
      throw Error("Expected Chrome Headless Shell in CHOP_HEADLESS_DIR")
    await cp(browser, join(dir, "media/browser"), {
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
