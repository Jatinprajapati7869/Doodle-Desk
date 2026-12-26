import test from "node:test"
import assert from "node:assert/strict"

const load = async (isWindows) => {
  globalThis.window = { chop: { windows: isWindows } }
  return import(`./src/keybindings.ts?windows=${isWindows}`)
}

test("shortcut maps symbols to Windows keys", async () => {
  const { shortcut } = await load(true)
  assert.equal(shortcut("⌘K"), "Ctrl+K")
  assert.equal(shortcut("⇧⌘N"), "Ctrl+Shift+N")
  assert.equal(shortcut("⌥Return"), "Alt+Enter")
  assert.equal(shortcut("Space"), "Space")
})

test("shortcut leaves Mac shortcuts untouched elsewhere", async () => {
  const { shortcut } = await load(false)
  assert.equal(shortcut("⌘K"), "⌘K")
  assert.equal(shortcut("⇧⌘N"), "⇧⌘N")
  assert.equal(shortcut("⌥Return"), "⌥Return")
  assert.equal(shortcut("Space"), "Space")
})

test("primary uses Ctrl on Windows and Meta elsewhere", async () => {
  const windows = await load(true)
  assert.equal(windows.primary({ metaKey: false, ctrlKey: true }), true)
  assert.equal(windows.primary({ metaKey: true, ctrlKey: false }), false)

  const mac = await load(false)
  assert.equal(mac.primary({ metaKey: true, ctrlKey: false }), true)
  assert.equal(mac.primary({ metaKey: false, ctrlKey: true }), false)
})
