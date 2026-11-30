// WebAudio engine: plays generative lofi recipes live, plus uploaded songs and an ambience mixer.
import type { Recipe, Track } from '../brain/types'
import { barEvents, barSec, Ev, sectionOf, stepSec, swingOffset } from './arrange'

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12)

interface Session {
  out: GainNode; music: GainNode; duck: GainNode; drums: GainNode; filter: BiquadFilterNode
  wobble: GainNode; lfo: OscillatorNode; loops: AudioBufferSourceNode[]
}

export class Player {
  ctx: AudioContext | null = null
  analyser!: AnalyserNode
  private master!: GainNode
  private bus!: GainNode
  private bed!: GainNode
  private noise!: AudioBuffer
  private crackle!: AudioBuffer
  private rainBuf!: AudioBuffer
  private session: Session | null = null
  private src: AudioBufferSourceNode | null = null
  private timer: number | null = null
  private nextBar = 0
  private nextBarTime = 0
  private zero = 0 // ctx time of position 0 while playing
  private offset = 0 // position while paused
  private ended = false
  track: Track | null = null
  playing = false
  volume = 0.8
  uploads = new Map<string, AudioBuffer>()
  onEnded: (() => void) | null = null
  ambience!: Ambience

  ensure(): AudioContext {
    if (this.ctx) return this.ctx
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AC({ latencyHint: 'playback' })
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = this.volume
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 512
    this.analyser.smoothingTimeConstant = 0.82
    this.bus = ctx.createGain()
    this.bed = ctx.createGain()
    this.bus.connect(this.bed).connect(comp).connect(this.master).connect(this.analyser).connect(ctx.destination)
    this.noise = makeNoise(ctx, 2)
    this.crackle = makeCrackle(ctx, 4)
    this.rainBuf = makeRain(ctx, 6)
    this.ambience = new Ambience(ctx, this.bus, this.noise, this.crackle, this.rainBuf)
    return ctx
  }

  get duration() { return this.track?.duration ?? 0 }
  get section(): string {
    const r = this.track?.recipe
    if (!r) return 'A'
    return sectionOf(r, Math.min(r.bars - 1, Math.floor(this.position() / barSec(r))))
  }

  position(): number {
    if (!this.ctx || !this.playing) return this.offset
    return Math.min(this.duration, this.ctx.currentTime - this.zero)
  }

  /** Drop the music under a narrator's voice (1 = full, ~0.22 = talk-over). */
  setBed(level: number, seconds = 0.6) {
    if (!this.ctx) return
    this.bed.gain.setTargetAtTime(level, this.ctx.currentTime, seconds / 3)
  }

