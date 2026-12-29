const { spawn } = require("node:child_process")
const { join, extname, basename } = require("node:path")
const fs = require("node:fs/promises")
const { existsSync } = require("node:fs")
const { createWriteStream } = require("node:fs")
const { Readable, Transform } = require("node:stream")
const { pipeline } = require("node:stream/promises")
const { randomUUID } = require("node:crypto")
const {
  ensureYtDlp,
  bundledYtDlp,
  managedYtDlp,
} = require("./media-binaries.cjs")
const {
  atomic,
  importAsset,
  mediaName,
  directory,
  clone,
  videoAssets,
} = require("./projects.cjs")

const { styleTitle } = require("./style-name.mjs")
const { links, referenceFrame, cutFrame } = require("./style-media.cjs")
const { suggestions, suggestionFile, dismiss } = require("./suggestions.cjs")
const validId = (id) => /^[0-9a-f-]{36}$/.test(id)
function captionLook(look) {
  if (!look || typeof look !== "object") return
  const allowed = [
    "fontFamily",
    "fontSize",
    "fontWeight",
    "color",
    "letterSpacing",
    "textShadow",
    "textAlign",
    "lineHeight",
    "top",
  ]
  return Object.fromEntries(
    Object.entries(look).filter(
      ([k, v]) => allowed.includes(k) && typeof v === "string" && v.length < 512
    )
  )
}
async function styles(root) {
  const base = await directory(join(root, "Styles"))
  const all = []
  for (const folder of await fs.readdir(base, { withFileTypes: true })) {
    if (!folder.isDirectory() || !validId(folder.name)) continue
    try {
      const dir = join(base, folder.name)
      if (
        !(await fs.lstat(join(dir, "style.json"))).isFile() ||
        !(await fs.lstat(join(dir, "style.md"))).isFile()
      )
        continue
      const data = JSON.parse(
        await fs.readFile(join(dir, "style.json"), "utf8")
      )
      if (
        data.id !== folder.name ||
        typeof data.name !== "string" ||
        !data.assets.every((a) => mediaName.test(a.media))
      )
        continue
      if (data.displayName) data.displayName = styleTitle(data.displayName)
      data.links = links(data.links ?? data.assets.map((a) => a.url))
      data.look = captionLook(data.look)
      data.detail = await fs.readFile(join(dir, "style.md"), "utf8")
      all.push(data)
    } catch {
      /* Leave incomplete or externally edited folders intact. */
    }
  }
  return all.sort((a, b) => a.name.localeCompare(b.name))
}
async function storeStyle(library, input, sources) {
  const all = await styles(library.root)
  const name = input.name.trim(),
    detail = input.detail.trim()
  if (!/^[\p{L}\p{N}_-]{1,48}$/u.test(name))
    throw Error(
      "Use letters, numbers, spaces, underscores or hyphens in the style name."
    )
  if (
    all.some(
      (s) => s.id !== input.id && s.name.toLowerCase() === name.toLowerCase()
    )
  )
    throw Error("This style name is already in use.")
  const old = all.find((s) => s.id === input.id)
  const { videoId, key } = input.proposal || {}
  let suggestion
  if (input.proposal) {
    suggestion = (await suggestions(library, videoId)).find(
      (s) => s.key === key
    )
    if (
      !suggestion ||
      suggestion.operation === "remove" ||
      suggestion.id !== input.id ||
      (input.version && input.version !== old?.version)
    )
      throw Error(
        "This suggestion has changed. Review the latest version before saving."
      )
  }
  if (suggestion?.id && (input.project || undefined) !== suggestion.project)
    throw Error("The style’s project has changed. Refresh and review again.")
  if (input.project && !library.pools.has(input.project))
    throw Error("Unavailable project.")
  const id = old?.id ?? randomUUID()
  const dir = await directory(join(library.root, "Styles", id))
  const folder = await directory(join(dir, "Assets"))
  const source = old
  const assets = (source?.assets ?? []).filter(
    (a) => !input.removed?.includes(a.id)
  )
  const extra = {
    links: links(
      input.links ?? [
        ...(suggestion?.links ?? old?.links ?? []),
        ...input.assets.map((a) => a.url),
      ]
    ),
    community: old?.community ?? input.community,
    originVideo: old?.originVideo || videoId || input.originVideo,
    summary: input.summary ?? suggestion?.summary ?? old?.summary,
    look: captionLook(input.look),
    sample: input.sample,
    displayName: styleTitle(input.displayName) || undefined,
    project: input.project,
  }
  for (const a of suggestion?.assets || []) {
    if (
      input.removed?.includes(a.id) ||
      assets.some((v) => v.media === a.media)
    )
      continue
    const path = await suggestionFile(library, videoId, a.media)
    if (!path) throw Error("Missing suggested image. Refresh and try again.")
    await clone(path, join(folder, a.media))
    const file = { ...a }
    delete file.src
    assets.push(file)
  }
  for (const a of input.assets) {
    if (assets.some((v) => v.id === a.id)) continue
    if (links(a.url).length && a.mime?.startsWith("video/")) {
      // Keep only a small still alongside the source URL. The user's own
      // downloaded copy remains available in its original project or draft.
      const record =
        library.records.get(extra.originVideo) ??
        [...library.records.values()].find((r) =>
          videoAssets(r.video).some((v) => v.media === a.media)
        )
      const capture = (root, media) =>
        referenceFrame(folder, root, media, a).catch(() => undefined)
      const still =
        (a.media &&
          record &&
          (await capture(join(record.dir, "assets"), a.media))) ||
        (a.download &&
          (await capture(join(library.root, "Downloads"), a.download)))
      if (still) assets.push(still)
      continue
    }
    if (sources[a.id]) assets.push(await importAsset(a, sources[a.id], folder))
    else if (a.download && mediaName.test(a.download)) {
      await clone(
        join(library.root, "Downloads", a.download),
        join(folder, a.download)
      )
      assets.push({ ...a, media: a.download })
    } else if (
      a.media &&
      mediaName.test(a.media) &&
      !assets.some((v) => v.media === a.media)
    ) {
      const r = [...library.records.values()].find((r) =>
        videoAssets(r.video).some((v) => v.media === a.media)
      )
      const pool = [library.globalMedia, ...library.pools.values()].find((p) =>
        p.items.has(a.media)
      )
      const source = r
        ? join(r.dir, "assets", a.media)
        : pool
          ? join(pool.dir, "Assets", a.media)
          : null
      if (!source) throw Error("Missing style reference")
      await clone(source, join(folder, a.media))
      assets.push(a)
    }
  }
  if (input.cover === "cut") {
    const frame = await cutFrame(
      folder,
      library.records.get(videoId || input.originVideo || extra.originVideo)
    ).catch(() => null)
    if (!frame)
      throw Error("Couldn’t capture this cut. Choose another preview.")
    if (!assets.some((a) => a.media === frame.media)) assets.push(frame)
    extra.cover = frame.media
  }
  if (!detail && !assets.length && !extra.links.length)
    throw Error("Add instructions or attach a file.")
  extra.version = randomUUID()
  const reference = assets.find((a) => a.id === input.cover)
  extra.cover ??=
    reference?.media ||
    (input.cover === undefined ? suggestion?.cover : null) ||
    "none"
  if (input.cover === "keep" && source?.cover && mediaName.test(source.cover)) {
    extra.cover = source.cover
  }
  await atomic(join(dir, "style.md"), detail)
  await atomic(join(dir, "style.json"), {
    name,
    id,
    assets,
    ...extra,
  })
  if (suggestion) await dismiss(library, videoId, key).catch(() => {})
  return { id, name, detail, assets, ...extra }
}

