// The theatre: the power-on intro (the cup puts its headphones on and the curtains part),
// the velvet frame around the cover, the 3D headliner carousel with real artists,
// and the shelf for your own real songs.
import { useEffect, useRef, useState } from 'react'
import { LuArrowUpRight, LuDisc3, LuHeadphones, LuMic, LuUpload } from 'react-icons/lu'
import { player } from '../audio/player'
import { HEADLINERS, spotifyURL, youtubeURL } from '../brain/headliners'
import * as A from '../state/actions'
import { useStore } from '../state/store'
import { MediaCard } from './media'
import { currentTheme } from './themes'

// =============================================================== power on ==
type Phase = 'idle' | 'phones' | 'plug' | 'on' | 'open'

/** The opening: a sleepy cup, a pair of headphones, a cable — and the curtain rises. */
export function PowerOn({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const timers = useRef<number[]>([])
  const later = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms))
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])
  const finish = () => { document.documentElement.classList.add('lit'); onDone() }
  const go = () => {
    if (phase !== 'idle') return
    try { void player.ensure().resume() } catch { /* no audio here */ }
    setPhase('phones')
    later(760, () => setPhase('plug'))
    later(1380, () => { setPhase('on'); player.preview('bell'); later(240, () => player.preview('rhodes')) })
    later(2500, () => { setPhase('open'); document.documentElement.classList.add('lit') })
    later(3900, finish)
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() } if (e.key === 'Escape') finish() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
  return (
    <div className={'power ' + phase} role="dialog" aria-modal="true" aria-label="lofi coffee — put the headphones on">
      <div className="drape l" aria-hidden /><div className="drape r" aria-hidden />
      <div className="valance" aria-hidden />
      <div className="power-scene">
        <p className="kicker">lofi coffee radio presents</p>
        <CupScene />
        <h1 className="display">lofi <i>coffee</i></h1>
        <button className="btn primary lg go" onClick={go} disabled={phase !== 'idle'}>
          <LuHeadphones />{phase === 'idle' ? 'put the headphones on' : phase === 'phones' ? 'headphones on…' : phase === 'plug' ? 'plugging in…' : 'on air'}
        </button>
        <p className="hint">best with headphones · the sound starts when you press</p>
        <button className="skip" onClick={finish}>skip the intro</button>
      </div>
    </div>
  )
}