  setVolume(v: number) {
    this.volume = v
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03)
  }

  async load(track: Track, at = 0, autoplay = true) {
    this.stopSession()
    this.track = track
    this.offset = Math.max(0, Math.min(at, track.duration - 0.5))
    this.ended = false
    if (autoplay) await this.play()
  }

  async play() {
    const ctx = this.ensure()
    if (ctx.state !== 'running') await ctx.resume().catch(() => undefined)
    if (!this.track || this.playing) return
    if (this.offset >= this.duration - 0.25) this.offset = 0
    this.playing = true
    this.zero = ctx.currentTime + 0.05 - this.offset
    if (this.track.recipe) this.startGenerative(this.track.recipe)
    else this.startUpload(this.track)
    if (this.timer == null) this.timer = window.setInterval(() => this.tick(), 40)
  }

  pause() {
    if (!this.playing) return
    this.offset = this.position()
    this.playing = false
    this.stopSession()
  }

  async seek(t: number) {
    const was = this.playing
    this.pause()
    this.offset = Math.max(0, Math.min(t, this.duration - 0.25))
    this.ended = false
    if (was) await this.play()
  }

  stop() {
    this.pause()
    this.offset = 0
  }

  // ------------------------------------------------------------ uploads --
  private startUpload(track: Track) {
    const ctx = this.ctx!
    const buf = this.uploads.get(track.id)
    if (!buf) { this.playing = false; return }
    const out = ctx.createGain()
    out.connect(this.bus)
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.connect(out)
    src.start(ctx.currentTime + 0.05, this.offset)
    this.src = src
    this.session = { out, music: out, duck: out, drums: out, filter: null as unknown as BiquadFilterNode, wobble: out, lfo: null as unknown as OscillatorNode, loops: [] }
  }

  // --------------------------------------------------------- generative --
  private startGenerative(r: Recipe) {
    const ctx = this.ctx!
    const out = ctx.createGain()
    out.gain.value = 0
    out.gain.setTargetAtTime(1, ctx.currentTime, 0.05)
    out.connect(this.bus)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'; filter.frequency.value = r.cutoff; filter.Q.value = 0.5
    const duck = ctx.createGain()
    const music = ctx.createGain()
    music.gain.value = 0.9
    music.connect(duck).connect(filter).connect(out)
    const drumsLp = ctx.createBiquadFilter()
    drumsLp.type = 'lowpass'; drumsLp.frequency.value = 9000
    const drums = ctx.createGain()
    drums.gain.value = r.drums
    drums.connect(drumsLp).connect(out)
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.45
    const wobble = ctx.createGain()
    wobble.gain.value = r.wobble
    lfo.connect(wobble)
    lfo.start()
    const loops: AudioBufferSourceNode[] = []
    const loop = (buf: AudioBuffer, gain: number, filt?: [BiquadFilterType, number]) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true
      const g = ctx.createGain(); g.gain.value = gain
      if (filt) { const f = ctx.createBiquadFilter(); f.type = filt[0]; f.frequency.value = filt[1]; s.connect(f).connect(g) } else s.connect(g)
      g.connect(out); s.start(); loops.push(s)
    }
    if (r.vinyl > 0) loop(this.crackle, r.vinyl * 0.9)
    if (r.rain > 0) loop(this.rainBuf, r.rain * 0.35, ['bandpass', 1400])
    this.session = { out, music, duck, drums, filter, wobble, lfo, loops }
    const bs = barSec(r)
    this.nextBar = Math.floor(this.offset / bs)
    this.nextBarTime = this.zero + this.nextBar * bs
    this.tick()
  }

  private tick() {
    if (!this.ctx || !this.track) return
    if (this.playing && this.track.recipe && this.session) {
      const r = this.track.recipe
      while (this.nextBar < r.bars && this.nextBarTime < this.ctx.currentTime + 0.35) {
        this.scheduleBar(r, this.nextBar, this.nextBarTime)
        this.nextBar++
        this.nextBarTime += barSec(r)
      }
    }
    if (this.playing && !this.ended && this.position() >= this.duration - 0.05) {
      this.ended = true
      this.playing = false
      this.offset = this.duration
      this.stopSession()
      this.onEnded?.()
    }
  }

  private scheduleBar(r: Recipe, bar: number, t0: number) {
    const ctx = this.ctx!
    const s = this.session!
    const st = stepSec(r)
    const now = ctx.currentTime
    // song-edge fades
    if (bar === r.bars - 2) s.out.gain.setTargetAtTime(0, t0, barSec(r) * 0.6)
    for (const e of barEvents(r, bar)) {
      let at = t0 + (e.t + swingOffset(r, e.t)) * st
      let dur = 'dur' in e ? e.dur * st : 0.2
      if (at < now) {
        if (!('dur' in e) || at + dur < now + 0.15) continue
        dur -= now + 0.02 - at
        at = now + 0.02
      }
      this.voice(r, e, at, dur)
    }
  }

  private voice(r: Recipe, e: Ev, at: number, dur: number) {
    const ctx = this.ctx!
    const s = this.session!
    switch (e.type) {
      case 'chord': {
        const trem = ctx.createOscillator(); trem.frequency.value = 4.2
        const tg = ctx.createGain(); tg.gain.value = r.keys === 'rhodes' ? 0.12 : r.keys === 'guitar' ? 0 : 0.03
        const g = ctx.createGain(); g.gain.value = 1
        trem.connect(tg).connect(g.gain)
        trem.start(at); trem.stop(at + dur + 0.6)
        g.connect(s.music)
        const spread = r.keys === 'guitar' ? 0.028 : 0.008
        e.notes.forEach((m, i) => this.tone(r.keys, mtof(m), at + spread * i, dur, e.vel * 0.15, g))
        break
      }
      case 'arp': this.tone(r.keys === 'pad' ? 'bell' : r.keys, mtof(e.note), at, dur, e.vel * 0.28, s.music); break
      case 'mel': this.tone(r.lead, mtof(e.note), at, dur, e.vel * 0.3, s.music); break
      case 'bass': this.tone('bass', mtof(e.note), at, dur, e.vel * 0.34, s.music); break
      case 'kick': {
        const o = ctx.createOscillator(), g = ctx.createGain()
        o.frequency.setValueAtTime(120, at); o.frequency.exponentialRampToValueAtTime(45, at + 0.12)
        g.gain.setValueAtTime(e.vel * 0.85, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.38)
        o.connect(g).connect(s.drums); o.start(at); o.stop(at + 0.4)
        s.duck.gain.setValueAtTime(1, at)
        s.duck.gain.linearRampToValueAtTime(0.66, at + 0.012)
        s.duck.gain.setTargetAtTime(1, at + 0.03, 0.09)
        break
      }
      case 'snare': {
        const n = this.noiseHit(at, 0.22, 'bandpass', 2200, e.vel * 0.42, s.drums)
        void n
        const o = ctx.createOscillator(), g = ctx.createGain()
        o.frequency.value = 185
        g.gain.setValueAtTime(e.vel * 0.22, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.12)
        o.connect(g).connect(s.drums); o.start(at); o.stop(at + 0.15)
        break
      }
      case 'hat': this.noiseHit(at, 0.05, 'highpass', 7200, e.vel * 0.22, s.drums); break
      case 'ohat': this.noiseHit(at, 0.3, 'highpass', 6500, e.vel * 0.12, s.drums); break
    }
  }

  private noiseHit(at: number, len: number, type: BiquadFilterType, freq: number, gain: number, dest: AudioNode) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 0.8
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(0.001, at + len)
    src.connect(f).connect(g).connect(dest)
    src.start(at, Math.random() * 1.5); src.stop(at + len + 0.02)
  }

  // plucked + bowed strings are pre-rendered per note with the same additive
  // formulas as api/engine/synth.py, then played as buffers (cached).
  private strings = new Map<string, AudioBuffer>()
  private stringBuf(kind: 'guitar' | 'violin', freq: number): AudioBuffer {
    const ctx = this.ctx!
    const key = kind + Math.round(freq * 10)
    const hit = this.strings.get(key)
    if (hit) return hit
    const sr = ctx.sampleRate, len = Math.floor(sr * (kind === 'guitar' ? 2.6 : 4.2))
    const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0)
    let seed = Math.round(freq * 1000) | 0
    const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return ((seed >>> 0) / 4294967296) * 2 - 1 }
    if (kind === 'guitar') {
      const H = [1, 2, 3, 4, 5, 6, 7, 8].filter((h) => h * freq < sr * 0.45)
      const w = H.map((h) => Math.abs(Math.sin(Math.PI * h * 0.18)) / h ** 1.1)
      for (let i = 0; i < len; i++) {
        const t = i / sr
        let v = 0
        for (let k = 0; k < H.length; k++) v += w[k] * Math.sin(2 * Math.PI * H[k] * freq * t) * Math.exp(-t * 0.9 * H[k])
        v += 0.25 * rnd() * Math.exp(-t * 160)
        d[i] = v * Math.min(1, t / 0.002) * Math.exp(-t * 1.2)
      }
    } else {
      const H = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((h) => h * freq < sr * 0.45)
      const w = H.map((h) => (1 / h) * (1 + 1.5 * Math.exp(-((((h * freq) - 2800) / 900) ** 2))))
      let ph = 0
      for (let i = 0; i < len; i++) {
        const t = i / sr
        const depth = 0.006 * Math.min(1, Math.max(0, (t - 0.18) / 0.3))
        ph += (2 * Math.PI * freq * (1 + depth * Math.sin(2 * Math.PI * 5.5 * t))) / sr
        let v = 0
        for (let k = 0; k < H.length; k++) v += w[k] * Math.sin(H[k] * ph)
        d[i] = (v * 0.55 + 0.02 * rnd()) * Math.min(1, t / 0.12) * Math.exp(-t * 0.35)
      }
    }
    this.strings.set(key, buf)
    return buf
  }

  private stringTone(kind: 'guitar' | 'violin', freq: number, at: number, dur: number, vel: number, dest: AudioNode) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.stringBuf(kind, freq)
    if (this.session) this.session.wobble.connect(src.detune)
    const g = ctx.createGain()
    const end = Math.min(at + dur + (kind === 'guitar' ? 0.9 : 0.3), at + src.buffer.duration - 0.02)
    g.gain.setValueAtTime(vel * (kind === 'guitar' ? 1.25 : 0.75), at)
    g.gain.setValueAtTime(vel * (kind === 'guitar' ? 1.25 : 0.75), Math.max(at, end - (kind === 'guitar' ? 0.25 : 0.3)))
    g.gain.linearRampToValueAtTime(0, end)
    src.connect(g).connect(dest)
    src.start(at); src.stop(end + 0.02)
  }

  /** Play a short phrase on one instrument — used by the instrument lineup. */
  preview(kind: string) {
    const ctx = this.ensure()
    void ctx.resume()
    const t = ctx.currentTime + 0.05
    const notes = kind === 'bass' ? [36, 43, 41, 38] : kind === 'violin' || kind === 'flute' || kind === 'bell' ? [76, 74, 72, 79] : [60, 64, 67, 71]
    const g = ctx.createGain(); g.gain.value = 0.9; g.connect(this.bus)
    if (kind === 'drums') {
      const beat = 60 / 84
      for (let i = 0; i < 8; i++) {
        const at = t + i * beat / 2 + (i % 2 ? 0.06 : 0)
        this.noiseHit(at, 0.05, 'highpass', 7200, 0.18, g)
        if (i % 4 === 0) { const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.setValueAtTime(120, at); o.frequency.exponentialRampToValueAtTime(45, at + 0.12); og.gain.setValueAtTime(0.8, at); og.gain.exponentialRampToValueAtTime(0.001, at + 0.38); o.connect(og).connect(g); o.start(at); o.stop(at + 0.4) }
        if (i % 4 === 2) this.noiseHit(at, 0.22, 'bandpass', 2200, 0.4, g)
      }
      window.setTimeout(() => { try { g.disconnect() } catch { /* noop */ } }, 5000)
      return
    }
    const sustain = kind === 'violin' || kind === 'pad' || kind === 'flute'
    notes.forEach((m, i) => this.tone(kind, mtof(m), t + i * (sustain ? 0.55 : 0.28), sustain ? 0.5 : 0.9, 0.5, g))
    window.setTimeout(() => { try { g.disconnect() } catch { /* noop */ } }, 4500)
  }

  private tone(kind: string, freq: number, at: number, dur: number, vel: number, dest: AudioNode) {
    if (kind === 'guitar' || kind === 'violin') return this.stringTone(kind, freq, at, dur, vel, dest)
    const ctx = this.ctx!
    const s = this.session
    const g = ctx.createGain()
    g.connect(dest)
    const end = at + dur + 0.35
    const oscs: OscillatorNode[] = []
    const osc = (type: OscillatorType, f: number, gain: number) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f
      if (s) s.wobble.connect(o.detune)
      const og = ctx.createGain(); og.gain.value = gain
      o.connect(og).connect(g); oscs.push(o)
      return o
    }
    let attack = 0.006, decay = 1.6
    if (kind === 'rhodes') { osc('sine', freq, 1); osc('sine', freq * 2, 0.18) }
    else if (kind === 'piano') { osc('triangle', freq, 0.8); osc('sine', freq * 2, 0.25); attack = 0.003; decay = 2.6 }
    else if (kind === 'pad') { for (const d of [-6, 0, 7]) { const o = osc('sawtooth', freq, 0.12); o.detune.value = d } attack = 0.35; decay = 0.55 }
    else if (kind === 'bell') { osc('sine', freq, 1); osc('sine', freq * 2.76, 0.32); attack = 0.002; decay = 3.2 }
    else if (kind === 'flute') {
      const o = osc('sine', freq, 1)
      const vib = ctx.createOscillator(); vib.frequency.value = 5.2
      const vg = ctx.createGain(); vg.gain.value = 9
      vib.connect(vg).connect(o.detune); vib.start(at); vib.stop(end)
      attack = 0.05; decay = 1.4
    } else { osc('sine', freq, 1); osc('triangle', freq * 2, 0.12); attack = 0.008; decay = 2.2 }
    const peak = vel
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + attack)
    g.gain.setTargetAtTime(peak * 0.0001, at + attack, 1 / decay)
    g.gain.setValueAtTime(peak * Math.exp(-dur * decay) + 1e-4, at + dur)
    g.gain.exponentialRampToValueAtTime(0.0001, end)
    for (const o of oscs) { o.start(at); o.stop(end + 0.05) }
  }

  private stopSession() {
    const s = this.session
    this.session = null
    if (this.src) { try { this.src.stop() } catch { /* already stopped */ } this.src = null }
    if (!s || !this.ctx) return
    const t = this.ctx.currentTime
    s.out.gain.cancelScheduledValues(t)
    s.out.gain.setTargetAtTime(0, t, 0.03)
    window.setTimeout(() => {
      try { s.out.disconnect() } catch { /* noop */ }
      s.loops.forEach((l) => { try { l.stop() } catch { /* noop */ } })
      try { s.lfo?.stop() } catch { /* noop */ }
    }, 200)
  }

  frequencyData(out: Uint8Array<ArrayBuffer>) {
    if (this.ctx) this.analyser.getByteFrequencyData(out)
    else out.fill(0)
  }
}

