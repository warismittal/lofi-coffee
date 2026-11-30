// Procedural cover art: every track gets a painted sleeve from its palette + motif.
import { fnv1a, mulberry32, Rng } from '../brain/rng'
import type { Track } from '../brain/types'
import { currentTheme } from './themes'

const cache = new Map<string, string>()

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

type Draw = (c: CanvasRenderingContext2D, S: number, fg: string, mid: string, r: Rng) => void

const MOTIFS: Record<string, Draw> = {
  cup(c, S, fg, _m, r) {
    c.strokeStyle = fg; c.lineWidth = S * 0.035; c.lineCap = 'round'
    c.beginPath(); c.moveTo(S * 0.3, S * 0.52); c.lineTo(S * 0.34, S * 0.74); c.quadraticCurveTo(S * 0.5, S * 0.82, S * 0.66, S * 0.74); c.lineTo(S * 0.7, S * 0.52); c.closePath()
    c.fillStyle = hexA(fg, 0.9); c.fill()
    c.beginPath(); c.arc(S * 0.73, S * 0.62, S * 0.06, -1.2, 1.2); c.stroke()
    c.lineWidth = S * 0.022
    for (let i = 0; i < 3; i++) {
      const x = S * (0.4 + i * 0.1)
      c.beginPath(); c.moveTo(x, S * 0.46)
      c.bezierCurveTo(x - S * 0.05, S * 0.38, x + S * 0.05, S * 0.32, x + (r() - 0.5) * S * 0.04, S * 0.24); c.stroke()
    }
  },
  rain(c, S, fg, mid, r) {
    c.fillStyle = hexA(mid, 0.5); c.fillRect(S * 0.18, S * 0.16, S * 0.64, S * 0.68)
    c.strokeStyle = hexA(fg, 0.85); c.lineWidth = S * 0.012
    c.strokeRect(S * 0.18, S * 0.16, S * 0.64, S * 0.68)
    c.beginPath(); c.moveTo(S * 0.5, S * 0.16); c.lineTo(S * 0.5, S * 0.84); c.moveTo(S * 0.18, S * 0.5); c.lineTo(S * 0.82, S * 0.5); c.stroke()
    c.lineWidth = S * 0.006
    for (let i = 0; i < 60; i++) { const x = S * (0.2 + r() * 0.6), y = S * (0.18 + r() * 0.6); c.beginPath(); c.moveTo(x, y); c.lineTo(x - S * 0.01, y + S * (0.03 + r() * 0.04)); c.stroke() }
  },
  city(c, S, fg, mid, r) {
    let x = 0
    while (x < S) {
      const w = S * (0.08 + r() * 0.1), h = S * (0.25 + r() * 0.45)
      c.fillStyle = hexA(mid, 0.95); c.fillRect(x, S - h, w - S * 0.01, h)
      for (let wy = S - h + S * 0.03; wy < S - S * 0.04; wy += S * 0.045) for (let wx = x + S * 0.015; wx < x + w - S * 0.03; wx += S * 0.035) if (r() < 0.35) { c.fillStyle = hexA(fg, 0.85); c.fillRect(wx, wy, S * 0.015, S * 0.02) }
      x += w
    }
    c.fillStyle = hexA(fg, 0.9); c.beginPath(); c.arc(S * 0.75, S * 0.22, S * 0.07, 0, Math.PI * 2); c.fill()
  },
  leaf(c, S, fg) {
    c.fillStyle = hexA(fg, 0.9)
    for (const [x, y, a, s] of [[0.5, 0.55, -0.5, 1], [0.38, 0.62, -1.3, 0.7], [0.63, 0.66, 0.4, 0.75]]) {
      c.save(); c.translate(S * x, S * y); c.rotate(a); c.scale(s, s)
      c.beginPath(); c.moveTo(0, -S * 0.22); c.quadraticCurveTo(S * 0.14, 0, 0, S * 0.22); c.quadraticCurveTo(-S * 0.14, 0, 0, -S * 0.22); c.fill()
      c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = S * 0.008; c.beginPath(); c.moveTo(0, -S * 0.2); c.lineTo(0, S * 0.2); c.stroke(); c.restore()
    }
  },
  sun(c, S, fg, mid) {
    c.fillStyle = hexA(fg, 0.95); c.beginPath(); c.arc(S * 0.5, S * 0.58, S * 0.24, Math.PI, 0); c.fill()
    c.fillStyle = hexA(mid, 0.9)
    for (let i = 0; i < 5; i++) c.fillRect(0, S * (0.6 + i * 0.07), S, S * (0.012 + i * 0.006))
  },
  cassette(c, S, fg, mid) {
    c.fillStyle = hexA(fg, 0.9); c.beginPath(); c.roundRect(S * 0.18, S * 0.3, S * 0.64, S * 0.42, S * 0.04); c.fill()
    c.fillStyle = hexA(mid, 1); c.beginPath(); c.roundRect(S * 0.26, S * 0.4, S * 0.48, S * 0.16, S * 0.08); c.fill()
    c.fillStyle = hexA(fg, 1); for (const x of [0.37, 0.63]) { c.beginPath(); c.arc(S * x, S * 0.48, S * 0.045, 0, Math.PI * 2); c.fill() }
  },
  moon(c, S, fg, _m, r) {
    c.fillStyle = hexA(fg, 0.95); c.beginPath(); c.arc(S * 0.55, S * 0.45, S * 0.2, 0, Math.PI * 2); c.fill()
    c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(S * 0.64, S * 0.39, S * 0.18, 0, Math.PI * 2); c.fill()
    c.globalCompositeOperation = 'source-over'
    for (let i = 0; i < 18; i++) { c.fillStyle = hexA(fg, 0.4 + r() * 0.6); c.fillRect(S * r(), S * r() * 0.8, S * 0.008, S * 0.008) }
  },
  spark(c, S, fg) {
    c.fillStyle = hexA(fg, 0.95)
    for (const [x, y, s] of [[0.48, 0.5, 0.26], [0.72, 0.28, 0.1], [0.3, 0.74, 0.08]]) {
      c.beginPath(); c.moveTo(S * x, S * (y - s))
      c.quadraticCurveTo(S * x, S * y, S * (x + s), S * y); c.quadraticCurveTo(S * x, S * y, S * x, S * (y + s))
      c.quadraticCurveTo(S * x, S * y, S * (x - s), S * y); c.quadraticCurveTo(S * x, S * y, S * x, S * (y - s)); c.fill()
    }
  },
  heart(c, S, fg) {
    c.fillStyle = hexA(fg, 0.92); c.save(); c.translate(S * 0.5, S * 0.52); c.rotate(-0.12)
    c.beginPath(); c.moveTo(0, S * 0.2)
    c.bezierCurveTo(-S * 0.32, -S * 0.02, -S * 0.16, -S * 0.26, 0, -S * 0.09)
    c.bezierCurveTo(S * 0.16, -S * 0.26, S * 0.32, -S * 0.02, 0, S * 0.2); c.fill()
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = S * 0.012; c.beginPath(); c.moveTo(-S * 0.02, -S * 0.08); c.lineTo(S * 0.03, S * 0.02); c.lineTo(-S * 0.03, S * 0.09); c.lineTo(S * 0.01, S * 0.19); c.stroke(); c.restore()
  },
  grid(c, S, fg, mid) {
    c.strokeStyle = hexA(fg, 0.8); c.lineWidth = S * 0.006
    for (let i = 0; i <= 10; i++) { c.beginPath(); c.moveTo(S * 0.5, S * 0.5); c.lineTo(S * (i / 10) * 2 - S * 0.5, S); c.stroke() }
    for (let i = 1; i < 8; i++) { const y = S * (0.5 + (i / 8) ** 1.8 * 0.5); c.beginPath(); c.moveTo(0, y); c.lineTo(S, y); c.stroke() }
    c.fillStyle = hexA(mid, 0.9); c.beginPath(); c.arc(S * 0.5, S * 0.45, S * 0.16, Math.PI, 0); c.fill()
  },
  tree(c, S, fg, mid) {
    for (let i = 0; i < 5; i++) {
      const x = S * (0.15 + i * 0.18), h = S * (0.35 + (i % 2) * 0.15)
      c.fillStyle = hexA(i % 2 ? fg : mid, 0.9)
      c.beginPath(); c.moveTo(x, S * 0.85 - h); c.lineTo(x + S * 0.1, S * 0.85); c.lineTo(x - S * 0.1, S * 0.85); c.fill()
    }
  },
  sax(c, S, fg) {
    c.strokeStyle = hexA(fg, 0.95); c.lineCap = 'round'; c.lineWidth = S * 0.05
    c.beginPath(); c.moveTo(S * 0.55, S * 0.2); c.lineTo(S * 0.55, S * 0.6); c.quadraticCurveTo(S * 0.55, S * 0.78, S * 0.4, S * 0.76); c.quadraticCurveTo(S * 0.3, S * 0.74, S * 0.32, S * 0.62); c.stroke()
    c.lineWidth = S * 0.012
    for (const [x, y] of [[0.7, 0.3], [0.76, 0.42], [0.68, 0.52]]) { c.beginPath(); c.arc(S * x, S * y, S * 0.025, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(S * (x + 0.025), S * y); c.lineTo(S * (x + 0.025), S * (y - 0.08)); c.stroke() }
  },
  wave(c, S, fg, _m, r) {
    c.fillStyle = hexA(fg, 0.9)
    const n = 28
    for (let i = 0; i < n; i++) { const h = S * (0.05 + r() * 0.4) * Math.sin((i / n) * Math.PI); c.fillRect(S * 0.1 + (i * S * 0.8) / n, S * 0.5 - h / 2, (S * 0.8) / n - S * 0.008, h) }
  },
}

// each artist gets its own arrangement of the active theme's colours
const COMBOS = [[0, 2, 4], [1, 3, 4], [0, 3, 4], [2, 0, 4], [1, 2, 3], [0, 1, 3], [3, 0, 4], [2, 1, 3]]

export function themedPalette(t: Pick<Track, 'id' | 'motif'> & { artistId?: string }): string[] {
  const art = currentTheme().art
  const n = t.artistId ? parseInt(t.artistId.replace(/\D/g, ''), 10) || fnv1a(t.artistId) : fnv1a(t.id + t.motif)
  return COMBOS[n % COMBOS.length].map((i) => art[i])
}

export function coverURL(t: Pick<Track, 'id' | 'palette' | 'motif'> & { artistId?: string }, size = 256): string {
  const theme = currentTheme().id
  const key = `${theme}:${t.id}:${size}`
  const hit = cache.get(key)
  if (hit) return hit
  if (typeof document === 'undefined') return ''
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const c = cv.getContext('2d')!
  const r = mulberry32(fnv1a(t.id + t.motif))
  const [bg, mid, fg] = themedPalette(t)
  const a = r() * Math.PI * 2
  const g = c.createLinearGradient(size / 2 + Math.cos(a) * size / 2, size / 2 + Math.sin(a) * size / 2, size / 2 - Math.cos(a) * size / 2, size / 2 - Math.sin(a) * size / 2)
  g.addColorStop(0, bg); g.addColorStop(1, mid)
  c.fillStyle = g; c.fillRect(0, 0, size, size)
  const rg = c.createRadialGradient(size * r(), size * r(), 0, size / 2, size / 2, size * 0.8)
  rg.addColorStop(0, hexA(fg, 0.28)); rg.addColorStop(1, hexA(fg, 0))
  c.fillStyle = rg; c.fillRect(0, 0, size, size)
  ;(MOTIFS[t.motif] || MOTIFS.wave)(c, size, fg, mid, r)
  // grain
  const img = c.getImageData(0, 0, size, size)
  for (let i = 0; i < img.data.length; i += 4) { const n = (r() - 0.5) * 26; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n }
  c.putImageData(img, 0, 0)
  const url = cv.toDataURL('image/jpeg', 0.86)
  cache.set(key, url)
  return url
}
