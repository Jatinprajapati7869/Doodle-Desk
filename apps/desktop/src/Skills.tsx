import { useState, useEffect, useRef } from "react"
import {
  Cancel01Icon,
  Film01Icon,
  Search01Icon,
  PlayIcon,
  ArrowLeft01Icon,
  Add01Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import { WorkspacePage } from "./WorkspacePage"
import { allMessages, type Video } from "./library"
import "./skills.css"

export type Skill = {
  id: number
  name: string
  description: string
  group: string
}
export type Result = {
  key?: string
  notes: string[]
  images?: { at: number; src: string }[]
  duration?: number
  width?: number
  height?: number
  mapping?: { from: number; len: number; rate?: number; media: string }[]
}
// Stamp imported videos from the file picker, not during render.
function createdAt() {
  return Date.now()
}
const pairs = [4, 7, 9, 17, 33, 38, 39, 40]
const speech = [3, 8, 22, 47]
const examples: Record<number, string> = {
  8: "Phrase to remove",
  13: "Chapter order, e.g. 2,1",
  17: "Speaker name",
  19: "Trailer title",
  20: "Call to action",
  21: "Words to animate",
  24: "Tracking label",
  28: "Values, e.g. 20,45,80",
  30: "Name and subtitle on separate lines",
  43: "Speaker name",
  44: "Headline and call to action on separate lines",
  45: "Brand label",
  47: "Optional translated lines, one per phrase",
}
const options: Record<number, string[]> = {
  32: ["Warm", "Cool"],
  42: ["9:16", "1:1", "16:9"],
  45: ["Sans", "Serif", "Mono"],
  47: ["en-es", "es-en", "en-fr", "fr-en", "en-hi", "hi-en", "en-zh", "zh-en"],
}
const genres: Record<string, number[]> = {
  General: [50, 1, 49],
  Interview: [2, 3, 17, 22, 36],
  Podcast: [43, 7, 36, 41],
  Tutorial: [29, 21, 28, 22],
  Product: [44, 45, 20, 32],
  Film: [14, 19, 27, 32],
  Shorts: [11, 16, 41, 42],
  Sports: [16, 26, 35, 39],
  Gaming: [16, 15, 21, 40],
  Wedding: [4, 14, 30, 32],
  Comedy: [18, 6, 22, 40],
}
function suggest(brief: string) {
  const q = brief.toLowerCase()
  if (/caption|subtitle/.test(q)) return [22, 47, 49]
  if (/noise|voice|audio|sound/.test(q)) return [37, 36, 38]
  if (/color|grade|look/.test(q)) return [31, 32, 33]
  if (/pause|silence|filler/.test(q)) return [2, 3, 6]
  return genres[
    Object.keys(genres).find((g) =>
      q.includes(g.toLowerCase().replace(/s$/, ""))
    ) || "General"
  ]
}
function errorText(e: unknown) {
  return String(e).split("Error: ").at(-1) || "Unable to finish."
}

export function Skills({
  videos,
  initial,
  close,
  add,
  finish,
}: {
  videos: Video[]
  initial?: string
  close: () => void
  add: (v: Video) => void
  finish: (v: Video) => void
}) {
  const [gpu, setGpu] = useState(false)
  const [director, setDirector] = useState(false),
    [steps, setSteps] = useState<string[]>([])
  const [catalog, setCatalog] = useState<Skill[]>([])
  const [query, search] = useState(""),
    [group, filter] = useState("All"),
    [skill, select] = useState<Skill>()
  const [videoId, setVideo] = useState(initial || videos[0]?.id || "")
  const video = videos.find((v) => v.id === videoId)
  const assets = [
    ...new Map(
      (video ? allMessages(video) : [])
        .flatMap((m) => m.assets)
        .filter(
          (a) => a.media && !a.range && /^(video|audio)\//.test(a.mime || "")
        )
        .map((a) => [a.media, a])
    ).values(),
  ]
  const [source, setSource] = useState(""),
    [second, setSecond] = useState("")
  const [brief, setBrief] = useState(""),
    [genre, setGenre] = useState("Auto")
  const [text, setText] = useState(""),
    [format, setFormat] = useState(""),
    [srt, setSrt] = useState("")
  const [color, setColor] = useState("#ffd451")
  const [params, change] = useState({
    start: 0,
    end: 0,
    strength: 50,
    target: 15,
    keepStart: 0,
    keepEnd: 0,
    x: 50,
    y: 50,
  })
  const [result, show] = useState<Result>(),
    [busy, setBusy] = useState(""),
    [error, warn] = useState("")
  const token = useRef(""),
    pending = useRef(""),
    frame = useRef<HTMLIFrameElement>(null),
    original = useRef<HTMLVideoElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const id = skill?.id || 0
  const available = assets.filter((a) => id === 46 || !a.reference)
  const asset = available.find((a) => a.media === source) || available[0]
  const others = assets.filter((a) => !a.reference && a.media !== asset?.media)
  const other = others.find((a) => a.media === second) || others[0]
  const brand = "desk.brand." + (video?.project || "global")
  const memory = "desk.director." + (video?.project || "global")
  const [saved, setSaved] = useState("")
  const suggestions =
    genre === "Auto"
      ? suggest(brief + " " + (video?.title || "") + " " + (asset?.name || ""))
      : genres[genre]
  useEffect(() => {
    void window.chop
      .skills()
      .then(setCatalog)
      .catch((e) => warn(errorText(e)))
    return () => {
      if (token.current) void window.chop.skillCancel(token.current)
      if (pending.current) void window.chop.skillDiscard(pending.current)
    }
  }, [])
  useEffect(() => {
    if (!result?.key) return
    const handle = (e: MessageEvent) => {
      const el = original.current
      if (
        !el ||
        e.source !== frame.current?.contentWindow ||
        e.data?.type !== "time" ||
        !Number.isFinite(e.data.time)
      )
        return
      let t = e.data.time
      for (const r of result.mapping || []) {
        if (t < r.len) {
          if (r.media !== asset?.media) {
            el.pause()
            return
          }
          const sourceTime = r.from + t * (r.rate ?? 1)
          if (el.playbackRate !== (r.rate ?? 1)) el.playbackRate = r.rate ?? 1
          if (Math.abs(el.currentTime - sourceTime) > 0.08)
            el.currentTime = sourceTime
          if (e.data.paused) el.pause()
          else if (el.paused) {
            el.muted = true
            void el.play().catch(() => {})
          }
          return
        }
        t -= r.len
      }
      el.pause()
    }
    window.addEventListener("message", handle)
    return () => window.removeEventListener("message", handle)
  }, [result, asset?.media])
  function reset() {
    if (pending.current) void window.chop.skillDiscard(pending.current)
    pending.current = ""
    show(undefined)
    warn("")
  }
  function choose(s?: Skill) {
    reset()
    setDirector(false)
    select(s)
    setText("")
    setColor(s?.id === 25 ? "#00ff00" : "#ffd451")
    setFormat(options[s?.id || 0]?.[0] || "")
    if (s?.id === 45 && localStorage[brand]) {
      const b = JSON.parse(localStorage[brand])
      setText(b.text)
      setColor(b.color)
      setFormat(b.format)
    }
  }
  function updateVideo(v: string) {
    reset()
    setSaved("")
    setVideo(v)
    setSource("")
    setSecond("")
    setSrt("")
    change({ ...params, start: 0, end: 0, keepStart: 0, keepEnd: 0 })
  }
  async function upload(files: File[]) {
    if (!files.length) return
    setBusy("Importing")
    warn("")
    try {
      const assets = files.map((file) => ({
        id: crypto.randomUUID(),
        name: file.name,
        mime: file.type,
        note: "",
        reference: false,
      }))
      const v = await window.chop.save(
        {
          id: crypto.randomUUID(),
          title: files[0].name.replace(/\.[^.]+$/, ""),
          project: video?.project || "",
          time: createdAt(),
          messages: [{ role: "user", text: "Source footage", assets }],
        },
        Object.fromEntries(assets.map((a, i) => [a.id, files[i]])),
        false
      )
      add(v)
      updateVideo(v.id)
    } catch (e) {
      warn(errorText(e))
    } finally {
      setBusy("")
    }
  }
  async function preview() {
    reset()
    const key = crypto.randomUUID()
    token.current = key
    setBusy("Analyzing")
    try {
      const r = await window.chop.skillPreview({
        id,
        videoId,
        media: asset?.media,
        other: other?.media,
        token: key,
        text,
        color,
        format,
        srt,
        director: director ? steps : undefined,
        ...params,
        gpu,
      })
      if (token.current !== key) {
        if (r.key) void window.chop.skillDiscard(r.key)
        return
      }
      pending.current = r.key || ""
      show(r)
    } catch (e) {
      warn(errorText(e))
    } finally {
      setBusy("")
      token.current = ""
    }
  }
  async function apply() {
    if (!result?.key) return
    setBusy("Saving")
    try {
      const v = await window.chop.skillApply(result.key)
      pending.current = ""
      finish(v)
    } catch (e) {
      warn(errorText(e))
    } finally {
      setBusy("")
    }
  }
  async function transcribe() {
    if (!asset?.media) return
    setBusy("Transcribing")
    warn("")
    try {
      const words = await window.chop.transcribe(videoId, asset.media, () => {})
      warn(
        words.length
          ? words.length + " timed words available."
          : "No speech detected."
      )
    } catch (e) {
      warn(errorText(e))
    } finally {
      setBusy("")
    }
  }
  function card(s: Skill) {
    return (
      <button className="skill-card" key={s.id} onClick={() => choose(s)}>
        <small>
          {s.group} · {String(s.id).padStart(2, "0")}
        </small>
        <strong>{s.name}</strong>
        <span>{s.description}</span>
      </button>
    )
  }
  function number(key: keyof typeof params, label: string, max = 86400) {
    return (
      <label>
        {label}
        <input
          type="number"
          min={0}
          max={max}
          step="any"
          value={params[key]}
          onChange={(e) => change({ ...params, [key]: Number(e.target.value) })}
        />
      </label>
    )
  }
  return (
    <WorkspacePage close={close}>
      <div className="skills">
        <div className="skills-bar">
          {skill && (
            <button
              title="All skills"
              disabled={!!busy}
              onClick={() => choose()}
            >
              <Icon icon={ArrowLeft01Icon} size={18} />
            </button>
          )}
          <h1>{skill?.name || "Editing skills"}</h1>
          <button
            title="Close skills"
            disabled={busy === "Saving"}
            onClick={close}
          >
            <Icon icon={Cancel01Icon} size={18} />
          </button>
        </div>
        <div className="skills-body" key={id}>
          <fieldset disabled={!!busy || !!result}>
            <div className="skills-row">
              <label>
                Video
                <select
                  value={videoId}
                  onChange={(e) => updateVideo(e.target.value)}
                >
                  <option value="">Choose video</option>
                  {videos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Original media
                <select
                  value={asset?.media || ""}
                  onChange={(e) => {
                    setSource(e.target.value)
                    setSrt("")
                  }}
                >
                  {!asset && <option value="">Import footage</option>}
                  {available.map((a) => (
                    <option key={a.media} value={a.media}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <input
                hidden
                type="file"
                accept="video/*,audio/*"
                multiple
                ref={picker}
                onChange={(e) => {
                  void upload(Array.from(e.target.files || []))
                  e.target.value = ""
                }}
              />
              <button onClick={() => picker.current?.click()}>
                <Icon icon={Add01Icon} size={16} />
                Import
              </button>
            </div>
          </fieldset>
          {!skill ? (
            <>
              <section className="director">
                <h2>
                  <Icon icon={Film01Icon} size={18} /> Director
                </h2>
                <div className="skills-row">
                  <input
                    aria-label="Editing brief"
                    placeholder="Describe a goal, like cleaner interview audio"
                    value={brief}
                    onChange={(e) => setBrief(e.target.value)}
                  />
                  <select
                    aria-label="Video type"
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                  >
                    {["Auto", ...Object.keys(genres)].map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </div>
                <div className="skills-row">
                  <button
                    className="desk-primary"
                    disabled={!asset}
                    onClick={() => {
                      const pref = localStorage.getItem(memory)
                      if (pref && !brief.trim() && genre === "Auto") {
                        const plan = JSON.parse(pref)
                        choose(catalog[plan.id - 1])
                        setSteps(plan.steps)
                        setDirector(true)
                        change({
                          ...params,
                          strength: plan.strength,
                          target: plan.target,
                        })
                        setSaved("Loaded this project’s saved plan.")
                        return
                      }
                      const q = (
                        brief +
                        " " +
                        genre +
                        " " +
                        (genre === "Auto"
                          ? asset?.name + " " + video?.title
                          : "")
                      ).toLowerCase()
                      const voice =
                        /interview|podcast|voice|speech|audio|talk/.test(q)
                      const vertical = /short|vertical|reel|9:16/.test(q)
                      choose(catalog[voice ? 1 : vertical ? 15 : 0])
                      setDirector(true)
                      setSteps([
                        "balance",
                        ...(voice ? ["voice"] : []),
                        ...(vertical ? ["vertical"] : []),
                        ...(/caption|subtitle/.test(q) ? ["captions"] : []),
                      ])
                    }}
                  >
                    Plan an edit
                  </button>
                  {suggestions.map(
                    (n) =>
                      catalog[n - 1] && (
                        <button key={n} onClick={() => choose(catalog[n - 1])}>
                          {catalog[n - 1].name}
                        </button>
                      )
                  )}
                </div>
              </section>
              <div className="skills-row">
                <Icon icon={Search01Icon} size={17} />
                <input
                  type="search"
                  aria-label="Search skills"
                  placeholder="Search 50 skills"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <select
                  aria-label="Category"
                  value={group}
                  onChange={(e) => filter(e.target.value)}
                >
                  {["All", ...new Set(catalog.map((s) => s.group))].map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div className="skill-grid">
                {catalog
                  .filter(
                    (s) =>
                      (group === "All" || s.group === group) &&
                      (s.name + " " + s.description)
                        .toLowerCase()
                        .includes(query.trim().toLowerCase())
                  )
                  .map(card)}
              </div>
            </>
          ) : (
            <>
              <p>
                {skill.description}{" "}
                {![10, 12, 46, 48, 49, 50].includes(id) &&
                  "Builds a separate cut from the original media. Existing timeline layers stay in your current cut."}
              </p>
              {!asset && <p>Import a video or audio file to begin.</p>}
              {asset && !result && (
                <fieldset disabled={!!busy}>
                  {director && (
                    <section className="director">
                      <h2>Director · edit plan</h2>
                      <p>
                        Choose a base cut and the extra steps to include. Change
                        the plan and preview again to compare versions.
                      </p>
                      <div className="skills-row">
                        {[1, 2, 6, 16].map((n) => (
                          <button
                            key={n}
                            aria-pressed={n === id}
                            onClick={() => select(catalog[n - 1])}
                          >
                            {catalog[n - 1].name}
                          </button>
                        ))}
                      </div>
                      <div className="skills-row">
                        {Object.entries({
                          balance: "Auto color",
                          voice: "Clean dialogue",
                          vertical: "Vertical 9:16",
                          captions: "Captions",
                        }).map(([k, v]) => (
                          <button
                            key={k}
                            aria-pressed={steps.includes(k)}
                            onClick={() =>
                              setSteps((prev) =>
                                prev.includes(k)
                                  ? prev.filter((x) => x !== k)
                                  : [...prev, k]
                              )
                            }
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                      <p>
                        Keep this source range intact. Leave both at zero to
                        skip.
                      </p>
                      <div className="skills-row">
                        {number("keepStart", "Keep from (s)")}
                        {number("keepEnd", "Keep until (s)")}
                      </div>
                      <div className="skills-row">
                        <button
                          onClick={() => {
                            localStorage.setItem(
                              memory,
                              JSON.stringify({
                                id,
                                steps,
                                strength: params.strength,
                                target: params.target,
                              })
                            )
                            setSaved("Saved for empty briefs in Auto mode.")
                          }}
                        >
                          Remember plan
                        </button>
                        <button
                          onClick={() => {
                            localStorage.removeItem(memory)
                            setSaved("Project plan cleared.")
                          }}
                        >
                          Forget plan
                        </button>
                        <span role="status">{saved}</span>
                      </div>
                    </section>
                  )}
                  {(director ||
                    [25, 26, 31, 32, 33, 34, 35, 36, 37, 38, 40].includes(
                      id
                    )) && (
                    <button aria-pressed={gpu} onClick={() => setGpu(!gpu)}>
                      GPU encoding · {gpu ? "Auto with CPU fallback" : "Off"}
                    </button>
                  )}
                  {pairs.includes(id) && (
                    <label>
                      Second source
                      <select
                        value={other?.media || ""}
                        onChange={(e) => setSecond(e.target.value)}
                      >
                        {!other && <option>Import both files together</option>}
                        {others.map((a) => (
                          <option key={a.media} value={a.media}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div className="skills-row">
                    {number("start", "From (s)")}
                    {number("end", "To (0 = end)")}
                    {[1, 16, 19, 41, 44].includes(id) &&
                      number("target", "Target (s)")}
                    {number("strength", "Strength (%)", 100)}
                  </div>
                  <div className="skills-row">
                    {[24, 29].includes(id) && (
                      <>
                        {number("x", "X (%)", 100)}
                        {number("y", "Y (%)", 100)}
                      </>
                    )}
                    {options[id] && (
                      <label>
                        Format
                        <select
                          value={format}
                          onChange={(e) => setFormat(e.target.value)}
                        >
                          {options[id].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    {[
                      17, 19, 20, 21, 22, 24, 25, 28, 29, 30, 43, 44, 45,
                    ].includes(id) && (
                      <label>
                        {id === 25 ? "Key color" : "Accent"}
                        <input
                          type="color"
                          value={color}
                          onChange={(e) => setColor(e.target.value)}
                        />
                      </label>
                    )}
                  </div>
                  {(speech.includes(id) ||
                    (director && steps.includes("captions"))) && (
                    <>
                      <label>
                        Import SRT or WebVTT · approximate word timing
                        <input
                          type="file"
                          accept=".srt,.vtt"
                          onChange={async (e) =>
                            setSrt((await e.target.files?.[0]?.text()) || "")
                          }
                        />
                      </label>
                      <button onClick={transcribe}>
                        Transcribe English locally · first use downloads 488 MB
                      </button>
                    </>
                  )}
                  {examples[id] && (
                    <label>
                      {examples[id]}
                      <textarea
                        rows={3}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                      />
                    </label>
                  )}
                  {id === 45 && (
                    <div className="skills-row">
                      <button
                        onClick={() =>
                          localStorage.setItem(
                            brand,
                            JSON.stringify({ text, color, format })
                          )
                        }
                      >
                        Save brand
                      </button>
                      <button
                        onClick={() => {
                          localStorage.removeItem(brand)
                          setText("")
                        }}
                      >
                        Forget brand
                      </button>
                    </div>
                  )}
                  <button className="desk-primary" onClick={preview}>
                    Preview skill
                  </button>
                </fieldset>
              )}
              {result && (
                <>
                  {result.key && (
                    <>
                      <div className="skill-compare">
                        <label>
                          Original
                          <video controls ref={original} src={asset?.src} />
                        </label>
                        <label>
                          New cut
                          <iframe
                            ref={frame}
                            title="Skill preview"
                            sandbox="allow-scripts allow-same-origin"
                            src={"chop://" + result.key + "/player.html"}
                          />
                        </label>
                      </div>
                      <div className="skills-row">
                        <button
                          onClick={() =>
                            frame.current?.contentWindow?.postMessage(
                              { type: "toggle" },
                              "*"
                            )
                          }
                        >
                          <Icon icon={PlayIcon} size={16} />
                          Play or pause
                        </button>
                        <button
                          onClick={() =>
                            frame.current?.contentWindow?.postMessage(
                              { type: "seek", time: 0 },
                              "*"
                            )
                          }
                        >
                          Rewind
                        </button>
                        <button
                          className="desk-primary"
                          disabled={!!busy}
                          onClick={apply}
                        >
                          Save as new cut
                        </button>
                      </div>
                    </>
                  )}
                  {result.images?.map((image) => (
                    <a
                      key={image.at}
                      href={image.src}
                      download={"Still-" + image.at + ".jpg"}
                    >
                      <img
                        width="240"
                        alt={"Save frame at " + image.at + "s"}
                        src={image.src}
                      />
                    </a>
                  ))}
                  <div className="skill-notes">
                    {result.notes.map((note, i) => (
                      <p key={i}>{note}</p>
                    ))}
                  </div>
                  <button onClick={reset} disabled={!!busy}>
                    {result.key ? "Discard preview" : "Back to options"}
                  </button>
                </>
              )}
            </>
          )}
          {busy && (
            <div className="skills-row" role="status">
              {busy}…
              {busy === "Analyzing" && (
                <button onClick={() => window.chop.skillCancel(token.current)}>
                  Cancel
                </button>
              )}
            </div>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
    </WorkspacePage>
  )
}
