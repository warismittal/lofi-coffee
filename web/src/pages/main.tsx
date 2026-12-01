// The five rooms of lofi coffee: songs, playlists, radio, podcast — and read (pages/reader.tsx).
// Plus a calm home that points at all of them.
import { useMemo, useState } from 'react'
import { LuArrowRight, LuBookOpenText, LuListMusic, LuMic, LuMusic2, LuPause, LuPlay, LuPlus, LuRadio, LuSearch, LuShuffle } from 'react-icons/lu'
import { parseVibe } from '../brain/nlp'
import { ARTIST_NOTES, Episode, feel } from '../brain/stories'
import type { Track } from '../brain/types'
import * as A from '../state/actions'
import { byId, getState, setState, useStore } from '../state/store'
import { Cover, TrackList } from '../ui/common'
import { Cassette, Mixtape } from '../ui/media'
import { MARK } from '../ui/shell'
import { YourRecords } from '../ui/stage'
import { EpisodeButton, EpisodeTape, StoryComposer, useArtists } from './story'

// ------------------------------------------------------------- pieces ---
export function PageHead({ icon, title, accent, dek, children }: { icon: React.ReactNode; title: string; accent?: string; dek?: string; children?: React.ReactNode }) {
  return (
    <header className="page-head">
      <span className="ph-icon" aria-hidden>{icon}</span>
      <div className="ph-text">
        <h1 className="display">{title}{accent && <> <i>{accent}</i></>}</h1>
        {dek && <p className="muted">{dek}</p>}
      </div>
      {children && <div className="ph-actions">{children}</div>}
    </header>
  )
}

export function SongCard({ t, list, source }: { t: Track; list: string[]; source: string }) {
  const on = useStore((s) => s.current === t.id && s.playing)
  return (
    <button className={'song-card' + (on ? ' on' : '')} onClick={() => (on ? A.toggle() : A.playTrack(t.id, list, source))} aria-label={`${on ? 'pause' : 'play'} ${t.title} by ${t.artist}`}>
      <span className="sc-art"><Cover t={t} size={256} /><span className="sc-play">{on ? <LuPause /> : <LuPlay />}</span></span>
      <b>{t.title}</b>
      <small>{t.artist}</small>
    </button>
  )
}

export function Footer() {
  return (
    <footer className="site-foot">
      <div className="wrap foot-in">
        <a href="#home" className="foot-brand"><img src={MARK} alt="" /> lofi coffee</a>
        <nav aria-label="footer">
          <a href="#songs">songs</a><a href="#playlists">playlists</a><a href="#radio">radio</a><a href="#podcast">podcast</a><a href="#read">read</a>
        </nav>
        <p className="faint">every song is composed live in your browser · a contextual bandit learns from what you play</p>
      </div>
    </footer>
  )
}

const hello = () => { const h = new Date().getHours(); return h < 5 ? 'still up?' : h < 12 ? 'good morning' : h < 17 ? 'good afternoon' : h < 22 ? 'good evening' : 'late one tonight' }

// --------------------------------------------------------------- home ---
const ROOMS = [
  { id: 'songs', icon: <LuMusic2 />, name: 'songs', line: 'every track, one list' },
  { id: 'playlists', icon: <LuListMusic />, name: 'playlists', line: 'your mixtapes & liked songs' },
  { id: 'radio', icon: <LuRadio />, name: 'radio', line: 'endless stations, picked live' },
  { id: 'podcast', icon: <LuMic />, name: 'podcast', line: 'short stories with a soundtrack' },
  { id: 'read', icon: <LuBookOpenText />, name: 'read', line: 'your file, read aloud' },
]

