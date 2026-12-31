import test from "node:test"
import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { generateVoiceover } from "./voiceover.cjs"
import { countExport } from "./export-counts.cjs"
import { manifest, updates, offerInstall, asset, releases } from "./updates.cjs"

test("export counts respect privacy settings and are anonymous and best effort", async () => {
  const delivered = []
  const send = async (url, options) => {
    delivered.push([url, JSON.parse(options.body)])
    throw Error("offline")
  }
  const event = {
    cloud: "https://test.convex.cloud",
    reportingEnabled: true,
    succeeded: true,
    prompt: "private",
    error: "/Users/private/movie.mp4",
  }
  for (const variant of [
    { reportingEnabled: false },
    { cloud: undefined },
    { testing: true },
    { succeeded: "error" },
  ])
    await countExport({ ...event, ...variant }, {}, send)
  for (const env of [
    { CI: "true" },
    { DO_NOT_TRACK: "1" },
    { CHOP_TELEMETRY_ENABLED: "false" },
  ])
    await countExport(event, env, send)
  assert.equal(delivered.length, 0)
  for (const succeeded of [true, false])
    await countExport({ ...event, succeeded }, {}, send)
  assert.deepEqual(
    delivered,
    [true, false].map((succeeded) => [
      event.cloud + "/api/mutation",
      { path: "exports:count", args: { succeeded }, format: "json" },
    ])
  )
})

test("the Mac feed pins the version, size and hash to one signed archive", () => {
  const feed = manifest("0.1.0", "a".repeat(64), 100)
  assert.equal(feed.currentRelease, "0.1.0")
  const [release] = feed.releases
  assert.equal(release.version, feed.currentRelease)
  assert.equal(release.updateTo.version, release.version)
  assert.equal(
    release.updateTo.url,
    "https://github.com/Jatinprajapati7869/Doodle-Desk/releases/download/v0.1.0/Doodle-Desk-mac-arm64.zip"
  )
  assert.equal(asset, "Doodle-Desk-mac-arm64.zip")
  assert.equal(release.updateTo.name, "Doodle Desk 0.1.0")
  assert.equal(release.updateTo.size, 100)
  assert.equal(release.updateTo.sha256, "a".repeat(64))
  assert.throws(() => manifest("nightly", "", 0))
})

test("updates coalesce requests, recover offline and wait for normal quit", () => {
  const autoUpdater = new EventEmitter()
  let calls = 0
  const notices = []
  autoUpdater.checkForUpdates = () => {
    calls++
  }
  autoUpdater.setFeedURL = (feed) => {
    assert.deepEqual(feed, {
      serverType: "json",
      url: releases + "/latest/download/releases.json",
    })
  }
  const desktop = {
    autoUpdater,
    dialog: { showMessageBox: ({ message }) => notices.push(message) },
  }
  assert.equal(updates(desktop, false, "darwin").label, "View Releases…")
  assert.equal(calls, 0)
  const menu = updates(desktop, true, "darwin")
  assert.equal(calls, 1)
  autoUpdater.emit("error", Error("offline"))
  assert.equal(notices.length, 0)
  menu.click()
  menu.click()
  assert.equal(calls, 2)
  autoUpdater.emit("update-not-available")
  assert.match(notices.pop(), /up to date/)
  menu.click()
  autoUpdater.emit("update-downloaded")
  assert.match(notices.pop(), /quit/)
  menu.click()
  assert.equal(calls, 3)
})

test("Windows builds open Doodle Desk releases instead of the Mac update feed", () => {
  const autoUpdater = new EventEmitter()
  autoUpdater.checkForUpdates = () =>
    assert.fail("Windows must not check the Mac update feed")
  autoUpdater.setFeedURL = () =>
    assert.fail("Windows must not configure the Mac update feed")
  const opened = []
  const desktop = {
    autoUpdater,
    dialog: { showMessageBox: () => assert.fail("no dialog expected") },
    shell: { openExternal: (url) => opened.push(url) },
  }
  for (const enabled of [true, false]) {
    const menu = updates(desktop, enabled, "win32")
    assert.equal(menu.label, "View Releases…")
    menu.click()
  }
  assert.deepEqual(opened, [releases, releases])
  assert.match(releases, /Doodle-Desk\/releases$/)
})

test("opening the installer copy offers a move without replacing an existing app", () => {
  const prompts = []
  let choice = 1
  const dialog = {
    showMessageBoxSync: (options) => {
      prompts.push(options.message)
      return choice
    },
  }
  const app = {
    moveToApplicationsFolder: () => {
      throw Error("unauthorized move")
    },
  }
  assert.equal(offerInstall({ app, dialog }), false)
  assert.equal(prompts.length, 1)
  choice = 0
  app.moveToApplicationsFolder = () => true
  assert.equal(offerInstall({ app, dialog }), true)
  app.moveToApplicationsFolder = ({ conflictHandler }) =>
    conflictHandler("exists")
  assert.equal(offerInstall({ app, dialog }), false)
  assert.match(prompts.at(-1), /already in Applications/)
  app.moveToApplicationsFolder = () => {
    throw Error("read only")
  }
  assert.equal(offerInstall({ app, dialog }), false)
  assert.match(prompts.at(-1), /couldn’t move/)
})

test("voiceover defaults only omitted or empty voice IDs to Heart", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "voiceover-"))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const options = { dir, text: "Offline test", testing: true }
  assert.equal((await generateVoiceover(options)).voice, "af_heart")
  assert.equal((await generateVoiceover({ ...options, voice: "" })).voice, "af_heart")
  assert.equal((await generateVoiceover({ ...options, voice: "am_adam" })).voice, "am_adam")
  await assert.rejects(
    generateVoiceover({ ...options, voice: "not-a-voice" }),
    /Unknown voice.*not-a-voice.*af_heart.*am_adam/,
  )
})
