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
  const p = Math.min(1, Math.max(0, progress))
  // tape winds from the left spool onto the right one as the song plays
  const left = 7.5 + 9 * (1 - p), right = 7.5 + 9 * p
  const dur = `${barSeconds(t)}s`
  const spool = (cx: number, r: number) => (
    <g>
      <circle cx={cx} cy={61} r={r} fill={`url(#${id}t)`} />
      <circle cx={cx} cy={61} r={r} fill="none" stroke="#000" strokeOpacity=".25" strokeWidth=".6" />
      <g className={'reel' + (spinning ? ' on' : '')} style={{ animationDuration: dur }}>
        <circle cx={cx} cy={61} r={6.6} fill="#F6F0E6" />
        <circle cx={cx} cy={61} r={6.6} fill="none" stroke="#000" strokeOpacity=".2" strokeWidth=".5" />
        {[0, 60, 120, 180, 240, 300].map((a) => <rect key={a} x={cx - 0.95} y={54.2} width={1.9} height={3.6} rx={0.4} fill="#2A2420" transform={`rotate(${a} ${cx} 61)`} />)}
        <circle cx={cx} cy={61} r={2.5} fill="#2A2420" />
      </g>
    </g>
  )
  const screw = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <circle cx={x} cy={y} r={2.7} fill={fg} opacity={0.22} />
      <circle cx={x} cy={y} r={2.1} fill="#C9C2B8" />
      <path d={`M${x - 1.3} ${y - 1.3} L${x + 1.3} ${y + 1.3} M${x + 1.3} ${y - 1.3} L${x - 1.3} ${y + 1.3}`} stroke="#6B645C" strokeWidth=".6" />
    </g>
  )
  const name = (title || t?.title || '').slice(0, 24)
  return (
    <svg className={'cassette ' + (className || '')} style={style} viewBox="0 0 200 128" role="img" aria-label={`cassette: ${title || t?.title || ''}`}>
      <defs>
        <linearGradient id={id + 'b'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".22" /><stop offset=".45" stopColor="#fff" stopOpacity=".04" /><stop offset="1" stopColor="#000" stopOpacity=".18" /></linearGradient>
        <radialGradient id={id + 't'}><stop offset=".35" stopColor="#5A3A24" /><stop offset=".8" stopColor="#3A2416" /><stop offset="1" stopColor="#2A1A10" /></radialGradient>
        <linearGradient id={id + 'w'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".2" /><stop offset=".45" stopColor="#fff" stopOpacity=".03" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <clipPath id={id + 'c'}><rect x={13} y={10} width={174} height={78} rx={5} /></clipPath>
        <clipPath id={id + 'v'}><rect x={50} y={47.5} width={100} height={27} rx={6} /></clipPath>
      </defs>
      {/* shell */}
      <rect x={1} y={1} width={198} height={126} rx={8} fill={body} />
      <rect x={1} y={1} width={198} height={126} rx={8} fill={`url(#${id}b)`} />
      <rect x={1.5} y={1.5} width={197} height={125} rx={7.5} fill="none" stroke="#000" strokeOpacity=".22" />
      <rect x={4.5} y={4.5} width={191} height={119} rx={6} fill="none" stroke="#fff" strokeOpacity=".12" />
      {/* paper label */}
      <g clipPath={`url(#${id}c)`}>
        <rect x={13} y={10} width={174} height={78} fill="#F7F0E4" />
        {t && <image href={coverURL(t, 256)} x={13} y={44} width={174} height={174} preserveAspectRatio="xMidYMin slice" opacity={0.92} />}
        <rect x={13} y={10} width={174} height={7} fill={body} opacity={0.75} />
        <rect x={13} y={40} width={174} height={4} fill={body} opacity={0.55} />
        <line x1={20} y1={34} x2={164} y2={34} stroke="#2A2228" strokeOpacity=".16" strokeWidth=".6" />
      </g>
      <text x={21} y={31} className="hand" fill="#2A2228" fontSize={14.5}>{name}</text>
      <circle cx={176.5} cy={26.5} r={7.2} fill={body} />
      <text x={176.5} y={30} textAnchor="middle" fill={fg} fontSize={9.5} fontWeight={800} fontFamily="Figtree, sans-serif">{side}</text>
      {/* the window */}
      <rect x={48} y={45.5} width={104} height={31} rx={7.5} fill="#000" opacity={0.35} />
      <g clipPath={`url(#${id}v)`}>
        <rect x={50} y={47.5} width={100} height={27} fill="#1C1618" opacity={0.92} />
        <path d={`M${78 - left} 72 H${122 + right}`} stroke="#3A2416" strokeWidth="1.6" />
        {spool(78, left)}
        {spool(122, right)}
        <rect x={94} y={52} width={12} height={18} rx={1.5} fill="#000" opacity={0.35} />
        <rect x={50} y={47.5} width={100} height={27} fill={`url(#${id}w)`} />
      </g>
      <rect x={50} y={47.5} width={100} height={27} rx={6} fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth=".7" />
      {sub && <text x={100} y={85} textAnchor="middle" fill="#2A2228" opacity={0.75} fontSize={6.6} letterSpacing=".12em" fontFamily="JetBrains Mono, monospace">{sub.toUpperCase().slice(0, 34)}</text>}
      {/* head opening */}
      <path d="M40 127 L49 97 H151 L160 127 Z" fill="#000" opacity={0.16} />
      <path d="M49 97 H151" stroke="#fff" strokeOpacity=".14" />
      <circle cx={62} cy={115} r={3.2} fill="#000" opacity={0.55} /><circle cx={138} cy={115} r={3.2} fill="#000" opacity={0.55} />
      <rect x={91} y={108} width={18} height={9} rx={2} fill="#000" opacity={0.5} />
      <rect x={76} y={111} width={5} height={5} rx={1} fill="#000" opacity={0.4} /><rect x={119} y={111} width={5} height={5} rx={1} fill="#000" opacity={0.4} />
      <text x={24} y={121} fill={fg} opacity={0.45} fontSize={6} fontWeight={800} fontFamily="Figtree, sans-serif" letterSpacing=".08em">C60</text>
      <text x={176} y={121} textAnchor="end" fill={fg} opacity={0.45} fontSize={6} fontWeight={800} fontFamily="Figtree, sans-serif" letterSpacing=".08em">NR</text>
      {[[8, 8], [192, 8], [8, 120], [192, 120]].map(([x, y]) => screw(x, y))}
      {screw(100, 103)}
      {/* gloss */}
      <path d="M1 30 L60 1 H92 L1 70 Z" fill="#fff" opacity={0.06} />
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