const MEDIA_EXTENSIONS = new Set([
  ".mp4",
  ".mov",
  ".webm",
  ".mkv",
  ".m4v",
  ".m4a",
  ".mp3",
])
const MAX_DOWNLOAD = 4 * 1024 ** 3

function abortedDownload(signal) {
  if (!signal?.aborted) return null
  const error = Error("Cancelled")
  error.name = "AbortError"
  return error
}

function mediaExtensionFromMime(type) {
  return (
    {
      "video/mp4": ".mp4",
      "video/webm": ".webm",
      "video/quicktime": ".mov",
      "video/x-matroska": ".mkv",
      "video/x-m4v": ".m4v",
      "audio/mp4": ".m4a",
      "audio/x-m4a": ".m4a",
      "audio/m4a": ".m4a",
      "audio/mpeg": ".mp3",
      "audio/mp3": ".mp3",
    }[type] || null
  )
}

function mediaExtensionFromDisposition(value) {
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)/i.exec(value || "")
  if (!match) return null
  let name = match[1].trim().replace(/^"|"$/g, "")
  try {
    name = decodeURIComponent(name)
  } catch {}
  const ext = extname(name).toLowerCase()
  return MEDIA_EXTENSIONS.has(ext) ? ext : null
}

// Direct media URLs need no extractor: stream them straight to disk. Pages
// return HTML or another non-media type, so they fall through to yt-dlp.
async function directDownload(link, work, signal) {
  let response
  try {
    response = await fetch(link.href, {
      redirect: "follow",
      signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; DoodleDesk/1.0; +https://github.com/Jatinprajapati7869/Doodle-Desk)",
        Accept: "*/*",
      },
    })
  } catch (error) {
    if (signal?.aborted) throw abortedDownload(signal)
    return null
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel?.().catch(() => {})
    return null
  }
  const type = (response.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase()
  if (/^(text\/|application\/(json|xml|xhtml))/.test(type)) {
    await response.body.cancel().catch(() => {})
    return null
  }
  const length = Number(response.headers.get("content-length") || 0)
  if (length > MAX_DOWNLOAD) {
    await response.body.cancel().catch(() => {})
    throw Error("This video is larger than the 4 GB download limit.")
  }
  let pathName = basename(link.pathname)
  try {
    pathName = decodeURIComponent(pathName)
  } catch {}
  const urlExt = extname(pathName).toLowerCase()
  const ext =
    (MEDIA_EXTENSIONS.has(urlExt) && urlExt) ||
    mediaExtensionFromDisposition(
      response.headers.get("content-disposition") || ""
    ) ||
    mediaExtensionFromMime(type)
  if (!ext) {
    await response.body.cancel().catch(() => {})
    return null
  }
  const name = "video" + ext
  const target = join(work, name)
  let size = 0
  const meter = new Transform({
    transform(chunk, encoding, callback) {
      size += chunk.length
      callback(
        size > MAX_DOWNLOAD
          ? Error("This video is larger than the 4 GB download limit.")
          : null,
        chunk
      )
    },
  })
  try {
    await pipeline(
      Readable.fromWeb(response.body),
      meter,
      createWriteStream(target),
      { signal }
    )
  } catch (error) {
    await fs.rm(target, { force: true }).catch(() => {})
    if (signal?.aborted) throw abortedDownload(signal)
    if (/4 GB/.test(error.message)) throw error
    return null
  }
  if (!size) {
    await fs.rm(target, { force: true }).catch(() => {})
    return null
  }
  return {
    name,
    title: pathName
      ? basename(pathName, extname(pathName))
      : link.hostname,
  }
}

