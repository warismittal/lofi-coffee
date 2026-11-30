// Physical media: every track lives on a cassette, a CD or a vinyl record.
// Pure SVG/CSS so they theme with the palette and their reels/discs turn while playing.
import type { CSSProperties, ReactNode } from 'react'
import { LuPause, LuPlay } from 'react-icons/lu'
import { fnv1a } from '../brain/rng'
import type { Track } from '../brain/types'
import * as A from '../state/actions'
import { useStore } from '../state/store'
import { coverURL } from './cover'
import { currentTheme } from './themes'

export type Format = 'cassette' | 'cd' | 'vinyl'
export const formatOf = (t?: Pick<Track, 'format' | 'upload'> | null): Format => (t?.upload ? 'cd' : t?.format || 'cd')
export const FORMAT_LABEL: Record<Format, string> = { cassette: 'cassette', cd: 'compact disc', vinyl: '12" vinyl' }

function shellFor(key: string, i?: number) {
  const sh = currentTheme().shell
  return sh[(i ?? fnv1a(key)) % sh.length]
}
const ink = (hex: string) => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#1b1b1f' : '#f4ede2'
}
const barSeconds = (t?: Track | null) => (t?.recipe ? (60 / t.recipe.bpm) * 4 : 3)

// ------------------------------------------------------------- cassette --
export function Cassette({ t, title, sub, spinning = false, progress = 0, color, side = 'A', className, style }: {
  t?: Track | null; title?: string; sub?: string; spinning?: boolean; progress?: number; color?: string; side?: string; className?: string; style?: CSSProperties
}) {
  const body = color || shellFor(t?.artistId || title || 'tape', t ? parseInt(t.artistId.replace(/\D/g, ''), 10) : undefined)
  const fg = ink(body)
  const id = `c${fnv1a((t?.id || title || '') + body).toString(36)}`
  const left = 7 + 8 * (1 - progress), right = 7 + 8 * progress
  const reel = (cx: number, r: number) => (
    <g>
      <circle cx={cx} cy={60} r={r} fill="#3a2a22" opacity={0.9} />
      <g className={'reel' + (spinning ? ' on' : '')} style={{ animationDuration: `${barSeconds(t)}s` }}>
        <circle cx={cx} cy={60} r={6.5} fill="#f6efe4" />
        {[0, 60, 120, 180, 240, 300].map((a) => <rect key={a} x={cx - 0.9} y={53} width={1.8} height={3.4} fill="#2a2420" transform={`rotate(${a} ${cx} 60)`} />)}
        <circle cx={cx} cy={60} r={2.6} fill="#2a2420" />
      </g>
    </g>
  )
  return (
    <svg className={'cassette ' + (className || '')} style={style} viewBox="0 0 200 128" role="img" aria-label={`cassette: ${title || t?.title || ''}`}>
      <defs>
        <clipPath id={id + 'l'}><rect x={14} y={12} width={172} height={70} rx={4} /></clipPath>
        <linearGradient id={id + 'g'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".18" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <rect x={1} y={1} width={198} height={126} rx={9} fill={body} />
      <rect x={1} y={1} width={198} height={126} rx={9} fill={`url(#${id}g)`} />
      {[[9, 9], [191, 9], [9, 119], [191, 119]].map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r={2.4} fill={fg} opacity={0.35} />)}
      <g clipPath={`url(#${id}l)`}>
        <rect x={14} y={12} width={172} height={70} fill="#f4ecdf" />
        {t && <image href={coverURL(t, 256)} x={14} y={40} width={172} height={172} preserveAspectRatio="xMidYMin slice" opacity={0.95} />}
        <rect x={14} y={36} width={172} height={4} fill={body} opacity={0.85} />
      </g>
      <text x={22} y={31} className="hand" fill="#2a2228" fontSize={15}>{(title || t?.title || '').slice(0, 26)}</text>
      <text x={178} y={31} textAnchor="end" fill="#2a2228" fontSize={13} fontWeight={800} fontFamily="Figtree, sans-serif">{side}</text>
      <rect x={52} y={47} width={96} height={26} rx={13} fill="#17141a" opacity={0.88} />
      <rect x={56} y={50} width={88} height={20} rx={10} fill="#241d20" />
      {reel(78, left)}
      {reel(122, right)}
      <rect x={95} y={52} width={10} height={16} rx={1} fill="#4b3a30" opacity={0.7} />
      <path d="M40 127 L50 98 H150 L160 127 Z" fill={fg} opacity={0.14} />
      {[66, 84, 116, 134].map((x) => <circle key={x} cx={x} cy={114} r={2.6} fill={fg} opacity={0.3} />)}
      {sub && <text x={100} y={93} textAnchor="middle" fill={fg} opacity={0.8} fontSize={7.5} letterSpacing=".12em" fontFamily="JetBrains Mono, monospace">{sub.toUpperCase().slice(0, 34)}</text>}
    </svg>
  )
}