export function Home() {
  const s = useStore((st) => ({ recs: st.recs, current: st.current, playing: st.playing, tonight: st.tonight, history: st.history }))
  const lead = byId(s.current) || byId(s.recs[0]?.track_id)
  const ids = s.recs.map((r) => r.track_id)
  const recent = [...new Set(s.history.map((h) => h.id))].filter((id) => byId(id)).slice(0, 6)
  return (
    <div className="page">
      <section className="hero wrap">
        <div className="hero-copy">
          <p className="kicker">{hello()}</p>
          <h1 className="display">music for the hours <i>in between</i></h1>
          <p className="muted hero-dek">lofi songs written live, radio that learns you, little podcast stories — and a reader for your own words.</p>
          <div className="row wrap">
            <button className="btn primary lg" onClick={() => void playStation(STATIONS[0])}><LuRadio />start my radio</button>
            {s.tonight && <button className="btn ghost lg" onClick={() => A.go('podcast')}><LuMic />tonight's episode</button>}
          </div>
        </div>
        <div className="hero-art" aria-hidden>
          <span className="glow" />
          {lead && <Cassette t={lead} sub={`${lead.artist} · side a`} spinning={s.playing} className="hero-tape" />}
        </div>
      </section>

      <section className="wrap section">
        <div className="rooms">
          {ROOMS.map((r) => (
            <a key={r.id} href={`#${r.id}`} className={'room room-' + r.id}>
              <span className="room-icon">{r.icon}</span>
              <b>{r.name}</b>
              <small>{r.line}</small>
              <LuArrowRight className="room-go" />
            </a>
          ))}
        </div>
      </section>

      <section className="wrap section">
        <div className="sec-head">
          <h2 className="display">picked for you</h2>
          <button className="btn ghost sm" onClick={() => A.playList(ids, 0, 'picked for you')} disabled={!ids.length}><LuPlay />play all</button>
        </div>
        <div className="card-row">{s.recs.slice(0, 10).map((r) => { const t = byId(r.track_id); return t && <SongCard key={t.id} t={t} list={ids} source="picked for you" /> })}</div>
      </section>

      {recent.length > 0 && (
        <section className="wrap section">
          <div className="sec-head"><h2 className="display">played lately</h2></div>
          <div className="card-row">{recent.map((id) => <SongCard key={id} t={byId(id)!} list={recent} source="played lately" />)}</div>
        </section>
      )}
      <Footer />
    </div>
  )
}

// -------------------------------------------------------------- songs ---
const FILTERS: { id: string; label: string; test: (t: Track) => boolean }[] = [
  { id: 'all', label: 'all', test: () => true },
  { id: 'calm', label: 'calm', test: (t) => t.features.energy < 0.4 },
  { id: 'upbeat', label: 'upbeat', test: (t) => t.features.energy > 0.58 },
  { id: 'warm', label: 'warm', test: (t) => t.features.warmth > 0.6 },
  { id: 'moody', label: 'moody', test: (t) => t.features.valence < 0.4 },
  { id: 'bright', label: 'bright', test: (t) => t.features.valence > 0.62 },
  { id: 'yours', label: 'your files', test: (t) => !!t.upload },
]
export function Songs() {
  const tracks = useStore((s) => s.tracks)
  const [q, setQ] = useState('')
  const [f, setF] = useState('all')
  const ids = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const filt = FILTERS.find((x) => x.id === f)!.test
    return tracks.filter((t) => filt(t) && words.every((w) => `${t.title} ${t.artist} ${t.album} ${t.tags.join(' ')} ${t.key}`.toLowerCase().includes(w))).map((t) => t.id)
  }, [tracks, q, f])
  return (
    <div className="page">
      <div className="wrap">
        <PageHead icon={<LuMusic2 />} title="songs" dek={`${tracks.length} tracks, all composed live — tap one to play, like it to teach the brain.`}>
          <button className="btn primary" onClick={() => A.playList(ids, 0, 'songs')} disabled={!ids.length}><LuPlay />play</button>
          <button className="btn ghost" onClick={() => A.playList([...ids].sort(() => Math.random() - 0.5), 0, 'songs · shuffled')} disabled={!ids.length}><LuShuffle />shuffle</button>
        </PageHead>
        <div className="toolbar">
          <label className="search"><LuSearch /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="search songs, artists, moods" aria-label="search songs" /></label>
          <div className="chips" role="tablist" aria-label="filter">
            {FILTERS.map((x) => <button key={x.id} role="tab" aria-selected={f === x.id} className={'chip' + (f === x.id ? ' on' : '')} onClick={() => setF(x.id)}>{x.label}</button>)}
          </div>
        </div>
        <div className="panel">{ids.length ? <TrackList ids={ids} source={q ? `songs · “${q}”` : 'songs'} showWhy={false} /> : <p className="empty-note muted">nothing matches “{q}”.</p>}</div>
      </div>
      <Footer />
    </div>
  )
}

// ---------------------------------------------------------- playlists ---
export function Playlists() {
  const s = useStore((st) => ({ likes: st.likes, playlists: st.playlists }))
  return (
    <div className="page">
      <div className="wrap">
        <PageHead icon={<LuListMusic />} title="playlists" dek="your mixtapes. liked songs collect themselves; save any podcast or search as a tape.">
          <button className="btn primary" onClick={() => A.createPlaylist(`mixtape no. ${s.playlists.length + 1}`).then((p) => A.go(`playlist-${p.id}`))}><LuPlus />new playlist</button>
        </PageHead>
        <div className="tape-wall">
          <Mixtape name="liked songs" count={s.likes.length} href="#liked" i={0} sub="the keepers" />
          {s.playlists.map((p, i) => <Mixtape key={p.id} name={p.name} count={p.trackIds.length} href={`#playlist-${p.id}`} i={i + 1} sub={p.vibe || p.description} />)}
        </div>
        <section className="section">
          <div className="sec-head"><h2 className="display">your own songs</h2></div>
          <p className="muted">add music files you own — they play here, sit in your playlists, and the brain learns from them too.</p>
          <YourRecords />
        </section>
      </div>
      <Footer />
    </div>
  )
}

