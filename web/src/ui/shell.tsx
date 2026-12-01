import { useEffect, useRef, useState } from 'react'
import {
  LuBookOpen, LuBookOpenText, LuBrain, LuHeart, LuListMusic, LuMusic2, LuRadio, LuMaximize2, LuMessageCircle, LuMic, LuMicOff, LuPause, LuPlay,
  LuRepeat, LuRepeat1, LuSearch, LuSend, LuShuffle, LuSkipBack, LuSkipForward, LuSparkles, LuVolume2, LuVolumeX, LuX,
} from 'react-icons/lu'
import { player } from '../audio/player'
import { CONTEXT_NICE, DIM_WORDS } from '../brain/space'
import { CONTEXTS, Ctx } from '../brain/types'
import * as A from '../state/actions'
import { byId, getState, setState, useStore } from '../state/store'
import { Contrib, Cover, fmt, Radar, WhyText } from './common'
import { coverURL } from './cover'
import { Cassette, Disc, formatOf } from './media'

export const MARK = './mark-256.png'

export const CHAPTERS: { id: string; title: string; dek: string; tag?: string }[] = [
  { id: 'home', title: 'tonight', dek: 'the episode, the story, the shelf' },
  { id: 'radio', title: 'the radio', dek: 'every story and liner note, or ask for your own' },
  { id: 'library', title: 'the mixtape shelf', dek: 'your tapes, your likes, your uploads' },
  { id: 'read', title: 'read it to me', dek: 'your document, performed by a cast of voices', tag: 'voice' },
  { id: 'vibe', title: 'write a mood', dek: 'words in, playlist out', tag: 'nlp' },
  { id: 'vision', title: 'show me a photo', dek: 'colour and light become music', tag: 'cv' },
  { id: 'ears', title: 'play it a song', dek: 'it measures tempo, key and texture', tag: 'dsp' },
  { id: 'focus', title: 'focus brew', dek: 'a timer, a quiet queue, a little rain' },
  { id: 'map', title: 'the taste map', dek: 'every song, in two dimensions' },
  { id: 'report', title: 'your brew report', dek: 'how you listen, told back to you' },
]
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii']
export const roman = (i: number) => ROMAN[i] || String(i + 1)

// ------------------------------------------------------------ the nav ---
export const ROOMS_NAV = [
  { id: 'songs', label: 'songs', icon: <LuMusic2 />, match: (r: string) => r === 'songs' || r === 'search' || r.startsWith('artist-') },
  { id: 'playlists', label: 'playlists', icon: <LuListMusic />, match: (r: string) => r === 'playlists' || r === 'library' || r === 'liked' || r.startsWith('playlist-') },
  { id: 'radio', label: 'radio', icon: <LuRadio />, match: (r: string) => r === 'radio' },
  { id: 'podcast', label: 'podcast', icon: <LuMic />, match: (r: string) => r === 'podcast' || r === 'episode' },
  { id: 'read', label: 'read', icon: <LuBookOpenText />, match: (r: string) => r === 'read' },
]

/** The top bar: hides while you scroll down, slides back the moment you scroll up. */
export function Masthead() {
  const { panel, onAir, ep, talking, route, reading, readTitle } = useStore((s) => ({ panel: s.panel, onAir: s.onAir, ep: s.episode, talking: s.talking, route: s.route, reading: s.read.playing, readTitle: s.read.script?.title }))
  const [hidden, setHidden] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    let last = window.scrollY, raf = 0
    const on = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const y = window.scrollY, d = y - last
        setScrolled(y > 10)
        if (y < 80) setHidden(false)
        else if (d > 8) setHidden(true)
        else if (d < -8) setHidden(false)
        if (Math.abs(d) > 8) last = y
      })
    }
    window.addEventListener('scroll', on, { passive: true })
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf) }
  }, [])
  useEffect(() => setHidden(false), [route])
  return (
    <header className={'topbar' + (scrolled ? ' scrolled' : '') + (hidden && !panel ? ' hide' : '')}>
      <div className="topbar-in">
        <a className="brand" href="#home" aria-label="lofi coffee, home" onClick={(e) => { e.preventDefault(); A.go('home') }}>
          <span className="mark"><img src={MARK} alt="" /></span>
          <b>lofi coffee</b>
        </a>
        <nav className="nav" aria-label="main">
          {ROOMS_NAV.map((r) => <a key={r.id} href={`#${r.id}`} className={r.match(route) ? 'on' : ''} aria-current={r.match(route) ? 'page' : undefined}>{r.label}</a>)}
        </nav>
        <div className="top-actions">
          {onAir && ep && <a className="live-pill" href="#episode" title={ep.title}><i />{talking ? 'on air · talking' : 'on air'}</a>}
          {reading && !onAir && <a className="live-pill" href="#read" title={readTitle}><i />reading</a>}
          <button className="icon-btn" aria-label="search songs" onClick={() => A.go('songs')}><LuSearch /></button>
          <button className={'icon-btn' + (panel === 'brain' ? ' on' : '')} aria-label="open the brain" title="the brain — why these songs" onClick={() => A.openPanel('brain')}><LuBrain /></button>
        </div>
      </div>
    </header>
  )
}

