// One interface, two brains: on-device (works offline / in the live demo) or the FastAPI server.
import { Brain, feats } from '../brain/brain'
import { CATALOG, ORDERS } from '../brain/data'
import { analyze, monoOf, toWav } from '../brain/ears'
import { brewReport, tasteMap } from '../brain/insights'
import { chat, parseVibe } from '../brain/nlp'
import { contextOf, nowHour, similarity } from '../brain/space'
import { BrainState, ChatResult, DIMS, MapData, Order, Playlist, Rec, Report, Thought, Track, VibeResult, VisionResult, Why } from '../brain/types'
import { analyzeImage } from '../brain/vision'
import { compose, Episode, episodeSeed, plan } from '../brain/stories'
import { buildScript, Script } from '../brain/reader'

export interface RecRequest {
  n?: number; vibe?: Pick<VibeResult, 'target' | 'weights'> | null; vibeWeight?: number
  similarTo?: string | null; exclude?: string[]; alpha?: number
}
export interface StoryRequest { kind: Episode['kind']; prompt?: string; artistId?: string | null; n?: number }
export interface Library { likes: string[]; playlists: Playlist[]; uploads: Track[] }
export interface Engine {
  kind: 'device' | 'server'
  label: string
  start(): Promise<void>
  tracks(): Track[]
  orders(): Order[]
  onboard(orders: string[]): Promise<BrainState>
  recommend(req: RecRequest): Promise<Rec[]>
  feedback(trackId: string, event: string, position?: number, exploring?: boolean): Promise<{ thought: Thought | null; brain: BrainState }>
  brain(): Promise<BrainState>
  setAlpha(a: number): Promise<void>
  reset(): Promise<void>
  vibe(text: string): Promise<VibeResult>
  chat(text: string): Promise<ChatResult>
  vision(src: Blob | HTMLCanvasElement): Promise<VisionResult>
  ears(buf: AudioBuffer, name: string): Promise<{ track: Track; soundsLike: string[] }>
  report(): Promise<Report>
  map(): Promise<MapData>
  explain(trackId: string): Promise<Why>
  story(req: StoryRequest): Promise<Episode>
  /** Turn a document's text into a performance script (cast, emotions, prosody). */
  readScript(text: string, title: string): Promise<Script>
  /** Server-side text extraction for files the browser can't open (e.g. a pdf offline). */
  readFile?(file: File): Promise<{ title: string; text: string }>
  library(): Library
  saveLibrary(lib: Partial<Library>): Promise<void>
}

const store = {
  get<T>(k: string): T | null { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : null } catch { return null } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage unavailable */ } },
  del(k: string) { try { localStorage.removeItem(k) } catch { /* noop */ } },
}
const KEY_BRAIN = 'lofi.brain.v1', KEY_LIB = 'lofi.library.v1', KEY_TOKEN = 'lofi.token.v1'

function neighbours(t: Track, n = 4): string[] {
  const f = feats(t)
  return [...CATALOG].sort((a, b) => similarity(f, feats(b)) - similarity(f, feats(a))).slice(0, n).map((x) => x.id)
}

function uploadTrack(name: string, vector: Track['features'], raw: Record<string, number | string>, duration: number): Track {
  return {
    id: `u${Date.now() % 1e9}`, title: name.slice(0, 80), artist: 'your upload', artistId: 'me', album: 'uploads', duration,
    key: String(raw.key), features: vector, measured: raw, tags: ['upload'], motif: 'wave', palette: ['#16131f', '#806c79', '#f0d9e4'], upload: true,
  }
}

// ------------------------------------------------------------------ device --
export class DeviceEngine implements Engine {
  kind = 'device' as const
  label = 'on-device brain'
  private br = new Brain()
  private lib: Library = { likes: [], playlists: [], uploads: [] }

