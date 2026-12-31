import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"

const require = createRequire(import.meta.url)
const { links, localFile } = require("./style-media.cjs")

test("links keeps distinct HTTP and HTTPS URLs in first-seen order", () => {
  const first = "https://example.com/a"
  const second = "http://example.org/b"
  assert.deepEqual(
    links([first, first, "ftp://example.com"], second, [
      "https://user@example.com", "https://user:pass@example.com",
      "not a URL", 42, null, new URL(second), first,
    ]),
    [first, second],
  )
})

test("links accepts up to 8192 characters", () => {
  const url = "https://example.com/".padEnd(8192, "a")
  assert.deepEqual(links(url, url + "b"), [url])
})

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "style-media-")))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, "images"))
  await writeFile(join(root, "images", "cover.png"), "abc")
  return root
}

test("localFile checks the file size and rejects non-canonical names", async (t) => {
  const root = await fixture(t)
  const name = "images/cover.png"
  assert.equal(await localFile(root, name, 3), join(root, name))
  assert.equal(await localFile(root, name, 2), undefined)
  for (const path of ["images", "images//cover.png", "images/./cover.png", "images/../images/cover.png", "images\\cover.png"]) {
    assert.equal(await localFile(root, path), undefined, path)
  }
})

test("localFile rejects a file reached through a directory link", async (t) => {
  const root = await fixture(t)
  await symlink(join(root, "images"), join(root, "alias"), process.platform === "win32" ? "junction" : "dir")
  assert.equal(await localFile(root, "alias/cover.png"), undefined)
})

test("localFile rejects a symlink to a regular file", async (t) => {
  const root = await fixture(t)
  try {
    await symlink(join(root, "images", "cover.png"), join(root, "copy.png"))
  } catch (error) {
    if (process.platform === "win32" && error.code === "EPERM") {
      return t.skip("Creating file symlinks requires Windows Developer Mode or elevation")
    }
    throw error
  }
  assert.equal(await localFile(root, "copy.png"), undefined)
})
