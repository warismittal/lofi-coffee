// "read it to me": upload a document; it's performed aloud by a cast of voices,
// with feeling, over a lofi soundtrack that matches its mood.
import { useEffect, useMemo, useRef, useState } from 'react'
import { LuBookOpen, LuClipboardPaste, LuFileText, LuPause, LuPlay, LuSkipBack, LuSkipForward, LuSquare, LuUpload, LuVolume2, LuX } from 'react-icons/lu'
import { ACCEPT } from '../brain/docs'
import { EMOTION_FACE, EMOTION_LABEL, Emotion, Line, SAMPLE_STORY, SAMPLE_TITLE } from '../brain/reader'
import * as P from '../state/performer'
import { useStore } from '../state/store'
import { Footer } from './main'

const fmtMin = (m: number) => (m < 1 ? `${Math.max(1, Math.round(m * 60))} s` : `${Math.round(m)} min`)

export function ReaderPage() {
  const r = useStore((s) => s.read)
  useEffect(() => { P.restore() }, [])
  return (
    <div className="issue">
      <section className="band ink chapter-head reader-head">
        <div className="col">
          <h1 className="display">read <i>to me</i></h1>
          <p className="dek">upload a story, a script or your notes. a narrator and a different voice for each character read it with feeling, over soft music that fits the mood.</p>
          <DocDrop />
          {r.error && <p className="read-error" role="alert">{r.error}</p>}
        </div>
      </section>
      {r.script && <Stage />}
      <Footer />
    </div>
  )
}

function DocDrop() {
  const busy = useStore((s) => s.read.busy)
  const [over, setOver] = useState(false)
  const [paste, setPaste] = useState(false)
  const [text, setText] = useState('')
  return (
    <div className="docdrop-wrap">
      <label className={'drop-real docdrop' + (over ? ' over' : '') + (busy ? ' busy' : '')}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) void P.load(f) }}>
        <input type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void P.load(f); e.target.value = '' }} />
        <span className="doc-icon"><LuFileText /></span>
        <b>{busy || 'drop a document here'}</b>
        <small>.docx · .pdf · .txt · .md · .html — stories with “quoted dialogue” or scripts written as <span className="mono">NAME: line</span> get a voice per character.</small>
        <span className="btn primary sm"><LuUpload />choose a file</span>
      </label>
      <div className="row wrap">
        <button className="btn ghost sm" onClick={() => void P.load(null, SAMPLE_STORY, SAMPLE_TITLE)}><LuBookOpen />try a sample story</button>
        <button className="btn ghost sm" onClick={() => setPaste((x) => !x)}><LuClipboardPaste />{paste ? 'hide' : 'paste text instead'}</button>
      </div>
      {paste && (
        <form className="paste-box" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { void P.load(null, text, text.split(/\s+/).slice(0, 5).join(' ')); setPaste(false) } }}>
          <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'paste anything — a chapter, a script:\nHOST: welcome back to the show!\nGUEST: thanks, it’s great to be here…'} aria-label="text to read" />
          <button className="btn primary sm" disabled={!text.trim()}>read this</button>
        </form>
      )}
    </div>
  )
}

