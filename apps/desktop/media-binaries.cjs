const { join, dirname } = require("node:path")
const { homedir } = require("node:os")
const { existsSync } = require("node:fs")
const fs = require("node:fs/promises")
const { createHash, randomUUID } = require("node:crypto")
const { Readable, Transform } = require("node:stream")
const { pipeline } = require("node:stream/promises")
const { createWriteStream } = require("node:fs")

const YTDLP_VERSION = "2026.12.12"
const YTDLP_ASSETS = {
  "win32/x64": {
    name: "yt-dlp.exe",
    sha256: "4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6",
  },
  "darwin/x64": {
    name: "yt-dlp_macos",
    sha256: "1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619",
  },
  "darwin/arm64": {
    name: "yt-dlp_macos",
    sha256: "1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619",
  },
  "linux/x64": {
    name: "yt-dlp_linux",
    sha256: "57fb976d662123be366065e364f0f4a8924007c2988c7b1ca3b309201333cc7a",
  },
  "linux/arm64": {
    name: "yt-dlp_linux_aarch64",
    sha256: "13bfe554bc33a4c476a57f95484ddc3003a67d57381002ce2193005b84cbb81a",
  },
}

function ytdlpAsset(platform = process.platform, arch = process.arch) {
  return YTDLP_ASSETS[`${platform}/${arch}`] || null
}

function toolsDir() {
  return (
    process.env.DOODLE_TOOLS_DIR ||
    join(homedir(), ".cache", "doodle-desk", "tools")
  )
}

function bundledYtDlp() {
  const file = join(
    __dirname,
    "media",
    "bin",
    process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp"
  )
  return existsSync(file) ? file : null
}

function managedYtDlp() {
  return join(
    toolsDir(),
    `yt-dlp-${YTDLP_VERSION}` + (process.platform === "win32" ? ".exe" : "")
  )
}

async function downloadYtDlp(dest, options = {}) {
  const asset = ytdlpAsset(
    options.platform || process.platform,
    options.arch || process.arch
  )
  if (!asset) throw Error("URL downloading is not supported on this platform.")
  await fs.mkdir(dirname(dest), { recursive: true })
  const temporary =
    dest + "." + randomUUID().slice(0, 8) + ".part"
  try {
    const response = await fetch(
      `https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/${asset.name}`,
      {
        redirect: "follow",
        signal: options.signal,
        headers: { "User-Agent": "Doodle-Desk/" + YTDLP_VERSION },
      }
    )
    if (!response.ok || !response.body)
      throw Error(`Couldn’t download the video downloader (HTTP ${response.status}).`)
    const hash = createHash("sha256")
    let size = 0
    const meter = new Transform({
      transform(chunk, encoding, callback) {
        hash.update(chunk)
        size += chunk.length
        callback(null, chunk)
      },
    })
    await pipeline(
      Readable.fromWeb(response.body),
      meter,
      createWriteStream(temporary, { mode: 0o755 })
    )
    if (size < 1024 * 1024)
      throw Error("The downloaded video downloader was incomplete.")
    if (hash.digest("hex") !== asset.sha256)
      throw Error("The downloaded video downloader failed its checksum.")
    await fs.rename(temporary, dest)
    if (process.platform !== "win32")
      await fs.chmod(dest, 0o755).catch(() => {})
    return dest
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => {})
  }
}

let pending
async function ensureYtDlp(signal) {
  const bundled = bundledYtDlp()
  if (bundled) return bundled
  const dest = managedYtDlp()
  if (existsSync(dest)) return dest
  if (!pending) {
    pending = downloadYtDlp(dest, { signal }).finally(() => {
      pending = null
    })
  }
  return pending
}

module.exports = {
  YTDLP_VERSION,
  ytdlpAsset,
  downloadYtDlp,
  ensureYtDlp,
  bundledYtDlp,
  managedYtDlp,
  toolsDir,
}
