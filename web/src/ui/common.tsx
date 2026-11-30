import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  LuChevronRight, LuCirclePlay, LuEllipsis, LuFlaskConical, LuHeart, LuListPlus, LuPause, LuPlay, LuPlus, LuSparkles, LuThumbsDown, LuTrash2, LuUser,
} from 'react-icons/lu'
import { DIM_LABEL, DIM_WORDS } from '../brain/space'
import { DIMS, Track, Vec, Why } from '../brain/types'
import * as A from '../state/actions'
import { byId, useStore } from '../state/store'
import { coverURL } from './cover'

export const fmt = (s: number) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

export function Cover({ t, size = 256, className, alt = '' }: { t?: Pick<Track, 'id' | 'palette' | 'motif'>; size?: number; className?: string; alt?: string }) {
  if (!t) return <div className={className} style={{ background: 'var(--surface-2)' }} />
  return <img className={className} src={coverURL(t, size)} alt={alt} width={size} height={size} loading="lazy" decoding="async" />
}

export function vibeLine(t: Track) {
  const f = t.features
  const top = [...DIMS].sort((a, b) => Math.abs(f[b] - 0.5) - Math.abs(f[a] - 0.5)).slice(0, 2)
  return top.map((k) => (f[k] > 0.5 ? DIM_WORDS[k][1] : DIM_WORDS[k][0])).join(' · ')
}

export function Eq({ paused }: { paused?: boolean }) {
  return <span className={'eq' + (paused ? ' paused' : '')} aria-hidden><i /><i /><i /></span>
}

// ----------------------------------------------------------- track menu --
export function TrackMenu({ id, at, onClose, playlistId }: { id: string; at: { x: number; y: number }; onClose: () => void; playlistId?: string }) {
  const playlists = useStore((s) => s.playlists)
  const liked = useStore((s) => s.likes.includes(id))
  const [sub, setSub] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(at)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({ x: Math.max(8, Math.min(at.x, innerWidth - r.width - 8)), y: Math.max(8, Math.min(at.y, innerHeight - r.height - 8)) })
  }, [at, sub])
  useEffect(() => {
    const close = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    setTimeout(() => window.addEventListener('pointerdown', close))
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc) }
  }, [onClose])
  const t = byId(id)
  const run = (f: () => unknown) => () => { onClose(); void f() }
  return (
    <div className="menu" ref={ref} style={{ left: pos.x, top: pos.y }} role="menu">
      <button onClick={run(() => A.addToQueue(id))}><LuListPlus /> add to queue</button>
      <button onClick={run(() => A.playSimilar(id))}><LuSparkles /> play more like this</button>
      <button onClick={run(() => A.toggleLike(id))}><LuHeart /> {liked ? 'remove from liked' : 'save to liked'}</button>
      <button onClick={() => setSub(!sub)}><LuPlus /> add to playlist <LuChevronRight style={{ marginLeft: 'auto' }} /></button>
      {sub && (
        <div className="sub">
          <button onClick={run(async () => { const p = await A.createPlaylist(`${t?.title} & friends`, [id]); A.go(`playlist-${p.id}`) })}><LuPlus /> new playlist</button>
          {playlists.map((p) => <button key={p.id} onClick={run(() => A.addToPlaylist(p.id, id))}>{p.name}</button>)}
        </div>
      )}
      {playlistId && <button onClick={run(() => A.removeFromPlaylist(playlistId, id))}><LuTrash2 /> remove from this playlist</button>}
      {t && !t.upload && <button onClick={run(() => A.go(`artist-${t.artistId}`))}><LuUser /> go to artist</button>}
      <hr />
      <button onClick={run(() => A.dislike(id))}><LuThumbsDown /> not for me</button>
    </div>
  )
}

export function useMenu() {
  const [menu, setMenu] = useState<{ id: string; at: { x: number; y: number } } | null>(null)
  const open = (id: string, e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setMenu({ id, at: { x: e.clientX, y: e.clientY } }) }
  return { menu, open, close: () => setMenu(null) }
}

