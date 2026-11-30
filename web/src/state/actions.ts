// Everything the UI can do. Talks to the engine (brain) and the player (ears/speakers).
import { AmbienceLayer, player } from '../audio/player'
import { DIMS, Dim, Playlist, Rec, Track, VibeResult, Vec } from '../brain/types'
import { Engine, pickEngine, StoryRequest } from '../engine/engine'
import type { Episode } from '../brain/stories'
import { LEGACY, THEMES } from '../ui/themes'
import * as vault from './vault'
import * as radio from './radio'
import { coverURL } from '../ui/cover'
import { byId, getState, Panel, setState, Theme } from './store'

let engine: Engine
export const eng = () => engine
let toastId = 1
let msgId = 1
let replayed = new Set<string>()
let recTimer: number | null = null
let focusTimer: number | null = null

const safe = {
  get(k: string) { try { return localStorage.getItem(k) } catch { return null } },
  set(k: string, v: string) { try { localStorage.setItem(k, v) } catch { /* noop */ } },
}

export function toast(text: string) {
  const id = toastId++
  setState((s) => ({ toasts: [...s.toasts, { id, text }].slice(-3) }))
  window.setTimeout(() => setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3600)
}

// ------------------------------------------------------------------ boot --
export async function init() {
  // until you pick a palette, it follows the hour: coffee house by day, opening night after five
  const h = new Date().getHours()
  const auto: Theme = h >= 5 && h < 17 ? 'creme' : 'crimson'
  const saved = safe.get('lofi.theme')
  const theme = (saved && THEMES.some((t) => t.id === saved) ? saved : (saved && LEGACY[saved]) || auto) as Theme
  applyTheme(theme, false)
  let episodes: Episode[] = []
  try { episodes = JSON.parse(safe.get('lofi.episodes.v1') || '[]') } catch { /* noop */ }
  const voice = safe.get('lofi.voice') !== '0'
  engine = await pickEngine()
  const lib = engine.library()
  const brain = await engine.brain()
  const onboarded = safe.get('lofi.onboarded') === '1' || !!brain.order || brain.updates > 0
  let history: { id: string; t: number }[] = []
  try { history = JSON.parse(safe.get('lofi.history') || '[]') } catch { /* noop */ }
  setState({
    ready: true, engineKind: engine.kind, engineLabel: engine.label, tracks: engine.tracks(), brain,
    likes: lib.likes, playlists: lib.playlists, history, theme, showOnboarding: !onboarded, route: routeFromHash(),
    episodes, voice, reading: episodes[0] || null,
  })
  window.addEventListener('hashchange', () => setState({ route: routeFromHash() }))
  player.onEnded = onEnded
  window.setInterval(() => {
    const s = getState()
    if (s.playing !== player.playing || Math.abs(s.position - player.position()) > 0.2) setState({ playing: player.playing, position: player.position() })
  }, 250)
  setupMediaSession()
  await refreshRecs()
  void loadTonight()
  void restoreUploads().then(() => importMusicFolder())
}

/** Put your real songs back on the shelf after a reload (audio lives in IndexedDB). */
async function restoreUploads() {
  const ups = getState().tracks.filter((t) => t.upload && !player.uploads.has(t.id))
  if (!ups.length) return
  let ctx: AudioContext
  try { ctx = player.ensure() } catch { return }
  let n = 0
  for (const t of ups) {
    const blob = await vault.fetchBlob(t.id)
    if (!blob) continue
    try { player.uploads.set(t.id, await ctx.decodeAudioData(await blob.arrayBuffer())); n++ } catch { /* corrupt */ }
  }
  if (n) setState((s) => ({ tracks: s.tracks.map((t) => (player.uploads.has(t.id) ? { ...t, objectUrl: 'session' } : t)) }))
}

