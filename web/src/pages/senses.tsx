import { useEffect, useMemo, useRef, useState } from 'react'
import { LuAudioWaveform, LuCamera, LuCloudRain, LuImage, LuPlay, LuSave, LuSparkles, LuUpload } from 'react-icons/lu'
import { player } from '../audio/player'
import { CATALOG } from '../brain/data'
import { DIM_LABEL } from '../brain/space'
import { DIMS, Rec, Track, VibeResult, VisionResult } from '../brain/types'
import * as A from '../state/actions'
import { byId, useStore } from '../state/store'
import { Cover, cssColor, Shelf, TrackCard, TrackList, VBars } from '../ui/common'

const EXAMPLES = [
  'rainy sunday, cozy but not too sad ☕',
  'lock in, 2am coding, super focused',
  'main character walk to class 🌅',
  'in my feels but lowkey hopeful',
  'gym hype 🔥 but not too loud',
  'vintage cassette summer, slightly dreamy',
]

// ---------------------------------------------------------------- vibe ---
export function VibePage() {
  const [text, setText] = useState('')
  const [parsed, setParsed] = useState<VibeResult | null>(null)
  const [recs, setRecs] = useState<Rec[] | null>(null)
  const [ph, setPh] = useState(0)
  useEffect(() => { const t = setInterval(() => setPh((p) => (p + 1) % EXAMPLES.length), 3200); return () => clearInterval(t) }, [])
  useEffect(() => {
    if (!text.trim()) { setParsed(null); return }
    const t = setTimeout(() => void A.eng().vibe(text).then(setParsed), 160)
    return () => clearTimeout(t)
  }, [text])
  const brew = async (q = text) => {
    const v = await A.eng().vibe(q)
    setParsed(v)
    setRecs(await A.steer(v, 0.85, true, v.count || 14))
  }
  return (
    <div className="page">
      <div className="page-title"><div><p className="eyebrow">nlp · vibe engine</p><h1>describe a vibe</h1><p>slang, emoji, typos, “not too…”, “but…” — it reads all of it, shows you exactly how, then brews a playlist to match.</p></div></div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void brew() }}>
        <textarea id="vibe-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLES[ph]} aria-label="describe a vibe" rows={2}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void brew() } }} />
        {parsed && (
          <div className="tokens" aria-label="how it was read">
            {parsed.tokens.filter((t) => t.role !== 'punct').map((t, i) => (
              <span key={i} className={'tok ' + t.role + (t.negated ? ' neg' : '')} title={t.role === 'vibe' ? `${t.matched}${t.fuzzy ? ' (typo fixed)' : ''} · ×${t.scale}` : t.role}>
                {t.text}{t.fuzzy && <sup>→{t.matched}</sup>}{t.role === 'vibe' && t.scale !== 1 && !t.fuzzy && <sup>×{t.scale}</sup>}
              </span>
            ))}
          </div>
        )}
        <div className="foot">
          <div className="chips">{EXAMPLES.slice(0, 4).map((q) => <button type="button" key={q} className="chip" onClick={() => { setText(q); void brew(q) }}>{q}</button>)}</div>
          <button className="btn primary" disabled={!text.trim()}><LuSparkles /> brew it</button>
        </div>
      </form>
      {parsed && (
        <div className="two-col">
          <div className="box">
            <h3>how i read it</h3>
            <p className="muted" style={{ margin: 0 }}><b style={{ color: 'var(--text)' }}>{parsed.title}</b> — {parsed.summary}. understood {Math.round(parsed.confidence * 100)}% of the words that carry meaning.</p>
            <VBars v={parsed.target} weights={parsed.weights} />
            <small className="faint">faded bars = you didn't mention it, so it won't constrain the picks.</small>
            <div className="chips">
              {parsed.mode && <span className="chip accent">mode: {parsed.mode}</span>}
              {parsed.context && <span className="chip">time: {parsed.context.replace('_', ' ')}</span>}
              {parsed.minutes && <span className="chip">{parsed.minutes} min</span>}
              {parsed.count && <span className="chip">{parsed.count} songs</span>}
              {parsed.ambience.map((a) => <button key={a} className="chip" onClick={() => A.setAmbience(a as never, 0.5)}><LuCloudRain /> add {a} ambience</button>)}
            </div>
          </div>
          <div className="box">
            <h3>word by word</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {parsed.tokens.filter((t) => t.role === 'vibe').map((t, i) => (
                <div key={i} style={{ fontSize: 14 }}>
                  <b>“{t.text}”</b>{t.fuzzy && <span className="faint"> (read as “{t.matched}”)</span>}{t.negated && <span style={{ color: 'var(--warn)' }}> negated</span>}{' → '}
                  <span className="muted">{Object.entries(t.effects || {}).map(([k, v]) => `${DIM_LABEL[k as keyof typeof DIM_LABEL]} ${(v as number) > 0 ? '+' : ''}${(v as number).toFixed(2)}`).join(', ')}</span>
                </div>
              ))}
              {!parsed.tokens.some((t) => t.role === 'vibe') && <small className="faint">no vibe words yet — try a mood, a place, a time or an emoji.</small>}
            </div>
          </div>
        </div>
      )}
      {recs && recs.length > 0 && parsed && (
        <Shelf title={parsed.title} sub="now playing — saved nowhere yet" action={<button className="btn" onClick={() => A.createPlaylist(parsed.title, recs.map((r) => r.track_id), `“${parsed.text}”`, parsed.summary)}><LuSave /> save as playlist</button>}>
          <TrackList ids={recs.map((r) => r.track_id)} source={parsed.title} />
        </Shelf>
      )}
    </div>
  )
}

