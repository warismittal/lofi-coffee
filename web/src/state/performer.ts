// The performer: reads a Script aloud. Every cast member gets their own voice
// (and their own timbre — pitch and pace — so characters stay distinct even on a
// device with a single voice), every line is bent by its emotion, and a lofi
// soundtrack picked from the document's mood plays softly underneath.
import { useSyncExternalStore } from 'react'
import { player } from '../audio/player'
import { extractText } from '../brain/docs'
import { buildScript, Line, prosodyFor, Script } from '../brain/reader'
import * as A from './actions'
import * as radio from './radio'
import { getState, ReadState, setState } from './store'

const synth: SpeechSynthesis | null = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
let voices: SpeechSynthesisVoice[] = []
const voiceSubs = new Set<() => void>()
const loadVoices = () => {
  try { voices = synth ? synth.getVoices() : [] } catch { voices = [] }
  voiceSubs.forEach((f) => f())
}
if (synth) { loadVoices(); try { synth.addEventListener('voiceschanged', loadVoices) } catch { /* old engines */ } }

/** Voices worth offering: English first (best-sounding ones on top), then everything else. */
const GOOD = [/Daniel/i, /Samantha/i, /Karen/i, /Moira/i, /Rishi/i, /Veena/i, /Tessa/i, /Serena/i, /Arthur/i, /Martha/i, /Fiona/i, /Oliver/i, /Aaron/i, /Nicky/i, /Natural/i, /Google UK English/i, /Google US English/i, /Alex/i, /Fred/i]
export function voiceList(): SpeechSynthesisVoice[] {
  const rank = (v: SpeechSynthesisVoice) => { const g = GOOD.findIndex((re) => re.test(v.name)); return (g < 0 ? 50 : g) + (/^en/i.test(v.lang) ? 0 : 100) + (/(Bells|Boing|Bubbles|Cellos|Bad News|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Albert|Bahh|Hysterical|Junior|Ralph|Kathy|Princess|Deranged|Pipe)/i.test(v.name) ? 200 : 0) }
  return [...voices].sort((a, b) => rank(a) - rank(b))
}
export function useVoices(): SpeechSynthesisVoice[] {
  return useSyncExternalStore((f) => { voiceSubs.add(f); return () => voiceSubs.delete(f) }, () => voices)
}
export const canSpeak = () => !!synth && voices.length > 0

/** Each cast slot also gets a timbre, so two characters sharing a voice still sound like two people. */
const TIMBRE = [
  { pitch: 1, rate: 1 }, { pitch: 1.2, rate: 1.04 }, { pitch: 0.82, rate: 0.96 }, { pitch: 1.1, rate: 1.07 },
  { pitch: 0.9, rate: 0.93 }, { pitch: 1.3, rate: 1.0 }, { pitch: 0.74, rate: 0.95 }, { pitch: 1.04, rate: 1.1 },
]

/** Automatic casting: the narrator gets the best voice; characters get distinct ones from the rest. */
export function autoCast(script: Script | null): Record<string, string> {
  const out: Record<string, string> = {}
  if (!script) return out
  const pool = voiceList().filter((v) => /^en/i.test(v.lang))
  const list = pool.length ? pool : voiceList()
  if (!list.length) return out
  out.narrator = list[0].name
  const rest = list.slice(1)
  script.cast.filter((c) => c.id !== 'narrator').forEach((c, k) => { out[c.id] = (rest.length ? rest[k % rest.length] : list[0]).name })
  return out
}

const read = () => getState().read
const setRead = (p: Partial<ReadState>) => setState((s) => ({ read: { ...s.read, ...p } }))
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms))
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
let token = 0
const hush = () => { try { synth?.cancel() } catch { /* noop */ } }

function voiceFor(id: string): SpeechSynthesisVoice | null {
  const r = read()
  const name = r.voices[id] || autoCast(r.script)[id]
  return voices.find((v) => v.name === name) || null
}

function say(text: string, castId: string, line: Pick<Line, 'emotion' | 'intensity'>): Promise<void> {
  const r = read()
  const idx = Math.max(0, r.script?.cast.findIndex((c) => c.id === castId) ?? 0)
  const tim = TIMBRE[idx % TIMBRE.length]
  const p = prosodyFor(line.emotion, line.intensity, r.expressiveness)
  const rate = clamp(p.rate * tim.rate * r.speed, 0.5, 2)
  const estimate = (text.split(/\s+/).length / (2.6 * rate)) * 1000 + 300
  return new Promise((resolve) => {
    let done = false
    const finish = () => { if (!done) { done = true; resolve() } }
    const v = voiceFor(castId)
    if (synth && v) {
      try {
        const u = new SpeechSynthesisUtterance(text)
        u.voice = v; u.lang = v.lang
        u.rate = rate; u.pitch = clamp(p.pitch * tim.pitch, 0.1, 2); u.volume = p.volume
        u.onend = finish; u.onerror = finish
        synth.speak(u)
        window.setTimeout(finish, estimate * 2.5 + 4000) // some engines never fire onend
        return
      } catch { /* fall through */ }
    }
    window.setTimeout(finish, estimate) // no voice: the words light up in time instead
  })
}

