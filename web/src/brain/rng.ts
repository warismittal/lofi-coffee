// Deterministic RNG — bit-identical to api/engine/rng.py.
export function fnv1a(text: string): number {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(text)) {
    h ^= b
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export const mix = (seed: number, n: number): number => (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0

export interface Rng {
  (): number
  int(n: number): number
  pick<T>(arr: readonly T[]): T
}

export function mulberry32(seed: number): Rng {
  let a = seed | 0
  const r = (() => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }) as Rng
  r.int = (n: number) => Math.floor(r() * n)
  r.pick = <T,>(arr: readonly T[]) => arr[r.int(arr.length)]
  return r
}
