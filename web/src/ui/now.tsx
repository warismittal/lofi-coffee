// The deck, full screen: the song's own cassette (reels winding as it plays),
// CD or record, ringed by a live spectrum — with its liner note, the band
// playing on it, and the host's words while an episode is on air.
import { useEffect, useRef, useState } from 'react'
import { LuChevronDown, LuHeart, LuPause, LuPlay, LuSkipBack, LuSkipForward, LuSparkles, LuThumbsDown } from 'react-icons/lu'
import { SECTION_CAPTIONS } from '../audio/arrange'
import { player } from '../audio/player'
import { ARTIST_NOTES, feel } from '../brain/stories'
import * as A from '../state/actions'
import { byId, setState, useStore } from '../state/store'
import { fmt } from './common'
import { INSTRUMENT_ART, INSTRUMENT_NAMES } from './instruments'
import { Cassette, Disc, FORMAT_LABEL, formatOf } from './media'

const SECTION_NAME: Record<string, string> = { intro: 'intro', A: 'verse', B: 'bridge', outro: 'outro' }

export function NowBrewing() {
  const s = useStore((st) => ({
    current: st.current, playing: st.playing, position: st.position, why: st.current ? st.why[st.current] : undefined,
    liked: st.current ? st.likes.includes(st.current) : false, exploring: st.current ? st.exploring[st.current] : false, source: st.queueSource,
    onAir: st.onAir, talking: st.talking, caption: st.caption, ep: st.episode,
  }))
  const t = byId(s.current)
  const ring = useRef<HTMLCanvasElement>(null)
  const [scrub, setScrub] = useState<number | null>(null)
  useRing(ring)
  if (!t) return null
  const sec = player.section
  const caps = SECTION_CAPTIONS[sec] || SECTION_CAPTIONS.A
  const cap = caps[Math.floor(s.position / 20) % caps.length]
  const pos = scrub ?? s.position
  const r = t.recipe
  const f = formatOf(t)
  const note = ARTIST_NOTES[t.artistId]
  const band = r ? [r.keys, r.lead, ...(r.bass ? ['bass'] : []), ...(r.drums > 0.05 ? ['drums'] : [])] : []
  return (
    <div className={'now fmt-' + f} role="dialog" aria-modal="true" aria-label={`now playing ${t.title}`}>
      <button className="close" aria-label="close" onClick={() => setState({ nowOpen: false })}><LuChevronDown /></button>
      <div className="now-stage">
        <canvas className="ring" ref={ring} width={720} height={720} aria-hidden />
        <div className="now-obj">
          {f === 'cassette'
            ? <Cassette t={t} spinning={s.playing} progress={t.duration ? pos / t.duration : 0} sub={`${t.artist} · ${t.album}`} />
            : <Disc t={t} kind={f} spinning={s.playing} />}
        </div>
        {f === 'vinyl' && <span className={'tonearm' + (s.playing ? ' on' : '')} aria-hidden />}
      </div>
      <div className="side">
        <span className="kicker">{s.onAir && s.ep ? `on air · ${s.ep.title}` : `now playing${s.source ? ` · ${s.source}` : ''}`}</span>
        <div>
          <h1 className="display">{t.title}</h1>
          <div className="by"><a href={`#artist-${t.artistId}`} onClick={() => setState({ nowOpen: false })}>{t.artist}</a> · <i>{t.album}</i> · {FORMAT_LABEL[f]}</div>
        </div>
        {s.onAir && s.talking && s.caption
          ? <blockquote className="host-line">“{s.caption}”<small>— your host</small></blockquote>
          : <div className="caption"><span className="mono">{SECTION_NAME[sec] || sec}</span>“{cap}”</div>}
        <p className="liner">{note ? note.bio[0] + ' ' : ''}this one feels {feel(t)}{r ? `, ${Math.round(r.bpm)} bpm in ${t.key}` : ''}.</p>
        {band.length > 0 && (
          <div className="now-band" aria-label="playing on this song">
            {band.map((k) => <button key={k} className="nb" onClick={() => player.preview(k)} title={`hear the ${INSTRUMENT_NAMES[k]}`}>{INSTRUMENT_ART[k]}<small>{INSTRUMENT_NAMES[k]}</small></button>)}
          </div>
        )}
        {s.why && !s.onAir && (
          <div className="why-now">
            <b><LuSparkles style={{ verticalAlign: -2, marginRight: 6 }} />{s.exploring ? 'wildcard: ' : ''}{s.why.text}</b>
            <small>picked by the brain for you, right now. open the brain to see the maths.</small>
          </div>
        )}
        <div className="bar">
          <span className="mono">{fmt(pos)}</span>
          <input className="range" type="range" min={0} max={t.duration} step={0.5} value={Math.min(pos, t.duration)} aria-label="seek" style={{ ['--p' as string]: `${(pos / t.duration) * 100}%` }}
            onChange={(e) => setScrub(+e.target.value)} onPointerUp={() => { if (scrub != null) { void A.seek(scrub); setScrub(null) } }} />
          <span className="mono">{fmt(t.duration)}</span>
        </div>
        <div className="big-ctrls">
          <button className="icon-btn" aria-label="not for me" onClick={() => A.dislike(t.id)}><LuThumbsDown /></button>
          <button className="icon-btn" aria-label="previous" onClick={() => A.prev()}><LuSkipBack /></button>
          <button className="main-btn" aria-label={s.playing ? 'pause' : 'play'} onClick={() => A.toggle()}>{s.playing ? <LuPause /> : <LuPlay />}</button>
          <button className="icon-btn" aria-label="next" onClick={() => A.next(true)}><LuSkipForward /></button>
          <button className={'icon-btn' + (s.liked ? ' on' : '')} aria-label="like" onClick={() => A.toggleLike(t.id)}><LuHeart fill={s.liked ? 'currentColor' : 'none'} /></button>
        </div>
      </div>
    </div>
  )
}

/** A circular spectrum around the media object, drawn in the theme's accent. */
function useRing(ref: React.RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    let raf = 0
    const data = new Uint8Array(new ArrayBuffer(256))
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const c = ref.current
      if (!c) return
      const g = c.getContext('2d')!
      const W = c.width, R = W * 0.36
      player.frequencyData(data)
      g.clearRect(0, 0, W, W)
      const col = getComputedStyle(c).color || '#fff'
      g.strokeStyle = col
      g.lineCap = 'round'
      const n = 96
      for (let i = 0; i < n; i++) {
        const v = data[2 + Math.floor((i < n / 2 ? i : n - i) * 1.2)] / 255
        const a = (i / n) * Math.PI * 2 - Math.PI / 2
        const len = 6 + v * W * 0.1
        g.globalAlpha = 0.25 + v * 0.75
        g.lineWidth = 3.2
        g.beginPath()
        g.moveTo(W / 2 + Math.cos(a) * R, W / 2 + Math.sin(a) * R)
        g.lineTo(W / 2 + Math.cos(a) * (R + len), W / 2 + Math.sin(a) * (R + len))
        g.stroke()
      }
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [ref])
}
