// Story engine — word-for-word port of api/engine/stories.py.
// Turns a handful of tracks into a narrated radio episode.
import { STORIES } from './data'
import { fnv1a, mulberry32, Rng } from './rng'
import { similarity } from './space'
import { DIMS, Track } from './types'

export interface Setting {
  id: string; name: string; keywords: string[]; vector: number[]; place: string[]; short: string
  time: string[]; weather: string[]; details: string[]; memories: string[]; close: string[]; titles: string[]
}
export type Segment = { kind: 'talk'; sentences: string[] } | { kind: 'song'; track_id: string }
export interface Episode {
  id: string; kind: 'story' | 'liner' | 'tonight'; title: string; show: string; host: string
  setting: string; setting_name: string; prompt: string; artist_id: string | null
  tracks: string[]; segments: Segment[]; talk_seconds: number; minutes: number; summary: string
}

export const WORDS_PER_SECOND = 2.6
export const SETTINGS: Setting[] = STORIES.settings
export const settingById = (id: string) => SETTINGS.find((s) => s.id === id)!
export const ARTIST_NOTES: Record<string, { setting: string; bio: string[] }> = STORIES.artists

export function chooseSetting(prompt = '', vector?: number[]): Setting {
  const words = new Set((prompt || '').toLowerCase().match(/[a-z0-9']+/g) || [])
  const v = vector || DIMS.map(() => 0.5)
  let best: Setting | null = null, bh = -1, bs = -Infinity
  for (const s of SETTINGS) {
    const hits = s.keywords.filter((k) => words.has(k)).length
    const sim = similarity(v, s.vector)
    if (best === null || hits > bh || (hits === bh && sim > bs)) { best = s; bh = hits; bs = sim }
  }
  return best!
}

export function spokenKey(key: string): string {
  if (!key) return 'a key of its own'
  const [note, ...rest] = key.split(' ')
  return [note[0] + note.slice(1).replace('b', ' flat').replace('#', ' sharp'), ...rest].join(' ')
}

export function feel(t: Track): string {
  const f = t.features
  const order = DIMS.map((_, i) => i).sort((a, b) => Math.abs(f[DIMS[b]] - 0.5) - Math.abs(f[DIMS[a]] - 0.5) || a - b)
  const words = order.slice(0, 2).filter((i) => Math.abs(f[DIMS[i]] - 0.5) > 0.08).map((i) => STORIES.feel[DIMS[i]][f[DIMS[i]] > 0.5 ? 1 : 0])
  return words.length ? words.join(' and ') : 'right down the middle'
}

function shuffle<T>(items: T[], r: Rng): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) { const j = r.int(i + 1); [out[i], out[j]] = [out[j], out[i]] }
  return out
}

export function sentences(text: string): string[] {
  return text.trim().split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean).map((s) => s[0].toUpperCase() + s.slice(1))
}

