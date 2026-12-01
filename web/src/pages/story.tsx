// The story side of lofi coffee: tonight's issue, the radio, the episode reader,
// artists' liner notes, the mixtape shelf and search. No menus: every page is a
// chapter you scroll through, and every song sits on a cassette, a CD or a record.
import { useEffect, useMemo, useState } from 'react'
import { LuMic, LuPause, LuPenLine, LuPlay, LuRadio, LuSearch, LuSparkles, LuTrash2 } from 'react-icons/lu'
import { ARTIST_NOTES, Episode, feel, settingById } from '../brain/stories'
import type { Track } from '../brain/types'
import * as A from '../state/actions'
import * as radio from '../state/radio'
import { byId, getState, setState, useStore } from '../state/store'
import { Empty, TrackList } from '../ui/common'
import { coverURL } from '../ui/cover'
import { Cassette, Disc, FORMAT_LABEL, formatOf, MediaCard } from '../ui/media'
import { currentTheme } from '../ui/themes'
import { Footer } from './main'

// ------------------------------------------------------------- helpers --
const hello = () => {
  const h = new Date().getHours()
  return h < 5 ? 'still up?' : h < 12 ? 'good morning.' : h < 17 ? 'good afternoon.' : h < 22 ? 'good evening.' : 'late one tonight.'
}
const today = () => new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
const songIds = (ep: Episode) => ep.segments.flatMap((s) => (s.kind === 'song' ? [s.track_id] : []))

export function useArtists() {
  const tracks = useStore((s) => s.tracks)
  return useMemo(() => {
    const m = new Map<string, { id: string; name: string; tracks: Track[] }>()
    for (const t of tracks) {
      if (t.upload) continue
      const a = m.get(t.artistId) || { id: t.artistId, name: t.artist, tracks: [] }
      a.tracks.push(t)
      m.set(t.artistId, a)
    }
    return [...m.values()]
  }, [tracks])
}

function playEpisodeFrom(ep: Episode, i = 0) {
  const s = getState()
  if (s.onAir && s.episode?.id === ep.id) { void radio.jump(i); return }
  void A.playEpisode(ep)
  if (i > 0) window.setTimeout(() => void radio.jump(i), 60)
}
function openEpisode(ep: Episode) { setState({ reading: ep }); A.go('episode') }

function ChapterMark({ no, label }: { no: string; label: string }) {
  return <p className="chapter-mark"><span>{no}</span>{label}</p>
}

// ------------------------------------------------------ episode pieces --
/** Play / pause button that knows whether this episode is the one on air. */
export function EpisodeButton({ ep, big }: { ep: Episode; big?: boolean }) {
  const s = useStore((st) => ({ live: st.onAir && st.episode?.id === ep.id, paused: st.paused, playing: st.playing, talking: st.talking }))
  const running = s.live && (s.talking ? !s.paused : s.playing)
  return (
    <button className={'btn primary' + (big ? ' lg' : '')} onClick={() => (s.live ? A.toggle() : playEpisodeFrom(ep))}>
      {running ? <LuPause /> : <LuPlay />}
      {s.live ? (running ? 'pause the episode' : 'resume') : `play the episode · ${Math.round(ep.minutes)} min`}
    </button>
  )
}

/** An episode as a labelled tape. */
export function EpisodeTape({ ep, i = 0, label }: { ep: Episode; i?: number; label?: string }) {
  const live = useStore((s) => s.onAir && s.episode?.id === ep.id)
  const shell = currentTheme().shell
  return (
    <div className={'ep-tape' + (live ? ' live' : '')}>
      <button className="ep-obj" onClick={() => openEpisode(ep)} aria-label={`read ${ep.title}`}>
        <Cassette title={ep.title} sub={`${Math.round(ep.minutes)} min · ${ep.setting_name}`} color={shell[(i + 1) % shell.length]} side={ep.kind === 'liner' ? 'L' : ep.kind === 'tonight' ? 'T' : 'S'} spinning={live} />
      </button>
      <div className="mmeta">
        <small className="kicker">{label || (ep.kind === 'liner' ? 'liner notes' : ep.kind === 'tonight' ? 'tonight' : 'your story')}{live && <em className="live-dot"> · on air</em>}</small>
        <b>{ep.title}</b>
        <span className="muted clamp2">{ep.summary}</span>
        <div className="row">
          <button className="btn sm" onClick={() => playEpisodeFrom(ep)}><LuPlay />play</button>
          <button className="btn sm ghost" onClick={() => openEpisode(ep)}>read along</button>
        </div>
      </div>
    </div>
  )
}