// ------------------------------------------------------------ track list --
export function TrackList({ ids, source, playlistId, showWhy = true, numbered = true }: { ids: string[]; source: string; playlistId?: string; showWhy?: boolean; numbered?: boolean }) {
  const { current, playing, likes, why, exploring } = useStore((s) => ({ current: s.current, playing: s.playing, likes: s.likes, why: s.why, exploring: s.exploring }))
  const { menu, open, close } = useMenu()
  const tracks = ids.map(byId).filter(Boolean) as Track[]
  if (!tracks.length) return null
  return (
    <div className="tracks" role="list">
      <div className="tr th" aria-hidden>
        <span className="n">#</span><span /><span>title</span><span className="vibe">{showWhy ? 'why it’s here' : 'vibe'}</span><span className="d">time</span><span />
      </div>
      {tracks.map((t, i) => {
        const on = t.id === current
        const w = why[t.id]
        return (
          <div key={t.id + i} role="listitem" className={'tr' + (on ? ' on' : '') + (menu?.id === t.id ? ' menu-open' : '')}
            onDoubleClick={() => A.playList(ids, i, source)} onContextMenu={(e) => open(t.id, e)}>
            <span className="n">
              {on ? <Eq paused={!playing} /> : <span className="num">{numbered ? i + 1 : ''}</span>}
              <button className="icon-btn hoverplay" aria-label={`play ${t.title}`} onClick={() => (on ? A.toggle() : A.playList(ids, i, source))}>{on && playing ? <LuPause /> : <LuPlay />}</button>
            </span>
            <button onClick={() => A.playList(ids, i, source)} aria-label={`play ${t.title}`}><Cover t={t} size={96} /></button>
            <div className="ti">
              <b>{t.title}</b>
              <small>{t.upload ? 'your upload' : <button onClick={() => A.go(`artist-${t.artistId}`)}>{t.artist}</button>}</small>
            </div>
            <span className="vibe" title={w?.text}>{showWhy && w ? (exploring[t.id] ? '✦ ' : '') + w.text : vibeLine(t)}</span>
            <span className="d mono">{fmt(t.duration)}</span>
            <span className="acts">
              <button className={'icon-btn' + (likes.includes(t.id) ? ' on' : '')} aria-label="like" onClick={() => A.toggleLike(t.id)}>
                <LuHeart fill={likes.includes(t.id) ? 'currentColor' : 'none'} />
              </button>
              <button className="icon-btn" aria-label="more" onClick={(e) => open(t.id, e)}><LuEllipsis /></button>
            </span>
          </div>
        )
      })}
      {menu && <TrackMenu id={menu.id} at={menu.at} onClose={close} playlistId={playlistId} />}
    </div>
  )
}

// ------------------------------------------------------------------ cards --
export function TrackCard({ id, list, source, explore }: { id: string; list: string[]; source: string; explore?: boolean }) {
  const t = byId(id)
  const why = useStore((s) => s.why[id])
  const { current, playing } = useStore((s) => ({ current: s.current, playing: s.playing }))
  const { menu, open, close } = useMenu()
  if (!t) return null
  const on = current === id
  return (
    <div className={'card' + (explore ? ' explore' : '')} onContextMenu={(e) => open(id, e)}>
      <div className="art">
        <Cover t={t} size={256} alt="" />
        {explore && <span className="badge-wild">✦ wildcard</span>}
        <button className="play-fab fab" aria-label={`play ${t.title}`} onClick={() => (on ? A.toggle() : A.playList(list, Math.max(0, list.indexOf(id)), source))}>
          {on && playing ? <LuPause /> : <LuPlay />}
        </button>
      </div>
      <div>
        <b>{t.title}</b>
        <small>{t.artist}</small>
      </div>
      {why && <div className="why-line">{explore ? <LuFlaskConical /> : <LuSparkles />}<span>{why.text}</span></div>}
      {menu && <TrackMenu id={menu.id} at={menu.at} onClose={close} />}
    </div>
  )
}

