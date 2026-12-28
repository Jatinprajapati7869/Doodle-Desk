const fs = require("node:fs/promises")
const { existsSync } = require("node:fs")
const { join, basename, extname } = require("node:path")
const { directory, atomic } = require("./projects.cjs")

const BUILTIN_DIR = join(__dirname, "agent-skills")
const PRESETS_DIR = join(__dirname, "presets")
const SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,80}$/i

const NATIVE_META = {
  "product-cutout-ad": {
    category: "Product",
    repo: "doodle-desk/native",
    license: "AGPL-3.0-only",
  },
  "doodle-callouts": {
    category: "Motion",
    repo: "doodle-desk/native",
    license: "AGPL-3.0-only",
  },
  "lottie-motion": {
    category: "Motion",
    repo: "doodle-desk/native",
    license: "AGPL-3.0-only",
  },
  "local-voiceover-captions": {
    category: "Captions",
    repo: "doodle-desk/native",
    license: "AGPL-3.0-only",
  },
}

function parseFrontmatter(text, fallbackSlug) {
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  let name = fallbackSlug
  let description = ""
  if (fm) {
    const block = fm[1]
    const n = block.match(/^name:\s*["']?(.+?)["']?\s*$/m)
    const d = block.match(/^description:\s*["']?(.+?)["']?\s*$/m)
    if (n) name = n[1].trim()
    if (d) description = d[1].trim()
    if (!description) {
      const multi = block.match(
        /^description:\s*[>|]-?\r?\n((?:[ \t]+.+\r?\n?)+)/m
      )
      if (multi)
        description = multi[1]
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .join(" ")
    }
  }
  if (!description) {
    const body = fm ? text.slice(fm[0].length) : text
    const line = body
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith("#") && !l.startsWith("```"))
    description = (line || "").slice(0, 180)
  }
  return { name, description }
}

async function readBuiltinSources() {
  try {
    const list = JSON.parse(
      await fs.readFile(join(BUILTIN_DIR, "sources.json"), "utf8")
    )
    return new Map(list.map((item) => [item.slug, item]))
  } catch {
    return new Map()
  }
}

async function scanSkillsDir(dir, builtin, sources) {
  if (!existsSync(dir)) return []
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
  const out = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !SLUG_RE.test(entry.name)) continue
    const file = join(dir, entry.name, "SKILL.md")
    try {
      const stat = await fs.lstat(file)
      if (!stat.isFile()) continue
      const content = await fs.readFile(file, "utf8")
      const { name, description } = parseFrontmatter(content, entry.name)
      const meta = sources.get(entry.name) || NATIVE_META[entry.name]
      out.push({
        slug: entry.name,
        name,
        description,
        category: builtin ? meta?.category || "Creative" : "Custom",
        source: builtin ? meta?.repo || "doodle-desk/native" : "local",
        license: builtin ? meta?.license || "AGPL-3.0-only" : "custom",
        builtin,
        bytes: Buffer.byteLength(content, "utf8"),
      })
    } catch {
      /* Skip folders without a readable SKILL.md */
    }
  }
  return out
}

async function listAgentSkills(libraryRoot) {
  const sources = await readBuiltinSources()
  const built = await scanSkillsDir(BUILTIN_DIR, true, sources)
  const custom = libraryRoot
    ? await scanSkillsDir(join(libraryRoot, "Skills"), false, sources)
    : []
  const bySlug = new Map()
  for (const item of built) bySlug.set(item.slug, item)
  // Custom skills with the same slug override built-in ones.
  for (const item of custom) bySlug.set(item.slug, item)
  return [...bySlug.values()].sort(
    (a, b) =>
      Number(a.builtin) - Number(b.builtin) ||
      a.category.localeCompare(b.category) ||
      a.name.localeCompare(b.name)
  )
}

async function readAgentSkill(libraryRoot, slug) {
  if (typeof slug !== "string" || !SLUG_RE.test(slug))
    throw Error("Unknown agent skill.")
  const sources = await readBuiltinSources()
  const candidates = [
    ...(libraryRoot ? [[join(libraryRoot, "Skills", slug), false]] : []),
    [join(BUILTIN_DIR, slug), true],
  ]
  for (const [dir, builtin] of candidates) {
    const file = join(dir, "SKILL.md")
    if (!existsSync(file)) continue
    const content = await fs.readFile(file, "utf8")
    const { name, description } = parseFrontmatter(content, slug)
    const meta = sources.get(slug) || NATIVE_META[slug]
    const extras = []
    for (const sub of ["references", "assets", "templates", "scripts"]) {
      const p = join(dir, sub)
      if (existsSync(p)) {
        const files = await fs.readdir(p).catch(() => [])
        for (const f of files) extras.push(sub + "/" + f)
      }
    }
    return {
      slug,
      name,
      description,
      category: builtin ? meta?.category || "Creative" : "Custom",
      source: builtin ? meta?.repo || "doodle-desk/native" : "local",
      license: builtin ? meta?.license || "AGPL-3.0-only" : "custom",
      builtin,
      extras,
      content,
    }
  }
  throw Error("Agent skill not found: " + slug)
}

async function copySafeTree(src, dest, budget = { files: 0, bytes: 0 }) {
  const entries = await fs.readdir(src, { withFileTypes: true })
  for (const entry of entries) {
    if (
      entry.name.startsWith(".") ||
      ["node_modules", "__pycache__"].includes(entry.name)
    )
      continue
    const from = join(src, entry.name)
    const to = join(dest, entry.name)
    const stat = await fs.lstat(from)
    if (stat.isSymbolicLink()) continue
    if (stat.isDirectory()) {
      await fs.mkdir(to)
      await copySafeTree(from, to, budget)
    } else if (stat.isFile()) {
      budget.files += 1
      budget.bytes += stat.size
      if (budget.files > 200 || budget.bytes > 10 * 1024 * 1024)
        throw Error("Skill folder exceeds the 10 MB / 200 file limit.")
      await fs.copyFile(from, to)
    }
  }
}

async function importAgentSkill(libraryRoot, sourceDir) {
  if (!libraryRoot) throw Error("Library unavailable.")
  const stat = await fs.lstat(sourceDir).catch(() => null)
  if (!stat?.isDirectory()) throw Error("Choose a folder containing SKILL.md.")
  const skillFile = join(sourceDir, "SKILL.md")
  if (!existsSync(skillFile))
    throw Error("Selected folder does not contain a SKILL.md file.")
  const content = await fs.readFile(skillFile, "utf8")
  const rawSlug = basename(sourceDir)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
  const slug = SLUG_RE.test(rawSlug) ? rawSlug : "custom-skill"
  const skillsRoot = await directory(join(libraryRoot, "Skills"))
  const dest = join(skillsRoot, slug)
  // Reserve only the custom folder. A matching built-in can still be overridden.
  try {
    await fs.mkdir(dest)
  } catch (error) {
    if (error.code !== "EEXIST") throw error
    throw Error(
      `A custom skill named "${slug}" already exists. Rename the folder before importing it.`
    )
  }
  try {
    await copySafeTree(sourceDir, dest)
  } catch (error) {
    await fs.rm(dest, { recursive: true, force: true, maxRetries: 4 })
    throw error
  }
  const { name, description } = parseFrontmatter(content, slug)
  return {
    slug,
    name,
    description,
    category: "Custom",
    source: "local",
    license: "custom",
    builtin: false,
    bytes: Buffer.byteLength(content, "utf8"),
  }
}

async function removeAgentSkill(libraryRoot, slug) {
  if (!libraryRoot || typeof slug !== "string" || !SLUG_RE.test(slug))
    throw Error("Invalid skill.")
  const target = join(libraryRoot, "Skills", slug)
  if (!existsSync(target)) throw Error("Custom skill not found.")
  await fs.rm(target, { recursive: true, force: true, maxRetries: 4 })
  return true
}

function sanitizeCaptionCss(css, preset) {
  // Strip local @font-face declarations referencing unbundled font files,
  // scale font-size relative to the composition clip, and scope under .cap-<preset>.
  const stripped = css.replace(/@font-face\s*\{[\s\S]*?\}/gi, "").trim()
  const fallback =
    "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
  const patched = stripped
    .replace(
      /font-family\s*:\s*([^;]+);/gi,
      (_, val) => `font-family: ${val.trim()}, ${fallback};`
    )
    .replace(/font-size\s*:\s*\d+(?:\.\d+)?px\s*;/gi, "font-size: inherit;")
  // Prefix top-level selectors with .cap-<preset>
  return patched.replace(
    /(^|\})\s*([^{}@]+)\{/g,
    (match, brace, selector) => {
      const scoped = selector
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => `.cap-${preset} ${s}`)
        .join(", ")
      return `${brace}\n${scoped} {`
    }
  )
}

