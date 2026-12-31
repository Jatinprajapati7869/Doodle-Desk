import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const { overlay } = require("./overlay.cjs")

async function makeCut(t, duration = 10) {
  const dir = await mkdtemp(join(tmpdir(), "overlay-source-"))
  const outDir = await mkdtemp(join(tmpdir(), "overlay-output-"))
  t.after(() => rm(dir, { recursive: true, force: true }))
  t.after(() => rm(outDir, { recursive: true, force: true }))
  await writeFile(
    join(dir, "index.html"),
    `<div data-composition-id="main" data-duration="${duration}" data-width="1920" data-height="1080">` +
      `<div class="clip" data-track-index="2"></div></div>`
  )
  return { record: { dir, video: {} }, outDir }
}

test("overlay rejects a cut with no composition root", async (t) => {
  const { record, outDir } = await makeCut(t)
  await writeFile(join(record.dir, "index.html"), "<div></div>")
  await assert.rejects(
    overlay(record, outDir, { id: 20, text: "Hi", color: "white" }),
    /Create a playable cut before adding a layer\./
  )
})

test("overlay rejects blank text", async (t) => {
  const { record, outDir } = await makeCut(t)
  await assert.rejects(
    overlay(record, outDir, { id: 20, text: "   ", color: "white" }),
    /Enter the text for this layer\./
  )
})

test("call to action runs for the last two seconds on the next track", async (t) => {
  const { record, outDir } = await makeCut(t)
  const { html } = await overlay(record, outDir, {
    id: 20,
    text: "Hi <there> & welcome",
    color: "white",
  })
  assert.match(html, /data-start="8" data-duration="2" data-track-index="3"/)
  assert.match(html, /Hi &lt;there&gt; &amp; welcome/)
  assert.ok(html.indexOf("Hi &lt;there&gt;") < html.lastIndexOf("</div>"))
})

test("brand overlay runs for the whole cut and honours the font choice", async (t) => {
  const { record, outDir } = await makeCut(t)
  const serif = await overlay(record, outDir, {
    id: 45,
    text: "Brand",
    color: "white",
    format: "Serif",
  })
  assert.match(serif.html, /data-start="0" data-duration="10"/)
  assert.match(serif.html, /Georgia/)
  const mono = await overlay(record, outDir, {
    id: 45,
    text: "Brand",
    color: "white",
    format: "Mono",
  })
  assert.match(mono.html, /monospace/)
})

test("other overlays run for the first four seconds, capped by the cut", async (t) => {
  const long = await makeCut(t)
  const { html } = await overlay(long.record, long.outDir, {
    id: 7,
    text: "Note",
    color: "white",
  })
  assert.match(html, /data-start="0" data-duration="4"/)

  const short = await makeCut(t, 3)
  const capped = await overlay(short.record, short.outDir, {
    id: 7,
    text: "Note",
    color: "white",
  })
  assert.match(capped.html, /data-start="0" data-duration="3"/)
  const ending = await overlay(short.record, short.outDir, {
    id: 20,
    text: "Bye",
    color: "white",
  })
  assert.match(ending.html, /data-start="1" data-duration="2"/)
})