async function bedOn(script: Script) {
  if (!read().music) return
  try {
    if (!player.playing) await A.steer({ target: script.mood.target, weights: script.mood.weights, title: `soundtrack · ${script.title}`, summary: script.mood.summary }, 0.85, true, 10)
    player.setBed(0.16, 1.2)
  } catch { /* reading works without music */ }
}
function bedOff(end = false) { player.setBed(1, end ? 3 : 0.8); if (!end && player.playing) void A.toggle() }

// ------------------------------------------------------------------ api --
export async function load(file: File | null, text?: string, title?: string) {
  setRead({ busy: file ? `reading “${file.name}”…` : 'reading…', error: null })
  try {
    let doc: { title: string; text: string }
    if (file) {
      try { doc = await extractText(file) } catch (e) {
        const eng = A.eng()
        if (eng.kind === 'server' && eng.readFile) doc = await eng.readFile(file) // e.g. a pdf with no internet for pdf.js
        else throw e
      }
    } else doc = { title: title || 'pasted text', text: text || '' }
    if (!doc.text.trim()) throw new Error('no readable text in that file — if it’s a scanned pdf, it has pictures of words, not words')
    const clipped = doc.text.length > 120000 ? doc.text.slice(0, 120000) : doc.text
    let script: Script
    try { script = await A.eng().readScript(clipped, doc.title) } catch { script = buildScript(clipped, doc.title) }
    stop()
    setRead({ script, line: -1, busy: null, voices: {}, error: null })
    try { localStorage.setItem('lofi.read.v1', JSON.stringify({ title: doc.title, text: clipped.slice(0, 200000) })) } catch { /* too big or blocked */ }
    if (doc.text.length > 120000) A.toast('that’s a long one — reading the first 120,000 characters')
  } catch (e) {
    setRead({ busy: null, error: (e as Error).message })
  }
}

export function restore() {
  if (read().script || read().busy) return
  try {
    const saved = JSON.parse(localStorage.getItem('lofi.read.v1') || 'null') as { title: string; text: string } | null
    if (saved?.text) void load(null, saved.text, saved.title)
  } catch { /* nothing saved */ }
}

export async function perform(from?: number) {
  const r = read()
  const s = r.script
  if (!s || !s.lines.length) return
  if (getState().onAir) radio.stop()
  const my = ++token
  hush()
  const start = from ?? (r.line >= 0 && r.line < s.lines.length - 1 ? r.line : 0)
  setRead({ playing: true, line: start })
  try { void player.ensure().resume() } catch { /* no audio */ }
  await bedOn(s)
  for (let i = start; i < s.lines.length; i++) {
    if (my !== token) return
    const l = s.lines[i]
    setRead({ line: i })
    await say(l.text, l.speaker, l)
    if (my !== token) return
    await wait(l.pause / read().speed)
  }
  if (my !== token) return
  setRead({ playing: false, line: -1 })
  bedOff(true)
  A.toast(`the end ✦ ${s.title}`)
}

export function pause() { token++; hush(); setRead({ playing: false }); bedOff() }
export function stop() { token++; hush(); if (read().playing) bedOff(); setRead({ playing: false, line: -1 }) }
export function toggle() { if (read().playing) pause(); else void perform() }
export function jump(i: number) { void perform(i) }
export function step(d: number) {
  const r = read()
  if (!r.script) return
  const i = clamp((r.line < 0 ? 0 : r.line) + d, 0, r.script.lines.length - 1)
  if (r.playing) void perform(i); else setRead({ line: i })
}
export function setVoiceFor(id: string, name: string) { setRead({ voices: { ...read().voices, [id]: name } }) }
export function setOptions(p: Partial<Pick<ReadState, 'expressiveness' | 'speed' | 'music'>>) {
  setRead(p)
  if (p.music === false && read().playing) { player.setBed(1, 0.6); if (player.playing) void A.toggle() }
}
export function clear() { stop(); setRead({ script: null, error: null }); try { localStorage.removeItem('lofi.read.v1') } catch { /* noop */ } }

/** Let a cast member introduce themselves in their own voice. */
export function audition(id: string) {
  const s = read().script
  const c = s?.cast.find((x) => x.id === id)
  if (!c) return
  hush()
  const first = s!.lines.find((l) => l.speaker === id)
  void say(id === 'narrator' ? `I'm your narrator for ${s!.title}.` : `Hi, I'm ${c.name}. ${first ? first.text : ''}`, id, first || { emotion: 'neutral', intensity: 0.3 })
}
