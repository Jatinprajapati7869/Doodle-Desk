import { isDeepStrictEqual } from "node:util"
import { existsSync } from "node:fs"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"
import { createRequire } from "node:module"
import { analyzeFixture, createMediaFixture } from "./fixture.mjs"

const require = createRequire(import.meta.url)
const sharp = require("sharp")
const { chromium } = require("@playwright/test")
const { catalog, validate } = require("./registry.cjs")
const { build } = require("./engine.cjs")

const update = process.argv.includes("--update") || process.env.UPDATE_GOLDEN === "1"
const goldenDir = join(import.meta.dirname, "golden")
const uiRequire = createRequire(
  join(import.meta.dirname, "../../../packages/ui/package.json")
)
const fontPath = join(
  dirname(uiRequire.resolve("@fontsource-variable/figtree/package.json")),
  "files",
  "figtree-latin-ext-wght-normal.woff2"
)
const TEXT = { 8: "um", 13: "2,1", 28: "3,8", 47: "Uno.\nDos." }

function slug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
}

function reportSnapshot(skill, result) {
  return {
    id: skill.id,
    name: skill.name,
    notes: result.notes,
    images: (result.images || []).map((image) => ({
      at: Math.round(image.at * 1000) / 1000,
    })),
  }
}

// Notes carry values derived from the sampled frames (average colour, mean
// frame change). Different FFmpeg builds round those slightly differently, so
// compare them coarsely instead of by exact text.
function normalizeNote(note) {
  return String(note)
    .replace(
      /#[0-9a-f]{6}/gi,
      (hex) =>
        "#" +
        [1, 3, 5]
          .map((i) =>
            Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) / 8) * 8)
              .toString(16)
              .padStart(2, "0")
          )
          .join("")
    )
    .replace(/\d+\.\d+/g, (n) => String(Math.round(Number(n))))
}

function comparableSnapshot(snapshot) {
  return { ...snapshot, notes: snapshot.notes.map(normalizeNote) }
}

const FRAME_WIDTH = 160
const FRAME_QUALITY = 40

async function encodeFrame(png) {
  return sharp(png)
    .resize({ width: FRAME_WIDTH })
    .webp({ quality: FRAME_QUALITY, effort: 6 })
    .toBuffer()
}

