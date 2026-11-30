// The ears: audio → features. Port of api/engine/dsp.py with a hand-written FFT.
import { clamp01 } from './space'
import { DIMS, Vec } from './types'

const TARGET_SR = 11025, FRAME = 1024, HOP = 512
const KMAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const KMIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

/** In-place iterative radix-2 FFT; returns magnitudes of bins 0..n/2. */
export function fftMag(input: Float64Array): Float64Array {
  const n = input.length
  const re = Float64Array.from(input), im = new Float64Array(n)
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]] }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0
      for (let j = 0; j < len / 2; j++) {
        const ar = re[i + j + len / 2], ai = im[i + j + len / 2]
        const tr = ar * cr - ai * ci, ti = ar * ci + ai * cr
        re[i + j + len / 2] = re[i + j] - tr; im[i + j + len / 2] = im[i + j] - ti
        re[i + j] += tr; im[i + j] += ti
        const ncr = cr * wr - ci * wi
        ci = cr * wi + ci * wr; cr = ncr
      }
    }
  }
  const out = new Float64Array(n / 2 + 1)
  for (let i = 0; i <= n / 2; i++) out[i] = Math.hypot(re[i], im[i])
  return out
}

const hann = (n: number) => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)))

export function resample(x: Float32Array, sr: number, target = TARGET_SR): Float32Array {
  if (sr === target) return x
  const n = Math.floor((x.length * target) / sr)
  const out = new Float32Array(n)
  const step = (x.length - 1) / Math.max(1, n - 1)
  for (let i = 0; i < n; i++) { const p = i * step, a = Math.floor(p), f = p - a; out[i] = x[a] * (1 - f) + (x[Math.min(a + 1, x.length - 1)] || 0) * f }
  return out
}

function corr(a: number[], b: number[]) {
  const ma = a.reduce((s, v) => s + v, 0) / a.length, mb = b.reduce((s, v) => s + v, 0) / b.length
  let num = 0, da = 0, db = 0
  for (let i = 0; i < a.length; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2 }
  return num / Math.sqrt(da * db || 1)
}

export interface EarsResult { raw: Record<string, number | string>; vector: Vec }

