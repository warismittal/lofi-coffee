// The eyes: picture → vibe. Port of api/engine/vision.py (face detection is server-only).
import { mulberry32 } from './rng'
import { clamp01, toVec } from './space'
import { VisionResult } from './types'

const SCENES: [string, number[]][] = [
  ['rainy night', [0.25, 0.28, 0.3, 0.4, 0.3, 0.7]],
  ['golden hour', [0.5, 0.82, 0.55, 0.9, 0.45, 0.35]],
  ['neon city', [0.7, 0.5, 0.7, 0.18, 0.75, 0.25]],
  ['cozy café', [0.35, 0.58, 0.4, 0.82, 0.45, 0.55]],
  ['misty morning', [0.22, 0.62, 0.3, 0.5, 0.18, 0.45]],
  ['deep forest', [0.3, 0.6, 0.35, 0.58, 0.55, 0.35]],
  ['summer daydream', [0.55, 0.85, 0.6, 0.7, 0.4, 0.2]],
  ['midnight blue', [0.28, 0.32, 0.35, 0.2, 0.25, 0.35]],
]
const HUES: [number, string][] = [[15, 'red'], [45, 'orange'], [70, 'yellow'], [160, 'green'], [200, 'teal'], [255, 'blue'], [290, 'purple'], [335, 'pink'], [360, 'red']]
const hueName = (h: number) => (HUES.find(([e]) => h * 360 < e) || [0, 'red'])[1]

function rgbHue(r: number, g: number, b: number): number {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  if (d === 0) return 0
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h /= 6
  return h < 0 ? h + 1 : h
}

function kmeans(px: Float64Array[], k = 5, iters = 10, seed = 7): [number[][], number[]] {
  const r = mulberry32(seed)
  const d2 = (a: ArrayLike<number>, b: ArrayLike<number>) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
  const centers: number[][] = [Array.from(px[Math.floor(r() * px.length)])]
  for (let c = 1; c < k; c++) {
    const cum: number[] = []
    let s = 0
    for (const p of px) { s += Math.min(...centers.map((ct) => d2(p, ct))); cum.push(s) }
    if (s <= 0) { centers.push(Array.from(px[Math.floor(r() * px.length)])); continue }
    const x = r() * s
    let lo = 0, hi = cum.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < x) lo = m + 1; else hi = m }
    centers.push(Array.from(px[Math.min(lo, px.length - 1)]))
  }
  const label = new Int32Array(px.length)
  const assign = () => px.forEach((p, i) => { let b = 0, bd = Infinity; centers.forEach((c, j) => { const d = d2(p, c); if (d < bd) { bd = d; b = j } }); label[i] = b })
  for (let it = 0; it < iters; it++) {
    assign()
    for (let j = 0; j < k; j++) {
      let n = 0; const s = [0, 0, 0]
      px.forEach((p, i) => { if (label[i] === j) { n++; s[0] += p[0]; s[1] += p[1]; s[2] += p[2] } })
      if (n) centers[j] = s.map((v) => v / n)
    }
  }
  assign()
  const share = new Array(k).fill(0)
  label.forEach((l) => share[l]++)
  const order = share.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]).map((x) => x[1])
  return [order.map((i) => centers[i]), order.map((i) => share[i] / px.length)]
}

