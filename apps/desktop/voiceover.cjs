const fs = require("node:fs/promises")
const { join } = require("node:path")
const { createHash } = require("node:crypto")
const { execFile } = require("node:child_process")
const { promisify } = require("node:util")
const { probe } = require("./projects.cjs")
const { toolPath } = require("./platform.cjs")

const execFileAsync = promisify(execFile)

const VOICES = [
  { id: "af_heart", name: "Heart (Warm, US Female)" },
  { id: "af_bella", name: "Bella (Bright, US Female)" },
  { id: "af_nova", name: "Nova (Crisp, US Female)" },
  { id: "am_adam", name: "Adam (Clear, US Male)" },
  { id: "am_michael", name: "Michael (Deep, US Male)" },
  { id: "bf_emma", name: "Emma (UK Female)" },
  { id: "bm_george", name: "George (UK Male)" },
]

let cachedModel = null

async function loadKokoro() {
  if (cachedModel) return cachedModel
  const { KokoroTTS } = await import("kokoro-js")
  cachedModel = await KokoroTTS.from_pretrained(
    "onnx-community/Kokoro-82M-v1.0-ONNX",
    { dtype: "q8" }
  )
  return cachedModel
}

async function generateVoiceover({ dir, text, voice = "af_heart", testing = false }) {
  const clean = String(text || "").trim()
  if (!clean || clean.length > 2000)
    throw Error("Enter voiceover narration between 1 and 2000 characters.")
  const chosen = voice === "" ? VOICES[0].id : voice
  if (!VOICES.some((v) => v.id === chosen))
    throw Error(`Unknown voice "${chosen}". Choose one of: ${VOICES.map((v) => v.id).join(", ")}`)
  const assetsDir = join(dir, "assets")
  await fs.mkdir(assetsDir, { recursive: true })
  const hash = createHash("sha256")
    .update(chosen + "\0" + clean)
    .digest("hex")
    .slice(0, 64)
  const media = hash + ".wav"
  const outPath = join(assetsDir, media)

  if (testing || process.env.CHOP_TEST === "1") {
    // Deterministic local cadence tone for offline automated verification.
    const words = clean.split(/\s+/).filter(Boolean).length
    const seconds = Math.max(1.2, Math.min(30, +(words / 2.6).toFixed(2)))
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        `sine=frequency=220:sample_rate=24000:duration=${seconds}`,
        "-af",
        "volume=0.2,afade=t=in:d=0.05,afade=t=out:st=" +
          Math.max(0, seconds - 0.08) +
          ":d=0.08",
        outPath,
      ],
      { env: { ...process.env, PATH: toolPath() }, windowsHide: true }
    )
  } else {
    const tts = await loadKokoro()
    const audio = await tts.generate(clean, { voice: chosen })
    await audio.save(outPath)
  }
  const info = await probe(outPath).catch(() => ({ duration: 0, hasAudio: true }))
  return {
    media,
    name: "Voiceover (" + chosen + ").wav",
    mime: "audio/wav",
    voice: chosen,
    duration: info.duration || 0,
    hasAudio: true,
  }
}

module.exports = { VOICES, generateVoiceover }
