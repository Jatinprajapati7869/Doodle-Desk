import assert from "node:assert/strict"
import { createRequire } from "node:module"
import test from "node:test"

const require = createRequire(import.meta.url)
const { report } = require("./reports.cjs")

function analysis(changes) {
  return {
    start: 0,
    end: changes.length * 0.5,
    dt: 0.5,
    f: changes.map((change, i) => ({ time: i * 0.5, change, light: 100 })),
    quiet: [],
  }
}

test("freeze notes require 1.5 continuous seconds below one", async () => {
  const a = analysis([0, 0, 1, 0, 0, 0])
  assert.deepEqual((await report(a, 10)).notes, ["1.5–3s · Possible freeze"])
})

test("pacing includes low change and pauses longer than 0.55s", async () => {
  const a = analysis([5, 4, 4, 4])
  a.quiet = [
    { start: 0, end: 0.55 },
    { start: 1, end: 1.6 },
  ]
  assert.deepEqual((await report(a, 12)).notes, [
    "0.5–2s · Little visual change. Check pacing against the dialogue.",
    "1–1.6s · Quiet stretch. Consider tightening this pause.",
  ])
})

test("exposure changes must exceed 55 in either direction", async () => {
  const a = analysis([8, 8, 8, 8])
  a.f[1].light = 155
  a.f[2].light = 99
  a.f[3].light = 155
  assert.deepEqual((await report(a, 10)).notes, [
    "1s · Check abrupt exposure change.",
    "1.5s · Check abrupt exposure change.",
  ])
})

test("fallback includes the sampling interval", async () => {
  const a = analysis([8, 8])
  assert.deepEqual((await report(a, 12)).notes, [
    "No issues detected at 0.5s sampling intervals. Check subject continuity and dialogue manually.",
  ])
})

test("keeps only the first 100 notes", async () => {
  const a = analysis(Array(102).fill(8))
  a.f.forEach((frame, i) => {
    frame.light = i % 2 ? 180 : 80
  })
  const { notes } = await report(a, 10)
  assert.equal(notes.length, 100)
  assert.equal(notes.at(-1), "50s · Check abrupt exposure change.")
})
