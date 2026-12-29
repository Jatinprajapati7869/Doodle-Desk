const releases = "https://github.com/Jatinprajapati7869/Doodle-Desk/releases"
const asset = "Doodle-Desk-mac-arm64.zip"

function manifest(version, sha256, size) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("Expected a stable version")
  return {
    currentRelease: version,
    releases: [
      {
        version,
        updateTo: {
          version,
          name: "Doodle Desk " + version,
          pub_date: new Date().toISOString(),
          notes: "See GitHub Releases for changes.",
          url: releases + "/download/v" + version + "/" + asset,
          sha256,
          size,
        },
      },
    ],
  }
}

// Squirrel verifies the update against this app’s signature and applies it on
// normal quit. Never force a restart while a render or agent could be running.
// The feed only exists for macOS. Windows builds open the Releases page.
function updates(
  { autoUpdater, dialog, shell },
  enabled,
  platform = process.platform
) {
  if (platform !== "darwin" || !enabled)
    return {
      label: "View Releases…",
      click: () => shell.openExternal(releases),
    }
  const label = "Check for Updates…"
  let status = "idle"
  let requested = false
  function finish(next) {
    status = next
    if (requested) {
      const message = {
        ready: "Doodle Desk will update the next time you quit.",
        current: "Doodle Desk is up to date.",
        error: "Couldn’t check for updates. Try again later.",
      }[next]
      void dialog.showMessageBox({ message, buttons: ["OK"] })
    }
    requested = false
  }
  function check(manual) {
    requested ||= manual
    if (status === "checking") return
    if (status === "ready") return finish("ready")
    status = "checking"
    try {
      autoUpdater.checkForUpdates()
    } catch {
      finish("error")
    }
  }
  autoUpdater.on("error", () => finish("error"))
  autoUpdater.on("update-not-available", () => finish("current"))
  autoUpdater.on("update-downloaded", () => finish("ready"))
  autoUpdater.setFeedURL({
    url: releases + "/latest/download/releases.json",
    serverType: "json",
  })
  check(false)
  return { label, click: () => check(true) }
}
// If somebody opens the app on the image, let them finish the install
// before creating a window. Electron restarts the new copy on success.
function offerInstall({ app, dialog }) {
  const choice = dialog.showMessageBoxSync({
    type: "question",
    message: "Move Doodle Desk to Applications?",
    detail:
      "Doodle Desk will reopen from Applications so you can eject the disk image.",
    buttons: ["Move to Applications", "Continue Here"],
    defaultId: 0,
    cancelId: 1,
  })
  if (choice !== 0) return false
  let conflict = false
  try {
    if (
      app.moveToApplicationsFolder({
        conflictHandler: () => {
          conflict = true
          return false
        },
      })
    )
      return true
    if (!conflict) return false
  } catch {
    // Finder can handle permissions and replacements explicitly.
  }
  dialog.showMessageBoxSync({
    type: "info",
    message: conflict
      ? "Doodle Desk is already in Applications"
      : "Doodle Desk couldn’t move to Applications",
    detail:
      "To finish installing, quit Doodle Desk and drag it to Applications in Finder.",
    buttons: ["Continue Here"],
  })
  return false
}
module.exports = { manifest, asset, updates, offerInstall, releases }