async function buildCaptionsStylesheet() {
  const dir = join(PRESETS_DIR, "captions")
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".css")).sort()
  const chunks = [
    "/* Doodle Desk Caption Presets (adapted from pycaps, MIT License) */",
    "[class*='cap-'] { display: inline-flex; flex-wrap: wrap; justify-content: center; gap: 0.22em; line-height: 1.15; }",
    "[class*='cap-'] .word { display: inline-block; }",
  ]
  for (const file of files) {
    const preset = basename(file, ".css")
    const css = await fs.readFile(join(dir, file), "utf8")
    chunks.push(
      `/* preset: ${preset} */\n` + sanitizeCaptionCss(css, preset)
    )
  }
  return chunks.join("\n\n") + "\n"
}

async function buildGlTransitionsRuntime() {
  const dir = join(PRESETS_DIR, "transitions")
  const files = (await fs.readdir(dir))
    .filter((f) => f.endsWith(".glsl"))
    .sort()
  const shaders = {}
  for (const file of files) {
    const name = basename(file, ".glsl")
    shaders[name] = await fs.readFile(join(dir, file), "utf8")
  }
  return `/* Doodle Desk Deterministic WebGL Transitions (shaders from gl-transitions, MIT License) */
(function (global) {
  const SHADERS = ${JSON.stringify(shaders)};
  const VERT = "attribute vec2 _p; varying vec2 _uv; void main() { gl_Position = vec4(_p, 0.0, 1.0); _uv = vec2(0.5, 0.5) * (_p + vec2(1.0, 1.0)); }";
  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s) || "GLSL error");
    return s;
  }
  function createTexture(gl, source, unit) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    return tex;
  }
  const cache = new WeakMap();
  function render(canvas, fromSource, toSource, name, progress) {
    const glsl = SHADERS[name] || SHADERS.CrossZoom || Object.values(SHADERS)[0];
    const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, premultipliedAlpha: false });
    if (!gl) return false;
    let entry = cache.get(canvas);
    if (!entry || entry.name !== name) {
      const frag = "precision highp float; varying vec2 _uv; uniform sampler2D from, to; uniform float progress, ratio, _fromR, _toR; vec4 getFromColor(vec2 uv){return texture2D(from, uv);} vec4 getToColor(vec2 uv){return texture2D(to, uv);}\\n" + glsl + "\\nvoid main(){gl_FragColor=transition(_uv);}";
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, frag));
      gl.linkProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,-1,4,4,-1]), gl.STATIC_DRAW);
      entry = { name, prog, buf };
      cache.set(canvas, entry);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(entry.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, entry.buf);
    const loc = gl.getAttribLocation(entry.prog, "_p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const t0 = createTexture(gl, fromSource, 0);
    const t1 = createTexture(gl, toSource, 1);
    gl.uniform1i(gl.getUniformLocation(entry.prog, "from"), 0);
    gl.uniform1i(gl.getUniformLocation(entry.prog, "to"), 1);
    gl.uniform1f(gl.getUniformLocation(entry.prog, "progress"), Math.max(0, Math.min(1, progress)));
    gl.uniform1f(gl.getUniformLocation(entry.prog, "ratio"), canvas.width / Math.max(1, canvas.height));
    gl.uniform1f(gl.getUniformLocation(entry.prog, "_fromR"), (fromSource.naturalWidth || fromSource.videoWidth || canvas.width) / Math.max(1, fromSource.naturalHeight || fromSource.videoHeight || canvas.height));
    gl.uniform1f(gl.getUniformLocation(entry.prog, "_toR"), (toSource.naturalWidth || toSource.videoWidth || canvas.width) / Math.max(1, toSource.naturalHeight || toSource.videoHeight || canvas.height));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteTexture(t0);
    gl.deleteTexture(t1);
    return true;
  }
  global.GLTransition = { list: () => Object.keys(SHADERS), render };
})(window);
`
}

