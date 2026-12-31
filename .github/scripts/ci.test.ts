import { expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"

const workflow = (name: string) => {
  const parsed = Bun.YAML.parse(
    readFileSync(`.github/workflows/${name}.yml`, "utf8")
  )
  // YAML 1.1 parsers decode the key `on` as boolean true; newer Bun versions
  // keep it as the string. Normalize so the tests work on both.
  parsed.on = parsed.on ?? parsed["true"]
  return parsed
}
const ci = workflow("ci")

test("CI runs on push and pull requests to main", () => {
  expect(ci.on.push.branches).toEqual(["main"])
  expect(ci.on.pull_request.branches).toEqual(["main"])
  expect(ci.on).toHaveProperty("workflow_dispatch")
  expect(Object.keys(ci.jobs)).toEqual(["ci", "windows", "golden"])
})

test("the ci job is the required Linux check", () => {
  const job = ci.jobs.ci
  expect(job["runs-on"]).toBe("ubuntu-24.04")
  expect(job.environment).toBeUndefined()
  const commands = job.steps.map((step) => step.run).join("\n")
  expect(commands).toContain("bun run lint")
  expect(commands).toContain("bun run typecheck")
  expect(commands).toContain("bun run test:unit")
  expect(commands).toContain("bun run build")
  expect(commands).not.toContain("package:mac")
  expect(commands).not.toContain("package:win")
  expect(commands).not.toContain("test:desktop")
})

test("Windows CI mirrors lint, typecheck, unit tests, and build", () => {
  const job = ci.jobs.windows
  expect(job["runs-on"]).toBe("windows-latest")
  const commands = job.steps.map((step) => step.run).join("\n")
  expect(commands).toContain("bun run lint")
  expect(commands).toContain("bun run typecheck")
  expect(commands).toContain("bun run test:unit")
  expect(commands).toContain("bun run build")
})

test("golden frames run on Linux with Chromium installed", () => {
  const job = ci.jobs.golden
  expect(job["runs-on"]).toBe("ubuntu-24.04")
  const commands = job.steps.map((step) => step.run).join("\n")
  expect(commands).toContain("playwright install")
  expect(commands).toContain("bun run test:golden")
})

test("scheduled workflows cover desktop smoke tests and long-video benchmarks", () => {
  const smoke = workflow("desktop-smoke")
  expect(smoke.on.schedule).toHaveLength(1)
  expect(smoke.on).toHaveProperty("workflow_dispatch")
  expect(smoke.on).not.toHaveProperty("pull_request")
  expect(Object.keys(smoke.jobs)).toEqual(["windows-smoke"])
  expect(smoke.jobs["windows-smoke"]["runs-on"]).toBe("windows-latest")
  expect(smoke.jobs["windows-smoke"].steps.map((step) => step.run).join("\n")).toContain(
    "bun run test:desktop"
  )

  const benchmark = workflow("skills-benchmark")
  expect(benchmark.on.schedule).toHaveLength(1)
  expect(benchmark.on).toHaveProperty("workflow_dispatch")
  expect(benchmark.on).not.toHaveProperty("pull_request")
  expect(Object.keys(benchmark.jobs)).toEqual(["benchmark"])
  expect(benchmark.jobs.benchmark["runs-on"]).toBe("ubuntu-24.04")
  expect(benchmark.jobs.benchmark.steps.map((step) => step.run).join("\n")).toContain(
    "benchmark.mjs"
  )
})

test("no workflow gives pull requests secrets or write access", () => {
  const names = readdirSync(".github/workflows")
  expect(names).toContain("ci.yml")
  expect(names).not.toContain("cla.yml")
  for (const name of names) {
    const text = readFileSync(".github/workflows/" + name, "utf8")
    expect(text).not.toContain("pull_request_target")
    expect(text).not.toContain("workflow_run")
    if (!workflow(name.replace(/\.yml$/, "")).on.pull_request) continue
    expect(text).not.toContain("secrets.")
    expect(text).not.toMatch(/: write/)
  }
})
