import { execFileSync } from "node:child_process"
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const { validate } = require("./registry.cjs")
const { analyze } = require("./analysis.cjs")

const PHRASES = ["First", "um", "thought.", "Next", "phrase."]

// Shared deterministic fixture for visual-regression and performance checks.
// Keep media generation and transcripts in sync with engine.test.mjs so the
// extra checks exercise the same shapes the unit suite does.
export async function createMediaFixture({
  seconds = 6,
  width = 320,
  height = 180,
  prefix = "desk-skills-",
} = {}) {
  if (process.platform === "win32")
    process.env.PATH =
      require("../platform.cjs").mediaBin + ";" + process.env.PATH
  const dir = await mkdtemp(join(tmpdir(), prefix))
  try {
    for (const sub of ["edit", "assets", "Transcripts"])
      await mkdir(join(dir, sub))
    const media = "a".repeat(64) + ".mp4"
    const path = join(dir, "assets", media)
    execFileSync(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        `testsrc2=size=${width}x${height}:rate=24:duration=${seconds}`,
        "-f",
        "lavfi",
        "-i",
        `sine=frequency=400:duration=${seconds}`,
        "-af",
        "volume=enable='between(t,2,3)':volume=0",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        path,
      ],
      { stdio: ["ignore", "ignore", "pipe"] }
    )
    const words = []
    const count = seconds <= 6 ? PHRASES.length : Math.floor(seconds)
    for (let i = 0; i < count; i++)
      words.push({
        text: PHRASES[i % PHRASES.length],
        start: i + 0.1,
        end: i + 0.5,
      })
    await writeFile(
      join(dir, "Transcripts", media + ".json"),
      JSON.stringify(words)
    )
    return {
      dir,
      media,
      path,
      words,
      seconds,
      cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 3 }),
    }
  } catch (error) {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
    throw error
  }
}

export async function analyzeFixture({ dir, media }) {
  const a = await analyze(
    { dir },
    { name: "test", media, mime: "video/mp4" },
    validate({ id: 1 })
  )
  const b = { ...a, asset: { ...a.asset, name: "angle B" } }
  return { a, b }
}
