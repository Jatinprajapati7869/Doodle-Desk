import assert from "node:assert/strict"
import { test } from "node:test"

const { webAddress, webLinks } = await import("./src/links.ts")

test("trims trailing punctuation and preserves balanced parentheses", () => {
  const text = "see https://example.com/a. (https://en.wikipedia.org/wiki/Foo_(bar))"

  assert.deepEqual(
    [...webLinks(text)].map(({ label, start }) => ({ label, start })),
    [
      { label: "https://example.com/a", start: 4 },
      {
        label: "https://en.wikipedia.org/wiki/Foo_(bar)",
        start: text.indexOf("https://en.wikipedia.org"),
      },
    ],
  )
})

test("finds multiple links with their source offsets", () => {
  const text = "go to https://a.com, then http://b.com/x?y=1!"

  assert.deepEqual(
    [...webLinks(text)].map(({ label, start }) => ({ label, start })),
    [
      { label: "https://a.com", start: 6 },
      { label: "http://b.com/x?y=1", start: text.indexOf("http://b.com") },
    ],
  )
})

test("rejects credentialed and unsupported URLs", () => {
  assert.deepEqual([...webLinks("https://user:pw@evil.com ftp://example.com www.example.com")], [])
  assert.equal(webAddress("javascript:alert(1)"), undefined)
  assert.equal(webAddress(""), undefined)
  assert.equal(webAddress("HTTPS://X.COM")?.hostname, "x.com")
})
