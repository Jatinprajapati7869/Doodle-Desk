import test from "node:test"
import assert from "node:assert/strict"
import {
  maxImages,
  maxBytes,
  maxSide,
  maxDetail,
  maxLinkChars,
  maxSample,
} from "./community-limits.ts"

test("community caps keep their shared limits", () => {
  assert.equal(maxImages, 3)
  assert.equal(maxBytes, 256 * 1024)
  assert.equal(maxSide, 1280)
  assert.equal(maxDetail, 8000)
  assert.equal(maxLinkChars, 8192)
  assert.equal(maxSample, 2000)
})
