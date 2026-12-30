const { join } = require("node:path")
const fs = require("node:fs/promises")
const { spawn } = require("node:child_process")
const { mediaName, directory, atomic, videoAssets } = require("./projects.cjs")
const {
  aiCacheDir,
  loadTransformers,
  loadPipeline,
  abortError,
  throwIfAborted,
} = require("./local-ai.cjs")

const MODEL = process.env.DOODLE_WHISPER_MODEL || "Xenova/whisper-base"
// Approximate download size of the quantized Xenova/whisper-base files, used
// only to turn Transformers.js byte callbacks into a percentage.
const MODEL_BYTES = 80_000_000
let speech

function ffmpegPath() {
  const platform = require("./platform.cjs")
  return (
    platform.findTool("ffmpeg") ||
    (process.platform === "win32"
      ? join(platform.mediaBin, "ffmpeg.exe")
      : "ffmpeg")
  )
}

function audioSamples(file, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      ffmpegPath(),
      [
        "-v",
        "error",
        "-nostdin",
        "-i",
        file,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-f",
        "s16le",
        "-acodec",
        "pcm_s16le",
        "-",
      ],
      { windowsHide: true, signal, stdio: ["ignore", "pipe", "pipe"] }
    )
    const chunks = []
    let detail = ""
    child.stdout.on("data", (chunk) => chunks.push(chunk))
    child.stderr.on("data", (chunk) => {
      detail = (detail + chunk).slice(-1000)
    })
    child.on("error", (cause) => {
      reject(signal?.aborted ? abortError() : Error(cause.message))
    })
    child.on("close", (code) => {
      if (signal?.aborted) return reject(abortError())
      if (code !== 0)
        return reject(
          Error(detail.trim() || "Couldn’t read the audio from this clip.")
        )
      const data = Buffer.concat(chunks)
      const samples = new Float32Array(Math.floor(data.length / 2))
      for (let i = 0; i < samples.length; i++)
        samples[i] = data.readInt16LE(i * 2) / 32768
      resolve(samples)
    })
  })
}

async function loadSpeech(signal, progress) {
  const tf = await loadTransformers()
  throwIfAborted(signal)
  const files = new Map()
  let last = -1
  const onProgress = (event) => {
    if (signal?.aborted) {
      const error = abortError()
      error.duringDownload = true
      throw error
    }
    if (event.status !== "progress" || !event.file) return
    if (typeof event.loaded === "number")
      files.set(event.file, Math.max(files.get(event.file) || 0, event.loaded))
    let loaded = 0
    for (const bytes of files.values()) loaded += bytes
    const percent = Math.max(
      0,
      Math.min(99, Math.floor((loaded / MODEL_BYTES) * 100))
    )
    if (percent !== last) {
      last = percent
      progress?.(percent)
    }
  }
  try {
    const pipeline = await loadPipeline(
      tf,
      "automatic-speech-recognition",
      MODEL,
      { dtype: "q8", progress_callback: onProgress },
      signal
    )
    return { tf, pipeline }
  } catch (error) {
    if (error?.duringDownload)
      await fs
        .rm(join(aiCacheDir(), ...MODEL.split("/")), {
          recursive: true,
          force: true,
        })
        .catch(() => {})
    throw error
  }
}

async function speechModel(signal, progress) {
  if (!speech) {
    speech = loadSpeech(signal, progress).catch((error) => {
      speech = null
      throw error
    })
  }
  const model = await speech
  throwIfAborted(signal)
  progress?.(null)
  return model
}

async function detectLanguage(tf, pipeline, samples) {
  const config = pipeline.model.generation_config || {}
  const languages = config.lang_to_id || {}
  if (
    !config.is_multilingual ||
    !Object.keys(languages).length ||
    !config.decoder_start_token_id
  )
    return undefined
  const features = await pipeline.processor(samples.subarray(0, 16000 * 30))
  try {
    const decoder_input_ids = new tf.Tensor(
      "int64",
      BigInt64Array.from([BigInt(config.decoder_start_token_id)]),
      [1, 1]
    )
    const output = await pipeline.model({
      input_features: features.input_features,
      decoder_input_ids,
    })
    const logits = output.logits?.data
    if (!logits) return undefined
    let best = -Infinity
    let language
    for (const [token, id] of Object.entries(languages)) {
      if (logits[id] > best) {
        best = logits[id]
        language = token.replace(/^<\|/, "").replace(/\|>$/, "")
      }
    }
    return language
  } finally {
    features.input_features?.dispose?.()
  }
}

async function transcript(record, media, signal, progress) {
  if (
    !mediaName.test(media) ||
    !videoAssets(record.video).some((a) => a.media === media && !a.reference)
  )
    throw Error("Select a source clip.")
  const file = join(
    await directory(join(record.dir, "Transcripts")),
    media + ".json"
  )
  if ((await fs.lstat(file).catch(() => null))?.isFile())
    return JSON.parse(await fs.readFile(file, "utf8"))
  try {
    const samples = await audioSamples(join(record.dir, "assets", media), signal)
    if (!samples.length) throw Error("No speech detected.")
    const { tf, pipeline } = await speechModel(signal, progress)
    const language = await detectLanguage(tf, pipeline, samples).catch(
      () => undefined
    )
    throwIfAborted(signal)
    const result = await pipeline(samples, {
      ...(language && { language }),
      task: "transcribe",
      return_timestamps: "word",
      chunk_length_s: 30,
      stride_length_s: 5,
    })
    throwIfAborted(signal)
    const words = []
    for (const chunk of result.chunks || []) {
      const text = String(chunk.text ?? "").trim()
      if (!text) continue
      const [from, to] = chunk.timestamp || []
      const start = Number.isFinite(from) ? from : words.at(-1)?.end ?? 0
      let end = Number.isFinite(to) ? to : start + 0.2
      if (!(end > start)) end = start + 0.2
      words.push({ text, start, end })
    }
    if (!words.length) throw Error("No speech detected.")
    await atomic(file, words)
    return words
  } finally {
    progress?.(null)
  }
}
module.exports = { transcript }
