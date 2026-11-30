// Language understanding — a 1:1 port of api/engine/nlp.py (shared/lexicon.json).
import { LEXICON as LEX } from './data'
import { DIMS, Dim, Vec, VibeResult, VibeToken, ChatResult, ChatAction, Ctx } from './types'

const STOP = new Set(
  ('a an the and or for to of in on at with my me i im i\'m some something songs song music track tracks ' +
    'playlist play give want need like feel feeling vibe vibes mood is it its this that be am are just pls please ' +
    'while when during after before into all at much very min mins minute minutes hour hours hr hrs').split(' '),
)
const TAG_EMOJI: Record<string, string> = {
  rainy: '🌧', cozy: '☕', sad: '🥀', heartbreak: '💔', happy: '✨', summer: '☀', sunset: '🌅', night: '🌙',
  focus: '🎧', study: '📚', sleep: '💤', dreamy: '☁', hype: '🔥', workout: '🏃', nostalgic: '📼', vintage: '📼',
  neon: '🌃', city: '🌃', gaming: '🎮', nature: '🌿', morning: '🌤', cafe: '☕', jazzy: '🎷',
}
const WORD_RE = /[a-z0-9]+(?:'[a-z]+)?/y
const WORD_RE_G = /[a-z0-9]+(?:'[a-z]+)?/g
const strip = (s: string) => s.replace(/️/g, '')

interface Tok { text: string; kind: 'word' | 'emoji' | 'punct' }

export function tokenize(text: string): Tok[] {
  const t = text.toLowerCase().replace(/[’‘]/g, "'")
  const out: Tok[] = []
  const chars = Array.from(t)
  let i = 0
  let pos = 0 // index into t (UTF-16) for the regex
  while (i < chars.length) {
    const ch = chars[i]
    WORD_RE.lastIndex = pos
    const m = WORD_RE.exec(t)
    if (m && m.index === pos) {
      out.push({ text: m[0], kind: 'word' })
      pos += m[0].length
      i += Array.from(m[0]).length
      continue
    }
    const cp = ch.codePointAt(0)!
    if (cp >= 0x2190 && ch !== '️' && ch !== '‍') out.push({ text: strip(ch), kind: 'emoji' })
    else if (',.;!?\n'.includes(ch) && out.length) out.push({ text: ch, kind: 'punct' })
    pos += ch.length
    i += 1
  }
  return out
}

export function editDistance(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1
  let prev2: number[] | null = null
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i, ...new Array(b.length).fill(0)]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1)
    }
    prev2 = prev
    prev = cur
  }
  return prev[b.length]
}

export function fuzzyWord(word: string): string | null {
  if (word.length < 4 || !/^[a-z]+$/.test(word)) return null
  const limit = word.length < 7 ? 1 : 2
  let best: string | null = null, bestD = limit + 1
  for (const key of Object.keys(LEX.words)) {
    if (Math.abs(key.length - word.length) > limit) continue
    const d = editDistance(word, key, limit)
    if (d < bestD || (d === bestD && best !== null && key < best)) { best = key; bestD = d }
  }
  return bestD <= limit ? best : null
}

const squash = (x: number) => 0.5 + 0.48 * Math.tanh(x / 0.45)
const r4 = (x: number) => Math.round(x * 1e4) / 1e4
const r3 = (x: number) => Math.round(x * 1e3) / 1e3

function counterTop<T extends string>(c: Map<T, number>, n: number): T[] {
  return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map((e) => e[0])
}

