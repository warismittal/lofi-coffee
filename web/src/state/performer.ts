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
  const rank = (v: SpeechSynthesisVoice) => { const g = GOOD.findIndex((re) => re.test(v.name)); return (g < 0 ? 50 : g) + (v.localService === false ? 30 : 0) + (/^en/i.test(v.lang) ? 0 : 100) + (/(Bells|Boing|Bubbles|Cellos|Bad News|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Albert|Bahh|Hysterical|Junior|Ralph|Kathy|Princess|Deranged|Pipe)/i.test(v.name) ? 200 : 0) }
  return [...voices].sort((a, b) => rank(a) - rank(b))
}
export function useVoices(): SpeechSynthesisVoice[] {
  return useSyncExternalStore((f) => { voiceSubs.add(f); return () => voiceSubs.delete(f) }, () => voices)
}
export const canSpeak = () => !!synth
export const hasSpeech = () => !!synth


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

// Utterances are kept referenced until they finish — Chrome garbage-collects
// unreferenced ones mid-sentence and never fires their onend.
const live = new Set<SpeechSynthesisUtterance>()

/** Speech has to be started from a click in Safari (and after a long pause in Chrome):
 *  call this synchronously inside the click handler, before anything async. */
export function unlock() {
  if (!synth) return
  try {
    synth.resume()
    const u = new SpeechSynthesisUtterance(' ')
    u.volume = 0
    live.add(u); u.onend = u.onerror = () => live.delete(u)
    synth.speak(u)
  } catch { /* noop */ }
}

// distinct pitch/pace per cast member — used when characters share a voice (or there's only the default)
const TIMBRE = [{ pitch: 1, rate: 1 }, { pitch: 1.12, rate: 1.03 }, { pitch: 0.88, rate: 0.97 }, { pitch: 1.06, rate: 1.05 }, { pitch: 0.94, rate: 0.95 }, { pitch: 1.18, rate: 1 }, { pitch: 0.82, rate: 1.02 }]

function speakOnce(text: string, voice: SpeechSynthesisVoice | null, rate: number, pitch: number, volume: number, estimate: number): Promise<'ok' | 'failed'> {
  return new Promise((resolve) => {
    let done = false, started = false
    const end = (r: 'ok' | 'failed') => { if (!done) { done = true; window.clearTimeout(guard); window.clearTimeout(slow); window.clearInterval(keep); live.delete(u); resolve(r) } }
    const u = new SpeechSynthesisUtterance(text)
    if (voice) { u.voice = voice; u.lang = voice.lang } else u.lang = navigator.language || 'en-US' // the browser's default voice
    u.rate = rate; u.pitch = pitch; u.volume = volume
    u.onstart = () => { started = true; if (read().voiceStatus !== 'ok') setRead({ voiceStatus: 'ok', voiceError: null }) }
    u.onend = () => end('ok')
    u.onerror = (e) => {
      const code = (e as SpeechSynthesisErrorEvent).error || 'error'
      if (code === 'interrupted' || code === 'canceled') { end('ok'); return }
      setRead({ voiceError: code, ...(code === 'not-allowed' ? { voiceStatus: 'blocked' as const } : {}) })
      end('failed')
    }
    live.add(u)
    try { synth!.resume(); synth!.speak(u) } catch { end('failed'); return }
    // slow to start? say so on screen — but keep waiting; some engines take a while the first time
    const slow = window.setTimeout(() => { if (!started && !done) setRead({ voiceStatus: 'silent' }) }, 4000)
    // Chrome stops long utterances after ~15 s unless nudged
    const keep = estimate > 12000 ? window.setInterval(() => { if (synth!.speaking) { synth!.pause(); synth!.resume() } }, 10000) : 0
    const guard = window.setTimeout(() => end(started ? 'ok' : 'failed'), estimate * 2.5 + 6000) // some engines never fire onend
  })
}

/** What actually gets spoken: no bullet glyphs, no raw links, no stray symbols. */
function speakable(t: string): string {
  return t.replace(/^[\s•▪◦●○■□➢➤►\-–—*·]+/, '').replace(/https?:\/\/\S+/g, 'a link').replace(/[•▪◦●■□➢➤►]/g, ',').replace(/\s+/g, ' ').trim()
}

async function say(raw: string, castId: string, line: Pick<Line, 'emotion' | 'intensity'>): Promise<void> {
  const text = speakable(raw) || raw
  const r = read()
  const cast = r.script?.cast || []
  const v = voiceFor(castId)
  // characters sharing a voice (or the default voice) get their own subtle pitch and pace
  const sharing = cast.filter((c) => (voiceFor(c.id)?.name || '') === (v?.name || '')).map((c) => c.id)
  const k = sharing.length > 1 ? sharing.indexOf(castId) : 0
  const tim = TIMBRE[k % TIMBRE.length]
  const p = prosodyFor(line.emotion, line.intensity, r.expressiveness)
  const pitch = clamp((1 + (p.pitch - 1) * 0.5) * tim.pitch, 0.6, 1.5) // pitch bends sound robotic, so half strength
  const rate = clamp((1 + (p.rate - 1) * 0.8) * tim.rate * r.speed, 0.55, 1.8)
  const volume = clamp(p.volume, 0.35, 1)
  const estimate = (text.split(/\s+/).length / (2.6 * rate)) * 1000 + 300
  if (!synth) { await wait(estimate); return } // no speech engine at all: words light up in time
  const res = await speakOnce(text, v, rate, pitch, volume, estimate)
  // a voice that fails (e.g. an online voice with no network) — retry with the browser's default
  if (res === 'failed' && v && read().voiceStatus !== 'blocked') await speakOnce(text, null, rate, pitch, volume, estimate)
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
  unlock()
  setRead({ busy: file ? `reading “${file.name}”…` : 'reading…', error: null })
  try {
    let doc: { title: string; text: string }
    if (file) {
      const eng = A.eng()
      try { doc = await extractText(file) } catch (e) {
        if (eng.kind === 'server' && eng.readFile) doc = await eng.readFile(file) // the backend's pypdf / docx reader
        else throw e
      }
      // the browser got nothing out of it (e.g. an odd pdf)? ask the backend too
      if (!doc.text.trim() && eng.kind === 'server' && eng.readFile) { try { doc = await eng.readFile(file) } catch { /* keep the empty result */ } }
    } else doc = { title: title || 'pasted text', text: text || '' }
    if (!doc.text.trim()) throw new Error('no readable text in that file — if it’s a scanned pdf, it has pictures of words, not words')
    const clipped = doc.text.length > 120000 ? doc.text.slice(0, 120000) : doc.text
    let script: Script
    try { script = await A.eng().readScript(clipped, doc.title) } catch { script = buildScript(clipped, doc.title) }
    stop()
    setRead({ script, line: -1, busy: null, voices: {}, error: null, voiceStatus: read().voiceStatus === 'silent' ? 'unknown' : read().voiceStatus })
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
  if (r.playing || (synth && synth.speaking && live.size > 1)) { hush(); await wait(140) }
  if (my !== token) return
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
export function toggle() { if (read().playing) pause(); else { if (read().voiceStatus !== 'ok') setRead({ voiceStatus: 'unknown', voiceError: null }); unlock(); void perform() } }
export function jump(i: number) { unlock(); void perform(i) }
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
  unlock()
  hush()
  const first = s!.lines.find((l) => l.speaker === id)
  void say(id === 'narrator' ? `I'm your narrator for ${s!.title}.` : `Hi, I'm ${c.name}. ${first ? first.text : ''}`, id, first || { emotion: 'neutral', intensity: 0.3 })
}
