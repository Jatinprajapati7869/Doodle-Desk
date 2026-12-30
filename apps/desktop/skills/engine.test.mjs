import { test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import {
  mkdtemp,
  mkdir,
  copyFile,
  readFile,
  writeFile,
  rm,
} from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
const require = createRequire(import.meta.url)
const { catalog, validate } = require("./registry.cjs")
const { analyze, run } = require("./analysis.cjs")
const { build } = require("./engine.cjs")
const { translate } = require("./translate.cjs")
const { inspectComposition } = require("../projects.cjs")
if (process.platform === "win32")
  process.env.PATH =
    require("../platform.cjs").mediaBin + ";" + process.env.PATH

function translateSyncError(pair) {
  const controller = new AbortController()
  try {
    translate(["hi"], pair, controller.signal).catch(() => {})
  } catch (error) {
    return error
  } finally {
    controller.abort()
  }
  return null
}

test("translate rejects a pair with more than two parts", () => {
  assert.equal(
    translateSyncError("en-es-fr")?.message,
    "Choose a language pair."
  )
})

test("translate rejects a missing or non-string pair", () => {
  for (const pair of [undefined, null, 42])
    assert.equal(
      translateSyncError(pair)?.message,
      "Choose a language pair.",
      String(pair)
    )
})

test("translate rejects en-en and unknown languages", () => {
  assert.equal(
    translateSyncError("en-en")?.message,
    "Choose a language pair."
  )
  assert.equal(
    translateSyncError("xx-en")?.message,
    "Choose a language pair."
  )
})

test("translate lets a valid pair past the check", () => {
  for (const pair of ["en-es", "hi-zh"])
    assert.equal(translateSyncError(pair), null, pair)
})

test("local media fixtures", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "desk skills "))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3 }))
  for (const sub of ["edit", "assets", "Transcripts"])
    await mkdir(join(dir, sub))
  const media = "a".repeat(64) + ".mp4",
    path = join(dir, "assets", media)
  await run([
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=24:duration=6",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=400:duration=6",
    "-af",
    "volume=enable='between(t,2,3)':volume=0",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    path,
  ])
  const words = ["First", "um", "thought.", "Next", "phrase."].map(
    (text, i) => ({ text, start: i + 0.1, end: i + 0.5 })
  )
  await writeFile(
    join(dir, "Transcripts", media + ".json"),
    JSON.stringify(words)
  )
  const a = await analyze(
    { dir },
    { name: "test", media, mime: "video/mp4" },
    validate({ id: 1 })
  )
  const b = { ...a, asset: { ...a.asset, name: "angle B" } }
  assert.ok(a.f.length && a.audio.length && a.quiet.length)
  await t.test(
    "Director combines trims, voice cleanup, color and vertical output",
    async () => {
      const o = validate({
        id: 2,
        director: ["voice", "balance", "vertical"],
        strength: 40,
      })
      const result = await build({
        a,
        dir,
        o,
        record: { dir, video: { duration: 6 } },
      })
      assert.ok(result.html.includes("director.mp4"))
      assert.equal(
        (await inspectComposition({ video: {} }, result.html)).width,
        1080
      )
    }
  )
  await t.test(
    "Director restores protected speech and rejects out-of-range marks",
    async () => {
      const o = validate({ id: 2, director: [], keepStart: 1, keepEnd: 4 })
      const result = await build({
        a,
        dir,
        o,
        record: { dir, video: { duration: 6 } },
      })
      assert.ok(result.mapping.some((r) => r.from <= 1 && r.from + r.len >= 4))
      await assert.rejects(
        build({
          a,
          dir,
          o: { ...o, keepEnd: 7 },
          record: { dir, video: { duration: 6 } },
        }),
        /Protect/
      )
    }
  )
  await t.test("processed media maps to selected source times", async () => {
    for (const id of [26, 31]) {
      const result = await build({
        a: { ...a, start: 1, end: 5, duration: 4 },
        dir,
        o: validate({ id }),
        record: { dir, video: { duration: 6 } },
      })
      assert.equal(result.mapping[0].from, 1)
      assert.match(result.html, /data-media-start="0"/)
      if (id === 26) assert.ok(result.mapping[4].rate > result.mapping[0].rate)
    }
  })
  for (const skill of catalog)
    await t.test(skill.name, async () => {
      const o = validate({
        id: skill.id,
        text:
          { 8: "um", 13: "2,1", 28: "3,8", 47: "Uno.\nDos." }[skill.id] ||
          "Doodle Desk",
        target: 3,
      })
      const result = await build({
        a,
        b,
        dir,
        o,
        record: { dir, video: { duration: 6 } },
      })
      assert.ok(result.notes.length)
      if (![10, 12, 46, 48, 49, 50].includes(o.id)) {
        assert.ok(await inspectComposition({ video: {} }, result.html))
        assert.match(result.html, /class="clip"/)
        assert.doesNotMatch(result.html, /NaN|Infinity|undefined/)
      }
      if ([2, 3, 6, 8, 16, 41].includes(o.id))
        assert.ok(
          (await inspectComposition({ video: {} }, result.html)).duration < 6
        )
    })
})
