const { join } = require("node:path")
const { existsSync } = require("node:fs")

const bin = join(__dirname, "media/bin")
const python = join(__dirname, "media/downloader/bin/python3.13")

// Only change Chop's own process and its children. Agents can use the same
// tools by name. HyperFrames also supports explicit binary paths.
function configureMedia(app, testing) {
  if (process.platform === "win32") {
    const { mediaBin, toolPath } = require("./platform.cjs")
    process.env.PATH = mediaBin + ";" + toolPath()
    for (const tool of ["ffmpeg", "ffprobe"]) {
      const file = join(mediaBin, tool + ".exe")
      if (existsSync(file))
        process.env["HYPERFRAMES_" + tool.toUpperCase() + "_PATH"] = file
    }
    process.env.HYPERFRAMES_CACHE_DIR ||= join(
      app.getPath("userData"),
      "Media Cache"
    )
    // Use a dedicated renderer. Desktop Chrome and Edge can close a
    // capture target mid-export on Windows.
    const renderer = join(__dirname, "media/browser/chrome-headless-shell.exe")
    if (existsSync(renderer)) process.env.HYPERFRAMES_BROWSER_PATH ||= renderer
  } else if (app.isPackaged) {
    process.env.PATH = bin + ":" + process.env.PATH
    process.env.HYPERFRAMES_FFMPEG_PATH = join(bin, "ffmpeg")
    process.env.HYPERFRAMES_FFPROBE_PATH = join(bin, "ffprobe")
    process.env.HYPERFRAMES_WHISPER_PATH = join(bin, "whisper-cli")
    process.env.HYPERFRAMES_CACHE_DIR ||= join(
      app.getPath("userData"),
      "Media Cache"
    )
  }
  process.env.DOODLE_AI_CACHE ||= join(
    app.getPath("userData"),
    "Media Cache",
    "models"
  )
  process.env.DOODLE_TOOLS_DIR ||= join(app.getPath("userData"), "Tools")
  // Leave this unset on a clean Mac. HyperFrames downloads its pinned
  // headless browser on first export and reuses its private cache.
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  if (testing && process.env.CHOP_TEST_MANAGED_BROWSER) {
    delete process.env.HYPERFRAMES_BROWSER_PATH
  } else if (existsSync(chrome)) {
    process.env.HYPERFRAMES_BROWSER_PATH ||= chrome
  }
}
module.exports = { configureMedia, python, bin }
