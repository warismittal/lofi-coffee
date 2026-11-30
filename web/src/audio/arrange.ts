// Arrangement: recipe + bar → note/drum events. 1:1 port of api/engine/music.py.
import { mix, mulberry32 } from '../brain/rng'
import type { Recipe } from '../brain/types'

export const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10] }
const PENTA = { major: [0, 1, 2, 4, 5], minor: [0, 2, 3, 4, 6], dorian: [0, 2, 3, 4, 6] }
const GROOVES = [
  { kick: [0, 10], snare: [4, 12] }, { kick: [0, 7, 10], snare: [4, 12] }, { kick: [0, 3, 10], snare: [4, 12] },
  { kick: [0, 9], snare: [8] }, { kick: [0, 6, 8, 14], snare: [4, 12] },
]

export type Ev =
  | { type: 'chord'; t: number; dur: number; notes: number[]; vel: number }
  | { type: 'arp' | 'bass' | 'mel'; t: number; dur: number; note: number; vel: number }
  | { type: 'kick' | 'snare' | 'hat' | 'ohat'; t: number; vel: number }

const deg2midi = (root: number, mode: Recipe['mode'], d: number) => root + SCALES[mode][((d % 7) + 7) % 7] + 12 * Math.floor(d / 7)

export function sectionOf(r: Recipe, bar: number): 'intro' | 'outro' | 'A' | 'B' {
  if (bar < 4) return 'intro'
  if (bar >= r.bars - 4) return 'outro'
  const q = Math.floor((r.bars - 8) / 4)
  const rel = bar - 4
  return rel >= 2 * q && rel < 3 * q ? 'B' : 'A'
}

export function chordFor(r: Recipe, bar: number): number[] {
  const deg = r.prog[Math.floor(bar / r.chordBars) % r.prog.length]
  const notes = [0, 2, 4, 6].map((k) => deg2midi(r.root, r.mode, deg + k))
  if (r.ninth) notes.push(deg2midi(r.root, r.mode, deg + 8))
  return notes.map((n) => (n > r.root + 19 ? n - 12 : n))
}

export function barEvents(r: Recipe, bar: number): Ev[] {
  const sec = sectionOf(r, bar)
  const ev: Ev[] = []
  const rng = mulberry32(mix(r.seed, bar))
  const chord = chordFor(r, bar)
  const energy = r.energy
  const vel = sec !== 'intro' ? 0.5 : 0.38
  if (r.chordStyle === 'sustain' || sec === 'intro' || sec === 'outro') ev.push({ type: 'chord', t: 0, dur: 16, notes: chord, vel })
  else if (r.chordStyle === 'stab') for (const [t, d] of [[0, 5], [6, 3], [10, 5]]) ev.push({ type: 'chord', t, dur: d, notes: chord, vel: vel * (0.9 + 0.2 * rng()) })
  else {
    ev.push({ type: 'chord', t: 0, dur: 16, notes: chord.slice(0, 2), vel: vel * 0.6 })
    for (let i = 0; i < 8; i++) ev.push({ type: 'arp', t: i * 2, dur: 2, note: chord[(i * 2 + bar) % chord.length] + 12, vel: 0.25 + 0.1 * rng() })
  }
  if (r.bass && sec !== 'intro') {
    let b = chord[0] - 12
    while (b > 45) b -= 12
    ev.push({ type: 'bass', t: 0, dur: 6, note: b, vel: 0.75 })
    ev.push({ type: 'bass', t: 10, dur: 5, note: rng() < 0.7 ? b : b + 7, vel: 0.6 })
  }
  const drumsOn = sec === 'A' || sec === 'B' || (sec === 'intro' && bar >= 2)
  if (drumsOn) {
    const g = GROOVES[r.groove]
    const full = sec === 'A' || sec === 'B'
    if (full) {
      for (const t of g.kick) ev.push({ type: 'kick', t, vel: t === 0 ? 0.9 : 0.7 })
      if (rng() < energy * 0.35) ev.push({ type: 'kick', t: 14, vel: 0.55 })
      for (const t of g.snare) ev.push({ type: 'snare', t, vel: 0.8 })
      if (rng() < 0.25 + energy * 0.3) ev.push({ type: 'snare', t: 15, vel: 0.22 })
      if (bar % 8 === 7 && energy > 0.5) for (const t of [13, 14, 15]) ev.push({ type: 'snare', t, vel: 0.35 + 0.1 * (t - 13) })
    }
    for (let t = 0; t < 16; t++) {
      if (t % 2 === 0) ev.push({ type: 'hat', t, vel: (t % 4 === 0 ? 0.42 : 0.3) * (0.85 + 0.3 * rng()) })
      else if (rng() < r.hatDensity) ev.push({ type: 'hat', t, vel: 0.16 + 0.1 * rng() })
    }
    if (full && rng() < 0.2 + energy * 0.2) ev.push({ type: 'ohat', t: 14, vel: 0.28 })
  }
  if (sec === 'A' || sec === 'B') {
    const phrase = (((bar - 4) % 4) + 4) % 4
    const mr = mulberry32(mix(r.seed + (sec === 'B' ? 7919 : 0), phrase))
    const dens = r.melDensity * (sec === 'B' ? 1.25 : 1)
    const pent = PENTA[r.mode]
    let idx = mr.int(pent.length)
    let t = 0
    while (t < 16) {
      if (mr() < dens) {
        idx = Math.max(0, Math.min(pent.length * 2 - 1, idx + mr.pick([-2, -1, -1, 1, 1, 2, 0])))
        const deg = pent[idx % pent.length] + 7 * Math.floor(idx / pent.length)
        const note = deg2midi(r.root + 12, r.mode, deg)
        const dur = mr.pick([2, 2, 3, 4])
        ev.push({ type: 'mel', t, dur, note, vel: 0.32 + 0.12 * mr() })
        t += dur
      } else t += 2
    }
  }
  return ev.sort((a, b) => a.t - b.t)
}

export const stepSec = (r: Recipe) => 60 / r.bpm / 4
export const barSec = (r: Recipe) => stepSec(r) * 16
export const swingOffset = (r: Recipe, t: number) => (Math.floor(t) % 2 === 1 ? r.swing * 0.6 : 0)

export const SECTION_CAPTIONS: Record<string, string[]> = {
  intro: ['the café is still waking up', 'first sip, eyes half open', 'rain starts tapping the window'],
  A: ['settling into the groove', 'pages turning, cup still warm', 'the city hums somewhere far off', 'nodding along without noticing'],
  B: ['a little detour in the melody', 'the light shifts through the blinds', 'something you almost remember'],
  outro: ['the last few drops of coffee', 'tape slowing down', 'see you next cup'],
}
