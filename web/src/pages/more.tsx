import { useEffect, useRef, useState } from 'react'
import { LuBird, LuChartColumn, LuCloudRain, LuCoffee, LuDisc3, LuFlame, LuPause, LuPlay, LuRotateCcw, LuWind } from 'react-icons/lu'
import { AMBIENCE, AmbienceLayer } from '../audio/player'
import { CONTEXT_NICE, DIM_LABEL } from '../brain/space'
import { CONTEXTS, DIMS, MapData, Report } from '../brain/types'
import * as A from '../state/actions'
import { byId, useStore } from '../state/store'
import { Cover, cssColor, mixRgb, Empty, Radar, Shelf, TrackList } from '../ui/common'

const AMB_ICON: Record<AmbienceLayer, typeof LuCloudRain> = { rain: LuCloudRain, cafe: LuCoffee, fire: LuFlame, vinyl: LuDisc3, wind: LuWind, birds: LuBird }

// --------------------------------------------------------------- focus ---
export function Focus() {
  const { focus, amb, current } = useStore((s) => ({ focus: s.focus, amb: s.amb, current: s.current }))
  const total = (focus.phase === 'break' ? focus.breakMin : focus.minutes) * 60
  const frac = focus.phase === 'idle' ? 1 : focus.remaining / total
  const mm = String(Math.floor(focus.remaining / 60)).padStart(2, '0'), ss = String(focus.remaining % 60).padStart(2, '0')
  const t = byId(current)
  const R = 46, C = 2 * Math.PI * R
  return (
    <div className="page">
      <div className="page-title"><div><p className="eyebrow">pomodoro · focus-safe queue · ambience</p><h1>focus brew</h1><p>start a block and the brain switches to sparse, steady tracks that won't pull your attention. layer rain or a café behind it.</p></div></div>
      <div className="focus-wrap">
        <div className="box" style={{ alignItems: 'center' }}>
          <div className="timer">
            <svg viewBox="0 0 100 100" aria-hidden>
              <circle cx="50" cy="50" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="4" />
              <circle cx="50" cy="50" r={R} fill="none" stroke={focus.phase === 'break' ? 'var(--latte)' : 'var(--accent)'} strokeWidth="4" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 50 50)" style={{ transition: 'stroke-dashoffset 1s linear' }} />
            </svg>
            <div>
              <div className="time" role="timer" aria-live="off">{mm}:{ss}</div>
              <div className="phase">{focus.phase === 'idle' ? 'ready when you are' : focus.phase === 'focus' ? (focus.running ? 'locked in 🎧' : 'paused') : 'break ☕ stretch, sip, breathe'}</div>
            </div>
          </div>
          <div className="chips" role="radiogroup" aria-label="length">
            {[[25, 5], [50, 10], [90, 15]].map(([m, b]) => <button key={m} role="radio" aria-checked={focus.minutes === m} className={'chip' + (focus.minutes === m ? ' on' : '')} onClick={() => A.setFocusMinutes(m, b)}>{m} / {b}</button>)}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {focus.phase === 'idle' ? <button className="btn primary" onClick={() => A.startFocus()}><LuPlay /> start focus</button>
              : <button className="btn primary" onClick={A.pauseFocus}>{focus.running ? <><LuPause /> pause</> : <><LuPlay /> resume</>}</button>}
            <button className="btn ghost" onClick={A.resetFocus}><LuRotateCcw /> reset</button>
          </div>
          <small className="faint">{focus.sessions} block{focus.sessions === 1 ? '' : 's'} done today</small>
          {t && <div className="queue-item on" style={{ maxWidth: 320 }}><Cover t={t} size={96} /><div className="t"><b>{t.title}</b><small>{t.artist}</small></div></div>}
        </div>
        <div className="box">
          <h3>ambience mixer</h3>
          <p className="muted" style={{ margin: 0 }}>every layer is synthesised live — no samples, no loops you'll notice.</p>
          <div className="mixer">
            {AMBIENCE.map((a) => { const Icon = AMB_ICON[a.id]; return (
              <label key={a.id}><Icon /><span>{a.label}</span>
                <input className="range" type="range" min={0} max={1} step={0.01} value={amb[a.id]} aria-label={a.label} style={{ ['--p' as string]: `${amb[a.id] * 100}%` }} onChange={(e) => A.setAmbience(a.id, +e.target.value)} />
              </label>) })}
          </div>
          <div className="chips">
            <button className="chip" onClick={() => { A.setAmbience('rain', 0.6); A.setAmbience('vinyl', 0.3); A.setAmbience('cafe', 0); A.setAmbience('fire', 0) }}>rainy study</button>
            <button className="chip" onClick={() => { A.setAmbience('cafe', 0.55); A.setAmbience('vinyl', 0.2); A.setAmbience('rain', 0) }}>café corner</button>
            <button className="chip" onClick={() => { A.setAmbience('fire', 0.6); A.setAmbience('wind', 0.3); A.setAmbience('rain', 0.2) }}>winter cabin</button>
            <button className="chip" onClick={() => { A.setAmbience('birds', 0.6); A.setAmbience('wind', 0.25); A.setAmbience('rain', 0); A.setAmbience('fire', 0) }}>morning porch</button>
            <button className="chip" onClick={() => AMBIENCE.forEach((a) => A.setAmbience(a.id, 0))}>silence</button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ----------------------------------------------------------- taste map ---
export function TasteMap() {
  const recsAt = useStore((s) => s.recsAt)
  const current = useStore((s) => s.current)
  const [data, setData] = useState<MapData | null>(null)
  const [tip, setTip] = useState<{ x: number; y: number; id: string } | null>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => { void A.eng().map().then(setData) }, [recsAt])
  const layout = (W: number, H: number) => (x: number, y: number) => [W / 2 + x * (W / 2 - 40), H / 2 - y * (H / 2 - 40)] as const
  useEffect(() => {
    const c = cv.current
    if (!c || !data) return
    let raf = 0
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const dpr = Math.min(2, devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight
      if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr }
      const g = c.getContext('2d')!
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H)
      const host = c.parentElement || document.body
      const css = { getPropertyValue: (n: string) => cssColor(host, n) }
      const line = css.getPropertyValue('--line-2'), text3 = css.getPropertyValue('--text-3'), accent = css.getPropertyValue('--accent').trim(), latte = css.getPropertyValue('--latte').trim()
      const P = layout(W, H)
      g.strokeStyle = line; g.lineWidth = 1
      g.beginPath(); g.moveTo(20, H / 2); g.lineTo(W - 20, H / 2); g.moveTo(W / 2, 20); g.lineTo(W / 2, H - 20); g.stroke()
      g.fillStyle = text3; g.font = '12px JetBrains Mono, monospace'
      g.fillText(`${data.axes[0].label} →`, W - 20 - g.measureText(`${data.axes[0].label} →`).width, H / 2 - 8)
      g.fillText(`↑ ${data.axes[1].label}`, W / 2 + 8, 30)
      for (const p of data.points) {
        const t = byId(p.track_id)
        if (!t) continue
        const [x, y] = P(p.x, p.y)
        const r = 5 + t.features.energy * 9
        const v = t.features.valence
        g.globalAlpha = 0.85
        g.fillStyle = mixRgb(accent, latte, v)
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill()
        if (t.id === current) { g.globalAlpha = 1; g.strokeStyle = css.getPropertyValue('--text'); g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 4, 0, Math.PI * 2); g.stroke() }
      }
      g.globalAlpha = 1
      if (data.you) {
        const [x, y] = P(data.you[0], data.you[1])
        const pulse = 10 + Math.sin(now / 400) * 4
        g.strokeStyle = css.getPropertyValue('--text'); g.lineWidth = 2
        g.beginPath(); g.arc(x, y, pulse + 8, 0, Math.PI * 2); g.stroke()
        g.fillStyle = css.getPropertyValue('--text'); g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill()
        g.font = 'bold 13px Figtree, sans-serif'; g.fillText('you', x + 14, y - 12)
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [data, current])
  const hit = (e: React.MouseEvent) => {
    if (!data || !cv.current) return null
    const r = cv.current.getBoundingClientRect(), P = layout(r.width, r.height)
    let best: string | null = null, bd = 18
    for (const p of data.points) { const [x, y] = P(p.x, p.y); const d = Math.hypot(x - (e.clientX - r.left), y - (e.clientY - r.top)); if (d < bd) { bd = d; best = p.track_id } }
    return best ? { x: e.clientX - r.left, y: e.clientY - r.top, id: best } : null
  }
  const tt = tip ? byId(tip.id) : null
  return (
    <div className="page">
      <div className="page-title"><div><p className="eyebrow">pca of the 6-d taste space</p><h1>taste map</h1><p>every song, squashed from six dimensions to two. close dots sound alike. the white ring is your current sweet spot — watch it drift as you listen.</p></div></div>
      <div className="mapbox">
        <canvas ref={cv} onMouseMove={(e) => setTip(hit(e))} onMouseLeave={() => setTip(null)} onClick={(e) => { const h = hit(e); if (h && data) void A.playList(data.points.map((p) => p.track_id), data.points.findIndex((p) => p.track_id === h.id), 'taste map') }} aria-label="taste map; click a dot to play" role="img" />
        {tt && tip && <div className="map-tip" style={{ left: Math.min(tip.x + 14, (cv.current?.clientWidth || 400) - 200), top: tip.y + 14 }}><b>{tt.title}</b><br /><small className="faint">{tt.artist}</small></div>}
      </div>
      <div className="legend">
        <span><i style={{ background: 'var(--latte)' }} />moodier</span><span><i style={{ background: 'var(--accent)' }} />brighter</span><span>bigger dot = more energy</span>
        {data && <span className="mono">axes explain {Math.round((data.explained[0] + data.explained[1]) * 100)}% of the variety</span>}
      </div>
    </div>
  )
}