// -------------------------------------------------------------- vision ---
const SCENES: { id: string; label: string; paint: (c: CanvasRenderingContext2D, w: number, h: number) => void }[] = [
  { id: 'sunset', label: 'beach sunset', paint: (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ff9a5a'); g.addColorStop(0.55, '#ffcf7a'); g.addColorStop(0.56, '#2f6d8c'); g.addColorStop(1, '#173b52'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#fff0c2'; c.beginPath(); c.arc(w * 0.5, h * 0.55, h * 0.16, Math.PI, 0); c.fill() } },
  { id: 'rain', label: 'rainy window', paint: (c, w, h) => { c.fillStyle = '#26303d'; c.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(255,190,110,${Math.random() * 0.25})`; c.beginPath(); c.arc(Math.random() * w, Math.random() * h, 6 + Math.random() * 18, 0, 7); c.fill() } c.strokeStyle = 'rgba(200,220,255,.35)'; for (let i = 0; i < 120; i++) { const x = Math.random() * w, y = Math.random() * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 2, y + 10); c.stroke() } } },
  { id: 'neon', label: 'neon street', paint: (c, w, h) => { c.fillStyle = '#0b0820'; c.fillRect(0, 0, w, h); const cols = ['#ff3fa4', '#3ff3ff', '#9b5cff', '#ffe14a']; for (let i = 0; i < 26; i++) { c.fillStyle = cols[i % 4]; c.fillRect(Math.random() * w, Math.random() * h * 0.7, 8 + Math.random() * 40, 3 + Math.random() * 6) } for (let x = 0; x < w; x += 22) { c.fillStyle = '#15123a'; const bh = h * (0.3 + Math.random() * 0.5); c.fillRect(x, h - bh, 20, bh) } } },
  { id: 'forest', label: 'misty forest', paint: (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#dfe8dc'); g.addColorStop(1, '#6f8f6a'); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let i = 0; i < 18; i++) { c.fillStyle = `rgba(40,70,45,${0.3 + Math.random() * 0.5})`; const x = Math.random() * w; c.beginPath(); c.moveTo(x, h * 0.2); c.lineTo(x + 22, h); c.lineTo(x - 22, h); c.fill() } } },
  { id: 'cafe', label: 'café table', paint: (c, w, h) => { c.fillStyle = '#4a2f22'; c.fillRect(0, 0, w, h); c.fillStyle = '#7a5038'; c.fillRect(0, h * 0.55, w, h); c.fillStyle = '#f2e2cb'; c.beginPath(); c.ellipse(w * 0.5, h * 0.6, w * 0.2, h * 0.07, 0, 0, 7); c.fill(); c.fillStyle = '#e9d7bf'; c.fillRect(w * 0.38, h * 0.32, w * 0.24, h * 0.28); c.fillStyle = '#ffcc80'; c.beginPath(); c.arc(w * 0.15, h * 0.2, 18, 0, 7); c.fill() } },
  { id: 'night', label: 'midnight sky', paint: (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#05070f'); g.addColorStop(1, '#1b2448'); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(255,255,255,${Math.random()})`; c.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5) } c.fillStyle = '#e8ecff'; c.beginPath(); c.arc(w * 0.75, h * 0.25, 16, 0, 7); c.fill() } },
]