export function parseVibe(text: string): VibeResult {
  const toks = tokenize(text)
  const acc: Record<Dim, number> = { energy: 0, valence: 0, tempo: 0, warmth: 0, density: 0, dust: 0 }
  const trace: VibeToken[] = []
  const modes = new Map<string, number>(), contexts = new Map<string, number>(), tags = new Map<string, number>()
  const ambience: string[] = []
  const phrases = Object.keys(LEX.phrases).sort((a, b) => b.split(' ').length - a.split(' ').length)
  let clauseW = 1
  let content = 0, matched = 0
  let i = 0
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) || 0) + 1)
  while (i < toks.length) {
    const tok = toks[i]
    const txt = tok.text
    if (tok.kind === 'punct') { trace.push({ text: txt, role: 'punct' }); i++; continue }
    if (LEX.contrast.includes(txt)) { clauseW = 1.25; trace.push({ text: txt, role: 'contrast' }); i++; continue }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let entry: any = null, span = 1, source = txt, fuzzy = false
    if (tok.kind === 'word') {
      for (const p of phrases) {
        const parts = p.split(' ')
        const seg = toks.slice(i, i + parts.length).map((t) => t.text)
        if (seg.length === parts.length && seg.every((s, k) => s === parts[k])) { entry = LEX.phrases[p]; span = parts.length; source = p; break }
      }
      if (!entry && LEX.words[txt]) entry = LEX.words[txt]
      if (!entry && !STOP.has(txt) && !LEX.negators.includes(txt) && !(txt in LEX.intensifiers) && !(txt in LEX.softeners)) {
        const fw = fuzzyWord(txt)
        if (fw) { entry = LEX.words[fw]; source = fw; fuzzy = true }
      }
    } else {
      for (const k of Object.keys(LEX.emoji)) {
        if (txt.startsWith(strip(k))) { entry = LEX.emoji[k]; source = k; break }
      }
    }
    if (!entry) {
      let role = 'stop'
      if (LEX.negators.includes(txt)) role = 'negator'
      else if (txt in LEX.intensifiers) role = 'intensifier'
      else if (txt in LEX.softeners) role = 'softener'
      else if (tok.kind === 'word' && !STOP.has(txt) && !/^\d+$/.test(txt)) { role = 'unknown'; content++ }
      trace.push({ text: txt, role })
      i++
      continue
    }
    content++
    matched++
    let scale = 1, negated = false, too = false
    for (let j = trace.length - 1, looked = 0; j >= 0 && looked < 3; j--, looked++) {
      const r = trace[j]
      if (r.role === 'punct' || r.role === 'contrast' || r.role === 'vibe') break
      if (r.role === 'negator') negated = true
      else if (r.role === 'intensifier') { too = too || r.text === 'too'; scale *= LEX.intensifiers[r.text] }
      else if (r.role === 'softener') scale *= LEX.softeners[r.text]
    }
    if (negated && too) { scale = 0.35; negated = false } else if (negated) scale *= -0.6
    scale *= clauseW
    const effects: Partial<Record<Dim, number>> = {}
    for (const k of DIMS) {
      if (k in entry) {
        const d = entry[k] * scale
        acc[k] += d
        effects[k] = r3(d)
      }
    }
    if (!negated) {
      if (entry.mode) bump(modes, entry.mode)
      if (entry.context) bump(contexts, entry.context)
      if (entry.ambience && !ambience.includes(entry.ambience)) ambience.push(entry.ambience)
      for (const tg of entry.tags || []) bump(tags, tg)
    }
    trace.push({ text: toks.slice(i, i + span).map((t) => t.text).join(' '), role: 'vibe', matched: source, fuzzy, negated, scale: Math.round(scale * 100) / 100, effects })
    i += span
  }
  const target = Object.fromEntries(DIMS.map((k) => [k, r4(squash(acc[k]))])) as Vec
  const weights = Object.fromEntries(DIMS.map((k) => [k, r3(Math.min(1, Math.abs(acc[k]) / 0.25))])) as Vec
  const low = text.toLowerCase()
  let minutes: number | null = null
  const mm = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h\b|minutes?|mins?|m\b)/.exec(low)
  if (mm) { const n = parseFloat(mm[1]); minutes = Math.round(mm[2].startsWith('h') ? n * 60 : n) }
  let count: number | null = null
  const mc = /(\d+)\s*(songs?|tracks?|tunes?)/.exec(low)
  if (mc) count = parseInt(mc[1], 10)
  const topTags = counterTop(tags, 3)
  const mode = modes.size ? counterTop(modes, 1)[0] : null
  return {
    text, tokens: trace, target, weights,
    confidence: content ? r3(matched / content) : 0,
    mode, context: (contexts.size ? counterTop(contexts, 1)[0] : null) as Ctx | null,
    ambience, tags: topTags, minutes, count,
    title: makeTitle(topTags, mode), summary: summarize(target, weights),
  }
}

