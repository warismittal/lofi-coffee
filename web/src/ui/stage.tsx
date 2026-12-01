// The opening (the cup puts its headphones on and pairs with a phone),
// and the shelf for your own real songs.
import { useEffect, useRef, useState } from 'react'
import { LuDisc3, LuHeadphones, LuUpload } from 'react-icons/lu'
import { player } from '../audio/player'
import * as A from '../state/actions'
import { useStore } from '../state/store'
import { MediaCard } from './media'

// =============================================================== power on ==
type Phase = 'idle' | 'phones' | 'pair' | 'linked' | 'on' | 'open'
const T = { phones: 0, pair: 700, linked: 1550, on: 2150, open: 3300, done: 4250 }

/** A real "click" when the pairing lands: a tiny filtered noise burst. */
function clickSound() {
  try {
    const ctx = player.ensure()
    const n = Math.floor(ctx.sampleRate * 0.03)
    const buf = ctx.createBuffer(1, n, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.18))
    const src = ctx.createBufferSource(); src.buffer = buf
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800
    const g = ctx.createGain(); g.gain.value = 0.45
    src.connect(hp).connect(g).connect(ctx.destination)
    src.start()
  } catch { /* silent */ }
}

/** The opening: headphones on, the phone pairs, the cup wakes up — and the site fades in. */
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
    later(T.pair, () => setPhase('pair'))
    later(T.linked, () => { setPhase('linked'); clickSound() })
    later(T.on, () => { setPhase('on'); player.preview('bell'); later(220, () => player.preview('rhodes')) })
    later(T.open, () => setPhase('open'))
    later(T.done, finish)
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); go() } if (e.key === 'Escape') finish() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
  const label = { idle: 'put the headphones on', phones: 'headphones on…', pair: 'pairing…', linked: 'connected', on: 'enjoy', open: 'enjoy' }[phase]
  return (
    <div className={'power ' + phase} role="dialog" aria-modal="true" aria-label="lofi coffee — put the headphones on">
      <div className="power-scene">
        <PairScene phase={phase} />
        <h1 className="display">lofi <i>coffee</i></h1>
        <p className="hint">songs · playlists · radio · podcast · read</p>
        <button className="btn primary lg go" onClick={go} disabled={phase !== 'idle'}><LuHeadphones />{label}</button>
        <button className="skip" onClick={finish}>skip intro</button>
      </div>
    </div>
  )
}

const BARS = [0.35, 0.7, 0.5, 0.9, 0.6, 1, 0.55, 0.8, 0.45, 0.7, 0.4, 0.6]

