// The brain: LinUCB contextual bandit. 1:1 port of api/engine/brain.py.
import { CONTEXT_WORDS, DIM_WORDS, clamp01, similarity } from './space'
import { BrainState, CONTEXTS, Ctx, DIMS, Rec, Thought, Track, Vec, VibeResult, Why } from './types'

const N = DIMS.length
export const D = 1 + N + N + CONTEXTS.length * N // 37
const LAMBDA = 1.5
const PRIOR = 1.0

export const feats = (t: Track) => DIMS.map((k) => t.features[k])

export function phi(f: number[], ctx: Ctx): Float64Array {
  const x = new Float64Array(D)
  x[0] = 1
  const c = CONTEXTS.indexOf(ctx)
  for (let k = 0; k < N; k++) {
    const g = f[k] - 0.5
    x[1 + k] = g
    x[1 + N + k] = g * g
    x[1 + 2 * N + c * N + k] = g
  }
  return x
}

function matVec(M: Float64Array, x: Float64Array): Float64Array {
  const out = new Float64Array(D)
  for (let i = 0; i < D; i++) {
    let s = 0
    const row = i * D
    for (let j = 0; j < D; j++) s += M[row + j] * x[j]
    out[i] = s
  }
  return out
}
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }

export function rewardOf(event: string, position = 0, duration = 1): [number, number] | null {
  switch (event) {
    case 'complete': return [1, 1]
    case 'like': return [1, 1.5]
    case 'replay': return [0.6, 0.8]
    case 'unlike': return [-0.3, 0.6]
    case 'dislike': return [-1, 2]
    case 'skip':
      if (position < 30) return [-1, position < 10 ? 1.6 : 1.2] // the 30-second rule
      return [Math.max(-0.4, (2 * position) / Math.max(duration, 1) - 1), 0.8]
    default: return null
  }
}
export const fmtTime = (s: number) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

export interface BrainEvent { t: number; track_id: string; type: string; ctx: Ctx; position: number; duration: number; exploring: boolean }

export class Brain {
  alpha: number
  Ainv = new Float64Array(D * D)
  b = new Float64Array(D)
  liked: Record<string, number[]> = {}
  disliked = new Set<string>()
  events: BrainEvent[] = []
  thoughts: Thought[] = []
  history: { t: number; peaks: Vec; n: number }[] = []
  order: string | null = null
  updates = 0

  constructor(alpha = 0.6) {
    this.alpha = alpha
    for (let i = 0; i < D; i++) this.Ainv[i * D + i] = 1 / LAMBDA
  }

  get theta(): Float64Array { return matVec(this.Ainv, this.b) }

  prime(target: number[], strength = PRIOR) {
    const u = target.map((t) => t - 0.5)
    const th0 = new Float64Array(D)
    th0[0] = 0.5 - strength * dot(u, u)
    for (let k = 0; k < N; k++) { th0[1 + k] = 2 * strength * u[k]; th0[1 + N + k] = -strength }
    // A = λI at cold start, so b = λ·θ0 gives θ = A⁻¹b = θ0
    this.b = th0.map((v) => v * LAMBDA)
    this.snapshot()
  }

