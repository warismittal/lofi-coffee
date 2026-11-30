// Lofi Coffee Radio: plays an Episode — the host talks over the intro of the
// next song (music ducked underneath), then lets the song play out, then talks
// again. Narration uses the browser's speech voice when there is one, and
// falls back to timed captions (read-along) when there isn't.
import { player } from '../audio/player'
import type { Episode } from '../brain/stories'
import { WORDS_PER_SECOND } from '../brain/stories'
import * as A from './actions'
import { getState, setState } from './store'

let token = 0
const synth: SpeechSynthesis | null = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
let voices: SpeechSynthesisVoice[] = []
const loadVoices = () => { try { voices = synth ? synth.getVoices() : [] } catch { voices = [] } }
if (synth) { loadVoices(); try { synth.addEventListener('voiceschanged', loadVoices) } catch { /* old engines */ } }

const PREFERRED = [/Samantha/i, /Google UK English Female/i, /Daniel/i, /Serena/i, /Karen/i, /Moira/i, /Aria.*Natural/i, /Jenny.*Natural/i, /Natural/i, /Google US English/i]
function pickVoice(): SpeechSynthesisVoice | null {
  if (!voices.length) loadVoices()
  for (const re of PREFERRED) { const v = voices.find((x) => re.test(x.name) && /^en/i.test(x.lang)); if (v) return v }
  return voices.find((x) => /^en/i.test(x.lang)) || null
}
export const hasVoice = () => !!synth && !!pickVoice()

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms))
const estimate = (text: string) => (text.split(/\s+/).filter(Boolean).length / WORDS_PER_SECOND) * 1000 + 450

function speak(text: string): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const finish = () => { if (!done) { done = true; resolve() } }
    const v = getState().voice && synth ? pickVoice() : null
    if (v && synth) {
      try {
        const u = new SpeechSynthesisUtterance(text)
        u.voice = v; u.lang = v.lang; u.rate = 0.93; u.pitch = 0.92; u.volume = 1
        u.onend = finish; u.onerror = finish
        synth.speak(u)
        window.setTimeout(finish, estimate(text) * 2.4 + 4000) // watchdog: some engines never fire onend
        return
      } catch { /* fall through to captions */ }
    }
    window.setTimeout(finish, estimate(text))
  })
}
const hush = () => { try { synth?.cancel() } catch { /* noop */ } }

// soft café bed for the closing words, after the last song has finished
function bed(on: boolean) {
  player.ensure()
  const amb = getState().amb
  player.ambience.set('vinyl', on ? Math.max(amb.vinyl, 0.35) : amb.vinyl)
  player.ambience.set('cafe', on ? Math.max(amb.cafe, 0.18) : amb.cafe)
}

const songIds = (ep: Episode) => ep.segments.flatMap((s) => (s.kind === 'song' ? [s.track_id] : []))

async function talk(i: number, from = 0) {
  const my = ++token
  const ep = getState().episode
  const seg = ep?.segments[i]
  if (!ep || !seg || seg.kind !== 'talk') return finish()
  const next = ep.segments[i + 1]
  const nextSong = next && next.kind === 'song' ? next.track_id : null
  setState({ seg: i, sent: from, talking: true, onAir: true, paused: false, caption: seg.sentences[from] || '' })
  if (nextSong) {
    if (player.track?.id !== nextSong) await A.cueTrack(nextSong, songIds(ep), `on air · ${ep.title}`)
    else if (!player.playing) await player.play()
    player.setBed(0.2, 0.8)
  } else bed(true)
  for (let k = from; k < seg.sentences.length; k++) {
    if (my !== token) return
    setState({ sent: k, caption: seg.sentences[k] })
    await speak(seg.sentences[k])
    if (my !== token) return
    await wait(220)
  }
  if (my !== token) return
  setState({ talking: false, caption: '' })
  if (nextSong) {
    player.setBed(1, 1.6)
    setState({ seg: i + 1, sent: 0, playing: player.playing })
    // a very long talk can outlast a short song: move straight on
    if (!player.playing && player.position() >= player.duration - 1) void talk(i + 2)
  }
  else { bed(false); finish() }
}

function finish() {
  token++
  hush()
  player.setBed(1)
  setState({ onAir: false, talking: false, paused: false, caption: '', seg: -1 })
}

// ------------------------------------------------------------------ api --
export async function start(ep: Episode) {
  token++
  hush()
  player.pause()
  setState({ episode: ep, reading: ep, seg: 0, sent: 0, onAir: true, talking: true, paused: false, nowOpen: false })
  await talk(0)
}

export function stop() { if (getState().onAir) { finish(); bed(false) } }

/** The current song finished on its own: go to the next talk break. */
export function songEnded() {
  const s = getState()
  if (!s.episode) return
  void talk(s.seg + 1)
}

/** Skip: cut the talk short, or skip the song to the next talk break. */
export async function skip() {
  const s = getState()
  if (!s.episode) return
  if (s.talking) {
    token++
    hush()
    const next = s.episode.segments[s.seg + 1]
    if (next && next.kind === 'song') {
      if (s.paused && player.track) await player.play()
      player.setBed(1, 0.4)
      setState({ talking: false, caption: '', seg: s.seg + 1, paused: false })
    } else { bed(false); finish() }
    return
  }
  if (s.current) A.signal(s.current, 'skip', player.position())
  player.pause()
  void talk(s.seg + 1)
}

export async function back() {
  const s = getState()
  if (!s.episode) return
  const i = s.talking ? s.seg - 2 : s.seg - 1
  if (i >= 0 && s.episode.segments[i]?.kind === 'talk') { player.pause(); await jump(i) }
  else if (s.talking) await jump(s.seg)
  else await player.seek(0)
}

export async function jump(i: number) {
  const s = getState()
  if (!s.episode) return
  const seg = s.episode.segments[i]
  if (!seg) return
  if (seg.kind === 'talk') { token++; hush(); if (player.track && s.episode.segments[i + 1]?.kind === 'song' && player.track.id !== (s.episode.segments[i + 1] as { track_id: string }).track_id) player.pause(); void talk(i) }
  else {
    token++; hush(); player.setBed(1, 0.3)
    setState({ talking: false, caption: '', seg: i, onAir: true, paused: false })
    await A.cueTrack(seg.track_id, songIds(s.episode), `on air · ${s.episode.title}`)
  }
}

/** Space bar / play button while on air. */
export async function toggle() {
  const s = getState()
  if (!s.talking) { if (player.playing) player.pause(); else await player.play(); setState({ playing: player.playing }); return }
  if (!s.paused) { token++; hush(); player.pause(); setState({ paused: true, playing: false }) }
  else { if (player.track) await player.play(); void talk(s.seg, s.sent) }
}

export function setVoice(on: boolean) {
  setState({ voice: on })
  const s = getState()
  if (s.talking && !s.paused) { token++; hush(); void talk(s.seg, s.sent) }
}
