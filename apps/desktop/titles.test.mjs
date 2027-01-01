import assert from "node:assert/strict"
import { createRequire } from "node:module"
import test from "node:test"

const require = createRequire(import.meta.url)
const { promptFor } = require("./titles.cjs")

const user = (text, assets = []) => ({ role: "user", text, assets })
const conversation = (messages) => {
  const prompt = promptFor({ messages })
  const match = prompt.match(/<conversation>\n([\s\S]*?)\n<\/conversation>\n\n([\s\S]+)/)
  assert.ok(match)
  assert.match(match[2], /Reply with only a title/)
  return match[1]
}

test("promptFor labels speakers and lists only non-quoted files", () => {
  const messages = [
    user("Cut these", [{ name: "a.mp4" }, { quote: true, name: "skip" }, { name: "b.mp4" }]),
    { role: "assistant", text: "Done", assets: [] },
  ]
  assert.equal(conversation(messages), "User: Cut these\nFiles: a.mp4, b.mp4\n\nAssistant: Done")
})

test("promptFor limits each message separately", () => {
  const text = "x".repeat(3000)
  assert.equal(
    conversation([user(text + "!"), user(text + "?")]),
    "User: " + text + "\n\nUser: " + text,
  )
})

test("promptFor trims only conversations longer than 9000 characters", () => {
  const parts = ["a".repeat(3000), "b".repeat(3000), "c".repeat(2978)]
  const full = parts.map((text) => "User: " + text).join("\n\n")
  assert.equal(full.length, 9000)
  assert.equal(conversation(parts.map((text) => user(text))), full)
  const longer = full + "!"
  assert.equal(
    conversation([user(parts[0]), user(parts[1]), user(parts[2] + "!")]),
    longer.slice(0, 6000) + "\n[…]\n" + longer.slice(-3000),
  )
})