function SceneThumb({ s, onPick }: { s: (typeof SCENES)[number]; onPick: (c: HTMLCanvasElement) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { const c = ref.current!; s.paint(c.getContext('2d')!, c.width, c.height) }, [s])
  return <button onClick={() => onPick(ref.current!)} aria-label={`analyse sample: ${s.label}`}><canvas ref={ref} width={240} height={180} /><span>{s.label}</span></button>
}

export function VisionPage() {
  const [img, setImg] = useState<string | null>(null)
  const [res, setRes] = useState<VisionResult | null>(null)
  const [recs, setRecs] = useState<Rec[] | null>(null)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const run = async (src: Blob | HTMLCanvasElement) => {
    setBusy(true)
    setImg(src instanceof Blob ? URL.createObjectURL(src) : src.toDataURL())
    try {
      const r = await A.eng().vision(src)
      setRes(r)
      const vibe = { target: r.vector, weights: Object.fromEntries(DIMS.map((k) => [k, 0.9])) as VisionResult['vector'], title: `${r.scene} 📸`, summary: r.caption }
      setRecs(await A.steer(vibe, 0.85, true, 12))
    } catch (e) { A.toast(`couldn't read that image: ${(e as Error).message}`) } finally { setBusy(false) }
  }
  return (
    <div className="page">
      <div className="page-title"><div><p className="eyebrow">computer vision · palette, light & texture</p><h1>brew from a photo</h1><p>drop any picture — your window, your outfit, your sky. the eyes read its colours, light and texture and turn it into a soundtrack.</p></div></div>
      <div className="two-col">
        <div className={'drop' + (over ? ' over' : '')} role="button" tabIndex={0} aria-label="choose a photo"
          onClick={() => file.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && file.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void run(f) }}>
          {img ? <img src={img} alt="your photo" /> : <><LuCamera /><b>drop a photo or tap to choose</b><small className="faint">jpg, png, webp · analysed {A.eng().kind === 'server' ? 'by the server (with smile detection)' : 'in your browser'}</small></>}
          {busy && <small className="muted">looking…</small>}
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(f) }} />
        </div>
        <div className="box">
          <h3>or try a sample scene</h3>
          <div className="scenes">{SCENES.map((s) => <SceneThumb key={s.id} s={s} onPick={(c) => void run(c)} />)}</div>
        </div>
      </div>
      {res && (
        <div className="two-col">
          <div className="box">
            <h3>what the eyes see</h3>
            <p style={{ margin: 0 }}><LuImage style={{ verticalAlign: -2, marginRight: 6 }} />{res.caption}</p>
            <div className="swatches">{res.palette.map((p) => <div key={p.hex} style={{ background: p.hex, flex: p.share }}>{p.hex}</div>)}</div>
            <div className="kv">
              {Object.entries(res.metrics).map(([k, v]) => <div key={k}><b className="mono">{Math.round(v * 100)}</b><small>{k}</small></div>)}
            </div>
            {res.faces && <small className="muted">faces: {res.faces.faces} · smiles: {res.faces.smiles}</small>}
          </div>
          <div className="box">
            <h3>→ as music</h3>
            <VBars v={res.vector} />
            <small className="faint">bright + saturated → brighter mood · warm reds/oranges → warmer keys · lots of edges → busier drums · grain & muted colour → dusty vinyl.</small>
          </div>
        </div>
      )}
      {recs && res && <Shelf title={`soundtrack: ${res.scene}`} action={<button className="btn" onClick={() => A.createPlaylist(`${res.scene} 📸`, recs.map((r) => r.track_id), res.caption)}><LuSave /> save</button>}><TrackList ids={recs.map((r) => r.track_id)} source={`${res.scene} 📸`} /></Shelf>}
    </div>
  )
}