  update(f: number[], ctx: Ctx, reward: number, weight = 1) {
    const x = phi(f, ctx)
    const Ax = matVec(this.Ainv, x)
    const denom = 1 + weight * dot(x, Ax)
    for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) this.Ainv[i * D + j] -= (weight * Ax[i] * Ax[j]) / denom
    for (let i = 0; i < D; i++) this.b[i] += weight * reward * x[i]
    this.updates++
    this.snapshot()
  }

  meanBonus(f: number[], ctx: Ctx, theta = this.theta): [number, number] {
    const x = phi(f, ctx)
    return [dot(theta, x), this.alpha * Math.sqrt(Math.max(0, dot(x, matVec(this.Ainv, x))))]
  }

  peaks(ctx: Ctx, theta = this.theta): Vec {
    const c = CONTEXTS.indexOf(ctx)
    const out = {} as Vec
    DIMS.forEach((k, i) => {
      const lin = theta[1 + i] + theta[1 + 2 * N + c * N + i]
      const sq = theta[1 + N + i]
      const p = sq < -0.02 ? clamp01(0.5 - lin / (2 * sq)) : lin > 0 ? 1 : 0
      out[k] = Math.round(p * 1e4) / 1e4
    })
    return out
  }

  contributions(f: number[], ctx: Ctx, theta = this.theta): number[] {
    const c = CONTEXTS.indexOf(ctx)
    return f.map((v, i) => {
      const g = v - 0.5
      return (theta[1 + i] + theta[1 + 2 * N + c * N + i]) * g + theta[1 + N + i] * g * g
    })
  }

  private snapshot() {
    this.history.push({ t: Date.now() / 1000, peaks: this.peaks('evening'), n: this.updates })
    if (this.history.length > 240) this.history = this.history.slice(-240)
  }

  recommend(tracks: Track[], ctx: Ctx, opts: { n?: number; vibe?: Pick<VibeResult, 'target' | 'weights'> | null; vibeWeight?: number; exclude?: Iterable<string>; alpha?: number } = {}): Rec[] {
    const n = opts.n ?? 12
    const vw = opts.vibeWeight ?? 0
    const exclude = new Set([...(opts.exclude || []), ...this.disliked])
    const cands = tracks.filter((t) => !exclude.has(t.id))
    if (!cands.length) return []
    const save = this.alpha
    if (opts.alpha != null) this.alpha = opts.alpha
    const theta = this.theta
    const F = cands.map(feats)
    const mb = F.map((f) => this.meanBonus(f, ctx, theta))
    this.alpha = save
    const means = mb.map((m) => m[0]), bonus = mb.map((m) => m[1])
    const raw = mb.map((m) => m[0] + m[1])
    const recent = this.events.slice(-12).filter((e) => ['play', 'complete', 'skip'].includes(e.type)).map((e) => e.track_id)
    const rev = [...recent].reverse()
    cands.forEach((t, i) => { const r = rev.indexOf(t.id); if (r >= 0) raw[i] -= 0.6 * (1 + r) ** -0.5 })
    const mn = Math.min(...raw), span = Math.max(...raw) - mn || 1
    const z = raw.map((r) => (r - mn) / span)
    let vsim = cands.map(() => 0)
    if (opts.vibe && vw > 0) {
      const target = DIMS.map((k) => opts.vibe!.target[k])
      const w = DIMS.map((k) => Math.max(0.15, opts.vibe!.weights?.[k] ?? 1))
      vsim = F.map((f) => similarity(f, target, w))
      const lo = Math.min(...vsim), sp = Math.max(...vsim) - lo || 1
      vsim = vsim.map((v) => (v - lo) / sp)
    }
    const final = z.map((v, i) => (1 - vw) * v + vw * vsim[i])
    const order = means.map((m, i) => [m, i]).sort((a, b) => b[0] - a[0])
    const meanRank: number[] = new Array(cands.length)
    order.forEach(([, i], r) => (meanRank[i] = r))

    const chosen: number[] = []
    const perArtist: Record<string, number> = {}
    const pool = cands.map((_, i) => i)
    while (pool.length && chosen.length < n) {
      let best = -1, bestV = -1e9
      for (const i of pool) {
        const div = chosen.reduce((m, j) => Math.max(m, similarity(F[i], F[j])), 0)
        let v = final[i] - (0.12 * Math.max(0, div - 0.6)) / 0.4
        if ((perArtist[cands[i].artist] || 0) >= 2) v -= 0.35
        if (v > bestV) { best = i; bestV = v }
      }
      chosen.push(best)
      pool.splice(pool.indexOf(best), 1)
      perArtist[cands[best].artist] = (perArtist[cands[best].artist] || 0) + 1
    }
    const avg = DIMS.map((_, k) => tracks.reduce((s, t) => s + t.features[DIMS[k]], 0) / tracks.length)
    return chosen.map((i) => {
      const exploring = meanRank[i] > Math.max(n, 6) * 1.5 && vw < 0.5
      return {
        track_id: cands[i].id, score: r4(final[i]), mean: r4(means[i]), bonus: r4(bonus[i]),
        vibe_match: opts.vibe ? Math.round(vsim[i] * 1000) / 1000 : null,
        exploring, why: this.explain(cands[i], ctx, exploring, avg, theta),
      }
    })
  }

  explain(track: Track, ctx: Ctx, exploring = false, avg?: number[], theta = this.theta): Why {
    const f = feats(track)
    const base = avg || DIMS.map(() => 0.5)
    const cf = this.contributions(f, ctx, theta), ca = this.contributions(base, ctx, theta)
    const delta = cf.map((v, i) => v - ca[i])
    const order = delta.map((d, i) => [d, i]).sort((a, b) => b[0] - a[0])
    const reasons: string[] = []
    for (const [d, k] of order.slice(0, 3)) if (d > 0.015 && reasons.length < 2) reasons.push(f[k] >= 0.5 ? DIM_WORDS[DIMS[k]][1] : DIM_WORDS[DIMS[k]][0])
    let because: string | null = null, best = 0
    for (const [tid, lf] of Object.entries(this.liked)) {
      if (tid === track.id) continue
      const s = similarity(f, lf)
      if (s > best) { best = s; because = tid }
    }
    if (best < 0.86) because = null
    let text: string
    if (exploring) {
      const pk = this.peaks(ctx, theta)
      let far = 0
      DIMS.forEach((k, i) => { if (Math.abs(f[i] - pk[k]) > Math.abs(f[far] - pk[DIMS[far]])) far = i })
      text = `something new: more ${f[far] >= 0.5 ? DIM_WORDS[DIMS[far]][1] : DIM_WORDS[DIMS[far]][0]} than you usually pick`
    } else if (reasons.length) text = `${reasons.join(' & ')} — your ${ctx.replace('_', ' ')} sweet spot`
    else {
      const pk = this.peaks(ctx, theta)
      const near = DIMS.map((k, i) => [Math.abs(f[i] - pk[k]), i]).sort((a, b) => a[0] - b[0]).slice(0, 2).map((x) => x[1])
      text = `${near.map((i) => (f[i] >= 0.5 ? DIM_WORDS[DIMS[i]][1] : DIM_WORDS[DIMS[i]][0])).join(' & ')} — sits right where your taste is centred`
    }
    return { text, reasons, because, exploring, contributions: Object.fromEntries(DIMS.map((k, i) => [k, r4(delta[i])])) as Vec }
  }

  feedback(track: Track, event: string, ctx: Ctx, position = 0, duration?: number, exploring = false): Thought | null {
    const dur = duration || track.duration || 150
    this.events.push({ t: Date.now() / 1000, track_id: track.id, type: event, ctx, position: Math.round(position * 10) / 10, duration: Math.round(dur * 10) / 10, exploring })
    if (this.events.length > 3000) this.events = this.events.slice(-3000)
    if (event === 'like') this.liked[track.id] = feats(track)
    else if (event === 'unlike') delete this.liked[track.id]
    else if (event === 'dislike') { this.disliked.add(track.id); delete this.liked[track.id] }
    const rw = rewardOf(event, position, dur)
    if (!rw) return null
    const before = this.peaks(ctx)
    this.update(feats(track), ctx, rw[0], rw[1])
    const after = this.peaks(ctx)
    const th = this.thought(track, event, position, before, after, rw[0])
    th.ctx = ctx
    this.thoughts.push(th)
    if (this.thoughts.length > 60) this.thoughts = this.thoughts.slice(-60)
    return th
  }

  private thought(track: Track, event: string, position: number, before: Vec, after: Vec, reward: number): Thought {
    const f = feats(track)
    const dk = DIMS.reduce((m, k) => (Math.abs(after[k] - before[k]) > Math.abs(after[m] - before[m]) ? k : m), DIMS[0])
    const shift = after[dk] - before[dk]
    let ti = 0
    f.forEach((v, i) => { if (Math.abs(v - 0.5) > Math.abs(f[ti] - 0.5)) ti = i })
    const trait = f[ti] >= 0.5 ? DIM_WORDS[DIMS[ti]][1] : DIM_WORDS[DIMS[ti]][0]
    const title = track.title
    let text: string
    if (event === 'skip' && position < 30) text = `skipped “${title}” at ${fmtTime(position)} — that's a loud no. easing off ${trait} stuff.`
    else if (event === 'skip') text = `skipped “${title}” at ${fmtTime(position)}, after a fair listen. small nudge only.`
    else if (event === 'complete') text = `you finished “${title}” → more ${trait} in the mix.`
    else if (event === 'like') text = `liked “${title}” 💚 → locking in that ${trait} sound.`
    else if (event === 'replay') text = `replayed “${title}” → that one's a keeper.`
    else if (event === 'dislike') text = `never again for “${title}”. steering away from ${trait}.`
    else text = `un-liked “${title}”. noted.`
    return {
      t: Date.now() / 1000, text, event, track_id: track.id, reward,
      shift: { dim: dk, by: r4(shift), word: Math.abs(shift) > 0.004 ? (shift > 0 ? DIM_WORDS[dk][1] : DIM_WORDS[dk][0]) : null },
    }
  }

  state(ctx: Ctx): BrainState {
    const theta = this.theta
    return {
      alpha: this.alpha, context: ctx, peaks: this.peaks(ctx, theta),
      peaks_by_context: Object.fromEntries(CONTEXTS.map((c) => [c, this.peaks(c, theta)])) as Record<Ctx, Vec>,
      updates: this.updates, confidence: Math.round((1 - Math.exp(-this.updates / 25)) * 1000) / 1000,
      thoughts: this.thoughts.slice(-20).reverse(), liked: Object.keys(this.liked), order: this.order,
      context_words: CONTEXT_WORDS[ctx],
    }
  }

  toJSON() {
    return {
      alpha: this.alpha, A_inv: Array.from(this.Ainv), b: Array.from(this.b), liked: this.liked,
      disliked: [...this.disliked], events: this.events, thoughts: this.thoughts, history: this.history,
      order: this.order, updates: this.updates,
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  static fromJSON(d: any): Brain {
    const br = new Brain(d.alpha ?? 0.6)
    const A = (d.A_inv as number[] | number[][]).flat()
    if (A.length === D * D) br.Ainv = Float64Array.from(A)
    if (d.b?.length === D) br.b = Float64Array.from(d.b)
    br.liked = d.liked || {}
    br.disliked = new Set(d.disliked || [])
    br.events = d.events || []
    br.thoughts = d.thoughts || []
    br.history = d.history || []
    br.order = d.order ?? null
    br.updates = d.updates || 0
    return br
  }
}
const r4 = (x: number) => Math.round(x * 1e4) / 1e4
