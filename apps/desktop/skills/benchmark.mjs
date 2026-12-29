import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { performance } from "node:perf_hooks"
import { createRequire } from "node:module"
import { analyzeFixture, createMediaFixture } from "./fixture.mjs"

const require = createRequire(import.meta.url)
const { catalog, validate } = require("./registry.cjs")
const { build } = require("./engine.cjs")

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const part = argv[i]
    if (!part.startsWith("--")) continue
    const key = part.slice(2)
    if (key === "check") {
      args.check = true
      continue
    }
    if (key === "update" || key === "help") {
      args[key] = true
      continue
    }
    const next = argv[i + 1]
    if (next && !next.startsWith("--")) {
      args[key] = next
      i++
    } else {
      args[key] = true
    }
  }
  return args
}

function round(ms) {
  return Math.round(ms * 10) / 10
}

function percentile(values, p) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[Math.max(0, index)]
}

function translationLines(words) {
  const groups = []
  for (const word of words) {
    if (
      !groups.length ||
      groups.at(-1).length >= 6 ||
      /[.!?。]$/.test(groups.at(-1).at(-1).text)
    )
      groups.push([])
    groups.at(-1).push(word)
  }
  return groups.map((_, index) => `Line ${index + 1}`).join("\n")
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(
      "Usage: node apps/desktop/skills/benchmark.mjs [--seconds 60] [--width 640] [--height 360] [--out path] [--check]"
    )
    return
  }
  const seconds = Number(args.seconds || process.env.BENCH_SECONDS || 60)
  const width = Number(args.width || process.env.BENCH_WIDTH || 640)
  const height = Number(args.height || process.env.BENCH_HEIGHT || 360)
  if (!Number.isFinite(seconds) || seconds < 2)
    throw Error("Pass --seconds with a number of at least 2.")
  const out = resolve(
    args.out ||
      process.env.BENCH_OUT ||
      join(process.cwd(), "benchmark-results", "skills-benchmark.json")
  )

  const fixtureStarted = performance.now()
  const fixture = await createMediaFixture({
    seconds,
    width,
    height,
    prefix: "desk-bench-",
  })
  const fixtureMs = performance.now() - fixtureStarted
  let report
  try {
    const analyzeStarted = performance.now()
    const { a, b } = await analyzeFixture(fixture)
    const analyzeMs = performance.now() - analyzeStarted
    const skills = []
    const failures = []
    for (const skill of catalog) {
      const started = performance.now()
      try {
        const options = validate({
          id: skill.id,
          text:
            skill.id === 47
              ? translationLines(fixture.words)
              : { 8: "um", 13: "2,1", 28: "3,8" }[skill.id] || "Doodle Desk",
          target: 3,
        })
        const result = await build({
          a,
          b,
          dir: fixture.dir,
          o: options,
          record: {
            dir: fixture.dir,
            video: { duration: fixture.seconds },
          },
        })
        const ms = performance.now() - started
        skills.push({
          id: skill.id,
          name: skill.name,
          ms: round(ms),
          notes: result.notes.length,
          bytes: result.html?.length || 0,
          kind: result.html ? "composition" : "report",
        })
      } catch (error) {
        const ms = performance.now() - started
        failures.push({ id: skill.id, name: skill.name, error: error.message })
        skills.push({
          id: skill.id,
          name: skill.name,
          ms: round(ms),
          error: error.message,
        })
      }
    }
    const times = skills.map((skill) => skill.ms)
    const totalMs = times.reduce((sum, ms) => sum + ms, 0)
    const slowest = [...skills].sort((x, y) => y.ms - x.ms)[0]
    const summary = {
      skills: skills.length,
      totalMs: round(totalMs),
      p50Ms: round(percentile(times, 50)),
      p95Ms: round(percentile(times, 95)),
      maxMs: round(Math.max(0, ...times)),
      slowest: slowest ? `${slowest.id} ${slowest.name}` : null,
      outputBytes: skills.reduce((sum, skill) => sum + (skill.bytes || 0), 0),
    }
    report = {
      generatedAt: new Date().toISOString(),
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
      video: { seconds, width, height },
      fixtureMs: round(fixtureMs),
      analyzeMs: round(analyzeMs),
      summary,
      failures,
      skills,
    }

    const markdown = [
      "## Long-video skills benchmark",
      "",
      `- Video: ${seconds}s, ${width}×${height} (${process.platform}-${process.arch}, Node ${process.version})`,
      `- Fixture generation: ${report.fixtureMs} ms`,
      `- Analysis: ${report.analyzeMs} ms`,
      `- ${summary.skills} skill builds: ${summary.totalMs} ms total, p50 ${summary.p50Ms} ms, p95 ${summary.p95Ms} ms, max ${summary.maxMs} ms (${summary.slowest})`,
      `- Failures: ${failures.length}`,
      "",
      "| Skill | ms |",
      "| --- | ---: |",
      ...skills.map((skill) => `| ${skill.id}. ${skill.name} | ${skill.ms} |`),
      "",
    ].join("\n")
    if (process.env.GITHUB_STEP_SUMMARY)
      await writeFile(process.env.GITHUB_STEP_SUMMARY, markdown, { flag: "a" })
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, JSON.stringify(report, null, 2) + "\n")
    console.log(
      `Long-video benchmark: ${seconds}s ${width}x${height} · fixture ${report.fixtureMs}ms · analyze ${report.analyzeMs}ms · ${summary.skills} skills ${summary.totalMs}ms (p50 ${summary.p50Ms}ms, p95 ${summary.p95Ms}ms, max ${summary.maxMs}ms)`
    )
    console.log(`  slowest: ${summary.slowest}`)
    console.log(`  report: ${out}`)
    if (failures.length) {
      for (const failure of failures)
        console.error(`  FAIL ${failure.id} ${failure.name}: ${failure.error}`)
    }
    if (args.check) {
      // Generous ceilings: wall-clock timings vary across CI hardware and
      // Chromium/FFmpeg builds, so --check fails on regressions or runaway
      // work rather than small machine-to-machine differences.
      const analysisBudget = Math.max(15000, seconds * 500)
      const totalBudget = Math.max(240000, seconds * 5000)
      const skillBudget = Math.max(90000, seconds * 1500)
      const errors = []
      if (failures.length) errors.push(`${failures.length} skill build(s) failed`)
      if (report.analyzeMs > analysisBudget)
        errors.push(
          `analysis took ${report.analyzeMs}ms (budget ${analysisBudget}ms)`
        )
      if (summary.totalMs > totalBudget)
        errors.push(`skills took ${summary.totalMs}ms (budget ${totalBudget}ms)`)
      if (summary.maxMs > skillBudget)
        errors.push(
          `slowest skill took ${summary.maxMs}ms (budget ${skillBudget}ms)`
        )
      if (errors.length) {
        console.error("Benchmark check failed:")
        for (const error of errors) console.error(" - " + error)
        process.exitCode = 1
      }
    }
  } finally {
    await fixture.cleanup().catch(() => {})
  }
  return report
}

await main()