/** On phones: the five rooms as a tab bar under the player. */
export function TabBar() {
  const route = useStore((s) => s.route)
  return (
    <nav className="tabbar" aria-label="rooms">
      {ROOMS_NAV.map((r) => (
        <a key={r.id} href={`#${r.id}`} className={r.match(route) ? 'on' : ''} aria-current={r.match(route) ? 'page' : undefined}>
          {r.icon}<span>{r.label}</span>
        </a>
      ))}
    </nav>
  )
}

export function PlayerDeck() {
  const s = useStore((st) => ({
    current: st.current, playing: st.playing, position: st.position, volume: st.volume, shuffle: st.shuffle, repeat: st.repeat, panel: st.panel,
    why: st.current ? st.why[st.current] : undefined, liked: st.current ? st.likes.includes(st.current) : false,
    onAir: st.onAir, talking: st.talking, paused: st.paused, caption: st.caption, voice: st.voice, ep: st.episode,
  }))
  const t = byId(s.current)
  const [scrub, setScrub] = useState<number | null>(null)
  const dur = t?.duration || 0
  const pos = scrub ?? s.position
  const vis = useRef<HTMLCanvasElement>(null)
  useVisualizer(vis)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' && e.code === 'Space') return
      if (e.code === 'Space') { e.preventDefault(); void A.toggle() }
      else if (e.key === 'ArrowRight' && e.shiftKey) void A.next(true)
      else if (e.key === 'ArrowLeft' && e.shiftKey) void A.prev()
      else if (e.key.toLowerCase() === 'l' && getState().current) void A.toggleLike(getState().current!)
      else if (e.key === 'Escape') setState({ nowOpen: false, contentsOpen: false })
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const isPlaying = s.onAir && s.talking ? !s.paused : s.playing
  const f = formatOf(t)
  return (
    <footer className={'deck' + (s.onAir ? ' onair' : '')} aria-label="player">
      <div className="deck-np">
        <button className="deck-media" onClick={() => t && setState({ nowOpen: true })} aria-label="open the deck" disabled={!t}>
          {t ? (f === 'cassette' ? <Cassette t={t} spinning={s.playing} progress={dur ? pos / dur : 0} /> : <Disc t={t} kind={f} spinning={s.playing} />) : <img src={MARK} alt="" />}
        </button>
        <div className="t">
          {s.onAir && <span className="onair-tag"><i />{s.talking ? 'on air · your host' : 'on air'}</span>}
          <b>{t ? t.title : 'nothing on the deck'}</b>
          <small>{t ? t.artist : 'press play, or start tonight’s episode'}</small>
          {!s.onAir && s.why && <span className="why-mini"><LuSparkles />{s.why.text}</span>}
        </div>
        {t && <button className={'icon-btn hide-sm' + (s.liked ? ' on' : '')} aria-label="like" onClick={() => A.toggleLike(t.id)}><LuHeart fill={s.liked ? 'currentColor' : 'none'} /></button>}
      </div>
      <div className="deck-ctrl">
        <div className="btns">
          {!s.onAir && <button className={'icon-btn hide-sm' + (s.shuffle ? ' on' : '')} aria-label="shuffle" aria-pressed={s.shuffle} onClick={A.toggleShuffle}><LuShuffle /></button>}
          <button className="icon-btn hide-sm" aria-label="previous" onClick={() => A.prev()}><LuSkipBack /></button>
          <button className="main-btn" aria-label={isPlaying ? 'pause' : 'play'} onClick={() => A.toggle()}>{isPlaying ? <LuPause /> : <LuPlay />}</button>
          <button className="icon-btn" aria-label={s.onAir && s.talking ? 'skip the talk' : 'next'} onClick={() => A.next(true)}><LuSkipForward /></button>
          {s.onAir
            ? <button className={'icon-btn hide-sm' + (s.voice ? ' on' : '')} aria-label={s.voice ? 'voice on' : 'captions only'} title={s.voice ? 'host voice on' : 'captions only'} onClick={() => A.setVoice(!s.voice)}>{s.voice ? <LuMic /> : <LuMicOff />}</button>
            : <button className={'icon-btn hide-sm' + (s.repeat !== 'off' ? ' on' : '')} aria-label={`repeat ${s.repeat}`} onClick={A.cycleRepeat}>{s.repeat === 'one' ? <LuRepeat1 /> : <LuRepeat />}</button>}
        </div>
        {s.onAir && s.talking ? (
          <div className="deck-caption" aria-live="polite"><span>{s.caption}</span></div>
        ) : (
          <div className="bar">
            <span className="mono">{fmt(pos)}</span>
            <input className="range" type="range" min={0} max={dur || 1} step={0.5} value={Math.min(pos, dur || 1)} aria-label="seek" style={{ ['--p' as string]: `${dur ? (pos / dur) * 100 : 0}%` }}
              onChange={(e) => setScrub(+e.target.value)} onPointerUp={() => { if (scrub != null) { void A.seek(scrub); setScrub(null) } }} onKeyUp={() => { if (scrub != null) { void A.seek(scrub); setScrub(null) } }} disabled={!t} />
            <span className="mono">{fmt(dur)}</span>
          </div>
        )}
      </div>
      <div className="deck-side">
        <canvas className="mini-vis" ref={vis} width={120} height={40} aria-hidden />
        <button className={'icon-btn' + (s.panel === 'queue' ? ' on' : '')} aria-label="queue" onClick={() => A.openPanel('queue')}><LuListMusic /></button>
        <button className="icon-btn" aria-label="mute" onClick={() => A.setVolume(s.volume > 0 ? 0 : 0.8)}>{s.volume > 0 ? <LuVolume2 /> : <LuVolumeX />}</button>
        <input className="range vol" type="range" min={0} max={1} step={0.01} value={s.volume} aria-label="volume" style={{ ['--p' as string]: `${s.volume * 100}%` }} onChange={(e) => A.setVolume(+e.target.value)} />
        <button className="icon-btn" aria-label="open the deck" onClick={() => setState({ nowOpen: true })} disabled={!t}><LuMaximize2 /></button>
      </div>
    </footer>
  )
}