async function listPresets() {
  const readNames = async (sub, ext) =>
    (await fs.readdir(join(PRESETS_DIR, sub)).catch(() => []))
      .filter((f) => extname(f) === ext)
      .map((f) => basename(f, ext))
      .sort()
  const platforms = {}
  for (const name of await readNames("platforms", ".json")) {
    platforms[name] = JSON.parse(
      await fs.readFile(join(PRESETS_DIR, "platforms", name + ".json"), "utf8")
    )
  }
  return {
    platforms,
    captions: await readNames("captions", ".css"),
    transitions: await readNames("transitions", ".glsl"),
    runtimes: ["rough", "lottie", "captions", "gl-transitions"],
  }
}

async function installRuntime(videoDir, name) {
  const libDir = await directory(join(videoDir, "lib"))
  if (name === "rough") {
    const src = require.resolve("roughjs/bundled/rough.js")
    const dest = join(libDir, "rough.js")
    await fs.copyFile(src, dest)
    return { name, file: "lib/rough.js", tag: '<script src="lib/rough.js"></script>' }
  }
  if (name === "lottie") {
    const src = require.resolve("lottie-web/build/player/lottie.min.js")
    const dest = join(libDir, "lottie.min.js")
    await fs.copyFile(src, dest)
    return {
      name,
      file: "lib/lottie.min.js",
      tag: '<script src="lib/lottie.min.js"></script>',
    }
  }
  if (name === "captions") {
    const css = await buildCaptionsStylesheet()
    const dest = join(libDir, "captions.css")
    await atomic(dest, css)
    return {
      name,
      file: "lib/captions.css",
      tag: '<link rel="stylesheet" href="lib/captions.css">',
    }
  }
  if (name === "gl-transitions") {
    const js = await buildGlTransitionsRuntime()
    const dest = join(libDir, "gl-transitions.js")
    await atomic(dest, js)
    return {
      name,
      file: "lib/gl-transitions.js",
      tag: '<script src="lib/gl-transitions.js"></script>',
    }
  }
  throw Error(
    "Unknown runtime. Choose rough, lottie, captions, or gl-transitions."
  )
}

module.exports = {
  listAgentSkills,
  readAgentSkill,
  importAgentSkill,
  removeAgentSkill,
  listPresets,
  installRuntime,
  buildCaptionsStylesheet,
  buildGlTransitionsRuntime,
}
