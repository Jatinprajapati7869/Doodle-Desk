import { _electron as electron, expect } from "@playwright/test"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

delete process.env.ELECTRON_RUN_AS_NODE
const profile = mkdtempSync(join(tmpdir(), "desk-skills-"))
const app = await electron.launch({
  cwd: import.meta.dirname,
  executablePath: process.env.CHOP_APP || (await import("electron")).default,
  args: [
    ...(process.env.CHOP_APP ? [] : ["."]),
    "--chop-test",
    "--user-data-dir=" + profile,
  ],
})
try {
  const page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.setSize(940, 620)
    win.webContents.focus()
  })
  page.setDefaultTimeout(15000)
  page.on("pageerror", (e) => {
    if (e.message !== "bad animation") console.error(e.message)
  })
  const button = (name) => page.getByRole("button", { name, exact: true })
  const shot = async (name) => {
    if (process.env.CHOP_SHOTS) {
      await page.waitForTimeout(450)
      await page.screenshot({
        path: join(process.env.CHOP_SHOTS, name + ".png"),
      })
    }
  }
  await button("Open sample project").press("Enter")
  await expect(button("Edit timeline")).toBeVisible()
  if (!(await button("Editing skills").isVisible()))
    await button("Toggle sidebar").click()
  await button("Editing skills").click()
  await expect(page.locator(".skill-card")).toHaveCount(50)
  // Exercise native Agent Skills browser & custom SKILL.md import
  await page.getByRole("button", { name: /^Agent skills \(/ }).click()
  await expect(page.locator(".agent-skill-card").first()).toBeVisible()
  expect(await page.locator(".agent-skill-card").count()).toBeGreaterThanOrEqual(
    38
  )
  await page.getByLabel("Search agent skills").fill("hyperframes")
  await expect(page.locator(".agent-skill-card").first()).toContainText(
    /hyperframes/i
  )
  await page.locator(".agent-skill-card").first().click()
  await expect(page.locator(".skill-markdown")).toContainText(/HyperFrames/i)
  await button("Copy skill prompt").click()
  await expect(button("Copied prompt")).toBeVisible()
  await page.getByTitle("All agent skills").click()
  const customSkillDir = join(profile, "custom-brand-kit")
  mkdirSync(customSkillDir, { recursive: true })
  writeFileSync(
    join(customSkillDir, "SKILL.md"),
    "---\nname: Custom Brand Kit\ndescription: Custom vertical ad guidelines.\n---\n# Custom Brand Kit\nUse crisp gold highlights.\n"
  )
  await page.evaluate(
    (dir) => window.chop.importAgentSkill(dir),
    customSkillDir
  )
  await button("Tools").click()
  await page.getByRole("button", { name: /^Agent skills \(/ }).click()
  await page.getByLabel("Search agent skills").fill("")
  await app.evaluate(({ dialog }, folder) => {
    const original = dialog.showOpenDialog
    dialog.showOpenDialog = async () => {
      dialog.showOpenDialog = original
      return { canceled: false, filePaths: [folder] }
    }
  }, customSkillDir)
  await button("Import skill folder").press("Enter")
  const warning = page.locator('.skills [role="alert"]')
  await expect(warning).toContainText(/custom-brand-kit.*already exists/)
  await expect(warning).toBeInViewport()
  await page.getByLabel("Search agent skills").fill("Custom Brand Kit")
  await expect(page.locator(".agent-skill-card")).toHaveCount(1)
  await shot("agent-skills-dark")
  await page.locator(".agent-skill-card").first().click()
  await expect(warning).toHaveCount(0)
  await button("Remove").click()
  await page.getByLabel("Search agent skills").fill("")
  await page.getByRole("button", { name: /^Templates \(/ }).click()
  await expect(page.locator(".agent-skill-card")).toHaveCount(5)
  await shot("starter-templates-light")
  await page
    .locator(".agent-skill-card", { hasText: "Doodle Callout Explainer" })
    .click()
  await expect(page.locator(".skills")).toHaveCount(0)
  await expect(button("Edit timeline")).toBeVisible()
  await expect(
    page.frameLocator(".composition").frameLocator("iframe").locator("#doodles")
  ).toBeAttached()
  if (!(await button("Editing skills").isVisible()))
    await button("Toggle sidebar").click()
  await button("Editing skills").click()
  await expect(page.locator(".skill-card")).toHaveCount(50)
  await page
    .locator(".skills select")
    .first()
    .selectOption({ label: "Orbit · Sample" })
  for (const theme of ["dark", "light"]) {
    await app.evaluate(
      ({ BrowserWindow }, theme) =>
        BrowserWindow.getAllWindows()[0].webContents.send(
          "chop:preferences",
          "theme",
          theme
        ),
      theme
    )
    await shot("skills-" + theme)
    expect(
      await page
        .locator(".skills-body")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
    ).toBe(true)
  }
  await page.getByLabel("Video type").selectOption("Product")
  await page.getByLabel("Editing brief").fill("15 second product ad")
  await button("Plan an edit").press("Enter")
  await expect(page.locator(".skills-bar h1")).toHaveText("Product ad")
  await page.getByTitle("All skills").click()
  await page
    .locator(".skills input[type=file]")
    .first()
    .setInputFiles(
      ["art/meadow.webp", "art/dusk.webp", "art/chop.png"].map((file) =>
        join(import.meta.dirname, file)
      )
    )
  await expect(page.getByLabel("Original media").locator("option")).toHaveCount(
    3
  )
  await button("Plan an edit").press("Enter")
  await expect(page.getByRole("heading", { name: "Storyboard" })).toBeVisible()
  await button("Preview skill").press("Enter")
  await expect(page.locator(".skills")).toContainText("Enter a call to action")
  await page.locator(".skills textarea").fill("New season\nShop now")
  await page.getByLabel("Position of dusk.webp").selectOption("0")
  await page.getByLabel("Length of dusk.webp").selectOption("2")
  await expect(page.locator(".shot-row").first()).toContainText("7.5s")
  await page.getByLabel("Cut out dusk.webp").click()
  await expect(page.locator(".shot-row").first()).toContainText(
    "dusk-cutout.png"
  )
  await expect(page.locator(".shot-row").first()).toContainText("7.5s")
  await page.getByLabel("Caption style").selectOption("hype")
  await button("Doodle accent (Rough.js)").click()
  await page
    .getByLabel("Voiceover narration")
    .fill("Meet the new season collection.")
  await button("Add voiceover").click()
  await expect(page.locator(".skills")).toContainText(
    "Local voiceover attached"
  )
  await page.getByTitle("All skills").click()
  await button("Plan an edit").press("Enter")
  await expect(page.locator(".skills textarea")).toHaveValue(
    "New season\nShop now"
  )
  await expect(page.locator(".shot-row").first()).toContainText(
    "dusk-cutout.png"
  )
  for (const theme of ["dark", "light"]) {
    await app.evaluate(
      ({ BrowserWindow }, theme) =>
        BrowserWindow.getAllWindows()[0].webContents.send(
          "chop:preferences",
          "theme",
          theme
        ),
      theme
    )
    await shot("photo-storyboard-" + theme)
  }
  await button("Preview skill").press("Enter")
  await expect(page.locator(".skill-notes")).toContainText(
    "3 photos · 15s · 1080 × 1920"
  )
  const film = page
    .frameLocator('iframe[title="Skill preview"]')
    .frameLocator("iframe")
  await expect(film.locator("img.clip")).toHaveCount(3)
  await expect(film.locator("#doodle-accent")).toBeAttached()
  await expect(film.locator("#voiceover")).toBeAttached()
  await expect(film.locator(".cap-hype").first()).toBeAttached()
  await expect(film.getByText("Shop now")).toBeAttached()
  await shot("photo-preview")
  await button("Discard preview").click()
  await expect(page.locator(".skills textarea")).toHaveValue(
    "New season\nShop now"
  )
  await button("Preview skill").click()
  await button("Save as new cut").click()
  await expect(page.locator(".skills")).toHaveCount(0)
  await expect(button("Edit timeline")).toBeVisible()
  if (process.env.CHOP_RENDER_TEST) {
    await page.evaluate(() =>
      window.chop.progress((_, state) => {
        if (state.exportError) globalThis.skillError = state.exportError
      })
    )
    await button("Export").click()
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              globalThis.skillError ||
              document.querySelector(".receipt")?.textContent
          ),
        { timeout: 180000 }
      )
      .toBeTruthy()
    expect(await page.evaluate(() => globalThis.skillError)).toBeFalsy()
    await expect(page.locator(".receipt")).toContainText("Exported")
    console.log("Exported and decoded saved photo ad MP4")
  }
  await button("Edit timeline").click()
  await expect(page.locator(".track-clip")).toHaveCount(7)
  await button("Done").click()
  await page.reload()
  await expect(
    page
      .locator("aside")
      .getByText(/meadow · Product ad/)
      .first()
  ).toBeVisible()
  console.log("Passed photo storyboard, preview, save and restoration")
  await page
    .locator("aside")
    .getByText(/meadow · Product ad/)
    .first()
    .click()
  const entry = page.locator(".entry")
  await entry.click()
  await page.keyboard.type("Add launch title with tools")
  await page.keyboard.press("Enter")
  const revised = page.frameLocator(".composition").frameLocator("iframe")
  await expect(revised.getByText("Launch edition")).toBeAttached({
    timeout: 25000,
  })
  await expect(revised.getByText("Shop now")).toBeAttached()
  await expect(
    page.getByRole("button", { name: "Stop", exact: true })
  ).toHaveCount(0, { timeout: 25000 })
  console.log("Passed chat skill invocation preserving product layers")
  await page.keyboard.press("ControlOrMeta+n")
  await entry.click()
  await page.keyboard.type("Make a title")
  await page.keyboard.press("Enter")
  const output = page.frameLocator(".composition").frameLocator("iframe")
  await expect(output.getByText("Hello")).toBeAttached({ timeout: 20000 })
  await expect(page.locator(".messages .answer .reply")).toHaveCount(1, {
    timeout: 25000,
  })
  await entry.click()
  await page.keyboard.type("Runtime failure")
  await page.keyboard.press("Enter")
  await expect(page.locator(".turn")).toContainText("bad animation", {
    timeout: 25000,
  })
  await expect(output.getByText("Hello")).toBeAttached()
  console.log("Passed agent runtime error recovery")
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}