function Stage() {
  const r = useStore((s) => s.read)
  const s = r.script!
  const voices = P.useVoices()
  const auto = useMemo(() => P.autoCast(s), [s, voices]) // eslint-disable-line react-hooks/exhaustive-deps
  const colour = (id: string) => s.cast.findIndex((c) => c.id === id)
  const paras = useMemo(() => {
    const out: Line[][] = []
    for (const l of s.lines) (out[l.para] ||= []).push(l)
    return out.filter(Boolean)
  }, [s])
  const left = s.lines.slice(Math.max(0, r.line)).reduce((a, l) => a + l.text.split(/\s+/).length, 0) / (150 * r.speed)
  // keep the line being read in view
  const lastScroll = useRef(-1)
  useEffect(() => {
    if (!r.playing || r.line < 0 || r.line === lastScroll.current) return
    lastScroll.current = r.line
    const el = document.querySelector(`.ln[data-i="${r.line}"]`)
    if (!el) return
    const b = el.getBoundingClientRect()
    if (b.top < 180 || b.bottom > window.innerHeight - 160) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [r.line, r.playing])
  const cur = r.line >= 0 ? s.lines[r.line] : null
  const emotions = Object.entries(s.emotions).sort((a, b) => b[1] - a[1])
  const exprWord = r.expressiveness < 0.35 ? 'flat' : r.expressiveness < 0.8 ? 'gentle' : r.expressiveness < 1.2 ? 'natural' : 'dramatic'
  return (
    <section className="band paper reader-stage" id="script">
      <div className="wide reader-grid">
        <aside className="cast-panel">
          <div className="cp-head">
            <p className="kicker">now reading</p>
            <h2 className="display">{s.title}</h2>
            <p className="mono faint">{s.words.toLocaleString()} words · {s.lines.length} lines · ~{fmtMin(s.minutes / r.speed)}</p>
          </div>
          <p className="kicker">the cast</p>
          <ul className="cast">
            {s.cast.map((c, k) => (
              <li key={c.id} className={'cast-row sp-' + (k % 8) + (cur?.speaker === c.id ? ' speaking' : '')}>
                <i className="dot" aria-hidden />
                <div className="cr-name"><b>{c.name}</b><small>{c.lines} line{c.lines === 1 ? '' : 's'}</small></div>
                <select value={r.voices[c.id] || ''} onChange={(e) => P.setVoiceFor(c.id, e.target.value)} aria-label={`voice for ${c.name}`} disabled={!voices.length}>
                  <option value="">{voices.length ? `auto · ${auto[c.id] || '—'}` : 'browser default voice'}</option>
                  {voices.map((v) => <option key={v.voiceURI} value={v.name}>{v.name} · {v.lang}</option>)}
                </select>
                <button className="icon-btn" aria-label={`hear ${c.name}`} title="hear this voice" onClick={() => P.audition(c.id)}><LuVolume2 /></button>
              </li>
            ))}
          </ul>
          <div className="dials">
            <label><span>expression <em>{exprWord}</em></span>
              <input className="range" type="range" min={0} max={1.5} step={0.05} value={r.expressiveness} style={{ ['--p' as string]: `${(r.expressiveness / 1.5) * 100}%` }} onChange={(e) => P.setOptions({ expressiveness: +e.target.value })} />
            </label>
            <label><span>speed <em>{r.speed.toFixed(2)}×</em></span>
              <input className="range" type="range" min={0.7} max={1.4} step={0.05} value={r.speed} style={{ ['--p' as string]: `${((r.speed - 0.7) / 0.7) * 100}%` }} onChange={(e) => P.setOptions({ speed: +e.target.value })} />
            </label>
            <label className="check"><input type="checkbox" checked={r.music} onChange={(e) => P.setOptions({ music: e.target.checked })} /> lofi soundtrack underneath</label>
          </div>
          <div className="mood-read">
            <p className="kicker">the mood it read</p>
            <p><b>{s.mood.summary || 'calm and even'}</b> — so the soundtrack is <i>{s.mood.title}</i>.</p>
            <div className="emo-chips">{emotions.map(([e, n]) => <span key={e} className="chip">{EMOTION_FACE[e as Emotion]} {EMOTION_LABEL[e as Emotion]} <b>{n}</b></span>)}</div>
          </div>
          <p className={'speech-status s-' + (P.hasSpeech() ? r.voiceStatus : 'none')} role="status">
            <i />{!P.hasSpeech() ? 'this browser has no speech engine — try Chrome, Safari or Edge'
              : r.voiceStatus === 'ok' ? `speech is working · ${voices.length || 'default'} voice${voices.length === 1 ? '' : 's'}`
              : r.voiceStatus === 'blocked' ? 'speech was blocked — press play again'
              : r.voiceStatus === 'silent' ? 'waiting for your browser to start speaking…'
              : `speech ready · ${voices.length ? `${voices.length} voices` : 'browser default voice'}`}
            {r.voiceError && <small> (last error: {r.voiceError})</small>}
          </p>
          <button className="btn ghost sm" onClick={P.clear}><LuX />close this document</button>
        </aside>

        <div className="script-col">
          <div className="perf-bar">
            <button className="main-btn" aria-label={r.playing ? 'pause' : 'read aloud'} onClick={P.toggle}>{r.playing ? <LuPause /> : <LuPlay />}</button>
            <button className="icon-btn" aria-label="previous line" onClick={() => P.step(-1)}><LuSkipBack /></button>
            <button className="icon-btn" aria-label="next line" onClick={() => P.step(1)}><LuSkipForward /></button>
            <button className="icon-btn" aria-label="stop" onClick={P.stop}><LuSquare /></button>
            <div className="pb-now">
              {cur ? (
                <><span className={'who sp-' + (colour(cur.speaker) % 8)}>{s.cast[colour(cur.speaker)]?.name}</span><span className="emo">{EMOTION_FACE[cur.emotion]} {EMOTION_LABEL[cur.emotion]}</span></>
              ) : <span className="faint">press play, or tap any line to start there</span>}
            </div>
            <div className="pb-prog">
              <span className="mono">{Math.max(0, r.line + 1)}/{s.lines.length}</span>
              <span className="bar"><i style={{ width: `${(Math.max(0, r.line + 1) / s.lines.length) * 100}%` }} /></span>
              <span className="mono">{fmtMin(left)} left</span>
            </div>
          </div>
          {r.voiceStatus === 'silent' && r.playing && <p className="voice-warn" role="status">no sound yet? check your volume and that this tab isn’t muted. on a Mac, make sure a voice is installed: System Settings → Accessibility → Spoken Content → System voice. then press pause and play again.</p>}
          {r.voiceStatus === 'blocked' && <p className="voice-warn" role="status">the browser blocked speech until you interact — press play once more.</p>}
          <article className="script" aria-label={`script of ${s.title}`}>
            {paras.map((ls, pi) => (
              <p key={pi} className={'sp-para' + (ls.every((l) => l.kind === 'dialogue') ? ' talk-para' : '')}>
                {ls.map((l, k) => {
                  const ci = colour(l.speaker)
                  const newVoice = l.kind === 'dialogue' && (k === 0 || ls[k - 1].speaker !== l.speaker)
                  return (
                    <span key={l.i} data-i={l.i} className={`ln ${l.kind} sp-${ci % 8}${l.i === r.line ? ' on' : ''}${l.i < r.line ? ' read' : ''} em-${l.emotion}`}
                      onClick={() => P.jump(l.i)} title={`${s.cast[ci]?.name} · ${EMOTION_LABEL[l.emotion]} — tap to read from here`}>
                      {newVoice && <em className="who">{s.cast[ci]?.name}</em>}
                      {l.kind === 'dialogue' && newVoice ? '“' : ''}{l.text}{l.kind === 'dialogue' && (k === ls.length - 1 || ls[k + 1].speaker !== l.speaker) ? '”' : ''}
                      {l.emotion !== 'neutral' && <sup className="emo" aria-label={EMOTION_LABEL[l.emotion]}>{EMOTION_FACE[l.emotion]}</sup>}{' '}
                    </span>
                  )
                })}
              </p>
            ))}
          </article>
        </div>
      </div>
    </section>
  )
}