function PairScene({ phase }: { phase: Phase }) {
  const status = phase === 'idle' ? 'tap to connect' : phase === 'phones' || phase === 'pair' ? 'pairing…' : 'connected ✓'
  return (
    <svg className="pairsvg" viewBox="0 0 560 440" aria-hidden>
      <defs>
        <radialGradient id="pw-orb" cx="50%" cy="45%" r="55%">
          <stop offset="0" stopColor="#9F6496" stopOpacity=".55" /><stop offset=".55" stopColor="#5D3C64" stopOpacity=".35" /><stop offset="1" stopColor="#5D3C64" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="pw-ring" x1="0" x2="1"><stop offset="0" stopColor="#D391B0" stopOpacity=".05" /><stop offset=".5" stopColor="#D391B0" /><stop offset="1" stopColor="#D391B0" stopOpacity=".05" /></linearGradient>
        <linearGradient id="pw-body" x1="0" x2="1"><stop offset="0" stopColor="#FBF1E9" /><stop offset=".65" stopColor="#F3E2D8" /><stop offset="1" stopColor="#D9BFC4" /></linearGradient>
        <linearGradient id="pw-screen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1E0C34" /><stop offset="1" stopColor="#0C0420" /></linearGradient>
        <linearGradient id="pw-hp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2A1438" /><stop offset="1" stopColor="#120624" /></linearGradient>
        <clipPath id="pw-front"><rect x="-40" y="250" width="640" height="200" /></clipPath>
      </defs>
      {/* glow orb + the back half of the orbit */}
      <circle className="orb" cx="230" cy="222" r="178" fill="url(#pw-orb)" />
      <circle cx="230" cy="222" r="150" fill="none" stroke="#D391B0" strokeOpacity=".14" strokeWidth="1.5" />
      <g transform="rotate(-10 240 252)"><ellipse className="orbit" cx="240" cy="252" rx="252" ry="58" fill="none" stroke="url(#pw-ring)" strokeWidth="2.5" />
        <ellipse className="orbit-run" cx="240" cy="252" rx="252" ry="58" fill="none" stroke="#F3C1D8" strokeWidth="3.5" strokeLinecap="round" pathLength="1" /></g>
      {/* steam & z's */}
      <g className="steam" fill="none" stroke="#F3E2D8" strokeWidth="6" strokeLinecap="round">
        <path d="M200 150 c-14 -18 14 -30 0 -50 c-12 -16 8 -26 2 -40" /><path d="M232 146 c-14 -20 14 -34 0 -56 c-12 -16 8 -28 2 -42" /><path d="M264 150 c-14 -18 14 -30 0 -50 c-12 -16 8 -26 2 -40" />
      </g>
      <g className="zz" fill="#F3E2D8" fontFamily="Caveat, cursive" fontWeight="700"><text x="272" y="150" fontSize="26">z</text><text x="292" y="128" fontSize="20">z</text><text x="308" y="110" fontSize="15">z</text></g>
      {/* the cup */}
      <g transform="translate(20 0)">
        <ellipse cx="210" cy="356" rx="142" ry="24" fill="#E7D3D6" opacity=".9" />
        <ellipse cx="210" cy="350" rx="98" ry="14" fill="#CDB3BC" />
        <path d="M298 214 c56 -6 62 76 2 82" fill="none" stroke="#EAD6D4" strokeWidth="18" strokeLinecap="round" />
        <path d="M112 182 L308 182 L296 292 C290 332 250 348 210 348 C170 348 130 332 124 292 Z" fill="url(#pw-body)" />
        <ellipse cx="210" cy="182" rx="98" ry="18" fill="#EED9D6" />
        <ellipse cx="210" cy="183" rx="84" ry="12" fill="#5D3C64" />
        <path d="M210 189 C200 182 196 178 201 175 C205 173 208 175 210 178 C212 175 215 173 219 175 C224 178 220 182 210 189Z" fill="#E8C9D6" />
        <g className="face" stroke="#2A1438" strokeWidth="5" strokeLinecap="round" fill="none">
          <g className="sleep"><path d="M164 240 q12 9 24 0" /><path d="M232 240 q12 9 24 0" /><path d="M203 266 q7 4 14 0" /></g>
          <g className="awake"><ellipse cx="176" cy="240" rx="7" ry="9.5" fill="#2A1438" stroke="none" /><circle cx="179" cy="236" r="2.4" fill="#fff" stroke="none" /><path d="M232 242 q12 -11 24 0" /><path d="M194 262 q16 15 32 0" /></g>
        </g>
        <circle cx="156" cy="262" r="11" fill="#E39BB8" opacity=".7" /><circle cx="264" cy="262" r="11" fill="#E39BB8" opacity=".7" />
        {/* headphones */}
        <g className="hp">
          <path d="M100 226 C 94 64, 326 64, 320 226" fill="none" stroke="url(#pw-hp)" strokeWidth="18" strokeLinecap="round" />
          <path d="M104 214 C 100 78, 320 78, 316 214" fill="none" stroke="#D391B0" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />
          {[86, 300].map((x) => (
            <g key={x}>
              <rect x={x - 6} y="192" width="46" height="82" rx="20" fill="url(#pw-hp)" />
              <rect x={x - 6} y="192" width="46" height="82" rx="20" fill="none" stroke="#D391B0" strokeOpacity=".7" strokeWidth="2" className="cup-rim" />
              <g stroke="#D391B0" strokeWidth="3.5" strokeLinecap="round" className="cup-glyph">
                <line x1={x + 8} y1="226" x2={x + 8} y2="240" /><line x1={x + 17} y1="219" x2={x + 17} y2="247" /><line x1={x + 26} y1="226" x2={x + 26} y2="240" />
              </g>
            </g>
          ))}
          <circle className="led" cx="326" cy="204" r="4" />
          <g className="waves" fill="none" stroke="#F3C1D8" strokeWidth="3" strokeLinecap="round">
            <path d="M66 214 q-14 19 0 38" /><path d="M54 204 q-22 29 0 58" /><path d="M362 214 q14 19 0 38" /><path d="M374 204 q22 29 0 58" />
          </g>
        </g>
      </g>
      {/* front half of the orbit passes in front of the cup */}
      <g transform="rotate(-10 240 252)" clipPath="url(#pw-front)"><ellipse className="orbit" cx="240" cy="252" rx="252" ry="58" fill="none" stroke="url(#pw-ring)" strokeWidth="2.5" /></g>
      {/* the pairing beam: phone → ear cup */}
      <path className="beam" d="M452 236 Q 410 196 362 226" fill="none" stroke="#F3C1D8" strokeWidth="3" strokeLinecap="round" pathLength="1" />
      <path className="beam-dots" d="M452 236 Q 410 196 362 226" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" pathLength="1" />
      <g className="sig" fill="none" stroke="#F3C1D8" strokeWidth="2.5" strokeLinecap="round"><path d="M448 214 q-12 14 0 28" /><path d="M438 206 q-20 22 0 44" /></g>
      {/* the phone */}
      <g transform="translate(452 128) rotate(8)">
        <rect x="0" y="0" width="98" height="196" rx="18" fill="#140832" stroke="#9F6496" strokeWidth="2.5" />
        <rect x="6" y="8" width="86" height="180" rx="13" fill="url(#pw-screen)" />
        <rect x="36" y="13" width="26" height="6" rx="3" fill="#000" opacity=".6" />
        <circle cx="49" cy="46" r="15" fill="#D391B0" /><g stroke="#1A0828" strokeWidth="2.6" strokeLinecap="round"><line x1="43" y1="44" x2="43" y2="50" /><line x1="49" y1="40" x2="49" y2="53" /><line x1="55" y1="44" x2="55" y2="50" /></g>
        <text className="ph-status" x="49" y="78" textAnchor="middle" fontFamily="Figtree, sans-serif" fontSize="8.5" fontWeight="700" fill="#F3C1D8">{status}</text>
        <g className="ph-wave">{BARS.map((h, i) => <rect key={i} x={14 + i * 6} y={104 - h * 14} width="3.4" height={h * 28} rx="1.7" fill="#D391B0" style={{ animationDelay: `${(i % 4) * 0.12}s` }} />)}</g>
        <line x1="14" y1="132" x2="84" y2="132" stroke="#5D3C64" strokeWidth="2" strokeLinecap="round" />
        <line className="ph-prog" x1="14" y1="132" x2="44" y2="132" stroke="#D391B0" strokeWidth="2" strokeLinecap="round" />
        <circle cx="49" cy="156" r="11" fill="#D391B0" /><path d="M46 151 L54 156 L46 161 Z" fill="#1A0828" />
        <path d="M22 152 l6 4 l-6 4 z M76 152 l-6 4 l6 4 z" fill="#9F6496" />
        <path d="M49 178 c-4 -4 -8 -1 -5 2 l5 4 l5 -4 c3 -3 -1 -6 -5 -2z" fill="none" stroke="#9F6496" strokeWidth="1.6" />
      </g>
      <g className="spark" fill="#FFE3F0"><path d="M290 216 l4 -12 l4 12 l12 4 l-12 4 l-4 12 l-4 -12 l-12 -4z" /></g>
    </svg>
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