// ---------------------------------------------------------------- ambience --
export type AmbienceLayer = 'rain' | 'cafe' | 'fire' | 'vinyl' | 'wind' | 'birds'
export const AMBIENCE: { id: AmbienceLayer; label: string }[] = [
  { id: 'rain', label: 'rain on glass' }, { id: 'cafe', label: 'café murmur' }, { id: 'fire', label: 'fireplace' },
  { id: 'vinyl', label: 'vinyl crackle' }, { id: 'wind', label: 'soft wind' }, { id: 'birds', label: 'morning birds' },
]

export class Ambience {
  levels: Record<AmbienceLayer, number> = { rain: 0, cafe: 0, fire: 0, vinyl: 0, wind: 0, birds: 0 }
  private gains = {} as Record<AmbienceLayer, GainNode>
  private started = false
  private ticker: number | null = null
  constructor(private ctx: AudioContext, private dest: AudioNode, private noise: AudioBuffer, private crackle: AudioBuffer, private rain: AudioBuffer) {}

  private start() {
    if (this.started) return
    this.started = true
    const ctx = this.ctx
    const brown = makeBrown(ctx, 5)
    const layer = (id: AmbienceLayer, buf: AudioBuffer, filt: [BiquadFilterType, number, number?][], gain: number) => {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(this.dest); this.gains[id] = g
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true
      let node: AudioNode = s
      for (const [type, f, q] of filt) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; node.connect(b); node = b }
      const lg = ctx.createGain(); lg.gain.value = gain
      node.connect(lg).connect(g)
      s.start()
      return lg
    }
    layer('rain', this.rain, [['bandpass', 1500, 0.6]], 0.5)
    layer('cafe', brown, [['lowpass', 900], ['highpass', 180]], 0.55)
    layer('fire', brown, [['lowpass', 420]], 0.8)
    layer('vinyl', this.crackle, [], 1.0)
    const wind = layer('wind', this.noise, [['bandpass', 600, 0.4]], 0.25)
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08
    const lg = ctx.createGain(); lg.gain.value = 0.18
    lfo.connect(lg).connect(wind.gain); lfo.start()
    const birds = ctx.createGain(); birds.gain.value = 0; birds.connect(this.dest); this.gains.birds = birds
    this.ticker = window.setInterval(() => this.sprinkle(), 120)
  }

  private sprinkle() {
    const ctx = this.ctx, t = ctx.currentTime + 0.05
    if (this.levels.birds > 0 && Math.random() < 0.06) {
      const n = 2 + Math.floor(Math.random() * 4), base = 2600 + Math.random() * 1600
      for (let i = 0; i < n; i++) {
        const o = ctx.createOscillator(), g = ctx.createGain(), s = t + i * 0.09
        o.frequency.setValueAtTime(base, s); o.frequency.exponentialRampToValueAtTime(base * (1.25 + Math.random() * 0.3), s + 0.06)
        g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.08, s + 0.01); g.gain.exponentialRampToValueAtTime(0.001, s + 0.08)
        o.connect(g).connect(this.gains.birds); o.start(s); o.stop(s + 0.1)
      }
    }
    if (this.levels.fire > 0 && Math.random() < 0.35) this.pop(t, 0.03 + Math.random() * 0.05, 1800, 0.25 * this.levels.fire)
    if (this.levels.cafe > 0 && Math.random() < 0.025) {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.frequency.value = 2400 + Math.random() * 1800
      g.gain.setValueAtTime(0.02 * this.levels.cafe, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.5)
      o.connect(g).connect(this.dest); o.start(t); o.stop(t + 0.55)
    }
  }

  private pop(t: number, len: number, freq: number, gain: number) {
    const ctx = this.ctx
    const s = ctx.createBufferSource(); s.buffer = this.noise
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = freq
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + len)
    s.connect(f).connect(g).connect(this.dest); s.start(t, Math.random()); s.stop(t + len + 0.01)
  }

  set(id: AmbienceLayer, level: number) {
    this.start()
    this.levels[id] = level
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => undefined)
    const g = this.gains[id]
    if (g) g.gain.setTargetAtTime(level * (id === 'birds' ? 1 : 0.6), this.ctx.currentTime, 0.2)
  }
}