function ffmpegLocation() {
  const platform = require("./platform.cjs")
  if (process.platform === "win32") {
    const exe = join(platform.mediaBin, "ffmpeg.exe")
    if (existsSync(exe)) return exe
  }
  return platform.findTool("ffmpeg")
}

async function resolveDownloader(signal) {
  const { python } = require("./media-tools.cjs")
  const platform = require("./platform.cjs")
  const moduleDir = join(__dirname, "node_modules", "chop-downloader")
  const env = {
    ...process.env,
    PATH: platform.toolPath(),
    PYTHONPATH: moduleDir,
    PYTHONDONTWRITEBYTECODE: "1",
  }
  const native = (command) => ({
    command,
    prefix: [],
    env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
    nodeRuntime: "node:" + process.execPath,
  })
  const bundled = bundledYtDlp()
  if (bundled) return native(bundled)
  if (existsSync(python))
    return {
      command: python,
      prefix: ["-I", "-B", "-m", "yt_dlp"],
      env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
      nodeRuntime: "node:" + process.execPath,
    }
  if (existsSync(join(moduleDir, "yt_dlp")))
    return {
      command: process.platform === "win32" ? "python" : "python3",
      prefix: ["-m", "yt_dlp"],
      env,
      nodeRuntime: "node",
    }
  const managed = managedYtDlp()
  if (existsSync(managed)) return native(managed)
  try {
    return native(await ensureYtDlp(signal))
  } catch (error) {
    if (signal?.aborted) throw abortedDownload(signal)
    throw Error(
      "Couldn’t prepare the video downloader. Check your internet connection and try again, or attach a local file."
    )
  }
}