async function decodeFrame(webp) {
  const { data, info } = await sharp(webp)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

function comparePixels(current, baseline, channelThreshold = 32) {
  if (current.width !== baseline.width || current.height !== baseline.height)
    return {
      dimensions: `${current.width}x${current.height} != ${baseline.width}x${baseline.height}`,
    }
  let changed = 0
  let sum = 0
  const pixels = current.width * current.height
  for (let i = 0; i < current.data.length; i += 3) {
    const dr = Math.abs(current.data[i] - baseline.data[i])
    const dg = Math.abs(current.data[i + 1] - baseline.data[i + 1])
    const db = Math.abs(current.data[i + 2] - baseline.data[i + 2])
    if (Math.max(dr, dg, db) > channelThreshold) changed++
    sum += dr + dg + db
  }
  return {
    ratio: changed / pixels,
    mean: sum / (pixels * 3),
  }
}

async function renderFrame(page, htmlPath, skillId) {
  await page.goto(pathToFileURL(htmlPath).href + "?skill=" + skillId, {
    waitUntil: "load",
  })
  // Use the bundled UI font instead of whatever system-ui resolves to on the
  // host (WenQuanYi on some Linux machines, Liberation on CI runners).
  await page.addStyleTag({
    content: `@font-face{font-family:"Doodle Golden Font";src:url("${pathToFileURL(fontPath).href}") format("woff2");font-weight:100 900;font-style:normal;}*{font-family:"Doodle Golden Font",sans-serif !important;}`,
  })
  await page.evaluate(() =>
    document.fonts.load('700 16px "Doodle Golden Font"')
  )
  await page.waitForFunction(
    () => {
      const stage = document.querySelector("[data-composition-id]")
      if (!stage) return false
      return [...stage.querySelectorAll("video")].every(
        (video) => video.readyState >= 2
      )
    },
    null,
    { timeout: 15000 }
  )
  const info = await page.evaluate(() => {
    const stage = document.querySelector("[data-composition-id]")
    return {
      width: Number(stage.dataset.width),
      height: Number(stage.dataset.height),
      duration: Number(stage.dataset.duration),
    }
  })
  const duration = info.duration > 0 ? info.duration : 1
  const t = Math.max(0.05, Math.min(1, duration * 0.4))
  const scale = Math.min(1, 320 / info.width, 320 / info.height)
  const width = Math.max(1, Math.round(info.width * scale))
  const height = Math.max(1, Math.round(info.height * scale))
  await page.setViewportSize({ width, height })
  await page.evaluate(
    async ({ t, scale, width, height }) => {
      await document.fonts.ready
      const stage = document.querySelector("[data-composition-id]")
      stage.style.transformOrigin = "0 0"
      stage.style.transform = `scale(${scale})`
      for (const element of [document.documentElement, document.body]) {
        element.style.width = width + "px"
        element.style.height = height + "px"
        element.style.overflow = "hidden"
      }
      const seeks = []
      for (const clip of stage.querySelectorAll(".clip")) {
        const start = Number(clip.dataset.start || 0)
        const length = Number(clip.dataset.duration || 0)
        const active = t >= start - 1e-6 && t < start + length - 1e-6
        clip.style.visibility = active ? "visible" : "hidden"
        if (clip.tagName !== "VIDEO") continue
        clip.pause()
        if (!active) continue
        const mediaStart = Number(clip.dataset.mediaStart || 0)
        const duration = Number.isFinite(clip.duration)
          ? clip.duration
          : mediaStart + length
        const target = Math.max(
          0,
          Math.min(mediaStart + Math.max(0, t - start), duration - 0.001)
        )
        const waitsForPaint = (clip) =>
          new Promise((resolve) => {
            if (typeof clip.requestVideoFrameCallback !== "function")
              return requestAnimationFrame(() => requestAnimationFrame(resolve))
            let timer
            const painted = () => {
              clearTimeout(timer)
              resolve()
            }
            timer = setTimeout(painted, 1000)
            clip.requestVideoFrameCallback(painted)
          })
        if (Math.abs(clip.currentTime - target) <= 0.001) {
          seeks.push(waitsForPaint(clip))
          continue
        }
        const seeked = new Promise((resolve) => {
          let timer
          const done = () => {
            clearTimeout(timer)
            clip.removeEventListener("seeked", done)
            resolve()
          }
          timer = setTimeout(done, 2000)
          clip.addEventListener("seeked", done, { once: true })
        })
        clip.currentTime = target
        seeks.push(seeked.then(() => waitsForPaint(clip)))
      }
      await Promise.all(seeks)
      for (const animation of document.getAnimations()) {
        animation.pause()
        animation.currentTime = t * 1000
      }
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
    },
    { t, scale, width, height }
  )
  await page.waitForTimeout(100)
  return page.screenshot({ type: "png" })
}

async function main() {
  if (!update && !existsSync(goldenDir)) {
    console.error(
      "Missing golden baselines. Run `bun run test:update-golden` to create them."
    )
    process.exitCode = 1
    return
  }
  if (update) {
    await rm(goldenDir, { recursive: true, force: true })
    await mkdir(goldenDir, { recursive: true })
  }
  const fixture = await createMediaFixture({ prefix: "desk-golden-" })
  let browser
  const failures = []
  let passed = 0
  try {
    const { a, b } = await analyzeFixture(fixture)
    browser = await chromium.launch({
      executablePath:
        process.env.GOLDEN_BROWSER ||
        process.env.CHROME_PATH ||
        process.env.PUPPETEER_EXECUTABLE_PATH ||
        undefined,
      args: [
        "--no-sandbox",
        "--allow-file-access-from-files",
        "--force-color-profile=srgb",
        "--font-render-hinting=none",
        "--hide-scrollbars",
      ],
    })
    const page = await browser.newPage({
      viewport: { width: 320, height: 180 },
      deviceScaleFactor: 1,
    })
    const htmlPath = join(fixture.dir, "index.html")
    for (const skill of catalog) {
      const options = validate({
        id: skill.id,
        text: TEXT[skill.id] || "Doodle Desk",
        target: 3,
      })
      const result = await build({
        a,
        b,
        dir: fixture.dir,
        o: options,
        record: { dir: fixture.dir, video: { duration: fixture.seconds } },
      })
      const base = `${String(skill.id).padStart(2, "0")}-${slug(skill.name)}`
      if (result.html) {
        await writeFile(htmlPath, result.html)
        const current = await encodeFrame(await renderFrame(page, htmlPath, skill.id))
        const target = join(goldenDir, base + ".webp.b64")
        if (update) {
          await writeFile(target, current.toString("base64") + "\n")
          passed++
          continue
        }
        if (!existsSync(target)) {
          failures.push(`${skill.id} ${skill.name}: missing ${base}.webp.b64`)
          continue
        }
        const baseline = Buffer.from(
          (await readFile(target, "utf8")).trim(),
          "base64"
        )
        const diff = comparePixels(
          await decodeFrame(current),
          await decodeFrame(baseline)
        )
        // Encoder and filter builds differ between distributions (colour key
        // and stabilise amplify small input differences), so allow a wider
        // margin than the exact-match frame path. Real regressions still move
        // much more than this.
        if (diff.dimensions) {
          failures.push(`${skill.id} ${skill.name}: size ${diff.dimensions}`)
        } else if (diff.ratio > 0.1 || diff.mean > 8) {
          failures.push(
            `${skill.id} ${skill.name}: ${(diff.ratio * 100).toFixed(2)}% pixels changed, mean delta ${diff.mean.toFixed(2)}`
          )
        } else {
          passed++
        }
      } else {
        const snapshot = reportSnapshot(skill, result)
        const target = join(goldenDir, base + ".json")
        if (update) {
          await writeFile(target, JSON.stringify(snapshot, null, 2) + "\n")
          passed++
          continue
        }
        if (!existsSync(target)) {
          failures.push(`${skill.id} ${skill.name}: missing ${base}.json`)
          continue
        }
        const baseline = JSON.parse(await readFile(target, "utf8"))
        if (
          !isDeepStrictEqual(
            comparableSnapshot(snapshot),
            comparableSnapshot(baseline)
          )
        ) {
          failures.push(
            `${skill.id} ${skill.name}: report notes changed\n   expected: ${JSON.stringify(baseline)}\n   actual:   ${JSON.stringify(snapshot)}`
          )
        } else {
          passed++
        }
      }
    }
  } finally {
    await browser?.close().catch(() => {})
    await fixture.cleanup().catch(() => {})
  }
  if (failures.length) {
    console.error(`Golden regression check failed (${failures.length}):`)
    for (const failure of failures) console.error(" - " + failure)
    console.error("Review the change, or refresh intentionally with `bun run test:update-golden`.")
    process.exitCode = 1
  } else {
    console.log(
      `${update ? "Updated" : "Verified"} ${passed} golden baselines for ${catalog.length} skills.`
    )
  }
}

await main()