/** With the backend running, anything in api/music/ is imported, measured by the ears, and shelved. */
export async function importMusicFolder() {
  if (getState().engineKind !== 'server') return
  let files: { name: string; url: string }[] = []
  try { const r = await fetch('./api/music'); if (!r.ok) return; files = (await r.json()).files || [] } catch { return }
  const have = new Set(getState().tracks.filter((t) => t.upload).map((t) => `${t.artist} - ${t.title}`.toLowerCase()))
  const fresh = files.filter((f) => !have.has(f.name.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').toLowerCase()) && !getState().tracks.some((t) => t.upload && t.title.toLowerCase() === f.name.replace(/\.[a-z0-9]+$/i, '').toLowerCase()))
  let n = 0
  for (const f of fresh.slice(0, 40)) {
    try { const blob = await (await fetch(f.url)).blob(); await addUpload(blob, f.name); n++ } catch { /* skip unreadable */ }
  }
  if (n) toast(`${n} song${n === 1 ? '' : 's'} from your music folder are on the shelf`)
}

export function routeFromHash() { return (location.hash || '#home').slice(1) || 'home' }
export function go(route: string) {
  if (location.hash.slice(1) !== route) location.hash = route
  setState({ route, nowOpen: false, contentsOpen: false })
  window.scrollTo({ top: 0 })
}

export function applyTheme(theme: Theme, remember = true) {
  document.documentElement.dataset.lc = theme
  if (remember) safe.set('lofi.theme', theme)
  setState({ theme })
}

// -------------------------------------------------------------- the brain --
export async function refreshRecs() {
  const s = getState()
  const recs = await engine.recommend({ n: 18, vibe: s.steering.vibe, vibeWeight: s.steering.weight, exclude: s.current ? [s.current] : [] })
  absorbRecs(recs)
  setState({ recs, recsAt: Date.now() })
}
function absorbRecs(recs: Rec[]) {
  setState((s) => {
    const why = { ...s.why }, exploring = { ...s.exploring }
    for (const r of recs) { why[r.track_id] = r.why; exploring[r.track_id] = r.exploring }
    return { why, exploring }
  })
}
function scheduleRefresh() {
  if (recTimer) window.clearTimeout(recTimer)
  recTimer = window.setTimeout(() => { refreshRecs().catch(() => undefined) }, 700)
}

export function signal(trackId: string, event: string, position = 0) { void feedback(trackId, event, position) }

async function feedback(trackId: string, event: string, position = 0) {
  try {
    const r = await engine.feedback(trackId, event, position, !!getState().exploring[trackId])
    setState({ brain: r.brain, lastThought: r.thought ?? getState().lastThought })
    scheduleRefresh()
  } catch (e) { toast(`couldn't reach the brain: ${(e as Error).message}`) }
}

export async function onboard(orders: string[]) {
  const brain = await engine.onboard(orders)
  safe.set('lofi.onboarded', '1')
  setState({ brain, showOnboarding: false })
  await refreshRecs()
  void loadTonight()
  toast(orders.length ? 'taste brewed ☕ your home is tuned to you' : 'starting neutral — i\'ll learn as you listen')
}

export async function setAlpha(a: number) {
  await engine.setAlpha(a)
  setState((s) => ({ brain: s.brain ? { ...s.brain, alpha: a } : s.brain }))
  scheduleRefresh()
}

export async function resetBrain() {
  await engine.reset()
  safe.set('lofi.onboarded', '')
  setState({ brain: await engine.brain(), showOnboarding: true, lastThought: null })
  await refreshRecs()
}

// ------------------------------------------------------------- playback --
export async function playTrack(id: string, list?: string[], source = '') {
  const t = byId(id)
  if (!t) return
  if (getState().onAir) radio.stop()
  if (t.upload && !player.uploads.has(t.id)) { toast('re-add that file on the Ears page to play it on this device'); return }
  const queue = list && list.includes(id) ? list : [id]
  const prev = getState()
  if (prev.current && prev.current !== id && prev.playing && player.position() < player.duration * 0.9) {
    void feedback(prev.current, 'skip', player.position())
  }
  replayed = new Set()
  setState({ current: id, queue, qi: queue.indexOf(id), queueSource: source || prev.queueSource, playing: true, position: 0 })
  await player.load(t)
  setState({ playing: player.playing })
  pushHistory(id)
  updateMediaSession(t)
  void feedback(id, 'play')
}

export async function playList(ids: string[], start = 0, source = '') {
  const s = getState()
  let list = ids.filter((id) => byId(id))
  if (!list.length) return
  if (s.shuffle) { const first = list[start]; list = [first, ...shuffle(list.filter((x) => x !== first))]; start = 0 }
  await playTrack(list[start], list, source)
}

export async function toggle() {
  const s = getState()
  if (s.onAir) return radio.toggle()
  if (!s.current) {
    const ids = s.recs.map((r) => r.track_id)
    if (ids.length) await playList(ids, 0, 'brewed for right now')
    return
  }
  if (player.playing) player.pause()
  else if (player.track) await player.play()
  else await playTrack(s.current, s.queue, s.queueSource)
  setState({ playing: player.playing, position: player.position() })
}

export async function next(manual = true) {
  const s = getState()
  if (s.onAir) return radio.skip()
  if (manual && s.current && player.position() < player.duration * 0.9) {
    void feedback(s.current, 'skip', player.position())
    setState({ current: s.current }) // keep ui steady
  }
  if (s.qi + 1 < s.queue.length) return advance(s.queue, s.qi + 1, s.queueSource)
  if (s.repeat === 'all' && s.queue.length > 1) return advance(s.queue, 0, s.queueSource)
  // infinite radio: brew more from the brain, steered by the current vibe
  const recs = await engine.recommend({ n: 8, vibe: s.steering.vibe, vibeWeight: s.steering.weight, exclude: s.queue.slice(-20) })
  absorbRecs(recs)
  const more = recs.map((r) => r.track_id)
  if (!more.length) return
  const q = [...s.queue, ...more]
  return advance(q, s.qi + 1, s.queueSource || 'endless brew')
}
async function advance(queue: string[], i: number, source: string) {
  const id = queue[i]
  const t = byId(id)
  if (!t) return
  replayed = new Set()
  setState({ current: id, queue, qi: i, queueSource: source, playing: true, position: 0 })
  await player.load(t)
  pushHistory(id)
  updateMediaSession(t)
  void feedback(id, 'play')
}

export async function prev() {
  const s = getState()
  if (s.onAir) return radio.back()
  if (player.position() > 4 || s.qi === 0) {
    if (s.current && player.position() > 20 && !replayed.has(s.current)) { replayed.add(s.current); void feedback(s.current, 'replay', player.position()) }
    await player.seek(0)
    return
  }
  await advance(s.queue, s.qi - 1, s.queueSource)
}

export async function seek(t: number) {
  const s = getState()
  if (s.current && t < player.position() - 10 && !replayed.has(s.current)) { replayed.add(s.current); void feedback(s.current, 'replay', player.position()) }
  await player.seek(t)
  setState({ position: player.position() })
}

/** Load a song for the radio without counting a skip on what was playing. */
export async function cueTrack(id: string, queue: string[], source: string) {
  const t = byId(id)
  if (!t) return
  replayed = new Set()
  setState({ current: id, queue, qi: Math.max(0, queue.indexOf(id)), queueSource: source, playing: true, position: 0 })
  await player.load(t)
  setState({ playing: player.playing })
  pushHistory(id)
  updateMediaSession(t)
  void feedback(id, 'play')
}

function onEnded() {
  const s = getState()
  if (!s.current) return
  void feedback(s.current, 'complete', player.duration)
  if (s.onAir) { if (!s.talking) radio.songEnded(); return }
  if (s.repeat === 'one') { void player.seek(0).then(() => player.play()); return }
  void next(false)
}

export function setVolume(v: number) { player.setVolume(v); setState({ volume: v }) }
export function toggleShuffle() { setState((s) => ({ shuffle: !s.shuffle })) }
export function cycleRepeat() { setState((s) => ({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' })) }

export function addToQueue(id: string) {
  setState((s) => {
    const q = [...s.queue]
    q.splice(s.qi + 1, 0, id)
    return { queue: s.current ? q : [id] }
  })
  toast('added to queue — up next')
}

function pushHistory(id: string) {
  const h = [{ id, t: Date.now() }, ...getState().history.filter((x) => x.id !== id)].slice(0, 40)
  setState({ history: h })
  safe.set('lofi.history', JSON.stringify(h))
}

// ---------------------------------------------------------------- taste --
export async function toggleLike(id: string) {
  const liked = getState().likes.includes(id)
  setState((s) => ({ likes: liked ? s.likes.filter((x) => x !== id) : [id, ...s.likes] }))
  await feedback(id, liked ? 'unlike' : 'like')
  if (!liked) toast('added to liked songs 💚')
}
export async function dislike(id: string) {
  setState((s) => ({ likes: s.likes.filter((x) => x !== id) }))
  await feedback(id, 'dislike')
  toast("won't play that again")
  if (getState().current === id) await next(false)
}

export async function steer(vibe: Pick<VibeResult, 'target' | 'weights' | 'title' | 'summary'> | null, weight = 0.8, autoplay = false, n = 14) {
  setState({ steering: { vibe, weight: vibe ? weight : 0 } })
  const recs = await engine.recommend({ n, vibe, vibeWeight: vibe ? weight : 0 })
  absorbRecs(recs)
  setState({ recs, recsAt: Date.now() })
  if (autoplay) await playList(recs.map((r) => r.track_id), 0, vibe?.title || 'brewed for right now')
  return recs
}
export function clearSteering() { void steer(null, 0) }

export async function playSimilar(id: string) {
  const recs = await engine.recommend({ n: 12, similarTo: id })
  absorbRecs(recs)
  const t = byId(id)
  await playList([id, ...recs.map((r) => r.track_id)], getState().current === id ? 1 : 0, `more like “${t?.title}”`)
}

// ---------------------------------------------------------------- barista --
export async function sendChat(text: string) {
  const q = text.trim()
  if (!q) return
  setState((s) => ({ chat: [...s.chat, { id: msgId++, role: 'me', text: q }], chatBusy: true }))
  const say = (t: string, extra: Partial<{ why: import('../brain/types').Why | null; trackId: string | null; recs: string[] }> = {}) =>
    setState((s) => ({ chat: [...s.chat, { id: msgId++, role: 'barista', text: t, ...extra }] }))
  try {
    const res = await engine.chat(q)
    const s = getState()
    let replied = false
    for (const a of res.actions) {
      switch (a.type) {
        case 'play_vibe': {
          const v = a.vibe as VibeResult | null
          const recs = await steer(v, v ? 0.85 : 0, true, v?.count || 14)
          say(res.reply, { recs: recs.slice(0, 4).map((r) => r.track_id) }); replied = true
          break
        }
        case 'nudge': {
          const base: Vec = s.steering.vibe?.target || s.brain?.peaks || (Object.fromEntries(DIMS.map((k) => [k, 0.5])) as Vec)
          const delta = a.delta as Partial<Record<Dim, number>>
          const target = { ...base }
          const weights = { ...(s.steering.vibe?.weights || (Object.fromEntries(DIMS.map((k) => [k, 0.3])) as Vec)) }
          for (const [k, d] of Object.entries(delta) as [Dim, number][]) { target[k] = Math.max(0.02, Math.min(0.98, target[k] + d)); weights[k] = 1 }
          const recs = await steer({ target, weights, title: s.steering.vibe?.title || 'nudged brew ☕', summary: 'nudged by you' }, 0.75, true)
          say(res.reply, { recs: recs.slice(0, 3).map((r) => r.track_id) }); replied = true
          break
        }
        case 'similar': if (s.current) await playSimilar(s.current); else { say('play something first, then i can find its twins ✨'); replied = true } break
        case 'skip': await next(true); break
        case 'like': if (s.current && !s.likes.includes(s.current)) await toggleLike(s.current); break
        case 'dislike': if (s.current) await dislike(s.current); break
        case 'explain': {
          if (!s.current) { say('nothing playing yet — hit play and ask me again'); replied = true; break }
          const why = s.why[s.current] || (await engine.explain(s.current))
          say(res.reply, { why, trackId: s.current }); replied = true
          break
        }
        case 'focus': startFocus(Number(a.minutes) || 25); break
        case 'ambience': for (const id of a.sounds as AmbienceLayer[]) setAmbience(id, 0.6); break
        case 'stats': go('report'); break
      }
    }
    if (!replied) say(res.reply)
  } catch (e) {
    say(`my brain hiccuped: ${(e as Error).message}`)
  } finally {
    setState({ chatBusy: false })
  }
}

// ---------------------------------------------------------------- radio --
function saveEpisodes(eps: Episode[]) {
  try { safe.set('lofi.episodes.v1', JSON.stringify(eps.slice(0, 10))) } catch { /* too big / blocked */ }
}
export async function makeEpisode(req: StoryRequest): Promise<Episode | null> {
  setState({ storyBusy: true })
  try {
    const ep = await engine.story(req)
    if (req.kind === 'story') {
      const eps = [ep, ...getState().episodes.filter((e) => e.id !== ep.id)].slice(0, 10)
      setState({ episodes: eps })
      saveEpisodes(eps)
    }
    setState({ reading: ep })
    return ep
  } catch (e) { toast(`couldn't write that story: ${(e as Error).message}`); return null } finally { setState({ storyBusy: false }) }
}
export async function loadTonight() {
  try { const ep = await engine.story({ kind: 'tonight' }); setState((s) => ({ tonight: ep, reading: s.reading || ep })) } catch { /* the home page shows a placeholder */ }
}
export async function playEpisode(ep: Episode) { await radio.start(ep) }
export async function playStory(req: StoryRequest) { const ep = await makeEpisode(req); if (ep) await radio.start(ep) }
export function setVoice(on: boolean) { safe.set('lofi.voice', on ? '1' : '0'); radio.setVoice(on) }
export function openContents(open = true) { setState({ contentsOpen: open }) }

export function openPanel(p: Panel | null) { setState((s) => ({ panel: s.panel === p ? null : p })) }

// ------------------------------------------------------------- library ----
async function saveLib() {
  const s = getState()
  await engine.saveLibrary({ likes: s.likes, playlists: s.playlists })
}
export async function createPlaylist(name: string, ids: string[] = [], description = '', vibe?: string): Promise<Playlist> {
  const p: Playlist = { id: `p${Date.now().toString(36)}`, name: name.trim() || 'new brew', description, trackIds: ids, created: Date.now(), vibe }
  setState((s) => ({ playlists: [p, ...s.playlists] }))
  await saveLib()
  toast(`saved “${p.name}”`)
  return p
}
export async function addToPlaylist(pid: string, id: string) {
  setState((s) => ({ playlists: s.playlists.map((p) => (p.id === pid && !p.trackIds.includes(id) ? { ...p, trackIds: [...p.trackIds, id] } : p)) }))
  await saveLib()
  toast(`added to ${getState().playlists.find((p) => p.id === pid)?.name}`)
}
export async function removeFromPlaylist(pid: string, id: string) {
  setState((s) => ({ playlists: s.playlists.map((p) => (p.id === pid ? { ...p, trackIds: p.trackIds.filter((x) => x !== id) } : p)) }))
  await saveLib()
}
export async function renamePlaylist(pid: string, name: string) {
  setState((s) => ({ playlists: s.playlists.map((p) => (p.id === pid ? { ...p, name } : p)) }))
  await saveLib()
}
export async function deletePlaylist(pid: string) {
  setState((s) => ({ playlists: s.playlists.filter((p) => p.id !== pid) }))
  await saveLib()
  go('library')
}

// ------------------------------------------------------------ senses ----
export async function addUpload(file: File | Blob, fileName = (file as File).name || 'untitled') {
  const ctx = player.ensure()
  const buf = await ctx.decodeAudioData(await file.arrayBuffer())
  const name = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').trim()
  const res = await engine.ears(buf, name)
  // "Artist - Title.mp3" → a real artist credit on the shelf
  const m = name.match(/^(.+?)\s+[-–—]\s+(.+)$/)
  const t: Track = { ...res.track, objectUrl: 'session', ...(m ? { artist: m[1].trim(), title: m[2].trim() } : {}), format: 'cd' }
  player.uploads.set(t.id, buf)
  void vault.keep(t.id, file)
  const lib = engine.library()
  lib.uploads = [t, ...lib.uploads.filter((u) => u.id !== t.id)]
  setState({ tracks: engine.tracks().map((x) => (x.id === t.id ? t : x)) })
  return { track: t, soundsLike: res.soundsLike }
}

// ------------------------------------------------------------- focus ----
export function setAmbience(id: AmbienceLayer, level: number) {
  player.ensure()
  player.ambience.set(id, level)
  setState((s) => ({ amb: { ...s.amb, [id]: level } }))
}

export function startFocus(minutes?: number) {
  const s = getState()
  const m = minutes ?? s.focus.minutes
  setState({ focus: { ...s.focus, phase: 'focus', minutes: m, remaining: m * 60, running: true } })
  void steer({ target: { energy: 0.3, valence: 0.55, tempo: 0.45, warmth: 0.55, density: 0.15, dust: 0.35 }, weights: { energy: 0.8, valence: 0.2, tempo: 0.4, warmth: 0.2, density: 1, dust: 0.2 }, title: 'focus brew 🎧', summary: 'sparse, calm, steady' }, 0.7, !getState().playing)
  if (!focusTimer) focusTimer = window.setInterval(focusTick, 1000)
}
export function pauseFocus() { setState((s) => ({ focus: { ...s.focus, running: !s.focus.running } })) }
export function resetFocus() { setState((s) => ({ focus: { ...s.focus, phase: 'idle', running: false, remaining: s.focus.minutes * 60 } })) }
export function setFocusMinutes(m: number, b = 5) { setState((s) => ({ focus: { ...s.focus, minutes: m, breakMin: b, remaining: s.focus.phase === 'idle' ? m * 60 : s.focus.remaining } })) }
function focusTick() {
  const s = getState()
  if (!s.focus.running) return
  const r = s.focus.remaining - 1
  if (r > 0) { setState({ focus: { ...s.focus, remaining: r } }); return }
  chime()
  if (s.focus.phase === 'focus') {
    setState({ focus: { ...s.focus, phase: 'break', remaining: s.focus.breakMin * 60, sessions: s.focus.sessions + 1 } })
    toast('focus block done ✨ take a breather')
  } else {
    setState({ focus: { ...s.focus, phase: 'focus', remaining: s.focus.minutes * 60 } })
    toast('back to it — another brew 🎧')
  }
}
function chime() {
  const ctx = player.ensure()
  const t = ctx.currentTime + 0.02
  ;[784, 1046.5, 1318.5].forEach((f, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.value = f
    g.gain.setValueAtTime(0, t + i * 0.18); g.gain.linearRampToValueAtTime(0.12, t + i * 0.18 + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.18 + 1.2)
    o.connect(g).connect(ctx.destination); o.start(t + i * 0.18); o.stop(t + i * 0.18 + 1.3)
  })
}

// ------------------------------------------------------------- helpers ----
function shuffle<T>(a: T[]) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

function setupMediaSession() {
  if (!('mediaSession' in navigator)) return
  const ms = navigator.mediaSession
  try {
    ms.setActionHandler('play', () => void toggle())
    ms.setActionHandler('pause', () => void toggle())
    ms.setActionHandler('nexttrack', () => void next(true))
    ms.setActionHandler('previoustrack', () => void prev())
  } catch { /* unsupported action */ }
}
function updateMediaSession(t: Track) {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return
  try { navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: `lofi coffee · ${t.album}`, artwork: [{ src: coverURL(t, 256), sizes: '256x256', type: 'image/jpeg' }] }) } catch { /* noop */ }
}
