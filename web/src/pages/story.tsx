// The story side of lofi coffee: tonight's issue, the radio, the episode reader,
// artists' liner notes, the mixtape shelf and search. No menus: every page is a
// chapter you scroll through, and every song sits on a cassette, a CD or a record.
import { useEffect, useMemo, useState } from 'react'
import { LuArrowRight, LuMic, LuPause, LuPenLine, LuPlay, LuRadio, LuSearch, LuShuffle, LuSparkles, LuTrash2 } from 'react-icons/lu'
import { player } from '../audio/player'
import { CONTEXT_NICE } from '../brain/space'
import { ARTIST_NOTES, Episode, feel, settingById } from '../brain/stories'
import type { Track } from '../brain/types'
import * as A from '../state/actions'
import * as radio from '../state/radio'
import { byId, getState, setState, useStore } from '../state/store'
import { Empty, TrackList } from '../ui/common'
import { INSTRUMENT_ART, INSTRUMENT_LINES, INSTRUMENT_NAMES } from '../ui/instruments'
import { coverURL } from '../ui/cover'
import { Cassette, Disc, FORMAT_LABEL, formatOf, MediaCard, Mixtape } from '../ui/media'
import { NextChapter, ThemePicker } from '../ui/shell'
import { Curtains, HeadlinerStage, YourRecords } from '../ui/stage'
import { currentTheme } from '../ui/themes'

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

// ------------------------------------------------------------ the band ---
const LINEUP = ['violin', 'guitar', 'piano', 'rhodes', 'flute', 'bell', 'pad', 'bass', 'drums']
export function TheBand() {
  const current = useStore((s) => s.current)
  const t = byId(current)
  const on = new Set<string>()
  if (t?.recipe) { on.add(t.recipe.keys); on.add(t.recipe.lead); if (t.recipe.bass) on.add('bass'); if (t.recipe.drums > 0.05) on.add('drums') }
  const [hit, setHit] = useState<string | null>(null)
  const play = (k: string) => { player.preview(k); setHit(k); window.setTimeout(() => setHit((h) => (h === k ? null : h)), 900) }
  return (
    <div className="band-grid">
      {LINEUP.map((k) => (
        <button key={k} className={'inst' + (on.has(k) ? ' on' : '') + (hit === k ? ' hit' : '')} onClick={() => play(k)} aria-label={`hear the ${INSTRUMENT_NAMES[k]}`}>
          {INSTRUMENT_ART[k]}
          <b>{INSTRUMENT_NAMES[k]}</b>
          <small>{INSTRUMENT_LINES[k]}</small>
          {on.has(k) && <em className="mono">on this song</em>}
        </button>
      ))}
    </div>
  )
}