export function analyze(signal: Float32Array, srIn: number): EarsResult {
  let x = resample(signal, srIn)
  const sr = TARGET_SR
  if (x.length > sr * 90) { const mid = x.length >> 1; x = x.slice(mid - sr * 45, mid + sr * 45) }
  if (x.length < FRAME) { const p = new Float32Array(FRAME); p.set(x); x = p }
  const win = hann(FRAME)
  const nF = 1 + Math.floor((x.length - FRAME) / HOP)
  const bins = FRAME / 2 + 1
  const freqs = Float64Array.from({ length: bins }, (_, i) => (i * sr) / FRAME)
  const mags: Float64Array[] = []
  const rms: number[] = []
  for (let f = 0; f < nF; f++) {
    const fr = new Float64Array(FRAME)
    let e = 0
    for (let i = 0; i < FRAME; i++) { fr[i] = x[f * HOP + i] * win[i]; e += fr[i] * fr[i] }
    rms.push(Math.sqrt(e / FRAME))
    const m = fftMag(fr)
    for (let i = 0; i < m.length; i++) m[i] += 1e-9
    mags.push(m)
  }
  const loud = Math.sqrt(rms.reduce((s, v) => s + v * v, 0) / rms.length)
  let num = 0, den = 0, flat = 0
  for (const m of mags) {
    let s = 0, ls = 0
    for (let i = 0; i < bins; i++) { num += m[i] * freqs[i]; s += m[i]; ls += Math.log(m[i]) }
    den += s
    flat += Math.exp(ls / bins) / (s / bins)
  }
  const centroid = num / mags.length / (den / mags.length)
  const flatness = flat / mags.length
  // onset envelope
  let flux = new Float64Array(Math.max(0, nF - 1))
  for (let f = 1; f < nF; f++) { let s = 0; for (let i = 0; i < bins; i++) s += Math.max(0, Math.log1p(mags[f][i]) - Math.log1p(mags[f - 1][i])); flux[f - 1] = s }
  const smooth = flux.map((_, i) => { let s = 0; for (let k = -8; k < 8; k++) { const j = i + k; if (j >= 0 && j < flux.length) s += flux[j] } return s / 16 })
  flux = flux.map((v, i) => Math.max(0, v - smooth[i]))
  const fps = sr / HOP
  const fm = flux.reduce((s, v) => s + v, 0) / (flux.length || 1)
  const fsd = Math.sqrt(flux.reduce((s, v) => s + (v - fm) ** 2, 0) / (flux.length || 1))
  let onsets = 0
  for (let i = 1; i < flux.length - 1; i++) if (flux[i] > fm + fsd && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1]) onsets++
  const onsetRate = onsets / Math.max(1e-6, x.length / sr)
  const env = flux.map((v) => v - fm)
  let tempo = 85, tempoConf = 0
  const ac0 = env.reduce((s, v) => s + v * v, 0)
  if (ac0 > 0) {
    let best = -Infinity, bestLag = 0
    const minLag = Math.ceil((60 * fps) / 140), maxLag = Math.floor((60 * fps) / 60)
    for (let lag = minLag; lag <= maxLag && lag < env.length; lag++) {
      let s = 0
      for (let i = 0; i + lag < env.length; i++) s += env[i] * env[i + lag]
      const bpm = (60 * fps) / lag
      const w = Math.exp(-0.5 * (Math.log2(bpm / 85) / 0.5) ** 2)
      if (s * w > best) { best = s * w; bestLag = lag; tempoConf = s / ac0 }
    }
    if (bestLag) tempo = (60 * fps) / bestLag
  }
  // chroma with 4096-pt frames, whitened
  const cf = x.length >= 4096 ? 4096 : FRAME
  const cw = hann(cf)
  const cbins = cf / 2 + 1
  const cn = Math.max(1, 1 + Math.floor((x.length - cf) / (cf / 2)))
  const spec = new Float64Array(cbins)
  for (let f = 0; f < cn; f++) {
    const fr = new Float64Array(cf)
    for (let i = 0; i < cf; i++) fr[i] = (x[f * (cf / 2) + i] || 0) * cw[i]
    const m = fftMag(fr)
    const logm = m.map((v) => Math.log1p(v * 50))
    for (let i = 0; i < cbins; i++) {
      let s = 0, c = 0
      for (let k = -15; k <= 15; k += 3) { s += logm[Math.min(cbins - 1, Math.max(0, i + k))]; c++ }
      spec[i] += Math.max(0, logm[i] - s / c) / cn
    }
  }
  const chroma = new Array(12).fill(0)
  for (let i = 0; i < cbins; i++) {
    const fq = (i * sr) / cf
    if (fq > 120 && fq < 1800) chroma[((Math.round(12 * Math.log2(fq / 440)) + 9) % 12 + 12) % 12] += spec[i]
  }
  const tot = chroma.reduce((s, v) => s + v, 0) || 1
  const ch = chroma.map((v) => v / tot)
  let best: [number, number, string] = [-2, 0, 'major']
  for (let root = 0; root < 12; root++) for (const [name, prof] of [['major', KMAJ], ['minor', KMIN]] as const) {
    const rolled = prof.map((_, i) => prof[(i - root + 12) % 12])
    const r = corr(ch, rolled)
    if (r > best[0]) best = [r, root, name]
  }
  const r = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d
  const raw = {
    loudness: r(loud, 4), centroid_hz: r(centroid, 1), flatness: r(flatness, 4), onset_rate: r(onsetRate),
    tempo_bpm: r(tempo, 1), tempo_confidence: r(tempoConf), key: `${KEYS[best[1]]} ${best[2]}`, key_confidence: r(best[0]),
    duration_s: r(x.length / sr, 1),
  }
  return { raw, vector: toTaste(raw) }
}

export function toTaste(raw: { loudness: number; onset_rate: number; tempo_bpm: number; centroid_hz: number; flatness: number; key: string }): Vec {
  const density = clamp01((raw.onset_rate - 0.4) / 2.5)
  const energy = clamp01((raw.loudness - 0.07) / 0.2) * 0.55 + density * 0.45
  const tempo = clamp01((raw.tempo_bpm - 60) / 50)
  const warmth = clamp01(1 - (raw.centroid_hz - 900) / 1800)
  const dust = clamp01((raw.flatness - 0.2) / 0.5)
  const valence = clamp01((raw.key.endsWith('major') ? 0.62 : 0.34) + (tempo - 0.5) * 0.15 + (energy - 0.5) * 0.1)
  const v: Record<string, number> = { energy, valence, tempo, warmth, density, dust }
  return Object.fromEntries(DIMS.map((k) => [k, Math.round(v[k] * 1e4) / 1e4])) as Vec
}

export function monoOf(buf: AudioBuffer): Float32Array {
  const out = new Float32Array(buf.length)
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels }
  return out
}

export function toWav(x: Float32Array, sr: number): Blob {
  const buf = new ArrayBuffer(44 + x.length * 2), v = new DataView(buf)
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true)
  v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, x.length * 2, true)
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true)
  return new Blob([buf], { type: 'audio/wav' })
}
