export const DIMS = ['energy', 'valence', 'tempo', 'warmth', 'density', 'dust'] as const
export type Dim = (typeof DIMS)[number]
export type Vec = Record<Dim, number>
export const CONTEXTS = ['morning', 'afternoon', 'evening', 'late_night'] as const
export type Ctx = (typeof CONTEXTS)[number]

export interface Recipe {
  seed: number; bpm: number; root: number; mode: 'major' | 'minor' | 'dorian'; prog: number[]
  chordBars: number; ninth: boolean; chordStyle: 'sustain' | 'stab' | 'arp'
  keys: 'rhodes' | 'piano' | 'pad' | 'guitar'; lead: 'flute' | 'bell' | 'violin'; bass: boolean; groove: number
  energy: number; drums: number; hatDensity: number; melDensity: number; swing: number
  cutoff: number; vinyl: number; wobble: number; rain: number; bars: number
}

export interface Track {
  id: string; title: string; artist: string; artistId: string; album: string
  duration: number; key: string; recipe?: Recipe; features: Vec
  intended?: Vec; measured?: Record<string, number | string> | null
  tags: string[]; motif: string; palette: string[]; format?: 'cassette' | 'cd' | 'vinyl'; upload?: boolean; objectUrl?: string
}

export interface Why {
  text: string; reasons: string[]; because: string | null; exploring: boolean
  contributions: Record<Dim, number>
}
export interface Rec {
  track_id: string; score: number; mean: number; bonus: number
  vibe_match: number | null; exploring: boolean; why: Why
}
export interface Thought {
  t: number; text: string; event: string; track_id: string; reward: number
  shift: { dim: Dim; by: number; word: string | null }; ctx?: Ctx
}
export interface BrainState {
  alpha: number; context: Ctx; peaks: Vec; peaks_by_context: Record<Ctx, Vec>
  updates: number; confidence: number; thoughts: Thought[]; liked: string[]
  order: string | null; context_words: string
}
export interface VibeToken {
  text: string; role: string; matched?: string; fuzzy?: boolean; negated?: boolean
  scale?: number; effects?: Partial<Record<Dim, number>>
}
export interface VibeResult {
  text: string; tokens: VibeToken[]; target: Vec; weights: Vec; confidence: number
  mode: string | null; context: Ctx | null; ambience: string[]; tags: string[]
  minutes: number | null; count: number | null; title: string; summary: string
}
export interface ChatAction { type: string; [k: string]: unknown }
export interface ChatResult { intent: string; confidence: number; reply: string; actions: ChatAction[]; vibe: VibeResult }
export interface VisionResult {
  palette: { hex: string; share: number }[]; metrics: Record<string, number>
  dominant_hue: string; vector: Vec; scene: string; caption: string
  faces?: { faces: number; smiles: number }
}
export interface Order { id: string; label: string; emoji: string; persona: string; blurb: string; vector: number[] }
export interface Report {
  minutes: number; plays: number; completes: number; skips: number; early_skips: number; skip_rate: number
  likes: number; top_tracks: string[]; top_artists: string[]; contexts: Record<Ctx, number>
  mood: Vec | null; mood_words: string[]; persona: { name: string; emoji: string; blurb: string; order: string }
  peaks: Vec; evolution: (Vec & { n: number })[]; wildcards: { offered: number; kept: number }; learned: number
}
export interface MapData {
  points: { track_id: string; x: number; y: number }[]
  axes: { label: string; loadings: Record<Dim, number> }[]; you: [number, number] | null; explained: number[]
}
export interface Playlist { id: string; name: string; description: string; trackIds: string[]; created: number; vibe?: string }
