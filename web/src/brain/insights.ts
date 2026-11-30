// Brew Report + Taste Map. Port of api/engine/insights.py (PCA via Jacobi eigen).
import { Brain, feats } from './brain'
import { ORDERS } from './data'
import { describe, similarity, toVec } from './space'
import { CONTEXTS, Ctx, DIMS, MapData, Report, Track, Vec } from './types'

export function persona(peaks: Vec) {
  const v = DIMS.map((k) => peaks[k])
  const best = ORDERS.reduce((b, o) => (similarity(v, o.vector) > similarity(v, b.vector) ? o : b))
  return { name: best.persona, emoji: best.emoji, blurb: best.blurb, order: best.label }
}

export function brewReport(brain: Brain, tracks: Track[], ctx: Ctx): Report {
  const by = new Map(tracks.map((t) => [t.id, t]))
  const ev = brain.events.filter((e) => by.has(e.track_id))
  const plays = ev.filter((e) => e.type === 'play'), completes = ev.filter((e) => e.type === 'complete'), skips = ev.filter((e) => e.type === 'skip')
  const seconds = completes.reduce((s, e) => s + e.duration, 0) + skips.reduce((s, e) => s + e.position, 0)
  const score = new Map<string, number>()
  const W: Record<string, number> = { complete: 2, like: 3, replay: 2, play: 1, skip: -1 }
  for (const e of ev) score.set(e.track_id, (score.get(e.track_id) || 0) + (W[e.type] || 0))
  const top = [...score.entries()].sort((a, b) => b[1] - a[1]).filter((x) => x[1] > 0).slice(0, 5).map((x) => x[0])
  const artists = new Map<string, number>()
  for (const tid of [...top, ...completes.map((e) => e.track_id)]) { const a = by.get(tid)!.artist; artists.set(a, (artists.get(a) || 0) + 1) }
  const ctxCounts = Object.fromEntries(CONTEXTS.map((c) => [c, plays.filter((e) => e.ctx === c).length])) as Record<Ctx, number>
  const src = (completes.length ? completes : plays).map((e) => feats(by.get(e.track_id)!))
  const mood = src.length ? toVec(DIMS.map((_, i) => src.reduce((s, f) => s + f[i], 0) / src.length)) : null
  const wild = plays.filter((e) => e.exploring)
  const kept = wild.filter((e) => completes.some((c) => c.track_id === e.track_id && c.t >= e.t)).length
  const peaks = brain.peaks(ctx)
  return {
    minutes: Math.round((seconds / 60) * 10) / 10, plays: plays.length, completes: completes.length, skips: skips.length,
    early_skips: skips.filter((e) => e.position < 30).length, skip_rate: plays.length ? Math.round((skips.length / plays.length) * 1000) / 1000 : 0,
    likes: Object.keys(brain.liked).length, top_tracks: top,
    top_artists: [...artists.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]),
    contexts: ctxCounts, mood, mood_words: mood ? describe(mood) : [], persona: persona(peaks), peaks,
    evolution: brain.history.slice(-60).map((h) => ({ n: h.n, ...h.peaks })), wildcards: { offered: wild.length, kept }, learned: brain.updates,
  }
}

function jacobiEigen(S: number[][]): { values: number[]; vectors: number[][] } {
  const n = S.length
  const A = S.map((r) => [...r])
  const V: number[][] = A.map((_, i) => A.map((__, j) => (i === j ? 1 : 0)))
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] ** 2
    if (off < 1e-14) break
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-12) continue
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q])
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1))
      const c = 1 / Math.sqrt(t * t + 1), s = t * c
      for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq }
      for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk }
      for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq }
    }
  }
  const order = A.map((r, i) => [r[i], i]).sort((a, b) => b[0] - a[0])
  return { values: order.map((o) => o[0]), vectors: order.map(([, i]) => V.map((r) => r[i])) }
}

export function tasteMap(tracks: Track[], peaks?: Vec): MapData {
  const X = tracks.map(feats)
  const n = X.length, d = DIMS.length
  const mu = DIMS.map((_, j) => X.reduce((s, r) => s + r[j], 0) / n)
  const C = DIMS.map((_, i) => DIMS.map((__, j) => X.reduce((s, r) => s + (r[i] - mu[i]) * (r[j] - mu[j]), 0) / n))
  const { values, vectors } = jacobiEigen(C)
  const comps = vectors.slice(0, 2).map((v) => { const big = v.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0); return big < 0 ? v.map((x) => -x) : v })
  const P = X.map((r) => comps.map((c) => c.reduce((s, w, j) => s + w * (r[j] - mu[j]), 0)))
  const scale = [0, 1].map((k) => Math.max(...P.map((p) => Math.abs(p[k]))) || 1)
  const axes = comps.map((c) => {
    const order = c.map((w, j) => [Math.abs(w), j]).sort((a, b) => b[0] - a[0]).slice(0, 2)
    return { label: order.map(([, j]) => DIMS[j]).join(' + '), loadings: toVec(c) }
  })
  let you: [number, number] | null = null
  if (peaks) { const pv = DIMS.map((k) => peaks[k]); you = comps.map((c, k) => c.reduce((s, w, j) => s + w * (pv[j] - mu[j]), 0) / scale[k]) as [number, number] }
  const total = values.reduce((s, v) => s + Math.max(0, v), 0) || 1
  void d
  return {
    points: tracks.map((t, i) => ({ track_id: t.id, x: P[i][0] / scale[0], y: P[i][1] / scale[1] })),
    axes, you, explained: values.slice(0, 2).map((v) => Math.round((v / total) * 1000) / 1000),
  }
}