export function Shelf({ title, sub, children, action }: { title: string; sub?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section>
      <div className="shelf-head">
        <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function PlayAll({ ids, source }: { ids: string[]; source: string }) {
  const { current, playing, qs } = useStore((s) => ({ current: s.current, playing: s.playing, qs: s.queueSource }))
  const active = playing && current && ids.includes(current) && qs === source
  return (
    <button className="play-fab" aria-label={active ? 'pause' : 'play all'} onClick={() => (active ? A.toggle() : A.playList(ids, 0, source))}>
      {active ? <LuPause /> : <LuPlay />}
    </button>
  )
}

// ------------------------------------------------------------ vibe bars --
export function VBars({ v, weights, compare }: { v: Vec; weights?: Vec; compare?: Vec }) {
  return (
    <div className="vbars">
      {DIMS.map((k) => (
        <div key={k} style={{ display: 'contents' }}>
          <span className="lab">{DIM_LABEL[k]}</span>
          <div className={'meter' + (weights && weights[k] < 0.3 ? ' faint' : '')} title={`${DIM_WORDS[k][0]} ↔ ${DIM_WORDS[k][1]}`}>
            <i style={{ width: `${Math.round(v[k] * 100)}%` }} />
            {compare && <span style={{ position: 'absolute', top: -2, bottom: -2, width: 2, background: 'var(--text)', left: `${compare[k] * 100}%`, borderRadius: 2 }} />}
          </div>
          <span className="v">{Math.round(v[k] * 100)}</span>
        </div>
      ))}
    </div>
  )
}

export function Radar({ a, b, size = 260 }: { a: Vec; b?: Vec | null; size?: number }) {
  const c = size / 2, R = size / 2 - 34
  const pt = (v: number, i: number) => { const ang = -Math.PI / 2 + (i * 2 * Math.PI) / DIMS.length; return [c + Math.cos(ang) * R * v, c + Math.sin(ang) * R * v] }
  const poly = (v: Vec) => DIMS.map((k, i) => pt(v[k], i).join(',')).join(' ')
  return (
    <svg className="radar" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="taste radar">
      {[0.25, 0.5, 0.75, 1].map((r) => <polygon key={r} points={DIMS.map((_, i) => pt(r, i).join(',')).join(' ')} fill="none" stroke="var(--line-2)" strokeWidth={1} />)}
      {DIMS.map((k, i) => { const [x, y] = pt(1, i); const [lx, ly] = pt(1.2, i); return <g key={k}><line x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" /><text x={lx} y={ly + 4} textAnchor="middle" fontSize={11} fill="var(--text-3)">{DIM_LABEL[k]}</text></g> })}
      {b && <polygon points={poly(b)} fill="color-mix(in srgb, var(--latte) 25%, transparent)" stroke="var(--latte)" strokeWidth={1.5} strokeDasharray="4 3" />}
      <polygon points={poly(a)} fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth={2} />
      {DIMS.map((k, i) => { const [x, y] = pt(a[k], i); return <circle key={k} cx={x} cy={y} r={3.5} fill="var(--accent)" /> })}
    </svg>
  )
}

export function Contrib({ why }: { why: Why }) {
  const max = Math.max(0.05, ...DIMS.map((k) => Math.abs(why.contributions[k])))
  return (
    <div className="contrib">
      {DIMS.map((k) => {
        const v = why.contributions[k], w = (Math.abs(v) / max) * 50
        return (
          <div key={k} style={{ display: 'contents' }}>
            <span className="lab">{DIM_LABEL[k]}</span>
            <span className="track"><i style={{ left: v >= 0 ? '50%' : `${50 - w}%`, width: `${w}%`, background: v >= 0 ? 'var(--accent)' : 'var(--warn)' }} /></span>
            <span className="v mono">{v >= 0 ? '+' : ''}{v.toFixed(2)}</span>
          </div>
        )
      })}
    </div>
  )
}

export function WhyText({ why }: { why: Why }) {
  const because = why.because ? byId(why.because) : null
  return (
    <>
      <div className="big">{why.exploring ? '✦ ' : ''}{why.text}</div>
      {because && <small className="muted">sounds like <b>“{because.title}”</b>, which you liked</small>}
    </>
  )
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return <div className="empty">{icon}<b>{title}</b>{children}</div>
}
export { LuCirclePlay }

/** Resolve a theme token (which may be a color-mix()) to a plain rgb() string for canvas. */
export function cssColor(el: Element, name: string): string {
  const probe = document.createElement('span')
  probe.style.cssText = `position:absolute;visibility:hidden;color:var(${name})`
  el.appendChild(probe)
  const c = getComputedStyle(probe).color
  probe.remove()
  return c
}

/** Blend two rgb()/rgba() strings: t=1 gives a, t=0 gives b. */
export function mixRgb(a: string, b: string, t: number): string {
  const p = (x: string) => { const n = (x.replace(/^color\(srgb/, '').match(/[\d.]+/g) || ['0', '0', '0']).slice(0, 3).map(Number); return x.startsWith('color(') ? n.map((v) => v * 255) : n }
  const A = p(a), B = p(b)
  return `rgb(${A.map((v, i) => Math.round(v * t + B[i] * (1 - t))).join(',')})`
}
