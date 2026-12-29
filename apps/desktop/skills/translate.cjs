const {
  loadTransformers,
  loadPipeline,
  abortError,
  throwIfAborted,
} = require("../local-ai.cjs")

const languages = ["en", "es", "fr", "hi", "zh"]
const translators = new Map()
const BATCH = 16
const MAX_TOKENS = 192

function modelId(source, target) {
  return `Xenova/opus-mt-${source}-${target}`
}

async function translator(source, target, signal) {
  const id = modelId(source, target)
  let pending = translators.get(id)
  if (!pending) {
    pending = (async () => {
      const tf = await loadTransformers()
      throwIfAborted(signal)
      return loadPipeline(tf, "translation", id, { dtype: "q8" }, signal)
    })().catch((error) => {
      translators.delete(id)
      throw error
    })
    translators.set(id, pending)
  }
  return pending
}

async function translateStage(source, target, lines, signal) {
  const model = await translator(source, target, signal)
  const output = []
  for (let offset = 0; offset < lines.length; offset += BATCH) {
    throwIfAborted(signal)
    const chunk = lines.slice(offset, offset + BATCH)
    const indexes = []
    const input = []
    for (let i = 0; i < chunk.length; i++) {
      if (!String(chunk[i]).trim()) continue
      indexes.push(i)
      input.push(chunk[i])
    }
    if (!input.length) {
      output.push(...chunk)
      continue
    }
    const response = await model(input, { max_new_tokens: MAX_TOKENS })
    const results = Array.isArray(response) ? response : [response]
    const translated = chunk.slice()
    for (let i = 0; i < indexes.length; i++)
      translated[indexes[i]] = String(
        results[i]?.translation_text ?? ""
      ).trim()
    output.push(...translated)
  }
  return output
}

async function translateLines(source, target, lines, signal) {
  if (source !== "en" && target !== "en") {
    const english = await translateStage(source, "en", lines, signal)
    return translateStage("en", target, english, signal)
  }
  return translateStage(source, target, lines, signal)
}

// Local ONNX translation, running in-process through the runtime shipped with
// kokoro-js. Validation stays synchronous so invalid pairs throw immediately.
function translate(lines, pair, signal) {
  const parts = typeof pair === "string" ? pair.split("-") : []
  const [source, target] = parts
  if (
    parts.length !== 2 ||
    !languages.includes(source) ||
    !languages.includes(target) ||
    source === target
  )
    throw Error("Choose a language pair.")
  return (async () => {
    await Promise.resolve()
    if (signal?.aborted) throw abortError()
    try {
      const input = Array.isArray(lines) ? lines.map(String) : []
      return await translateLines(source, target, input, signal)
    } catch (error) {
      if (signal?.aborted || error?.name === "AbortError")
        throw Error("Cancelled")
      throw Error(
        "Couldn’t translate locally. Check your internet connection for the first model download, or enter translated lines manually."
      )
    }
  })()
}
module.exports = { translate }