// -------------------------------------------------------------- report ---
export function ReportPage() {
  const recsAt = useStore((s) => s.recsAt)
  const [r, setR] = useState<Report | null>(null)
  useEffect(() => { void A.eng().report().then(setR) }, [recsAt])
  if (!r) return <div className="page" />
  if (!r.plays) return <div className="page"><div className="page-title"><div><h1>brew report</h1></div></div><Empty icon={<LuChartColumn />} title="nothing to report yet">play a few songs (and skip a few) — your report fills in live.</Empty></div>
  const maxCtx = Math.max(1, ...CONTEXTS.map((c) => r.contexts[c]))
  const ev = r.evolution
  const W = 600, H = 200
  const line = (k: 'energy' | 'valence' | 'warmth') => ev.map((e, i) => `${(i / Math.max(1, ev.length - 1)) * (W - 40) + 30},${H - 24 - e[k] * (H - 44)}`).join(' ')
  return (
    <div className="page">
      <div className="page-title"><div><p className="eyebrow">your brew report · live</p><h1>how you've been listening</h1></div></div>
      <div className="wrapped">
        <div className="tile wide persona">
          <span className="emoji">{r.persona.emoji}</span>
          <p className="eyebrow">your listening persona</p>
          <h2>{r.persona.name}</h2>
          <p className="muted" style={{ margin: 0 }}>{r.persona.blurb}. your order: {r.persona.order}.</p>
          {r.mood_words.length > 0 && <div className="chips">{r.mood_words.map((w) => <span key={w} className="chip accent">{w}</span>)}</div>}
        </div>
        <div className="tile"><p className="eyebrow">minutes brewed</p><span className="num mono">{r.minutes}</span><small className="faint">{r.plays} plays · {r.completes} finished</small></div>
        <div className="tile"><p className="eyebrow">the 30-second rule</p><span className="num mono">{r.early_skips}</span><small className="faint">early skips — the loudest “no” you can give. skip rate {Math.round(r.skip_rate * 100)}%.</small></div>
        <div className="tile"><p className="eyebrow">wildcards kept</p><span className="num mono">{r.wildcards.kept}/{r.wildcards.offered}</span><small className="faint">exploration picks you finished. that's how it finds new favourites.</small></div>
        <div className="tile"><p className="eyebrow">signals learned</p><span className="num mono">{r.learned}</span><small className="faint">each one updated the bandit instantly</small></div>
        <div className="tile wide">
          <p className="eyebrow">when you listen</p>
          <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="plays by time of day">
            {CONTEXTS.map((c, i) => { const bw = (W - 60) / 4 - 20, x = 30 + i * ((W - 60) / 4) + 10, h = (r.contexts[c] / maxCtx) * (H - 60); return (
              <g key={c}><rect x={x} y={H - 30 - h} width={bw} height={Math.max(2, h)} rx={6} fill="var(--accent)" opacity={0.85} /><text x={x + bw / 2} y={H - 10} textAnchor="middle">{CONTEXT_NICE[c]}</text><text x={x + bw / 2} y={H - 36 - h} textAnchor="middle">{r.contexts[c]}</text></g>) })}
          </svg>
        </div>
        <div className="tile">
          <p className="eyebrow">your sweet spot now</p>
          <Radar a={r.peaks} b={r.mood} size={240} />
          <small className="faint">green = learned peak · dashed = average of what you finished</small>
        </div>
        {ev.length > 2 && (
          <div className="tile full">
            <p className="eyebrow">taste evolution · sweet spot after each signal</p>
            <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="taste evolution">
              {[0, 0.5, 1].map((v) => <g key={v}><line x1={30} x2={W - 10} y1={H - 24 - v * (H - 44)} y2={H - 24 - v * (H - 44)} stroke="var(--line)" /><text x={0} y={H - 20 - v * (H - 44)}>{v}</text></g>)}
              <polyline points={line('energy')} fill="none" stroke="var(--accent)" strokeWidth={2.5} />
              <polyline points={line('valence')} fill="none" stroke="var(--latte)" strokeWidth={2.5} strokeDasharray="6 4" />
              <polyline points={line('warmth')} fill="none" stroke="var(--heather)" strokeWidth={2} strokeDasharray="2 4" />
            </svg>
            <div className="legend"><span><i style={{ background: 'var(--accent)' }} />{DIM_LABEL.energy}</span><span><i style={{ background: 'var(--latte)' }} />{DIM_LABEL.valence}</span><span><i style={{ background: 'var(--heather)' }} />{DIM_LABEL.warmth}</span></div>
          </div>
        )}
      </div>
      {r.top_tracks.length > 0 && <Shelf title="your top cups" sub={r.top_artists.length ? `most played artists: ${r.top_artists.join(', ')}` : undefined}><TrackList ids={r.top_tracks} source="your top cups" showWhy={false} /></Shelf>}
      <small className="faint">{DIMS.length} taste dimensions · computed {A.eng().kind === 'server' ? 'by the FastAPI brain' : 'in your browser'}</small>
    </div>
  )
}