// ----------------------------------------------------------- noise beds --
function makeNoise(ctx: AudioContext, secs: number) {
  const b = ctx.createBuffer(1, ctx.sampleRate * secs, ctx.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return b
}
function makeBrown(ctx: AudioContext, secs: number) {
  const b = ctx.createBuffer(1, ctx.sampleRate * secs, ctx.sampleRate)
  const d = b.getChannelData(0)
  let last = 0
  for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5 }
  return b
}
function makeCrackle(ctx: AudioContext, secs: number) {
  const b = ctx.createBuffer(1, ctx.sampleRate * secs, ctx.sampleRate)
  const d = b.getChannelData(0)
  let lp = 0
  for (let i = 0; i < d.length; i++) {
    lp += 0.08 * ((Math.random() * 2 - 1) - lp)
    d[i] = lp * 0.05
    if (Math.random() < 0.00035) { const amp = 0.2 + Math.random() * 0.5; for (let k = 0; k < 40 && i + k < d.length; k++) d[i + k] += amp * Math.exp(-k / 6) * (Math.random() * 2 - 1) }
  }
  return b
}
function makeRain(ctx: AudioContext, secs: number) {
  const b = ctx.createBuffer(1, ctx.sampleRate * secs, ctx.sampleRate)
  const d = b.getChannelData(0)
  let b0 = 0, b1 = 0, b2 = 0
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1
    b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12 * (0.85 + 0.15 * Math.sin(i / ctx.sampleRate * 0.7))
    if (Math.random() < 0.0004) for (let k = 0; k < 60 && i + k < d.length; k++) d[i + k] += 0.25 * Math.exp(-k / 9) * (Math.random() * 2 - 1)
  }
  return b
}

export const player = new Player()