/** The transcript: talk paragraphs and song breaks, lit up as the episode plays. */
export function EpisodeReader({ ep }: { ep: Episode }) {
  const s = useStore((st) => ({ live: st.onAir && st.episode?.id === ep.id, seg: st.seg, sent: st.sent, talking: st.talking, playing: st.playing, position: st.position }))
  const ids = songIds(ep)
  let n = 0
  return (
    <div className="reader">
      {ep.segments.map((sg, i) => {
        const here = s.live && s.seg === i
        if (sg.kind === 'talk') {
          return (
            <p key={i} className={'talk' + (here ? ' here' : '') + (i === 0 ? ' first' : '')} onClick={() => playEpisodeFrom(ep, i)} title="play from here">
              {sg.sentences.map((x, k) => <span key={k} className={here && s.talking && s.sent === k ? 'said' : here && s.talking && k < s.sent ? 'done' : ''}>{x} </span>)}
            </p>
          )
        }
        const t = byId(sg.track_id)
        if (!t) return null
        n += 1
        const f = formatOf(t)
        return (
          <div key={i} className={'songbreak' + (here ? ' here' : '')}>
            <span className="sb-no mono">♪ {String(n).padStart(2, '0')}</span>
            <button className="sb-obj" onClick={() => playEpisodeFrom(ep, i)} aria-label={`play ${t.title} in the episode`}>
              {f === 'cassette' ? <Cassette t={t} spinning={here && s.playing} progress={here ? s.position / (t.duration || 1) : 0} /> : <Disc t={t} kind={f} spinning={here && s.playing} />}
            </button>
            <div className="sb-meta">
              <b>{t.title}</b>
              <small><a href={`#artist-${t.artistId}`}>{t.artist}</a> · {t.album} · {FORMAT_LABEL[f]}</small>
              <em>{feel(t)} · {t.key} · {Math.round(t.recipe?.bpm || 0)} bpm</em>
            </div>
            <button className="icon-btn" aria-label="play this song on its own" title="play on its own" onClick={() => A.playTrack(t.id, ids, ep.title)}><LuPlay /></button>
          </div>
        )
      })}
      <p className="reader-end mono">— end of {ep.kind === 'liner' ? 'liner notes' : 'episode'} · {ep.host} · {ep.show} —</p>
    </div>
  )
}