// ----------------------------------------------------------------- disc --
export function Disc({ t, kind, spinning = false, size, className, style }: { t?: Track | null; kind: 'cd' | 'vinyl'; spinning?: boolean; size?: number | string; className?: string; style?: CSSProperties }) {
  const label = t ? coverURL(t, 256) : ''
  return (
    <div className={`disc ${kind} ${spinning ? 'on' : ''} ${className || ''}`} style={{ width: size, height: size, animationDuration: kind === 'vinyl' ? '1.8s' : '1.1s', ...style }} aria-hidden>
      <div className="label" style={{ backgroundImage: label ? `url(${label})` : undefined }} />
      <div className="hole" />
    </div>
  )
}

// ------------------------------------------------------------ the object --
export function Media({ t, spinning, progress, className, style }: { t: Track; spinning?: boolean; progress?: number; className?: string; style?: CSSProperties }) {
  const f = formatOf(t)
  if (f === 'cassette') return <Cassette t={t} spinning={spinning} progress={progress} sub={`${t.artist} · side a`} className={className} style={style} />
  return <Disc t={t} kind={f} spinning={spinning} className={className} style={style} />
}

/** A shelf item: cassette in its case, CD in a jewel case, or LP in its sleeve. Click to play. */
export function MediaCard({ t, list, source, why, wild, children }: { t: Track; list: string[]; source: string; why?: string; wild?: boolean; children?: ReactNode }) {
  const { on, playing } = useStore((s) => ({ on: s.current === t.id, playing: s.playing }))
  const f = formatOf(t)
  const play = () => (on ? A.toggle() : A.playList(list, Math.max(0, list.indexOf(t.id)), source))
  return (
    <div className={`mcard ${f}${on ? ' on' : ''}${wild ? ' wild' : ''}`}>
      <button className="mobj" onClick={play} aria-label={`${on && playing ? 'pause' : 'play'} ${t.title}`}>
        {f === 'cassette' ? (
          <span className="case"><Cassette t={t} spinning={on && playing} sub={t.artist} /></span>
        ) : (
          <span className="sleeve">
            <Disc t={t} kind={f} spinning={on && playing} className="peek" />
            <img className="art" src={coverURL(t, 256)} alt="" loading="lazy" />
            {f === 'cd' && <i className="hinge" />}
          </span>
        )}
        <span className="pp">{on && playing ? <LuPause /> : <LuPlay />}</span>
        {wild && <span className="wildtag">✦ wildcard</span>}
      </button>
      <div className="mmeta">
        <b>{t.title}</b>
        <small>{t.upload ? 'your upload' : <a href={`#artist-${t.artistId}`}>{t.artist}</a>} · <span className="fmt">{f === 'cd' ? 'cd' : f}</span></small>
        {why && <em>{why}</em>}
        {children}
      </div>
    </div>
  )
}

/** A mixtape: your playlist as a hand-labelled cassette. */
export function Mixtape({ name, count, href, i = 0, sub }: { name: string; count: number; href: string; i?: number; sub?: string }) {
  return (
    <a className="mixtape" href={href}>
      <Cassette title={name} color={currentTheme().shell[i % currentTheme().shell.length]} side={String.fromCharCode(65 + (i % 2))} sub={sub || `${count} songs`} />
      <span className="mmeta"><b>{name}</b><small>{count} song{count === 1 ? '' : 's'}</small></span>
    </a>
  )
}
