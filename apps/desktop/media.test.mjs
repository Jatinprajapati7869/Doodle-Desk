import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import media from "./media.cjs"

const { mediaType, streamMedia } = media

describe("mediaType", () => {
  it("maps known video and audio extensions case-insensitively", () => {
    assert.equal(mediaType("clip.mp4"), "video/mp4")
    assert.equal(mediaType("/tmp/CLIP.MP4"), "video/mp4")
    assert.equal(mediaType("movie.mov"), "video/quicktime")
    assert.equal(mediaType("clip.WEBM"), "video/webm")
    assert.equal(mediaType("song.mp3"), "audio/mpeg")
    assert.equal(mediaType("voice.WAV"), "audio/wav")
    assert.equal(mediaType("track.m4a"), "audio/mp4")
    assert.equal(mediaType("note.opus"), "audio/ogg")
  })

  it("returns undefined for unknown extensions", () => {
    assert.equal(mediaType("notes.txt"), undefined)
    assert.equal(mediaType("noext"), undefined)
    assert.equal(mediaType("toString"), undefined)
  })
})

describe("streamMedia", () => {
  async function withTempDir(fn) {
    const dir = await mkdtemp(join(tmpdir(), "doodle-media-"))
    try {
      await fn(dir)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  it("serves full file with 200 and Content-Length when no Range header is sent", async () => {
    await withTempDir(async (dir) => {
      const file = join(dir, "sample.mp4")
      await writeFile(file, "0123456789")
      const res = await streamMedia(file, new Request("http://x"))
      assert.equal(res.status, 200)
      assert.equal(res.headers.get("content-type"), "video/mp4")
      assert.equal(res.headers.get("content-length"), "10")
      assert.equal(res.headers.get("accept-ranges"), "bytes")
      assert.equal(await res.text(), "0123456789")
    })
  })

  it("serves closed, open-ended, suffix, and clamped byte ranges with 206", async () => {
    await withTempDir(async (dir) => {
      const file = join(dir, "sample.mp4")
      await writeFile(file, "0123456789")

      const closed = await streamMedia(file, new Request("http://x", { headers: { range: "bytes=2-5" } }))
      assert.equal(closed.status, 206)
      assert.equal(closed.headers.get("content-range"), "bytes 2-5/10")
      assert.equal(closed.headers.get("content-length"), "4")
      assert.equal(await closed.text(), "2345")

      const openEnded = await streamMedia(file, new Request("http://x", { headers: { range: "bytes=4-" } }))
      assert.equal(openEnded.status, 206)
      assert.equal(openEnded.headers.get("content-range"), "bytes 4-9/10")
      assert.equal(await openEnded.text(), "456789")

      const suffix = await streamMedia(file, new Request("http://x", { headers: { range: "bytes=-3" } }))
      assert.equal(suffix.status, 206)
      assert.equal(suffix.headers.get("content-range"), "bytes 7-9/10")
      assert.equal(await suffix.text(), "789")

      const clamped = await streamMedia(file, new Request("http://x", { headers: { range: "bytes=7-999" } }))
      assert.equal(clamped.status, 206)
      assert.equal(clamped.headers.get("content-range"), "bytes 7-9/10")
      assert.equal(await clamped.text(), "789")
    })
  })

  it("returns 416 with bytes */size for malformed or inverted ranges", async () => {
    await withTempDir(async (dir) => {
      const file = join(dir, "sample.mp4")
      await writeFile(file, "0123456789")

      for (const range of ["items=0-2", "bytes=6-2", "bytes=99-100"]) {
        const res = await streamMedia(file, new Request("http://x", { headers: { range } }))
        assert.equal(res.status, 416, range)
        assert.equal(res.headers.get("content-range"), "bytes */10")
      }
    })
  })

  it("returns no body for HEAD requests and empty files", async () => {
    await withTempDir(async (dir) => {
      const file = join(dir, "sample.mp4")
      await writeFile(file, "0123456789")
      const head = await streamMedia(file, new Request("http://x", { method: "HEAD" }))
      assert.equal(head.status, 200)
      assert.equal(head.headers.get("content-length"), "10")
      assert.equal(await head.text(), "")

      const empty = join(dir, "empty.mp4")
      await writeFile(empty, "")
      const res = await streamMedia(empty, new Request("http://x"))
      assert.equal(res.status, 200)
      assert.equal(res.headers.get("content-length"), "0")
      assert.equal(await res.text(), "")
    })
  })

  it("returns 404 for a directory path", async () => {
    await withTempDir(async (dir) => {
      const res = await streamMedia(dir, new Request("http://x"))
      assert.equal(res.status, 404)
    })
  })
})
