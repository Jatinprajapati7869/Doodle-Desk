import { execFileSync } from "node:child_process"
import { join, delimiter } from "node:path"
import { mediaBin } from "./platform.cjs"
const win = process.platform === "win32"
if (win) process.env.PATH = mediaBin + delimiter + process.env.PATH
const run = (exe, ...args) => execFileSync(exe, args, { stdio: "inherit" })
if (!process.env.CHOP_APP) run("bun", "run", "--cwd", "apps/desktop", "build")
run("bun", "run", "test:unit")
for (const file of [
  "startup",
  "onboarding",
  "attachment",
  "audio",
  "storage",
  "clip-tools",
  "preview",
  "skills",
  "photo",
  win ? "windows" : "",
]) {
  run(
    process.execPath,
    join(import.meta.dirname, file ? file + "-smoke.mjs" : "smoke.mjs")
  )
}