// ---------------------------------------------------------------- ears ---
export function EarsPage() {
  const [res, setRes] = useState<{ track: Track; soundsLike: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const wave = useRef<HTMLCanvasElement>(null)
  const current = useStore((s) => s.current)
  const run = async (f: File) => {
    setBusy(true)
    try {
      const r = await A.addUpload(f)
      setRes(r)
    } catch (e) { A.toast(`couldn't decode that file: ${(e as Error).message}`) } finally { setBusy(false) }
  }
  useEffect(() => {
    if (!res || !wave.current) return
    const buf = player.uploads.get(res.track.id)
    const c = wave.current, g = c.getContext('2d')!
    c.width = c.clientWidth * 2; c.height = 180
    g.clearRect(0, 0, c.width, c.height)
    if (!buf) return
    const d = buf.getChannelData(0), step = Math.floor(d.length / c.width)
    g.fillStyle = cssColor(c.parentElement || document.body, '--accent')
    for (let x = 0; x < c.width; x++) { let m = 0; for (let i = 0; i < step; i += 8) m = Math.max(m, Math.abs(d[x * step + i])); const h = m * c.height; g.fillRect(x, (c.height - h) / 2, 1, h) }
  }, [res])
  const heard = useMemo(() => CATALOG.slice(0, 48).filter((_, i) => i % 6 === 0), [])
  const m = res?.track.measured
  return (
    <div className="page">
      <div className="page-title"><div><p className="eyebrow">dsp · it actually listens</p><h1>let it hear a song</h1><p>drop any song you own. the ears measure tempo, key, loudness, brightness and texture straight from the waveform, place it in your taste space and find its closest café matches.</p></div></div>
      <div className={'drop' + (over ? ' over' : '')} role="button" tabIndex={0} aria-label="choose an audio file"
        onClick={() => file.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && file.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void run(f) }}>
        <LuUpload /><b>{busy ? 'listening…' : 'drop an mp3, wav, m4a or ogg'}</b><small className="faint">stays on your device · analysed {A.eng().kind === 'server' ? 'by the server' : 'in your browser'}</small>
        <input ref={file} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(f) }} />
      </div>
      {res && m && (
        <>
          <div className="box">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <h3><LuAudioWaveform style={{ verticalAlign: -3, marginRight: 8 }} />{res.track.title}</h3>
              <button className="btn primary" onClick={() => A.playTrack(res.track.id, [res.track.id, ...res.soundsLike], 'your upload + matches')}><LuPlay /> {current === res.track.id ? 'playing' : 'play it + matches'}</button>
            </div>
            <canvas ref={wave} className="wave" aria-hidden />
            <div className="kv">
              <div><b className="mono">{m.tempo_bpm}</b><small>tempo (bpm)</small></div>
              <div><b>{m.key}</b><small>key · {Math.round(Number(m.key_confidence) * 100)}% sure</small></div>
              <div><b className="mono">{m.loudness}</b><small>loudness (rms)</small></div>
              <div><b className="mono">{Math.round(Number(m.centroid_hz))}</b><small>brightness (Hz)</small></div>
              <div><b className="mono">{m.onset_rate}</b><small>onsets / sec</small></div>
              <div><b className="mono">{m.flatness}</b><small>noisiness</small></div>
            </div>
          </div>
          <div className="two-col">
            <div className="box"><h3>in taste space</h3><VBars v={res.track.features} /></div>
            <div className="box"><h3>sounds like</h3><div className="grid-cards">{res.soundsLike.slice(0, 4).map((id) => <TrackCard key={id} id={id} list={res.soundsLike} source="sounds like your upload" />)}</div></div>
          </div>
        </>
      )}
      <Shelf title="proof it listens" sub="every catalogue track was rendered and run through the same ears. designed tempo vs what the DSP heard:">
        <div className="tracks">
          {heard.map((t) => (
            <div key={t.id} className="tr" style={{ gridTemplateColumns: '44px minmax(0,1fr) 90px 90px 120px' }}>
              <Cover t={t} size={96} />
              <div className="ti"><b>{t.title}</b><small>{t.artist}</small></div>
              <span className="mono muted">{t.recipe?.bpm} bpm</span>
              <span className="mono" style={{ color: 'var(--accent)' }}>{String(t.measured?.tempo_bpm)}</span>
              <span className="mono faint">{String(t.measured?.key)}</span>
            </div>
          ))}
        </div>
      </Shelf>
    </div>
  )
}
export function useTrack(id: string | null) { return byId(id) }
