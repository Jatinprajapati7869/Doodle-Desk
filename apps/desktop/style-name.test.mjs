import assert from "node:assert/strict"
import { test } from "node:test"

import { styleHandle, styleTitle } from "./style-name.mjs"

test("styleTitle removes only one leading hash", () => {
  assert.equal(styleTitle("#Warm Film"), "Warm Film")
  assert.equal(styleTitle("###x"), "##x")
})

test("styleTitle trims and collapses whitespace", () => {
  assert.equal(styleTitle(" Warm Film "), "Warm Film")
  assert.equal(styleTitle(" \t#Warm\t  Film\n"), "Warm Film")
})

test("styleTitle returns an empty string for non-strings", () => {
  assert.equal(styleTitle(null), "")
  assert.equal(styleTitle(42), "")
})

test("styleHandle replaces spaces and trims punctuation", () => {
  assert.equal(styleHandle("Café Noir!"), "Café-Noir")
})

test("styleHandle keeps Unicode letters and numbers, underscores, and hyphens", () => {
  assert.equal(styleHandle("#東京_٣-夜"), "東京_٣-夜")
})

test("styleHandle returns an empty string for only hyphens", () => {
  assert.equal(styleHandle("---"), "")
})