// --------------------------------------------------------- composer ---
const STORY_STARTERS = [
  'the train home after finals, raining, kind of relieved',
  'sunday morning, windows open, making pancakes badly',
  'night drive with the city lights, a little lonely',
  'studying in the library till closing, cold coffee',
  'first chai of monsoon on the balcony',
  'walking back to the hostel at 3am after a long day',
]
export function StoryComposer({ big }: { big?: boolean }) {
  const busy = useStore((s) => s.storyBusy)
  const [text, setText] = useState('')
  const [ph, setPh] = useState(0)
  useEffect(() => { const t = window.setInterval(() => setPh((p) => (p + 1) % STORY_STARTERS.length), 3800); return () => window.clearInterval(t) }, [])
  const go = (play: boolean, prompt = text) => {
    if (!prompt.trim() || busy) return
    if (play) void A.playStory({ kind: 'story', prompt })
    else void A.makeEpisode({ kind: 'story', prompt }).then((ep) => ep && openEpisode(ep))
  }
  return (
    <form className={'composer-story' + (big ? ' big' : '')} onSubmit={(e) => { e.preventDefault(); go(true) }}>
      <label htmlFor={big ? 'story-big' : 'story'} className="kicker"><LuPenLine /> tell me a moment — i'll write the episode and score it</label>
      <textarea id={big ? 'story-big' : 'story'} rows={big ? 3 : 2} value={text} onChange={(e) => setText(e.target.value)} placeholder={STORY_STARTERS[ph] + '…'}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(true) } }} />
      <div className="row wrap">
        <button className="btn primary" disabled={!text.trim() || busy}><LuMic />{busy ? 'writing…' : 'write it & go on air'}</button>
        <button type="button" className="btn ghost" disabled={!text.trim() || busy} onClick={() => go(false)}>just write it</button>
      </div>
      <div className="chips">
        {STORY_STARTERS.slice(0, big ? 6 : 3).map((p) => <button type="button" key={p} className="chip" onClick={() => { setText(p); go(true, p) }}>{p}</button>)}
      </div>
    </form>
  )
}

export function Colophon() { return <Footer /> }

// ------------------------------------------------------------ episode ---
export function EpisodePage() {
  const { reading, tonight, onAirEp } = useStore((s) => ({ reading: s.reading, tonight: s.tonight, onAirEp: s.onAir ? s.episode : null }))
  const ep = onAirEp || reading || tonight
  if (!ep) return <div className="issue"><section className="band ink chapter-head"><div className="col"><p className="muted">writing tonight's episode…</p></div></section></div>
  const ids = songIds(ep)
  return (
    <div className="issue">
      <section className="band ink chapter-head ep-head">
        <div className="col">
          <ChapterMark no={ep.kind === 'liner' ? 'liner notes' : ep.kind === 'tonight' ? 'tonight' : 'your story'} label={ep.show} />
          <h1 className="display">{ep.title}</h1>
          {ep.prompt && ep.kind === 'story' && <p className="prompt-quote">“{ep.prompt}”</p>}
          <p className="dek">{ep.summary}</p>
          <div className="row wrap">
            <EpisodeButton ep={ep} big />
            <button className="btn ghost" onClick={() => A.playList(ids, 0, ep.title)}><LuSparkles />songs only</button>
            <button className="btn ghost" onClick={() => A.createPlaylist(ep.title, ids, ep.summary).then((p) => { A.toast(`saved as a mixtape: ${p.name}`) })}>save as mixtape</button>
          </div>
          <p className="byline mono">{ids.length} songs · {Math.round(ep.minutes)} min · {Math.round(ep.talk_seconds)} s of talk · set in {ep.setting_name}</p>
        </div>
      </section>
      <section className="band paper"><div className="col"><EpisodeReader ep={ep} /></div></section>
      <Colophon />
    </div>
  )
}