  async start() {
    const saved = store.get<ReturnType<Brain['toJSON']>>(KEY_BRAIN)
    if (saved) this.br = Brain.fromJSON(saved)
    const lib = store.get<Library>(KEY_LIB)
    if (lib) this.lib = { likes: lib.likes || [], playlists: lib.playlists || [], uploads: lib.uploads || [] }
  }
  private persist() {
    store.set(KEY_BRAIN, this.br.toJSON())
    store.set(KEY_LIB, { ...this.lib, uploads: this.lib.uploads.map(({ objectUrl, ...u }) => { void objectUrl; return u }) })
  }
  private ctx() { return contextOf(nowHour()) }
  tracks() { return [...CATALOG, ...this.lib.uploads] }
  orders() { return ORDERS }
  private track(id: string) { const t = this.tracks().find((x) => x.id === id); if (!t) throw new Error(`no track ${id}`); return t }

  async onboard(orders: string[]) {
    const chosen = ORDERS.filter((o) => orders.includes(o.id)).map((o) => o.vector)
    const v = chosen.length ? DIMS.map((_, i) => chosen.reduce((s, c) => s + c[i], 0) / chosen.length) : DIMS.map(() => 0.5)
    const keepLib = this.lib
    this.br = new Brain(this.br.alpha)
    this.br.prime(v)
    this.br.order = orders.join(',') || null
    this.lib = keepLib
    this.persist()
    return this.br.state(this.ctx())
  }
  async recommend(req: RecRequest) {
    let vibe = req.vibe ?? null, w = req.vibeWeight ?? 0
    const exclude = [...(req.exclude || [])]
    if (req.similarTo) {
      const s = this.track(req.similarTo)
      vibe = { target: s.features, weights: Object.fromEntries(DIMS.map((k) => [k, 1])) as Track['features'] }
      w = Math.max(w, 0.7)
      exclude.push(s.id)
    }
    const playable = this.tracks().filter((t) => !t.upload || t.objectUrl)
    return this.br.recommend(playable, this.ctx(), { n: req.n, vibe, vibeWeight: w, exclude, alpha: req.alpha })
  }
  async feedback(trackId: string, event: string, position = 0, exploring = false) {
    const t = this.track(trackId)
    const thought = this.br.feedback(t, event, this.ctx(), position, t.duration, exploring)
    if (event === 'like') this.lib.likes = [t.id, ...this.lib.likes.filter((x) => x !== t.id)]
    if (event === 'unlike' || event === 'dislike') this.lib.likes = this.lib.likes.filter((x) => x !== t.id)
    this.persist()
    return { thought, brain: this.br.state(this.ctx()) }
  }
  async brain() { return this.br.state(this.ctx()) }
  async setAlpha(a: number) { this.br.alpha = a; this.persist() }
  async reset() { this.br = new Brain(); this.br.prime(DIMS.map(() => 0.5)); store.del(KEY_BRAIN); this.persist() }
  async vibe(text: string) { return parseVibe(text) }
  async chat(text: string) { return chat(text) }
  async vision(src: Blob | HTMLCanvasElement) { return analyzeImage(src) }
  async ears(buf: AudioBuffer, name: string) {
    const res = analyze(monoOf(buf), buf.sampleRate)
    const t = uploadTrack(name, res.vector, res.raw, Math.round(buf.duration * 100) / 100)
    this.lib.uploads = [t, ...this.lib.uploads].slice(0, 50)
    this.persist()
    return { track: t, soundsLike: neighbours(t) }
  }
  async report() { return brewReport(this.br, this.tracks(), this.ctx()) }
  async map() { return tasteMap(this.tracks(), this.br.peaks(this.ctx())) }
  async explain(id: string) { return this.br.explain(this.track(id), this.ctx(), false, DIMS.map((k) => this.tracks().reduce((s, t) => s + t.features[k], 0) / this.tracks().length)) }
  async readScript(text: string, title: string) { return buildScript(text, title) }
  async story(req: StoryRequest) {
    const ctx = this.ctx()
    const p = plan(req.kind, req.prompt || '', req.artistId || null, ctx, this.br.peaks(ctx), parseVibe, CATALOG)
    let picked: Track[]
    if (p.artistTracks) picked = this.tracks().filter((t) => p.artistTracks!.includes(t.id))
    else {
      const recs = this.br.recommend(this.tracks().filter((t) => !t.upload || t.objectUrl), ctx, { n: Math.max(2, Math.min(req.n ?? 4, 6)), vibe: p.vibe as RecRequest['vibe'], vibeWeight: p.weight, alpha: 0.35 })
      picked = recs.map((r) => this.track(r.track_id))
    }
    return compose(picked, p.setting, episodeSeed(req.kind, p.key, picked.map((t) => t.id)), req.kind, req.artistId || null, (req.prompt || '').slice(0, 300))
  }
  library() { return this.lib }
  async saveLibrary(lib: Partial<Library>) { this.lib = { ...this.lib, ...lib }; this.persist() }
}