async function download(root, url, signal) {
  const link = new URL(url)
  if (
    !["http:", "https:"].includes(link.protocol) ||
    link.username ||
    link.password
  )
    throw Error("Use a public video URL.")
  const folder = await directory(join(root, "Downloads"))
  const work = await fs.mkdtemp(join(folder, ".download-"))
  try {
    let name
    let title = ""
    const direct = await directDownload(link, work, signal)
    if (direct) {
      name = direct.name
      title = direct.title
    } else {
      const downloader = await resolveDownloader(signal)
      const ffmpeg = ffmpegLocation()
      const args = [
        "--ignore-config",
        "--no-playlist",
        "--no-cache-dir",
        "--no-progress",
        "--retries",
        "1",
        "--socket-timeout",
        "20",
        "--max-filesize",
        "4G",
        "--no-js-runtimes",
        "--js-runtimes",
        downloader.nodeRuntime,
        ...(ffmpeg ? ["--ffmpeg-location", ffmpeg] : []),
        "-S",
        "vcodec:h264,acodec:aac,ext:mp4:m4a",
        "--merge-output-format",
        "mp4",
        "-o",
        "video.%(ext)s",
        "--print",
        "after_move:%(title)s",
        "--",
        link.href,
      ]
      const child = spawn(
        downloader.command,
        [...downloader.prefix, ...args],
        {
          windowsHide: true,
          cwd: work,
          env: downloader.env,
          signal,
          stdio: ["ignore", "pipe", "pipe"],
        }
      )
      let reason = ""
      child.stdout.on("data", (data) => (title = (title + data).slice(-500)))
      child.stderr.on("data", (data) => (reason = (reason + data).slice(-1200)))
      await new Promise((resolve, reject) => {
        child.on("error", (error) =>
          reject(
            signal?.aborted
              ? abortedDownload(signal)
              : Error(
                  error.code === "ENOENT"
                    ? "Couldn’t start the video downloader. Attach a local file, or upload photos of a product page."
                    : error.message
                )
          )
        )
        child.on("close", (code) =>
          code === 0
            ? resolve()
            : reject(
                signal?.aborted
                  ? abortedDownload(signal)
                  : Error(reason.trim().split("\n").at(-1) || "Video unavailable.")
              )
        )
      })
      name = (await fs.readdir(work)).find((file) =>
        /^video\.(mp4|mov|webm|mkv|m4v|m4a|mp3)$/i.test(file)
      )
      if (!name) throw Error("No supported media file was downloaded.")
    }
    const ext = extname(name)
    const item = await importAsset(
      {
        name: ((title || "").trim().slice(0, 115) || link.hostname) + ext,
        mime:
          {
            ".webm": "video/webm",
            ".mov": "video/quicktime",
            ".m4a": "audio/mp4",
            ".mp3": "audio/mpeg",
            ".mkv": "video/x-matroska",
          }[ext] || "video/mp4",
      },
      { path: join(work, name) },
      folder
    )
    const { media, ...data } = item
    return {
      ...data,
      url: link.href,
      download: media,
      src: "chop://downloads/" + media,
    }
  } finally {
    await fs.rm(work, { recursive: true, force: true })
  }
}
async function changeStyle(library, id, next, trash) {
  const style = (await styles(library.root)).find((s) => s.id === id)
  if (!style || (next !== null && next !== "" && !library.pools.has(next)))
    throw Error("Unavailable style or project")
  const dir = join(library.root, "Styles", style.id)
  if (next === null) return trash(dir)
  const path = join(dir, "style.json")
  const before = JSON.parse(await fs.readFile(path, "utf8"))
  await atomic(path, { ...before, project: next || undefined })
}
async function removeSuggestedStyle(library, videoId, key, trash) {
  const target = (await suggestions(library, videoId)).find(
    (s) => s.key === key
  )
  if (!target?.id || target.operation !== "remove")
    throw Error(
      "This removal suggestion has changed. Refresh and review again."
    )
  await changeStyle(library, target.id, null, trash)
  await dismiss(library, videoId, key).catch(() => {})
}
module.exports = {
  changeStyle,
  styles,
  storeStyle,
  download,
  removeSuggestedStyle,
}