// ------------------------------------------------------------- artist ---
export function ArtistPage({ id }: { id: string }) {
  const artists = useArtists()
  const busy = useStore((s) => s.storyBusy)
  const a = artists.find((x) => x.id === id)
  if (!a) return <div className="issue"><section className="band ink chapter-head"><div className="col"><Empty icon={<LuSearch />} title="no such artist">try the liner notes on the front page.</Empty></div></section></div>
  const note = ARTIST_NOTES[a.id]
  const t = a.tracks[0]
  const f = formatOf(t)
  const ids = a.tracks.map((x) => x.id)
  return (
    <div className="issue">
      <section className="band ink chapter-head artist-head">
        <div className="artist-obj">{f === 'cassette' ? <Cassette t={t} sub={`${a.name} · ${t.album}`} /> : <span className={'sleeve big ' + f}><Disc t={t} kind={f} className="peek" spinning /><img className="art" src={coverURL(t, 512)} alt="" />{f === 'cd' && <i className="hinge" />}</span>}</div>
        <div className="col">
          <ChapterMark no={FORMAT_LABEL[f]} label={note ? `recorded in ${settingById(note.setting).name}` : 'artist'} />
          <h1 className="display">{a.name}</h1>
          <div className="bio">{note?.bio.map((p) => <p key={p}>{p}</p>)}</div>
          <div className="row wrap">
            <button className="btn primary lg" disabled={busy} onClick={() => A.playStory({ kind: 'liner', artistId: a.id })}><LuRadio />hear their story</button>
            <button className="btn ghost" onClick={() => A.playList(ids, 0, a.name)}><LuPlay />play all</button>
            <button className="btn ghost" onClick={() => A.playSimilar(t.id)}><LuSparkles />artist radio</button>
          </div>
        </div>
      </section>
      <section className="band paper">
        <div className="wide">
          <ChapterMark no="the records" label={`${a.tracks.length} songs`} />
          <div className="shelf-grid">{a.tracks.map((x) => <MediaCard key={x.id} t={x} list={ids} source={a.name} why={`${feel(x)} · ${x.key}`} />)}</div>
        </div>
      </section>
      <Colophon />
    </div>
  )
}

function TapeHead({ name, count, i, sub, children }: { name: string; count: number; i: number; sub?: string; children?: React.ReactNode }) {
  return (
    <section className="band ink chapter-head tape-head">
      <div className="th-obj"><Cassette title={name} sub={sub || `${count} songs`} color={currentTheme().shell[i % currentTheme().shell.length]} side="A" /></div>
      <div className="col">
        <ChapterMark no="mixtape" label={`${count} song${count === 1 ? '' : 's'}`} />
        {children}
      </div>
    </section>
  )
}

export function Liked() {
  const likes = useStore((s) => s.likes)
  return (
    <div className="issue">
      <TapeHead name="liked songs" count={likes.length} i={0} sub="the keepers">
        <h1 className="display">liked <i>songs</i></h1>
        <p className="dek">every heart you give teaches the brain a little more (it counts 1.5× a finished play).</p>
        <button className="btn primary" disabled={!likes.length} onClick={() => A.playList(likes, 0, 'liked songs')}><LuPlay />play the tape</button>
      </TapeHead>
      <section className="band paper"><div className="col">{likes.length ? <TrackList ids={likes} source="liked songs" /> : <p className="muted">nothing yet — tap the heart on the deck, or press L while a song plays.</p>}</div></section>
      <Colophon />
    </div>
  )
}

export function PlaylistPage({ id }: { id: string }) {
  const playlists = useStore((s) => s.playlists)
  const i = playlists.findIndex((p) => p.id === id)
  const p = playlists[i]
  const [name, setName] = useState(p?.name || '')
  useEffect(() => { setName(p?.name || '') }, [p?.name])
  if (!p) return <div className="issue"><section className="band ink chapter-head"><div className="col"><p className="muted">that mixtape's gone missing. <a href="#playlists">back to the shelf</a></p></div></section></div>
  return (
    <div className="issue">
      <TapeHead name={p.name} count={p.trackIds.length} i={i + 1} sub={p.vibe || p.description}>
        <input className="title-edit display" value={name} aria-label="mixtape name" onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== p.name && A.renamePlaylist(p.id, name.trim())} />
        {p.description && <p className="dek">{p.description}</p>}
        <div className="row wrap">
          <button className="btn primary" disabled={!p.trackIds.length} onClick={() => A.playList(p.trackIds, 0, p.name)}><LuPlay />play the tape</button>
          <button className="btn ghost" onClick={() => { void A.deletePlaylist(p.id); A.go('playlists') }}><LuTrash2 />unspool it</button>
        </div>
      </TapeHead>
      <section className="band paper"><div className="col">{p.trackIds.length ? <TrackList ids={p.trackIds} source={p.name} playlistId={p.id} /> : <p className="muted">empty tape. add songs from any song's ⋯ menu.</p>}</div></section>
      <Colophon />
    </div>
  )
}