function CupScene() {
  return (
    <svg className="cupsvg" viewBox="0 0 420 420" aria-hidden>
      <defs>
        <radialGradient id="pw-glow"><stop offset="0" stopColor="#FFE9C8" stopOpacity=".55" /><stop offset="1" stopColor="#FFE9C8" stopOpacity="0" /></radialGradient>
        <linearGradient id="pw-body" x1="0" x2="1"><stop offset="0" stopColor="#FBF1E2" /><stop offset=".65" stopColor="#F4E6D2" /><stop offset="1" stopColor="#D9C6AE" /></linearGradient>
      </defs>
      <ellipse className="pw-halo" cx="210" cy="250" rx="185" ry="165" fill="url(#pw-glow)" />
      <g className="steam" fill="none" stroke="#F4E6D2" strokeWidth="6" strokeLinecap="round">
        <path d="M180 150 c-14 -18 14 -30 0 -50 c-12 -16 8 -26 2 -40" />
        <path d="M212 146 c-14 -20 14 -34 0 -56 c-12 -16 8 -28 2 -42" />
        <path d="M244 150 c-14 -18 14 -30 0 -50 c-12 -16 8 -26 2 -40" />
      </g>
      <g className="zz" fill="#F4E6D2" fontFamily="Caveat, cursive" fontWeight="700">
        <text x="268" y="132" fontSize="26">z</text><text x="290" y="108" fontSize="20">z</text><text x="306" y="88" fontSize="15">z</text>
      </g>
      <ellipse cx="210" cy="356" rx="142" ry="24" fill="#E1D4C2" />
      <ellipse cx="210" cy="350" rx="98" ry="14" fill="#CDBFAC" />
      <path d="M298 214 c56 -6 62 76 2 82" fill="none" stroke="#EADBC5" strokeWidth="18" strokeLinecap="round" />
      <path d="M112 182 L308 182 L296 292 C290 332 250 348 210 348 C170 348 130 332 124 292 Z" fill="url(#pw-body)" />
      <ellipse cx="210" cy="182" rx="98" ry="18" fill="#EADCC8" />
      <ellipse cx="210" cy="183" rx="84" ry="12" fill="#6E473B" />
      <path d="M210 189 C200 182 196 178 201 175 C205 173 208 175 210 178 C212 175 215 173 219 175 C224 178 220 182 210 189Z" fill="#E1D4C2" />
      <g className="face" stroke="#291C0E" strokeWidth="5" strokeLinecap="round" fill="none">
        <g className="sleep"><path d="M164 240 q12 9 24 0" /><path d="M232 240 q12 9 24 0" /><path d="M203 266 q7 4 14 0" /></g>
        <g className="awake">
          <ellipse cx="176" cy="240" rx="7" ry="9.5" fill="#291C0E" stroke="none" /><circle cx="179" cy="236" r="2.4" fill="#fff" stroke="none" />
          <path d="M232 242 q12 -11 24 0" /><path d="M194 262 q16 15 32 0" />
        </g>
      </g>
      <circle cx="156" cy="262" r="11" fill="#E8A0A8" opacity=".75" /><circle cx="264" cy="262" r="11" fill="#E8A0A8" opacity=".75" />
      <path className="cable" d="M321 268 C 330 320, 300 346, 342 357" fill="none" stroke="#1d1410" strokeWidth="5" strokeLinecap="round" pathLength="1" />
      <g className="radio">
        <rect x="340" y="336" width="66" height="44" rx="9" fill="#1d1410" />
        <g fill="#6E473B">{[0, 1, 2, 3].map((i) => [0, 1, 2].map((j) => <circle key={`${i}${j}`} cx={352 + i * 9} cy={350 + j * 9} r="2.4" />))}</g>
        <circle className="led2" cx="394" cy="350" r="4.5" />
        <rect x="386" y="361" width="15" height="8" rx="2" fill="#6E473B" />
      </g>
      <g className="hp">
        <path d="M100 226 C 94 64, 326 64, 320 226" fill="none" stroke="var(--hp, #C42759)" strokeWidth="17" strokeLinecap="round" />
        <path d="M112 150 C 130 92, 290 92, 308 150" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="4" strokeLinecap="round" />
        <rect x="80" y="196" width="40" height="74" rx="17" fill="var(--hp, #C42759)" />
        <rect x="106" y="206" width="16" height="54" rx="7" fill="var(--hp-2, #550416)" />
        <rect x="300" y="196" width="40" height="74" rx="17" fill="var(--hp, #C42759)" />
        <rect x="298" y="206" width="16" height="54" rx="7" fill="var(--hp-2, #550416)" />
        <circle className="led" cx="322" cy="214" r="4.5" />
      </g>
      <g className="spark" fill="#FFE3B0"><path d="M268 216 l4 -12 l4 12 l12 4 l-12 4 l-4 12 l-4 -12 l-12 -4z" /></g>
    </svg>
  )
}

// =========================================================== theatre frame ==
/** Velvet drapes, a scalloped valance, two sweeping spotlights and a stage floor. */
export function Curtains() {
  return (
    <div className="curtains" aria-hidden>
      <span className="spot a" /><span className="spot b" />
      <span className="side l" /><span className="side r" />
      <span className="valance" />
      <span className="floor" /><span className="footlights" />
    </div>
  )
}