export function useVisualizer(ref: React.RefObject<HTMLCanvasElement | null>, bars = 16) {
  useEffect(() => {
    let raf = 0
    const data = new Uint8Array(new ArrayBuffer(256))
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const c = ref.current
      if (!c) return
      const g = c.getContext('2d')!
      player.frequencyData(data)
      g.clearRect(0, 0, c.width, c.height)
      g.fillStyle = getComputedStyle(c).color || '#fff'
      for (let i = 0; i < bars; i++) {
        const v = data[2 + Math.floor(i * (60 / bars))] / 255
        const h = Math.max(2, v * c.height)
        g.globalAlpha = 0.45 + v * 0.55
        g.fillRect(i * (c.width / bars) + 1, (c.height - h) / 2, c.width / bars - 3, h)
      }
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [ref, bars])
}

// ---------------------------------------------------------------- rail ---
export function Rail() {
  const panel = useStore((s) => s.panel)
  if (!panel) return null
  return (
    <aside className="panel rail" aria-label="side panel">
      <div className="rail-tabs" role="tablist">
        {(['brain', 'queue', 'chat'] as const).map((p) => (
          <button key={p} role="tab" aria-selected={panel === p} className={panel === p ? 'on' : ''} onClick={() => setState({ panel: p })}>
            {p === 'brain' ? 'the brain' : p === 'queue' ? 'queue' : 'barista'}
          </button>
        ))}
        <button className="icon-btn" aria-label="close panel" onClick={() => setState({ panel: null })}><LuX /></button>
      </div>
      {panel === 'brain' && <BrainPanel />}
      {panel === 'queue' && <QueuePanel />}
      {panel === 'chat' && <ChatPanel />}
    </aside>
  )
}

function BrainPanel() {
  const s = useStore((st) => ({ brain: st.brain, current: st.current, why: st.current ? st.why[st.current] : undefined, last: st.lastThought, steering: st.steering }))
  const [ctx, setCtx] = useState<Ctx | null>(null)
  const [fetched, setFetched] = useState<import('../brain/types').Why | null>(null)
  const t = byId(s.current)
  useEffect(() => { setFetched(null); if (s.current && !s.why) void A.eng().explain(s.current).then(setFetched).catch(() => undefined) }, [s.current, s.why])
  const why = s.why || fetched
  const b = s.brain
  if (!b) return <div className="rail-body" />
  const c = ctx || b.context
  const alpha = b.alpha
  return (
    <div className="rail-body">
      {t && why && (
        <section>
          <h4>why this song</h4>
          <div className="why-box">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <Cover t={t} size={96} className="" />
              <div style={{ minWidth: 0 }}><b style={{ display: 'block' }}>{t.title}</b><small className="faint">{t.artist}</small></div>
            </div>
            <WhyText why={why} />
            <Contrib why={why} />
            <small className="faint">bars = how much each trait pushed this pick up (green) or down (amber) vs. an average track, for you, {b.context_words}.</small>
          </div>
        </section>
      )}
      {s.steering.vibe && (
        <div className="steer-bar">steering toward <b>{s.steering.vibe.title}</b><button className="btn sm ghost" onClick={A.clearSteering}>clear</button></div>
      )}
      <section>
        <h4>your sweet spot</h4>
        <div className="ctx-row" role="radiogroup" aria-label="listening context">
          {CONTEXTS.map((k) => <button key={k} role="radio" aria-checked={c === k} className={'chip' + (c === k ? ' on' : '')} onClick={() => setCtx(k)}>{CONTEXT_NICE[k]}{k === b.context ? ' · now' : ''}</button>)}
        </div>
        <Radar a={b.peaks_by_context[c]} b={t ? t.features : null} />
        <small className="faint">green = where your taste peaks {c === b.context ? 'right now' : CONTEXT_NICE[c]}. dashed = the song playing.</small>
      </section>
      <section className="dial">
        <h4 style={{ margin: 0 }}>comfort ↔ adventure</h4>
        <input className="range" type="range" min={0} max={1.5} step={0.05} value={alpha} aria-label="exploration" style={{ ['--p' as string]: `${(alpha / 1.5) * 100}%` }} onChange={(e) => A.setAlpha(+e.target.value)} />
        <div className="ends"><span>only what i know</span><span>surprise me</span></div>
        <small className="faint">this is α in the LinUCB bandit: how much the brain gambles on songs it's unsure about.</small>
      </section>
      <section className="stat-row">
        <div className="stat"><b className="mono">{b.updates}</b><small>signals learned</small></div>
        <div className="stat"><b className="mono">{Math.round(b.confidence * 100)}%</b><small>confidence</small></div>
        <div className="stat"><b className="mono">{b.liked.length}</b><small>likes</small></div>
      </section>
      <section>
        <h4>thought stream</h4>
        <div className="thoughts">
          {b.thoughts.length === 0 && <small className="faint">play, skip or like something — i'll think out loud here.</small>}
          {b.thoughts.slice(0, 12).map((th, i) => (
            <div key={th.t + th.text} className={'thought' + (th.reward < 0 ? ' neg' : '') + (i === 0 && s.last?.t === th.t ? ' fresh' : '')}>
              <span className="dot" />
              <span>{th.text}{th.shift.word && <small>{th.shift.dim} sweet spot → {th.shift.by > 0 ? '+' : ''}{(th.shift.by * 100).toFixed(1)} ({th.shift.word})</small>}</span>
            </div>
          ))}
        </div>
      </section>
      <button className="btn sm ghost" onClick={() => A.resetBrain()}>reset my brain & retake the coffee quiz</button>
    </div>
  )
}

function QueuePanel() {
  const s = useStore((st) => ({ queue: st.queue, qi: st.qi, source: st.queueSource, current: st.current }))
  const up = s.queue.slice(s.qi + 1)
  const t = byId(s.current)
  return (
    <div className="rail-body">
      <section>
        <h4>now brewing</h4>
        {t ? <div className="queue-item on"><Cover t={t} size={96} /><div className="t"><b>{t.title}</b><small>{t.artist}</small></div></div> : <small className="faint">nothing yet</small>}
      </section>
      <section>
        <h4>next from {s.source || 'your queue'}</h4>
        {up.length === 0 && <small className="faint">queue's empty — when this ends the brain keeps brewing on its own (endless radio).</small>}
        {up.map((id, i) => { const tr = byId(id); return tr && <button key={id + i} className="queue-item" onClick={() => A.playTrack(id, s.queue, s.source)}><Cover t={tr} size={96} /><div className="t"><b>{tr.title}</b><small>{tr.artist}</small></div></button> })}
      </section>
    </div>
  )
}

const SUGGEST = ['rainy 2am coding, not too sad', 'faster', 'more like this', 'why this song?', 'add rain', '25 min focus session']
function ChatPanel() {
  const { chat, busy } = useStore((s) => ({ chat: s.chat, busy: s.chatBusy }))
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [chat.length, busy])
  const send = (q: string) => { setText(''); void A.sendChat(q) }
  return (
    <>
      <div className="rail-body">
        <div className="chat">
          {chat.map((m) => (
            <div key={m.id} className={'msg ' + m.role}>
              {m.text}
              {m.why && <div style={{ marginTop: 8 }}><b style={{ display: 'block' }}>{m.why.text}</b>{m.why.reasons.length > 0 && <small className="faint">traits: {m.why.reasons.join(', ')}</small>}</div>}
              {m.recs && m.recs.length > 0 && <div className="mini-recs">{m.recs.map((id) => { const t = byId(id); return t && <img key={id} src={coverURL(t, 96)} alt={t.title} title={t.title} /> })}</div>}
            </div>
          ))}
          {busy && <div className="msg barista typing" aria-label="barista is typing"><i /><i /><i /></div>}
          <div ref={end} />
        </div>
      </div>
      <div className="suggest">{SUGGEST.map((q) => <button key={q} className="chip" onClick={() => send(q)}>{q}</button>)}</div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(text) }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="tell the barista anything…" aria-label="message the barista" />
        <button className="play-fab" style={{ width: 42, height: 42 }} aria-label="send" disabled={!text.trim()}><LuSend /></button>
      </form>
    </>
  )
}

// ------------------------------------------------------------ onboarding --
export function Onboarding() {
  const orders = A.eng().orders()
  const [pick, setPick] = useState<string[]>([])
  const toggle = (id: string) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-2)))
  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-labelledby="ob-title">
      <div className="modal">
        <div className="modal-head">
          <span className="mark big"><img src={MARK} alt="lofi coffee" /></span>
          <div>
            <p className="kicker">before the first song</p>
            <h2 id="ob-title" className="display">what's your coffee order?</h2>
            <p className="muted">pick one or two. it gives the brain a first guess at your taste — every play, skip and like after this teaches it more.</p>
          </div>
        </div>
        <div className="orders">
          {orders.map((o) => (
            <button key={o.id} className={'order' + (pick.includes(o.id) ? ' on' : '')} aria-pressed={pick.includes(o.id)} onClick={() => toggle(o.id)}>
              <span className="e">{o.emoji}</span><b>{o.label}</b><small>{o.blurb}</small>
            </button>
          ))}
        </div>
        <div className="modal-foot">
          <button className="btn ghost" onClick={() => A.onboard([])}>skip — surprise me</button>
          <button className="btn primary" disabled={!pick.length} onClick={() => A.onboard(pick)}>brew my taste ☕</button>
        </div>
      </div>
    </div>
  )
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  return <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className="toast">{t.text}</div>)}</div>
}

export function shortWhy(trait: keyof typeof DIM_WORDS, v: number) { return v > 0.5 ? DIM_WORDS[trait][1] : DIM_WORDS[trait][0] }