// -------------------------------------------------------------- radio ---
interface Station { id: string; name: string; line: string; prompt: string | null; c: [string, string] }
export const STATIONS: Station[] = [
  { id: 'foryou', name: 'for you', line: 'the brain picks live from everything you play', prompt: null, c: ['#D391B0', '#5D3C64'] },
  { id: 'latenight', name: 'late night', line: '2am, slow keys, rain on the window', prompt: 'late night 2am slow calm rain', c: ['#7B466A', '#0C0420'] },
  { id: 'focus', name: 'deep focus', line: 'steady and quiet, for work and study', prompt: 'focus study steady calm', c: ['#9F6496', '#2B1640'] },
  { id: 'rainy', name: 'rainy café', line: 'warm coffee, wet streets, soft jazz', prompt: 'rainy cafe warm jazzy cozy', c: ['#BA6E8F', '#45284F'] },
  { id: 'morning', name: 'morning light', line: 'bright, easy, a little hopeful', prompt: 'sunny morning bright happy gentle', c: ['#D391B0', '#9F6496'] },
  { id: 'lift', name: 'lift me up', line: 'bouncier beats, still soft at the edges', prompt: 'upbeat happy energetic', c: ['#BA6E8F', '#7B466A'] },
]
const stationSource = (st: Station) => `radio · ${st.name}`
export async function playStation(st: Station) {
  if (getState().onAir) (await import('../state/radio')).stop()
  if (!st.prompt) {
    await A.steer(null, 0)
    const ids = getState().recs.map((r) => r.track_id)
    await A.playList(ids, 0, stationSource(st))
    return
  }
  const v = parseVibe(st.prompt)
  await A.steer({ target: v.target, weights: v.weights, title: stationSource(st), summary: v.summary }, 0.85, true, 14)
}

export function RadioPage() {
  const s = useStore((st) => ({ source: st.queueSource, playing: st.playing, current: st.current }))
  return (
    <div className="page">
      <div className="wrap">
        <PageHead icon={<LuRadio />} title="radio" dek="endless stations. each one keeps going on its own, and the brain tunes it to you as you skip and like." />
        <div className="stations">
          {STATIONS.map((st) => {
            const live = s.source === stationSource(st)
            const now = live ? byId(s.current) : null
            return (
              <button key={st.id} className={'station' + (live ? ' live' : '')} style={{ ['--c1' as string]: st.c[0], ['--c2' as string]: st.c[1] }}
                onClick={() => (live ? A.toggle() : void playStation(st))} aria-label={`${live && s.playing ? 'pause' : 'play'} ${st.name} radio`}>
                <span className="st-top">{live ? <span className="live-tag"><i />on air</span> : <span className="freq mono">{(88.1 + STATIONS.indexOf(st) * 2.4).toFixed(1)} fm</span>}</span>
                <b>{st.name}</b>
                <small>{now ? `now: ${now.title} · ${now.artist}` : st.line}</small>
                <span className="st-play">{live && s.playing ? <LuPause /> : <LuPlay />}</span>
              </button>
            )
          })}
        </div>
      </div>
      <Footer />
    </div>
  )
}

// ------------------------------------------------------------ podcast ---
export function PodcastPage() {
  const s = useStore((st) => ({ tonight: st.tonight, episodes: st.episodes, busy: st.storyBusy }))
  const artists = useArtists()
  const ep = s.tonight
  return (
    <div className="page">
      <div className="wrap">
        <PageHead icon={<LuMic />} title="podcast" dek="short stories told between songs. the host talks over the first bars, then lets the music play." />
        {ep && (
          <article className="feature">
            <div className="ft-art"><Cassette t={byId(ep.segments.find((x) => x.kind === 'song')?.track_id || '')} title={ep.title} sub={`${Math.round(ep.minutes)} min · tonight`} side="T" /></div>
            <div className="ft-copy">
              <p className="kicker">tonight's episode</p>
              <h2 className="display">{ep.title}</h2>
              <p className="muted">{ep.summary}</p>
              <div className="row wrap">
                <EpisodeButton ep={ep} />
                <button className="btn ghost" onClick={() => { setState({ reading: ep }); A.go('episode') }}>read along</button>
              </div>
            </div>
          </article>
        )}
        <section className="section">
          <div className="sec-head"><h2 className="display">make an episode</h2></div>
          <div className="panel pad"><StoryComposer /></div>
        </section>
        {s.episodes.length > 0 && (
          <section className="section">
            <div className="sec-head"><h2 className="display">your episodes</h2></div>
            <div className="tape-row">{s.episodes.map((e: Episode, i: number) => <EpisodeTape key={e.id} ep={e} i={i} />)}</div>
          </section>
        )}
        <section className="section">
          <div className="sec-head"><h2 className="display">meet the artists</h2></div>
          <div className="panel list">
            {artists.map((a) => (
              <div key={a.id} className="li-row">
                <span className="li-art"><Cover t={a.tracks[0]} size={96} /></span>
                <div className="li-text"><b><a href={`#artist-${a.id}`}>{a.name}</a></b><small className="muted clamp2">{ARTIST_NOTES[a.id]?.bio[0] || feel(a.tracks[0])}</small></div>
                <button className="btn sm" disabled={s.busy} onClick={() => A.playStory({ kind: 'liner', artistId: a.id })}><LuPlay />listen</button>
              </div>
            ))}
          </div>
        </section>
      </div>
      <Footer />
    </div>
  )
}
