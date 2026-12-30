import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, mkdir, writeFile, readFile, rm, stat, truncate } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const {
  listAgentSkills,
  readAgentSkill,
  importAgentSkill,
  removeAgentSkill,
  listPresets,
  installRuntime,
} = require("./agent-skills.cjs")
const { prepare, execute } = require("./creative-tools.cjs")
const { Projects } = require("./projects.cjs")
const { compose } = require("./skills/storyboard.cjs")

test("built-in agent skills, presets, runtimes, and custom SKILL.md import", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "desk-agent-skills-"))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 4 }))

  const skills = await listAgentSkills(root)
  assert.ok(skills.length >= 38, "expected 38+ built-in skills, got " + skills.length)
  for (const slug of [
    "hyperframes",
    "reverse-any-video",
    "motion-art-direction",
    "camera-3d-captions",
    "ffmpeg-skill",
    "gl-transitions",
    "product-cutout-ad",
    "doodle-callouts",
    "lottie-motion",
    "local-voiceover-captions",
  ]) {
    const detail = await readAgentSkill(root, slug)
    assert.equal(detail.slug, slug)
    assert.ok(detail.content.length > 100)
  }

  // Custom skill import + override + removal
  const customSrc = join(root, "incoming", "my-brand-reel")
  await mkdir(customSrc, { recursive: true })
  await writeFile(
    join(customSrc, "SKILL.md"),
    "---\nname: My Brand Reel\ndescription: Custom brand launch pacing.\n---\n# My Brand Reel\nKeep intros under 1.2s.\n"
  )
  const imported = await importAgentSkill(root, customSrc)
  assert.equal(imported.slug, "my-brand-reel")
  assert.equal(imported.builtin, false)
  const readCustom = await readAgentSkill(root, "my-brand-reel")
  assert.match(readCustom.content, /Keep intros under 1\.2s/)
  assert.equal(await removeAgentSkill(root, "my-brand-reel"), true)
  await assert.rejects(() => readAgentSkill(root, "my-brand-reel"))

  // Presets catalog
  const presets = await listPresets()
  assert.ok(Object.keys(presets.platforms).includes("reels"))
  assert.ok(Object.keys(presets.platforms).includes("tiktok"))
  assert.ok(presets.captions.includes("hype"))
  assert.ok(presets.captions.includes("explosive"))
  assert.ok(presets.transitions.includes("CrossZoom"))
  assert.deepEqual(presets.runtimes, [
    "rough",
    "lottie",
    "captions",
    "gl-transitions",
  ])

  // Offline runtimes install cleanly
  const videoDir = join(root, "video")
  await mkdir(videoDir, { recursive: true })
  for (const name of presets.runtimes) {
    const installed = await installRuntime(videoDir, name)
    assert.ok(installed.file.startsWith("lib/"))
    const content = await readFile(join(videoDir, installed.file), "utf8")
    assert.ok(content.length > 200)
    if (name === "captions") {
      assert.doesNotMatch(content, /@font-face/i)
      assert.match(content, /\.cap-hype\s+\.word/)
    }
    if (name === "gl-transitions") {
      assert.match(content, /CrossZoom/)
      new Function(content) // valid syntax
    }
  }
})

test("a duplicate import preserves the original custom skill and its files", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "desk-skill-import-"))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 4 }))

  const first = join(root, "one", "brand")
  const second = join(root, "two", "Brand")
  await mkdir(join(first, "assets"), { recursive: true })
  await mkdir(second, { recursive: true })
  await writeFile(join(first, "SKILL.md"), "# Original")
  await writeFile(join(first, "assets", "style.txt"), "Original style")
  await writeFile(join(second, "SKILL.md"), "# Replacement")

  await importAgentSkill(root, first)
  await assert.rejects(importAgentSkill(root, second), /brand.*already exists/i)
  assert.equal((await readAgentSkill(root, "brand")).content, "# Original")
  assert.equal(
    await readFile(join(root, "Skills", "brand", "assets", "style.txt"), "utf8"),
    "Original style"
  )
})

test("a custom skill can still override a built-in skill", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "desk-skill-override-"))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 4 }))

  const slug = "doodle-callouts"
  const source = join(root, "incoming", slug)
  await mkdir(source, { recursive: true })
  await writeFile(join(source, "SKILL.md"), "# Custom callouts")
  assert.equal((await readAgentSkill(root, slug)).builtin, true)
  await importAgentSkill(root, source)
  assert.equal((await readAgentSkill(root, slug)).content, "# Custom callouts")
  await removeAgentSkill(root, slug)
  assert.equal((await readAgentSkill(root, slug)).builtin, true)
})