// ------------------------------------------------------------- tonight ---
export function Home() {
  const s = useStore((st) => ({ tonight: st.tonight, recs: st.recs, brain: st.brain, episodes: st.episodes, steering: st.steering, exploring: st.exploring, current: st.current }))
  const artists = useArtists()
  const ep = s.tonight
  const lead = ep ? byId(songIds(ep)[0]) : byId(s.recs[0]?.track_id)
  const second = ep ? byId(songIds(ep)[1]) : byId(s.recs[1]?.track_id)
  const third = ep ? byId(songIds(ep)[2]) : byId(s.recs[2]?.track_id)
  const ctx = s.brain ? CONTEXT_NICE[s.brain.context] : ''
  const ids = s.recs.map((r) => r.track_id)
  return (
    <div className="issue">
      {/* cover */}
      <section className="band ink cover">
        <Curtains />
        <div className="cover-copy">
          <p className="marquee"><span>now showing</span> lofi coffee radio · {today()}{ctx && ` · ${ctx}`}</p>
          <p className="hello">{hello()}</p>
          <h1 className="display">{ep ? <>{ep.title.split(' ').slice(0, -1).join(' ')} <i>{ep.title.split(' ').slice(-1)}</i></> : <>tonight's <i>episode</i></>}</h1>
          <p className="dek">{ep ? ep.summary : 'your host is picking the songs and writing the story…'}</p>
          <div className="row wrap">
            {ep ? <EpisodeButton ep={ep} big /> : <button className="btn primary lg" onClick={() => A.toggle()}><LuPlay />play something</button>}
            {ep && <button className="btn ghost lg" onClick={() => openEpisode(ep)}>read along</button>}
          </div>
          {ep && <p className="byline mono">{songIds(ep).length} songs · told by {ep.host} · set in {ep.setting_name}</p>}
        </div>
        <div className="cover-stack" aria-hidden>
          {third && <Disc t={third} kind="vinyl" className="cs-vinyl" />}
          {second && <Disc t={second} kind="cd" className="cs-cd" spinning />}
          {lead && <Cassette t={lead} sub={`${lead.artist} · side a`} className="cs-tape" />}
          <span className="cs-note hand">{ep ? `side a — ${ep.setting_name}` : 'for you'}</span>
        </div>
      </section>

      {/* the story */}
      {ep && (
        <section className="band paper">
          <div className="col">
            <ChapterMark no="i." label="the story so far" />
            <h2 className="display">read along, <i>or just listen</i></h2>
            <p className="muted">the host talks over the first bars of each song, then lets it play. tap any paragraph or tape to jump there.</p>
            <EpisodeReader ep={ep} />
          </div>
        </section>
      )}

      {/* write your own */}
      <section className="band deep">
        <div className="col">
          <ChapterMark no="ii." label="your turn" />
          <h2 className="display">write tonight's story <i>yourself</i></h2>
          <p className="muted">a sentence is enough. the words choose the setting, the language model reads the mood, the brain picks the songs.</p>
          <StoryComposer big />
          {s.episodes.length > 0 && (
            <div className="tape-row">
              {s.episodes.slice(0, 4).map((e, i) => <EpisodeTape key={e.id} ep={e} i={i} />)}
            </div>
          )}
        </div>
      </section>

      {/* the shelf */}
      <section className="band paper">
        <div className="wide">
          <ChapterMark no="iii." label="pulled from the shelf" />
          <div className="head-row">
            <h2 className="display">{s.steering.vibe ? <>steered by your words: <i>{s.steering.vibe.title}</i></> : <>brewed for <i>{ctx || 'right now'}</i></>}</h2>
            <div className="row">
              {s.steering.vibe && <button className="btn sm ghost" onClick={A.clearSteering}>back to my usual</button>}
              <button className="btn sm" onClick={() => A.playList(ids, 0, `brewed for ${ctx}`)} disabled={!ids.length}><LuPlay />play the stack</button>
              <button className="btn sm ghost" onClick={() => A.playList([...ids].sort(() => Math.random() - 0.5), 0, 'shuffled shelf')} disabled={!ids.length}><LuShuffle />shuffle</button>
            </div>
          </div>
          <p className="muted">cassettes, cds and records the brain thinks you'll love right now. <span className="wild-key">✦ = a wildcard it's curious about.</span></p>
          <div className="shelf-grid">
            {s.recs.slice(0, 12).map((r) => { const t = byId(r.track_id); return t && <MediaCard key={t.id} t={t} list={ids} source={`brewed for ${ctx}`} why={r.why.text} wild={r.exploring} /> })}
          </div>
        </div>
      </section>

      {/* headliners */}
      <section className="band ink stage-band" id="headliners">
        <div className="wide">
          <ChapterMark no="iv." label="headlining tonight" />
          <h2 className="display">the artists who <i>built the sound</i></h2>
          <p className="muted">the real names behind lofi — Nujabes, J Dilla, Lofi Girl and the Finnish trio who own the playlists. turn the stage, open a programme, follow their songs out to Spotify or YouTube.</p>
          <HeadlinerStage />
        </div>
      </section>

      {/* your real songs */}
      <section className="band paper" id="records">
        <div className="wide">
          <ChapterMark no="v." label="bring the real ones" />
          <h2 className="display">your records, <i>on our deck</i></h2>
          <p className="muted">drop in songs you own and they play here like everything else: on a cd, in your episodes, measured by the ears and learned from by the brain.</p>
          <YourRecords />
        </div>
      </section>

      {/* read it to me */}
      <section className="band deep read-teaser">
        <div className="wide tease-grid">
          <div className="col-l">
            <ChapterMark no="vi." label="read it to me" />
            <h2 className="display">your document, <i>performed</i></h2>
            <p className="muted">upload a story, a script or your notes. a narrator and a different voice for every character read it with feeling — whispers, laughs, questions, shouts — over a soundtrack picked from its mood.</p>
            <div className="row wrap">
              <a className="btn primary" href="#read">open the reading room</a>
            </div>
          </div>
          <div className="tease-lines" aria-hidden>
            <p><em className="who sp-1">Maya</em> “Arjun?” <sup>🤫</sup></p>
            <p><em className="who sp-2">Arjun</em> “Right here. Don't move.” <sup>🤫</sup></p>
            <p className="nar">Suddenly a horn screamed through the dark… <sup>😨</sup></p>
            <p><em className="who sp-1">Maya</em> “THE TRAIN!” <sup>📣</sup></p>
          </div>
        </div>
      </section>

      {/* the band */}
      <section className="band ink">
        <div className="wide">
          <ChapterMark no="vii." label="the band" />
          <h2 className="display">who's playing <i>in the back room</i></h2>
          <p className="muted">every song is written live by a little synthesised band: bowed violin, nylon guitar, an old upright, flute and brushed drums. tap one to hear it{s.current ? ' — the lit ones are on the song playing now' : ''}.</p>
          <TheBand />
        </div>
      </section>

      {/* liner notes */}
      <section className="band paper">
        <div className="wide">
          <ChapterMark no="viii." label="liner notes" />
          <h2 className="display">the artists, <i>in their own rooms</i></h2>
          <div className="artist-wall">
            {artists.map((a) => <ArtistSpine key={a.id} a={a} />)}
          </div>
        </div>
      </section>

      <Colophon />
    </div>
  )
}

function ArtistSpine({ a }: { a: { id: string; name: string; tracks: Track[] } }) {
  const t = a.tracks[0]
  const f = formatOf(t)
  const note = ARTIST_NOTES[a.id]
  return (
    <a className={'artist-card ' + f} href={`#artist-${a.id}`}>
      <span className="ac-obj">{f === 'cassette' ? <Cassette t={t} sub={a.name} /> : <Disc t={t} kind={f} />}</span>
      <b>{a.name}</b>
      <small className="mono">{FORMAT_LABEL[f]} · {note ? settingById(note.setting).name : ''}</small>
      {note && <span className="muted clamp2">{note.bio[0]}</span>}
    </a>
  )
}

export function Colophon() {
  const th = currentTheme()
  const route = useStore((s) => s.route)
  return (
    <section className="band ink colophon">
      <div className="wide">
        <NextChapter route={route} />
        <div className="colo-grid">
          <div>
            <p className="kicker">the palette · {th.name}</p>
            <ThemePicker />
          </div>
          <div className="colo-text">
            <p className="kicker">colophon</p>
            <p className="muted">every song on this site is composed in your browser from a recipe: no recordings, no streams. a contextual bandit learns from every play, skip and like; a language model reads your words; a vision model reads your photos; a pair of ears measures your songs. set in Instrument Serif &amp; Figtree, labels in Caveat.</p>
          </div>
        </div>
      </div>
    </section>
  )
}

// --------------------------------------------------------------- radio ---
export function Radio() {
  const s = useStore((st) => ({ tonight: st.tonight, episodes: st.episodes, busy: st.storyBusy }))
  const artists = useArtists()
  return (
    <div className="issue">
      <section className="band ink chapter-head">
        <div className="col">
          <ChapterMark no="radio" label="lofi coffee radio" />
          <h1 className="display">stories, <i>with a soundtrack</i></h1>
          <p className="dek">every episode is a short story told between songs. your host talks over the first bars, the music swells, and the next part of the story starts when the song ends.</p>
          <StoryComposer />
        </div>
      </section>
      <section className="band paper">
        <div className="wide">
          <ChapterMark no="i." label="on the air" />
          <div className="tape-row">
            {s.tonight && <EpisodeTape ep={s.tonight} i={0} label="tonight" />}
            {s.episodes.map((e, i) => <EpisodeTape key={e.id} ep={e} i={i + 1} />)}
          </div>
          {!s.tonight && !s.episodes.length && <p className="muted">tonight's episode is still being written…</p>}
        </div>
      </section>
      <section className="band deep">
        <div className="wide">
          <ChapterMark no="ii." label="liner-note episodes" />
          <h2 className="display">meet the artists, <i>one song at a time</i></h2>
          <p className="muted">a short story about each artist, told over three of their songs.</p>
          <div className="liner-list">
            {artists.map((a) => {
              const note = ARTIST_NOTES[a.id]
              return (
                <div key={a.id} className="liner-row">
                  <span className="lr-obj">{formatOf(a.tracks[0]) === 'cassette' ? <Cassette t={a.tracks[0]} /> : <Disc t={a.tracks[0]} kind={formatOf(a.tracks[0]) as 'cd' | 'vinyl'} />}</span>
                  <div><b>{a.name}</b><small className="muted clamp2">{note?.bio[0]}</small></div>
                  <button className="btn sm" disabled={s.busy} onClick={() => A.playStory({ kind: 'liner', artistId: a.id })}><LuRadio />listen</button>
                </div>
              )
            })}
          </div>
        </div>
      </section>
      <Colophon />
    </div>
  )
}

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

// ------------------------------------------------------------ mixtapes ---
export function Library() {
  const s = useStore((st) => ({ likes: st.likes, playlists: st.playlists, history: st.history, tracks: st.tracks }))
  const uploads = s.tracks.filter((t) => t.upload)
  const recent = [...new Set(s.history.map((h) => h.id))].slice(0, 12)
  return (
    <div className="issue">
      <section className="band ink chapter-head">
        <div className="col">
          <ChapterMark no="the shelf" label="your mixtapes" />
          <h1 className="display">tapes you made, <i>songs you kept</i></h1>
          <p className="dek">likes go on one tape, every story you save becomes another. songs you upload get burned to cd.</p>
          <button className="btn primary" onClick={() => A.createPlaylist(`mixtape no. ${s.playlists.length + 1}`).then((p) => A.go(`playlist-${p.id}`))}>+ start a blank mixtape</button>
        </div>
      </section>
      <section className="band paper">
        <div className="wide">
          <div className="tape-wall">
            <Mixtape name="liked songs" count={s.likes.length} href="#liked" i={0} sub="the keepers" />
            {s.playlists.map((p, i) => <Mixtape key={p.id} name={p.name} count={p.trackIds.length} href={`#playlist-${p.id}`} i={i + 1} sub={p.vibe || p.description} />)}
          </div>
        </div>
      </section>
      {uploads.length > 0 && (
        <section className="band deep">
          <div className="wide">
            <ChapterMark no="burned" label="your uploads, measured by the ears" />
            <div className="shelf-grid">{uploads.map((t) => <MediaCard key={t.id} t={t} list={uploads.map((u) => u.id)} source="your uploads" why={t.measured ? `${t.key} · ${Math.round(Number(t.measured.tempo) || 0)} bpm` : undefined} />)}</div>
          </div>
        </section>
      )}
      {recent.length > 0 && (
        <section className="band paper">
          <div className="wide">
            <ChapterMark no="lately" label="recently on the deck" />
            <div className="shelf-grid">{recent.map((id) => { const t = byId(id); return t && <MediaCard key={id} t={t} list={recent} source="recently played" /> })}</div>
          </div>
        </section>
      )}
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
  if (!p) return <div className="issue"><section className="band ink chapter-head"><div className="col"><p className="muted">that mixtape's gone missing. <a href="#library">back to the shelf</a></p></div></section></div>
  return (
    <div className="issue">
      <TapeHead name={p.name} count={p.trackIds.length} i={i + 1} sub={p.vibe || p.description}>
        <input className="title-edit display" value={name} aria-label="mixtape name" onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== p.name && A.renamePlaylist(p.id, name.trim())} />
        {p.description && <p className="dek">{p.description}</p>}
        <div className="row wrap">
          <button className="btn primary" disabled={!p.trackIds.length} onClick={() => A.playList(p.trackIds, 0, p.name)}><LuPlay />play the tape</button>
          <button className="btn ghost" onClick={() => { void A.deletePlaylist(p.id); A.go('library') }}><LuTrash2 />unspool it</button>
        </div>
      </TapeHead>
      <section className="band paper"><div className="col">{p.trackIds.length ? <TrackList ids={p.trackIds} source={p.name} playlistId={p.id} /> : <p className="muted">empty tape. add songs from any song's ⋯ menu.</p>}</div></section>
      <Colophon />
    </div>
  )
}

// -------------------------------------------------------------- search ---
export function Search() {
  const tracks = useStore((s) => s.tracks)
  const [q, setQ] = useState('')
  const query = q.trim().toLowerCase()
  const hits = useMemo(() => {
    if (!query) return []
    const words = query.split(/\s+/)
    return tracks
      .map((t) => {
        const inst = t.recipe ? `${t.recipe.keys} ${t.recipe.lead} ${INSTRUMENT_NAMES[t.recipe.keys] || ''} ${INSTRUMENT_NAMES[t.recipe.lead] || ''}` : ''
        const hay = `${t.title} ${t.artist} ${t.album} ${t.tags.join(' ')} ${t.key} ${formatOf(t)} ${inst}`.toLowerCase()
        const score = words.reduce((acc, w) => acc + (hay.includes(w) ? 2 : [...hay.split(/\s+/)].some((h) => near(h, w)) ? 1 : 0), 0)
        return { t, score }
      })
      .filter((x) => x.score >= words.length)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.t.id)
  }, [query, tracks])
  return (
    <div className="issue">
      <section className="band ink chapter-head">
        <div className="col">
          <ChapterMark no="search" label="find a song, an artist, a feeling" />
          <div className="big-search"><LuSearch /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="konbini, rain, violin, tokyo…" aria-label="search" /></div>
          {query && !hits.length && (
            <div className="no-hits">
              <p className="muted">nothing on the shelf by that name. want a story about it instead?</p>
              <button className="btn primary" onClick={() => A.playStory({ kind: 'story', prompt: q })}><LuMic />write “{q}” as an episode <LuArrowRight /></button>
            </div>
          )}
        </div>
      </section>
      {hits.length > 0 && <section className="band paper"><div className="wide"><div className="shelf-grid">{hits.slice(0, 24).map((id) => { const t = byId(id)!; return <MediaCard key={id} t={t} list={hits} source={`search: ${q}`} why={feel(t)} /> })}</div></div></section>}
      <Colophon />
    </div>
  )
}
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || b.length < 4) return false
  let d = 0
  for (let i = 0, j = 0; i < a.length || j < b.length; i++, j++) { if (a[i] !== b[j]) { d++; if (d > 1) return false; if (a.length > b.length) j--; else if (b.length > a.length) i-- } }
  return true
}