export function compose(tracks: Track[], setting: Setting, seed: number, kind: Episode['kind'] = 'story', artistId: string | null = null, prompt = ''): Episode {
  const d = STORIES
  const r = mulberry32(seed)
  const scene: Record<string, string> = {
    place: r.pick(setting.place), time: r.pick(setting.time), weather: r.pick(setting.weather),
    short: setting.short, show: d.show, host: d.host,
  }
  const details = shuffle(setting.details, r)
  const memories = shuffle(setting.memories, r)
  let di = 0, mi = 0
  const fill = (tpl: string, track?: Track, prev?: Track): string => tpl.replace(/\{(\w+)\}/g, (whole, k: string) => {
    if (k === 'detail') return details[di++ % details.length]
    if (k === 'memory') return memories[mi++ % memories.length]
    if (track) {
      if (k === 'title') return track.title
      if (k === 'artist') return track.artist
      if (k === 'feel' || k === 'feel_cap') return feel(track)
      if (k === 'inst' || k === 'inst_cap') {
        const rec = track.recipe
        const lead = rec?.lead
        const inst = lead === 'violin' || lead === 'flute' || !rec?.keys ? lead : rec.keys
        return r.pick(d.instruments[inst as string] || d.instruments.piano)
      }
      if (k === 'format') return r.pick(d.formats[track.format || 'cd'])
      if (k === 'bpm') return String(track.recipe?.bpm ?? 80)
      if (k === 'key') return spokenKey(track.key || '')
    }
    if (prev) {
      if (k === 'prev_title') return prev.title
      if (k === 'prev_artist') return prev.artist
    }
    return scene[k] ?? whole
  })
  const intro = (t: Track) => {
    let tpl: string = r.pick(d.intro)
    if (!t.recipe) tpl = d.intro[3]
    return sentences(fill(tpl, t))
  }
  const segments: Segment[] = []
  const first: string[] = [...sentences(fill(r.pick(d.open)))]
  if (kind === 'liner' && artistId && d.artists[artistId]) first.push(...sentences(d.artists[artistId].bio.join(' ')))
  first.push(...sentences(fill(r.pick(d.notice))), ...intro(tracks[0]))
  segments.push({ kind: 'talk', sentences: first }, { kind: 'song', track_id: tracks[0].id })
  const beats = ['remember', 'turn', 'notice', 'turn', 'remember']
  for (let i = 1; i < tracks.length; i++) {
    const s = [...sentences(fill(r.pick(d.back), undefined, tracks[i - 1]))]
    s.push(...sentences(fill(r.pick(d[beats[(i - 1) % beats.length]]))), ...intro(tracks[i]))
    segments.push({ kind: 'talk', sentences: s }, { kind: 'song', track_id: tracks[i].id })
  }
  const last = [...sentences(fill(r.pick(d.back), undefined, tracks[tracks.length - 1]))]
  last.push(...sentences(r.pick(setting.close)), ...sentences(r.pick(d.closing)), ...sentences(fill(r.pick(d.signoff))))
  segments.push({ kind: 'talk', sentences: last })

  const title = kind === 'liner' && artistId ? `liner notes: ${tracks[0].artist}` : r.pick(setting.titles)
  let words = 0
  for (const sg of segments) if (sg.kind === 'talk') for (const s of sg.sentences) words += s.split(/\s+/).filter(Boolean).length
  const talk = words / WORDS_PER_SECOND
  const music = tracks.reduce((a, t) => a + t.duration, 0)
  const r1 = (x: number) => Math.round(x * 10) / 10
  return {
    id: `ep-${seed.toString(16).padStart(8, '0')}`, kind, title, show: d.show, host: d.host,
    setting: setting.id, setting_name: setting.name, prompt, artist_id: artistId,
    tracks: tracks.map((t) => t.id), segments, talk_seconds: r1(talk), minutes: r1((talk + music) / 60),
    summary: (segments[0] as { sentences: string[] }).sentences.slice(0, 2).join(' '),
  }
}

export const episodeSeed = (kind: string, key: string, trackIds: string[]) => fnv1a(`${kind}|${key}|${trackIds.join(',')}`)

const CONTEXT_PROMPT: Record<string, string> = { morning: 'morning', afternoon: 'afternoon', evening: 'evening', late_night: 'late night' }
export interface StoryPlan {
  setting: Setting; artistTracks: string[] | null
  vibe: { target: Record<string, number>; weights: Record<string, number> } | null; weight: number; key: string
}
/** Decide the setting and how to pick songs. Mirrors plan() in stories.py. */
export function plan(kind: Episode['kind'], prompt: string, artistId: string | null, ctx: string, peaks: Record<string, number>,
  parse: (t: string) => { target: Record<string, number>; weights: Record<string, number> }, catalog: Track[]): StoryPlan {
  if (kind === 'liner' && artistId && ARTIST_NOTES[artistId]) {
    return { setting: settingById(ARTIST_NOTES[artistId].setting), artistTracks: catalog.filter((t) => t.artistId === artistId).slice(0, 3).map((t) => t.id), vibe: null, weight: 0, key: artistId }
  }
  if (kind === 'story' && prompt.trim()) {
    const v = parse(prompt)
    const st = chooseSetting(prompt, DIMS.map((k) => v.target[k]))
    const target = Object.fromEntries(DIMS.map((k, i) => [k, Math.round((0.6 * v.target[k] + 0.4 * st.vector[i]) * 1e4) / 1e4]))
    const weights = Object.fromEntries(DIMS.map((k) => [k, Math.max(0.5, v.weights[k])]))
    return { setting: st, artistTracks: null, vibe: { target, weights }, weight: 0.85, key: prompt.trim().toLowerCase() }
  }
  const st = chooseSetting(CONTEXT_PROMPT[ctx] || '', DIMS.map((k) => peaks[k]))
  return { setting: st, artistTracks: null, vibe: { target: Object.fromEntries(DIMS.map((k, i) => [k, st.vector[i]])), weights: Object.fromEntries(DIMS.map((k) => [k, 0.6])) }, weight: 0.5, key: `tonight/${ctx}` }
}
