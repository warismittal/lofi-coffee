import { CONTEXTS, Ctx, DIMS, Dim, Vec } from './types'

export const DIM_WORDS: Record<Dim, [string, string]> = {
  energy: ['calm', 'high-energy'],
  valence: ['moody', 'bright'],
  tempo: ['slow', 'fast'],
  warmth: ['cool-toned', 'warm'],
  density: ['sparse', 'busy'],
  dust: ['clean', 'dusty'],
}
export const DIM_LABEL: Record<Dim, string> = {
  energy: 'energy', valence: 'mood', tempo: 'tempo', warmth: 'warmth', density: 'density', dust: 'dust',
}
export const CONTEXT_WORDS: Record<Ctx, string> = {
  morning: 'in the morning', afternoon: 'in the afternoon', evening: 'in the evening', late_night: 'late at night',
}
export const CONTEXT_NICE: Record<Ctx, string> = {
  morning: 'morning', afternoon: 'afternoon', evening: 'evening', late_night: 'late night',
}

export function contextOf(hour: number): Ctx {
  const h = ((hour % 24) + 24) % 24
  if (h >= 5 && h < 12) return 'morning'
  if (h >= 12 && h < 17) return 'afternoon'
  if (h >= 17 && h < 22) return 'evening'
  return 'late_night'
}
export const nowHour = () => new Date().getHours()
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
export const toArr = (v: Vec) => DIMS.map((k) => v[k])
export const toVec = (a: ArrayLike<number>): Vec =>
  Object.fromEntries(DIMS.map((k, i) => [k, Math.round(a[i] * 1e4) / 1e4])) as Vec

export function similarity(a: ArrayLike<number>, b: ArrayLike<number>, w?: ArrayLike<number>): number {
  let s = 0, ws = 0
  for (let i = 0; i < a.length; i++) {
    const wi = w ? w[i] : 1
    s += wi * (a[i] - b[i]) ** 2
    ws += wi
  }
  return ws > 0 ? 1 - Math.sqrt(s / ws) : 0
}

export function describe(v: Vec, threshold = 0.17, limit = 2): string[] {
  const dev = DIMS.map((k) => [Math.abs(v[k] - 0.5), k] as const).sort((a, b) => b[0] - a[0])
  const out: string[] = []
  for (const [d, k] of dev) {
    if (d < threshold || out.length >= limit) break
    out.push(v[k] > 0.5 ? DIM_WORDS[k][1] : DIM_WORDS[k][0])
  }
  return out
}
export { CONTEXTS, DIMS }