/** rgba: ImageData-like pixels (any size); analysed at ≤128 px. */
export function analyzePixels(data: Uint8ClampedArray, w: number, h: number): VisionResult {
  const n = w * h
  const R = new Float64Array(n), G = new Float64Array(n), B = new Float64Array(n), L = new Float64Array(n), S = new Float64Array(n)
  let sumMx = 0, sumS = 0, sumRB = 0
  for (let i = 0; i < n; i++) {
    const r = data[i * 4] / 255, g = data[i * 4 + 1] / 255, b = data[i * 4 + 2] / 255
    R[i] = r; G[i] = g; B[i] = b
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    S[i] = mx > 0 ? (mx - mn) / Math.max(mx, 1e-6) : 0
    L[i] = 0.299 * r + 0.587 * g + 0.114 * b
    sumMx += mx; sumS += S[i]; sumRB += r - b
  }
  const mean = (a: Float64Array) => a.reduce((s, v) => s + v, 0) / a.length
  const std = (a: Float64Array) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length) }
  const brightness = sumMx / n, saturation = sumS / n
  const warmth = clamp01((sumRB / n + 0.3) / 0.6)
  const contrast = clamp01(std(L) / 0.3)
  const rg = R.map((v, i) => v - G[i]), yb = R.map((v, i) => 0.5 * (v + G[i]) - B[i])
  const colorful = clamp01((Math.hypot(std(rg), std(yb)) + 0.3 * Math.hypot(mean(rg), mean(yb))) / 0.45)
  const at = (x: number, y: number) => L[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]
  let edgeN = 0, grainS = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1))
    const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1))
    if (Math.hypot(gx, gy) / 4 > 0.12) edgeN++
    grainS += Math.abs(at(x, y) - (at(x, y - 1) + at(x, y + 1) + at(x - 1, y) + at(x + 1, y)) / 4)
  }
  const edges = clamp01(edgeN / n / 0.35)
  const grain = clamp01(grainS / n / 0.06)
  const stride = Math.max(1, Math.floor(n / 2500))
  const hist = new Array(24).fill(0)
  for (let i = 0; i < n; i += stride) hist[Math.min(23, Math.floor(rgbHue(R[i], G[i], B[i]) * 24))] += S[i] + 1e-3
  const domHue = (hist.indexOf(Math.max(...hist)) + 0.5) / 24
  const kStride = Math.max(1, Math.floor(n / 4000))
  const px: Float64Array[] = []
  for (let i = 0; i < n; i += kStride) px.push(Float64Array.of(R[i], G[i], B[i]))
  const [centers, share] = kmeans(px)
  const palette = centers.map((c, i) => ({ hex: '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join(''), share: Math.round(share[i] * 1000) / 1000 }))
  const v = [
    clamp01(0.1 + 0.5 * colorful + 0.35 * edges + 0.2 * contrast - 0.15 * (1 - brightness)),
    clamp01(0.05 + 0.55 * brightness + 0.25 * saturation + 0.2 * warmth - 0.1 * (1 - brightness) * (1 - warmth)),
    0,
    clamp01(0.15 + 0.75 * warmth),
    clamp01(0.08 + 0.9 * edges + 0.3 * grain),
    clamp01(0.15 + 0.5 * (1 - saturation) * (1 - Math.abs(brightness - 0.5)) + 0.35 * grain),
  ]
  v[2] = clamp01(0.25 + 0.6 * (v[0] - 0.2) + 0.15 * edges)
  const scene = SCENES.reduce((best, s) => (s[1].reduce((a, x, i) => a + (x - v[i]) ** 2, 0) < best[1].reduce((a, x, i) => a + (x - v[i]) ** 2, 0) ? s : best))[0]
  const light = brightness > 0.66 ? 'bright' : brightness < 0.38 ? 'dim' : 'soft-lit'
  const tone = warmth > 0.58 ? 'warm' : warmth < 0.42 ? 'cool' : 'neutral'
  const texture = edges > 0.55 ? 'busy, detailed' : edges < 0.25 ? 'calm, soft-edged' : 'gently textured'
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  return {
    palette,
    metrics: { brightness: r3(brightness), saturation: r3(saturation), warmth: r3(warmth), contrast: r3(contrast), colorfulness: r3(colorful), edges: r3(edges), grain: r3(grain) },
    dominant_hue: hueName(domHue), vector: toVec(v), scene,
    caption: `${light}, ${tone} ${hueName(domHue)}s, ${texture} → reads like a ${scene}`,
  }
}

export async function analyzeImage(src: Blob | HTMLCanvasElement): Promise<VisionResult> {
  let w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
  if (src instanceof Blob) {
    const bmp = await createImageBitmap(src)
    const s = Math.min(1, 128 / Math.max(bmp.width, bmp.height))
    w = Math.max(1, Math.round(bmp.width * s)); h = Math.max(1, Math.round(bmp.height * s))
    draw = (c, w2, h2) => c.drawImage(bmp, 0, 0, w2, h2)
  } else {
    const s = Math.min(1, 128 / Math.max(src.width, src.height))
    w = Math.max(1, Math.round(src.width * s)); h = Math.max(1, Math.round(src.height * s))
    draw = (c, w2, h2) => c.drawImage(src, 0, 0, w2, h2)
  }
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const ctx = cv.getContext('2d', { willReadFrequently: true })!
  draw(ctx, w, h)
  return analyzePixels(ctx.getImageData(0, 0, w, h).data, w, h)
}