export function makeTitle(tags: string[], mode: string | null): string {
  const words = tags.slice(0, 2).length ? tags.slice(0, 2) : ['house']
  const emoji = TAG_EMOJI[words[0]] || '☕'
  const suffix = ({ focus: 'focus brew', sleep: 'sleep brew', hype: 'hype shot' } as Record<string, string>)[mode || ''] || 'brew'
  return `${words.join('-')} ${suffix} ${emoji}`
}

const DIM_WORDS: Record<Dim, [string, string]> = {
  energy: ['calm', 'high-energy'], valence: ['moody', 'bright'], tempo: ['slow', 'fast'],
  warmth: ['cool-toned', 'warm'], density: ['sparse', 'busy'], dust: ['clean', 'dusty'],
}
export function summarize(target: Vec, weights: Vec): string {
  const parts: string[] = []
  for (const k of [...DIMS].sort((a, b) => weights[b] - weights[a])) {
    if (weights[k] < 0.3 || parts.length >= 3) break
    parts.push(target[k] > 0.5 ? DIM_WORDS[k][1] : DIM_WORDS[k][0])
  }
  return parts.length ? parts.join(', ') : 'a little of everything'
}

// ------------------------------------------------------------------ chat --
const ADJUST: Record<string, [Dim, number]> = {
  faster: ['tempo', 0.2], slower: ['tempo', -0.2], happier: ['valence', 0.2], sadder: ['valence', -0.2],
  chiller: ['energy', -0.2], calmer: ['energy', -0.2], softer: ['energy', -0.15], hyper: ['energy', 0.2],
  warmer: ['warmth', 0.2], cooler: ['warmth', -0.2], colder: ['warmth', -0.2], dustier: ['dust', 0.2],
  cleaner: ['dust', -0.2], busier: ['density', 0.2], simpler: ['density', -0.2], sparser: ['density', -0.2],
}
const COMPARATIVE: Record<Dim, [string, string]> = {
  energy: ['calmer', 'more energetic'], valence: ['moodier', 'brighter'], tempo: ['slower', 'faster'],
  warmth: ['cooler', 'warmer'], density: ['sparser', 'busier'], dust: ['cleaner', 'dustier'],
}
const ADJUST_PHRASES: Record<string, [Dim, number]> = {
  'more energy': ['energy', 0.2], 'less energy': ['energy', -0.2], 'turn it up': ['energy', 0.2],
  'tone it down': ['energy', -0.2], 'more vinyl': ['dust', 0.2], 'less vinyl': ['dust', -0.2],
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function trigrams(s: string): Set<string> {
  const t = `  ${s.toLowerCase()} `
  const out = new Set<string>()
  for (let i = 0; i < t.length - 2; i++) out.add(t.slice(i, i + 3))
  return out
}

export function classify(text: string): [string, number] {
  const low = ' ' + text.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ') + ' '
  const words = new Set(low.match(WORD_RE_G) || [])
  let best = 'unknown', score = 0
  const tg = trigrams(low.trim())
  for (const [intent, exemplars] of Object.entries(LEX.intents as Record<string, string[]>)) {
    for (const ex of exemplars) {
      let s: number
      if (new RegExp('(?<![a-z])' + escapeRe(ex) + '(?![a-z])').test(low)) s = 0.6 + 0.4 * Math.min(1, ex.length / 22)
      else {
        const et = trigrams(ex)
        let inter = 0
        for (const g of tg) if (et.has(g)) inter++
        s = (0.7 * inter) / Math.max(1, new Set([...tg, ...et]).size)
      }
      if (s > score) { best = intent; score = s }
    }
  }
  if ([...words].some((w) => w in ADJUST) || Object.keys(ADJUST_PHRASES).some((p) => low.includes(p))) {
    if (['unknown', 'play_vibe', 'adjust'].includes(best) || score < 0.75) { best = 'adjust'; score = Math.max(score, 0.8) }
  }
  if (low.trim().startsWith('why')) { best = 'explain'; score = 1 }
  if (score < 0.45) best = 'unknown'
  return [best, r3(score)]
}

export function chat(text: string): ChatResult {
  let [intent] = classify(text)
  const conf = classify(text)[1]
  const vibe = parseVibe(text)
  const low = text.toLowerCase()
  let actions: ChatAction[] = []
  let reply = ''
  if (intent === 'adjust') {
    const delta: Partial<Record<Dim, number>> = {}
    for (const w of low.match(WORD_RE_G) || []) if (w in ADJUST) { const [k, d] = ADJUST[w]; delta[k] = (delta[k] || 0) + d }
    for (const [p, [k, d]] of Object.entries(ADJUST_PHRASES)) if (low.includes(p)) delta[k] = (delta[k] || 0) + d
    if (!Object.keys(delta).length) for (const t of vibe.tokens) for (const [k, d] of Object.entries(t.effects || {})) delta[k as Dim] = (delta[k as Dim] || 0) + (d as number) * 0.6
    for (const k of Object.keys(delta) as Dim[]) delta[k] = r3(Math.max(-0.4, Math.min(0.4, delta[k]!)))
    actions.push({ type: 'nudge', delta })
    reply = 'on it — making it a little ' + (Object.entries(delta) as [Dim, number][]).map(([k, v]) => (v > 0 ? COMPARATIVE[k][1] : COMPARATIVE[k][0])).join(' & ') + ' ☕'
  } else if (intent === 'similar') { actions.push({ type: 'similar' }); reply = 'more of this exact flavor, coming up ✨' }
  else if (intent === 'skip') { actions.push({ type: 'skip' }); reply = "skipped. noted that one wasn't it 🫡" }
  else if (intent === 'like') { actions.push({ type: 'like' }); reply = 'saved to your liked songs 💚 (and my brain took notes)' }
  else if (intent === 'dislike') { actions.push({ type: 'dislike' }, { type: 'skip' }); reply = 'got it, never again. steering away from that sound.' }
  else if (intent === 'explain') { actions.push({ type: 'explain' }); reply = "here's my reasoning ↓" }
  else if (intent === 'focus') { const minutes = vibe.minutes || 25; actions.push({ type: 'focus', minutes }); reply = `${minutes}-minute focus brew started. phone down, we lock in 🎧` }
  else if (intent === 'ambience') {
    let sounds = vibe.ambience.length ? vibe.ambience : Object.keys(LEX.ambience_words).filter((s) => low.includes(s))
    if (!sounds.length) sounds = ['rain']
    actions.push({ type: 'ambience', sounds })
    reply = 'layered in ' + sounds.join(' + ') + ' for you 🌧'
  } else if (intent === 'stats') { actions.push({ type: 'stats' }); reply = 'pulling up your brew report 📊' }
  else if (intent === 'help') reply = 'try: “rainy 2am coding, not too sad”, “faster”, “more like this”, “why this song?”, “25 min focus session”, “add rain”, or “my stats”.'
  if ((intent === 'play_vibe' || intent === 'unknown') && vibe.confidence > 0) {
    intent = 'play_vibe'
    actions = [{ type: 'play_vibe', vibe }]
    reply = `say less. brewing “${vibe.title}” — ${vibe.summary}.`
  } else if (intent === 'play_vibe') {
    actions = [{ type: 'play_vibe', vibe: null }]
    reply = "pouring your usual ☕ — tell me a mood, place or moment and I'll get more specific."
  } else if (intent === 'unknown') {
    reply = 'hmm, didn\'t catch a vibe there. describe a mood, a place or a moment — like “cozy cafe, rainy afternoon”.'
  }
  return { intent, confidence: conf, reply, actions, vibe }
}