// ============================================================== headliners ==
/** Real lofi artists on a slowly turning 3D stage. Drag to spin, tap to bring one forward. */
export function HeadlinerStage() {
  const n = HEADLINERS.length
  const step = 360 / n
  const sceneRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const cards = useRef<(HTMLButtonElement | null)[]>([])
  const angle = useRef(0)
  const target = useRef<number | null>(0)
  const drag = useRef<{ x: number; a: number; moved: boolean } | null>(null)
  const hover = useRef(false)
  const [sel, setSel] = useState(0)
  const [R, setR] = useState(340)
  const [cw, setCw] = useState(230)
  const th = currentTheme()

  useEffect(() => {
    const fit = () => {
      const w = sceneRef.current?.clientWidth || 900
      const c = Math.round(Math.min(230, Math.max(150, w * 0.26)))
      setCw(c)
      setR(Math.round((c / 2 / Math.tan(Math.PI / n)) * 1.12))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [n])

  useEffect(() => {
    let raf = 0
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const tick = () => {
      raf = requestAnimationFrame(tick)
      if (target.current != null) {
        angle.current += (target.current - angle.current) * 0.085
        if (Math.abs(target.current - angle.current) < 0.05) { angle.current = target.current; target.current = null }
      } else if (!drag.current && !hover.current && !reduce) angle.current -= 0.07
      if (ringRef.current) ringRef.current.style.transform = `translateZ(${-R}px) rotateX(-7deg) rotateY(${angle.current}deg)`
      cards.current.forEach((el, i) => {
        if (!el) return
        const rel = (((angle.current + i * step) % 360) + 540) % 360 - 180
        const c = Math.cos((rel * Math.PI) / 180)
        el.style.opacity = String(0.28 + 0.72 * ((c + 1) / 2) ** 1.4)
        el.style.filter = `brightness(${0.55 + 0.45 * ((c + 1) / 2)})`
        el.classList.toggle('front', Math.abs(rel) < step / 2)
      })
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [R, step])

  const bring = (i: number) => {
    let t = -i * step
    t += 360 * Math.round((angle.current - t) / 360)
    target.current = t
    setSel(i)
  }
  const onDown = (e: React.PointerEvent) => { drag.current = { x: e.clientX, a: angle.current, moved: false }; target.current = null }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) > 4) d.moved = true
    angle.current = d.a + dx * 0.32
  }
  const onUp = () => {
    const d = drag.current
    drag.current = null
    if (d?.moved) { // settle on the nearest poster
      const i = ((Math.round(-angle.current / step) % n) + n) % n
      bring(i)
    }
  }
  const h = HEADLINERS[sel]
  return (
    <div className="headliners">
      <div ref={sceneRef} className="scene" style={{ ['--cw' as string]: `${cw}px` }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onPointerEnter={() => { hover.current = true }} onPointerLeave={() => { hover.current = false; onUp() }}>
        <span className="cone" aria-hidden />
        <div ref={ringRef} className="ring">
          {HEADLINERS.map((a, i) => (
            <button key={a.id} ref={(el) => { cards.current[i] = el }} className={'poster' + (i === sel ? ' sel' : '')}
              style={{ transform: `rotateY(${i * step}deg) translateZ(${R}px)`, ['--c1' as string]: th.shell[i % th.shell.length], ['--c2' as string]: th.art[(i + 1) % th.art.length] }}
              onClick={() => { if (!drag.current?.moved) bring(i) }} aria-label={`${a.name} — show the programme`}>
              <span className="p-top">night {String(i + 1).padStart(2, '0')} · now playing</span>
              <span className={'motif m-' + a.motif} />
              <b className="p-name">{a.name}</b>
              <small className="p-from">{a.from}</small>
              <span className="p-bill">{a.billing}</span>
            </button>
          ))}
        </div>
        <span className="stage-shine" aria-hidden />
      </div>
      <p className="drag-hint mono">drag to turn the stage · tap a poster</p>

      <article className="playbill" aria-live="polite">
        <div className="pb-head">
          <p className="kicker">the programme · night {String(sel + 1).padStart(2, '0')}</p>
          <h3 className="display">{h.name}</h3>
          <p className="pb-from mono">{h.from}</p>
          {h.story.map((p) => <p key={p} className="pb-story">{p}</p>)}
          <div className="row wrap">
            <button className="btn primary" onClick={() => A.playStory({ kind: 'story', prompt: h.inspired })}><LuMic />an episode inspired by {h.name}</button>
            <a className="btn ghost" href={spotifyURL(h)} target="_blank" rel="noopener noreferrer">open on Spotify <LuArrowUpRight /></a>
          </div>
        </div>
        <div className="pb-tracks">
          <p className="kicker">the songs to know</p>
          <ol>
            {h.tracks.map((t, i) => (
              <li key={t.title}>
                <span className="no">{String(i + 1).padStart(2, '0')}</span>
                <span className="tt"><b>{t.title}</b>{t.note && <small>{t.note}</small>}</span>
                <span className="links">
                  <a href={spotifyURL(h, t.title)} target="_blank" rel="noopener noreferrer" aria-label={`${t.title} on Spotify`}>Spotify<LuArrowUpRight /></a>
                  <a href={youtubeURL(h, t.title)} target="_blank" rel="noopener noreferrer" aria-label={`${t.title} on YouTube`}>YouTube<LuArrowUpRight /></a>
                </span>
              </li>
            ))}
          </ol>
          <p className="pb-note">their recordings live on their own platforms, so they open there. the episode above is written in their spirit and scored with lofi coffee's own songs — and if you own their records, add the files below and they'll play right here.</p>
        </div>
      </article>
    </div>
  )
}

// ============================================================ your records ==
/** Real songs: drop audio files, the ears measure them, they go on the shelf and stay there. */
export function YourRecords() {
  const tracks = useStore((s) => s.tracks)
  const engineKind = useStore((s) => s.engineKind)
  const ups = tracks.filter((t) => t.upload)
  const [busy, setBusy] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const take = async (files: FileList | File[] | null) => {
    const list = [...(files || [])].filter((f) => f.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|flac|opus)$/i.test(f.name))
    if (!list.length) { A.toast('those don’t look like songs — try mp3, m4a, wav, ogg or flac'); return }
    let n = 0
    for (const f of list) {
      setBusy(f.name)
      try { await A.addUpload(f); n++ } catch { A.toast(`couldn’t read ${f.name}`) }
    }
    setBusy(null)
    if (n) A.toast(`${n} real song${n === 1 ? '' : 's'} on the shelf — measured, and the brain is listening`)
  }
  return (
    <div className="records">
      <label className={'drop-real' + (over ? ' over' : '') + (busy ? ' busy' : '')}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files) }}>
        <input ref={input} type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac" multiple hidden onChange={(e) => { void take(e.target.files); e.target.value = '' }} />
        <span className="dr-disc"><LuDisc3 /></span>
        <b>{busy ? `measuring “${busy}”…` : 'drop your real songs here'}</b>
        <small>mp3 · m4a · wav · ogg · flac — name them “Artist - Title” for proper credits. they’re decoded and measured in your browser and kept on this device.</small>
        <span className="btn primary sm"><LuUpload />choose files</span>
      </label>
      <p className="muted small-note">
        {engineKind === 'server'
          ? 'running with the backend: anything in api/music/ is imported automatically when the site opens.'
          : 'running the backend? put songs in api/music/ and they’ll be imported automatically.'}
      </p>
      {ups.length > 0 && (
        <div className="shelf-grid">
          {ups.map((t) => <MediaCard key={t.id} t={t} list={ups.map((u) => u.id)} source="your records" why={t.objectUrl ? `${t.key} · measured by the ears` : 'add the file again to play it here'} />)}
        </div>
      )}
    </div>
  )
}