test("a failed copy leaves the skill name available for retry", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "desk-skill-retry-"))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 4 }))

  const source = join(root, "retry")
  await mkdir(source)
  await writeFile(join(source, "SKILL.md"), "# Retry")
  const asset = join(source, "large.txt")
  await writeFile(asset, "")
  await truncate(asset, 10 * 1024 * 1024 + 1)
  await assert.rejects(importAgentSkill(root, source), /file limit/)
  await assert.rejects(stat(join(root, "Skills", "retry")), { code: "ENOENT" })
  await rm(asset)
  assert.equal((await importAgentSkill(root, source)).slug, "retry")
})

test("creative-tools explains invalid commands before reading a plan", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "desk-creative-usage-"))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 4 }))
  const folder = ".chop-analysis-abc123"
  const scratch = join(dir, folder)
  await mkdir(scratch)
  await writeFile(join(scratch, "inputs.json"), JSON.stringify({ assets: [] }))

  const usage = /^Use .*templates, template, .*skill or validate\.$/
  await assert.rejects(execute(dir, folder, "bogus"), { message: usage })
  await assert.rejects(execute(dir, folder), { message: usage })
  await assert.rejects(execute(dir, folder, "template"), /template slug/i)

  await writeFile(join(scratch, "plan.json"), "{}")
  await assert.rejects(execute(dir, folder, "bogus"), { message: usage })
})

test("creative-tools exposes skills, presets, runtimes, voiceover, and cutout storyboard", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "desk-creative-native-"))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 4 }))
  const prevTest = process.env.CHOP_TEST
  process.env.CHOP_TEST = "1"
  t.after(() => {
    if (prevTest === undefined) delete process.env.CHOP_TEST
    else process.env.CHOP_TEST = prevTest
  })

  const lib = await new Projects(root).open()
  const id = crypto.randomUUID()
  await lib.save(
    {
      id,
      project: "",
      title: "Cutout test",
      time: Date.now(),
      messages: [
        {
          role: "user",
          text: "Product ad",
          assets: [
            {
              id: "0",
              name: "bottle-cutout.png",
              mime: "image/png",
              reference: false,
              note: "",
            },
          ],
        },
      ],
    },
    { 0: { path: join(import.meta.dirname, "art/chop.png") } }
  )
  const record = lib.records.get(id)
  const work = await require("./analysis-work.cjs").analysisWork(lib, record)
  const prompt = await prepare(record, work.folder, root)
  assert.match(prompt, /read-skill/)
  assert.match(prompt, /voiceover/)

  const list = await execute(record.dir, work.folder, "skills")
  assert.ok(list.some((s) => s.slug === "hyperframes"))
  const hf = await execute(record.dir, work.folder, "read-skill", "hyperframes")
  assert.match(hf.content, /HyperFrames/i)

  const rt = await execute(record.dir, work.folder, "runtime", "rough")
  assert.equal(rt.file, "lib/rough.js")

  const tpls = await execute(record.dir, work.folder, "templates")
  assert.equal(tpls.length, 5)
  const scaffold = await execute(
    record.dir,
    work.folder,
    "template",
    "doodle-callout-explainer"
  )
  assert.match(await readFile(scaffold.candidate, "utf8"), /lib\/rough\.js/)
  const createdTpl = await require("./starter-templates.cjs").createFromTemplate(
    lib,
    "product-cutout-hero",
    ""
  )
  assert.equal(createdTpl.title, "Product Cutout Hero")
  assert.equal(createdTpl.width, 1080)
  assert.equal(createdTpl.height, 1920)
  const tplTimeline = await require("./timeline.cjs").timeline(
    lib.records.get(createdTpl.id)
  )
  assert.ok(tplTimeline.clips.length >= 4)

  const vo = await execute(
    record.dir,
    work.folder,
    "voiceover",
    "Meet our lightest bottle yet.",
    "af_heart"
  )
  assert.ok(vo.media.endsWith(".wav"))
  assert.ok(vo.duration >= 1)

  const photo = record.video.messages[0].assets[0]
  const cut = await compose(
    [photo],
    {
      target: 6,
      format: "9:16",
      text: "Pure Design\nShop now",
      strength: 50,
      color: "#ffd451",
      captionPreset: "hype",
      doodle: true,
    },
    record.dir,
    vo
  )
  assert.match(cut.html, /drop-shadow/)
  assert.match(cut.html, /lib\/captions\.css/)
  assert.match(cut.html, /lib\/rough\.js/)
  assert.match(cut.html, /cap-hype/)
  assert.match(cut.html, /id="doodle-accent"/)
  assert.match(cut.html, /id="voiceover"/)
  await work.dispose()
})