// ------------------------------------------------------------------ server --
export class ServerEngine implements Engine {
  kind = 'server' as const
  label = 'server brain'
  private token: string | null = null
  private catalog: Track[] = CATALOG
  private ord: Order[] = ORDERS
  private lib: Library = { likes: [], playlists: [], uploads: [] }
  constructor(private base: string) {}

  private async api<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string>) }
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    if (init.body && typeof init.body === 'string') headers['Content-Type'] = 'application/json'
    const r = await fetch(this.base + path, { ...init, headers })
    if (r.status === 401 && retry) { await this.newSession(); return this.api<T>(path, init, false) }
    if (!r.ok) throw new Error((await r.json().catch(() => ({ detail: r.statusText }))).detail || r.statusText)
    return r.json() as Promise<T>
  }
  private async newSession() {
    const r = await fetch(this.base + '/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'listener' }) })
    this.token = (await r.json()).token
    store.set(KEY_TOKEN, this.token)
  }
  private hour() { return nowHour() }
  async start() {
    this.token = store.get<string>(KEY_TOKEN)
    if (!this.token) await this.newSession()
    const cat = await this.api<{ tracks: Track[]; coffee: Order[] }>('/api/catalog')
    this.catalog = cat.tracks
    this.ord = cat.coffee
    const lib = await this.api<Library>('/api/library')
    const local = store.get<Library>(KEY_LIB)
    // uploads keep their audio only in this browser
    this.lib = { likes: lib.likes, playlists: lib.playlists, uploads: lib.uploads.map((u) => ({ ...u, ...(local?.uploads.find((x) => x.id === u.id) || {}) })) }
  }
  tracks() { return [...this.catalog, ...this.lib.uploads] }
  orders() { return this.ord }
  async onboard(orders: string[]) { return this.api<BrainState>('/api/onboarding', { method: 'POST', body: JSON.stringify({ orders, hour: this.hour() }) }) }
  async recommend(req: RecRequest) {
    const exclude = [...(req.exclude || []), ...this.lib.uploads.filter((u) => !u.objectUrl).map((u) => u.id)]
    const r = await this.api<{ recs: Rec[] }>('/api/recommend', {
      method: 'POST',
      body: JSON.stringify({ hour: this.hour(), n: req.n ?? 12, vibe: req.vibe ?? null, vibe_weight: req.vibeWeight ?? 0, similar_to: req.similarTo ?? null, exclude, alpha: req.alpha ?? null }),
    })
    return r.recs
  }
  async feedback(trackId: string, event: string, position = 0, exploring = false) {
    const r = await this.api<{ thought: Thought | null; brain: BrainState }>('/api/feedback', { method: 'POST', body: JSON.stringify({ track_id: trackId, event, position, hour: this.hour(), exploring }) })
    if (event === 'like') this.lib.likes = [trackId, ...this.lib.likes.filter((x) => x !== trackId)]
    if (event === 'unlike' || event === 'dislike') this.lib.likes = this.lib.likes.filter((x) => x !== trackId)
    return r
  }
  async brain() { return this.api<BrainState>(`/api/brain?hour=${this.hour()}`) }
  async setAlpha(alpha: number) { await this.api('/api/brain/alpha', { method: 'PUT', body: JSON.stringify({ alpha }) }) }
  async reset() { await this.api('/api/brain/reset', { method: 'POST' }) }
  async vibe(text: string) { return this.api<VibeResult>('/api/nlp/vibe', { method: 'POST', body: JSON.stringify({ text }) }) }
  async chat(text: string) { return this.api<ChatResult>('/api/nlp/chat', { method: 'POST', body: JSON.stringify({ text }) }) }
  async vision(src: Blob | HTMLCanvasElement) {
    const blob = src instanceof Blob ? src : await new Promise<Blob>((res) => src.toBlob((b) => res(b!), 'image/png'))
    const fd = new FormData()
    fd.append('image', blob, 'photo.png')
    return this.api<VisionResult>('/api/cv/vibe', { method: 'POST', body: fd })
  }
  async ears(buf: AudioBuffer, name: string) {
    const fd = new FormData()
    const mono = monoOf(buf)
    const step = Math.max(1, Math.floor(buf.sampleRate / 22050))
    const ds = step > 1 ? mono.filter((_, i) => i % step === 0) : mono
    fd.append('audio', toWav(ds, Math.round(buf.sampleRate / step)), 'upload.wav')
    fd.append('name', name)
    const r = await this.api<{ track: Track; sounds_like: string[] }>('/api/audio/analyze', { method: 'POST', body: fd })
    this.lib.uploads = [r.track, ...this.lib.uploads]
    return { track: r.track, soundsLike: r.sounds_like }
  }
  async report() { return this.api<Report>(`/api/me/report?hour=${this.hour()}`) }
  async map() { return this.api<MapData>(`/api/map?hour=${this.hour()}`) }
  async explain(id: string) { return this.api<Why>(`/api/explain/${id}?hour=${this.hour()}`) }
  async readScript(text: string, title: string) {
    try { return await this.api<Script>('/api/read/script', { method: 'POST', body: JSON.stringify({ text, title }) }) } catch { return buildScript(text, title) }
  }
  async readFile(file: File) {
    const fd = new FormData(); fd.append('file', file)
    return this.api<{ title: string; text: string }>('/api/read/file', { method: 'POST', body: fd })
  }
  async story(req: StoryRequest) { return this.api<Episode>('/api/story', { method: 'POST', body: JSON.stringify({ kind: req.kind, prompt: req.prompt || '', artist_id: req.artistId || null, hour: this.hour(), n: req.n ?? 4 }) }) }
  library() { return this.lib }
  async saveLibrary(lib: Partial<Library>) {
    this.lib = { ...this.lib, ...lib }
    store.set(KEY_LIB, { ...this.lib, uploads: this.lib.uploads.map(({ objectUrl, ...u }) => { void objectUrl; return u }) })
    await this.api('/api/library', { method: 'PUT', body: JSON.stringify({ likes: this.lib.likes, playlists: this.lib.playlists }) })
  }
}

/** Use the server if one answers (same origin or VITE_API_URL), otherwise think on-device. */
export async function pickEngine(): Promise<Engine> {
  const env = (import.meta as unknown as { env?: Record<string, string> }).env
  const forced = new URLSearchParams(location.search).get('engine')
  const base = (env?.VITE_API_URL || '').replace(/\/$/, '')
  if (forced !== 'device') {
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 900)
      const r = await fetch(base + '/api/health', { signal: ctrl.signal })
      clearTimeout(timer)
      if (r.ok && (await r.json()).engine === 'server') {
        const e = new ServerEngine(base)
        await e.start()
        return e
      }
    } catch { /* no server — fine */ }
  }
  const e = new DeviceEngine()
  await e.start()
  return e
}
