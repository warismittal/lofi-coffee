import { useRef, useSyncExternalStore } from 'react'
import type { AmbienceLayer } from '../audio/player'
import type { BrainState, Playlist, Rec, Thought, Track, VibeResult, Why } from '../brain/types'
import type { Episode } from '../brain/stories'
import type { Theme } from '../ui/themes'
import type { Script } from '../brain/reader'

export type { Theme }
export type Panel = 'brain' | 'queue' | 'chat'
export interface Toast { id: number; text: string }
export interface ChatMsg { id: number; role: 'me' | 'barista'; text: string; why?: Why | null; trackId?: string | null; recs?: string[] }
export interface Focus { phase: 'idle' | 'focus' | 'break'; minutes: number; breakMin: number; remaining: number; running: boolean; sessions: number }

export interface State {
  ready: boolean
  engineKind: 'device' | 'server' | null
  engineLabel: string
  theme: Theme
  route: string
  tracks: Track[]
  current: string | null
  queue: string[]
  qi: number
  queueSource: string
  playing: boolean
  position: number
  volume: number
  shuffle: boolean
  repeat: 'off' | 'all' | 'one'
  recs: Rec[]
  recsAt: number
  why: Record<string, Why>
  exploring: Record<string, boolean>
  brain: BrainState | null
  lastThought: Thought | null
  likes: string[]
  playlists: Playlist[]
  history: { id: string; t: number }[]
  steering: { vibe: Pick<VibeResult, 'target' | 'weights' | 'title' | 'summary'> | null; weight: number }
  panel: Panel | null
  nowOpen: boolean
  chat: ChatMsg[]
  chatBusy: boolean
  showOnboarding: boolean
  toasts: Toast[]
  focus: Focus
  amb: Record<AmbienceLayer, number>
  paletteOverride: string[] | null
  // radio: narrated episodes
  episode: Episode | null      // the one on air (or last on air)
  reading: Episode | null      // the one shown in the reader
  tonight: Episode | null
  episodes: Episode[]          // recent stories you asked for
  seg: number
  sent: number
  onAir: boolean
  talking: boolean
  paused: boolean
  caption: string
  voice: boolean
  storyBusy: boolean
  contentsOpen: boolean
  // the reader: a document performed aloud
  read: ReadState
}

export interface ReadState {
  script: Script | null
  line: number                       // the line being read (-1 = not started)
  playing: boolean
  busy: string | null                // "reading your pdf…"
  voices: Record<string, string>     // cast id → voice name ('' = automatic)
  expressiveness: number             // 0 flat … 1.5 dramatic
  speed: number                      // 0.7 … 1.4
  music: boolean                     // lofi bed under the reading
  error: string | null
  voiceStatus: 'unknown' | 'ok' | 'silent' | 'blocked'
  voiceError: string | null
}

const initial: State = {
  ready: false, engineKind: null, engineLabel: '', theme: 'plum', route: 'home', tracks: [],
  current: null, queue: [], qi: 0, queueSource: '', playing: false, position: 0, volume: 0.8, shuffle: false, repeat: 'off',
  recs: [], recsAt: 0, why: {}, exploring: {}, brain: null, lastThought: null, likes: [], playlists: [], history: [],
  steering: { vibe: null, weight: 0 }, panel: null, nowOpen: false,
  chat: [{ id: 0, role: 'barista', text: "hey, i'm your barista ☕ tell me a mood, a place or a moment — or try “faster”, “more like this”, “why this song?”" }],
  chatBusy: false, showOnboarding: false, toasts: [],
  focus: { phase: 'idle', minutes: 25, breakMin: 5, remaining: 25 * 60, running: false, sessions: 0 },
  amb: { rain: 0, cafe: 0, fire: 0, vinyl: 0, wind: 0, birds: 0 },
  paletteOverride: null,
  episode: null, reading: null, tonight: null, episodes: [], seg: -1, sent: 0, onAir: false, talking: false, paused: false,
  caption: '', voice: true, storyBusy: false, contentsOpen: false,
  read: { script: null, line: -1, playing: false, busy: null, voices: {}, expressiveness: 1, speed: 1, music: true, error: null, voiceStatus: 'unknown', voiceError: null },
}

let state: State = initial
const subs = new Set<() => void>()

export const getState = () => state
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === 'function' ? patch(state) : patch
  state = { ...state, ...p }
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f) }

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a), kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  return ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

/** Subscribe to a slice; re-renders only when the slice changes (shallow). */
export function useStore<T>(sel: (s: State) => T): T {
  const last = useRef<{ v: T } | null>(null)
  return useSyncExternalStore(subscribe, () => {
    const v = sel(state)
    if (last.current && shallowEqual(last.current.v, v)) return last.current.v
    last.current = { v }
    return v
  })
}

export const byId = (id: string | null | undefined): Track | undefined => (id ? state.tracks.find((t) => t.id === id) : undefined)
