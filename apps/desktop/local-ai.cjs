const { createRequire } = require("node:module")
const { pathToFileURL } = require("node:url")
const { join } = require("node:path")
const { homedir } = require("node:os")
const fs = require("node:fs/promises")

const HUB = "https://huggingface.co/"
const MIRROR = "https://hf-mirror.com/"

let loading
let transformers

function aiCacheDir() {
  return (
    process.env.DOODLE_AI_CACHE ||
    join(
      process.env.HYPERFRAMES_CACHE_DIR ||
        join(homedir(), ".cache", "doodle-desk"),
      "models"
    )
  )
}

// Reuse the ONNX runtime that already ships with kokoro-js, so local speech
// and translation need no extra native package or user-installed runtime.
async function loadTransformers() {
  if (transformers) return transformers
  if (!loading) {
    loading = (async () => {
      const fromKokoro = createRequire(require.resolve("kokoro-js"))
      const entry = fromKokoro.resolve("@huggingface/transformers")
      const module = await import(pathToFileURL(entry).href)
      const tf = module.env ? module : module.default
      tf.env.cacheDir = aiCacheDir()
      tf.env.allowLocalModels = true
      tf.env.allowRemoteModels = true
      transformers = tf
      return tf
    })().catch((error) => {
      loading = null
      throw error
    })
  }
  return loading
}

function abortError() {
  const error = Error("Cancelled")
  error.name = "AbortError"
  return error
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError()
}

function isNetworkError(error) {
  for (let at = error; at; at = at.cause) {
    const text = String(at.message || at.code || at)
    if (
      /fetch failed|network|socket|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|EPROTO|UND_ERR|Could not locate file|HTTP \d{3}/i.test(
        text
      )
    )
      return true
  }
  return false
}

async function loadPipeline(tf, task, model, options = {}, signal) {
  throwIfAborted(signal)
  const primary = (process.env.HF_ENDPOINT || HUB).replace(/\/?$/, "/")
  tf.env.remoteHost = primary
  try {
    return await tf.pipeline(task, model, options)
  } catch (error) {
    if (signal?.aborted) throw abortError()
    if (primary === MIRROR || !isNetworkError(error)) throw error
    // A partial download cannot be resumed by Transformers.js. Drop this
    // model's cache before retrying through the Hugging Face mirror.
    await fs
      .rm(join(tf.env.cacheDir, ...model.split("/")), {
        recursive: true,
        force: true,
      })
      .catch(() => {})
    tf.env.remoteHost = MIRROR
    try {
      return await tf.pipeline(task, model, options)
    } catch (retry) {
      if (signal?.aborted) throw abortError()
      throw retry
    }
  }
}

module.exports = {
  aiCacheDir,
  loadTransformers,
  loadPipeline,
  abortError,
  throwIfAborted,
}
