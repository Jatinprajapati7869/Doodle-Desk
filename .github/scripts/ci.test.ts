import { expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"

const workflow = (name: string) =>
  Bun.YAML.parse(readFileSync(`.github/workflows/${name}.yml`, "utf8"))
const ci = workflow("ci")

test("CI runs on push and pull requests to main", () => {
  expect(ci.on.push.branches).toEqual(["main"])
  expect(ci.on.pull_request.branches).toEqual(["main"])
  expect(ci.on).toHaveProperty("workflow_dispatch")
  expect(Object.keys(ci.jobs)).toEqual(["ci"])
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

test("no workflow gives pull requests secrets or write access", () => {
  const names = readdirSync(".github/workflows")
  expect(names).toContain("ci.yml")
  expect(names).not.toContain("cla.yml")
  for (const name of names) {
    const text = readFileSync(".github/workflows/" + name, "utf8")
    expect(text).not.toContain("pull_request_target")
    expect(text).not.toContain("workflow_run")
    if (!Bun.YAML.parse(text).on.pull_request) continue
    expect(text).not.toContain("secrets.")
    expect(text).not.toMatch(/: write/)
  }
})
