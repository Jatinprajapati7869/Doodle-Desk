const { execFile } = require("node:child_process")
const languages = ["en", "es", "fr", "hi", "zh"]
// Only installed local packages are used. Text is passed through stdin.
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
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.platform === "win32" ? "python" : "python3",
      [
        "-I",
        "-X",
        "utf8",
        "-c",
        `import json,sys
from argostranslate import translate
a,b,lines=json.load(sys.stdin)
langs={l.code:l for l in translate.get_installed_languages()}
model=langs[a].get_translation(langs[b])
print(json.dumps([model.translate(line) for line in lines]))`,
      ],
      { signal, windowsHide: true, timeout: 300000 },
      (err, data) => {
        try {
          if (err) throw err
          resolve(JSON.parse(data))
        } catch {
          reject(
            Error(
              signal.aborted
                ? "Cancelled"
                : "Install Argos Translate and the requested language pack in Python, or enter translated lines manually."
            )
          )
        }
      }
    )
    child.stdin.on("error", () => {})
    child.stdin.end(JSON.stringify([source, target, lines]))
  })
}
module.exports = { translate }
