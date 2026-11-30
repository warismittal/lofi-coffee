"""Offline lofi renderer (numpy). Mirrors the WebAudio synth in the browser.

Used to (1) let the DSP 'ears' actually listen to every catalog track and
(2) serve downloadable WAV files from the API.
"""
from __future__ import annotations

import io
import wave

import numpy as np
from scipy.signal import butter, lfilter

from . import music


def mtof(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


GUITAR_W = [abs(np.sin(np.pi * h * 0.18)) / h ** 1.1 for h in range(1, 9)]


def violin_weight(h: int, freq: float) -> float:
    return (1.0 / h) * (1 + 1.5 * np.exp(-(((h * freq) - 2800) / 900) ** 2))


def _env(n: int, sr: int, attack: float, decay: float) -> np.ndarray:
    t = np.arange(n) / sr
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    return a * np.exp(-t * decay)


def _tone(kind: str, freq: float, dur: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    n = int((dur + 0.35) * sr)
    t = np.arange(n) / sr
    if kind == "rhodes":
        env = _env(n, sr, 0.006, 1.6)
        s = np.sin(2 * np.pi * freq * t) + 0.22 * np.sin(2 * np.pi * 2 * freq * t) * np.exp(-t * 6)
        s *= 1 + 0.12 * np.sin(2 * np.pi * 4.2 * t)
    elif kind == "piano":
        env = _env(n, sr, 0.003, 2.6)
        s = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * 2 * freq * t) * np.exp(-t * 4) + 0.12 * np.sin(2 * np.pi * 3 * freq * t) * np.exp(-t * 7)
    elif kind == "pad":
        env = _env(n, sr, 0.35, 0.55)
        s = sum(np.sin(2 * np.pi * freq * (1 + d) * t) for d in (-0.004, 0.0, 0.005)) / 2
        s += 0.15 * np.sin(2 * np.pi * 2 * freq * t)
    elif kind == "bell":
        env = _env(n, sr, 0.002, 3.2)
        s = np.sin(2 * np.pi * freq * t) + 0.4 * np.sin(2 * np.pi * 2.76 * freq * t) * np.exp(-t * 5)
    elif kind == "flute":
        env = _env(n, sr, 0.04, 1.4)
        s = np.sin(2 * np.pi * freq * t + 0.4 * np.sin(2 * np.pi * 5.2 * t)) + 0.05 * rng.standard_normal(n)
    elif kind == "guitar":
        # plucked nylon string: harmonic series, upper partials die first,
        # pluck point at 18% of the string, a tiny noise transient on the attack
        env = _env(n, sr, 0.002, 1.2)
        s = np.zeros(n)
        for h in range(1, 9):
            if h * freq > sr * 0.45:
                break
            s += GUITAR_W[h - 1] * np.sin(2 * np.pi * h * freq * t) * np.exp(-t * (0.9 * h))
        s += 0.25 * rng.standard_normal(n) * np.exp(-t * 160)
    elif kind == "violin":
        # bowed string: bright harmonics with a body formant, vibrato that
        # blooms in after the bow settles, a little bow hiss
        env = _env(n, sr, 0.12, 0.35)
        depth = 0.006 * np.clip((t - 0.18) / 0.3, 0, 1)
        inst = freq * (1 + depth * np.sin(2 * np.pi * 5.5 * t))
        ph = 2 * np.pi * np.cumsum(inst) / sr
        s = np.zeros(n)
        for h in range(1, 11):
            if h * freq > sr * 0.45:
                break
            s += violin_weight(h, freq) * np.sin(h * ph)
        s = s * 0.55 + 0.02 * rng.standard_normal(n)
    elif kind == "bass":
        env = _env(n, sr, 0.008, 2.2)
        s = np.sin(2 * np.pi * freq * t) + 0.18 * np.sin(2 * np.pi * 2 * freq * t)
    else:
        raise ValueError(kind)
    # release so notes end smoothly where the score says
    rel = np.clip((dur + 0.35 - t) / 0.35, 0, 1)
    return (s * env * rel).astype(np.float32)


def _kick(sr: int) -> np.ndarray:
    n = int(0.35 * sr)
    t = np.arange(n) / sr
    f = 45 + 75 * np.exp(-t * 32)
    ph = 2 * np.pi * np.cumsum(f) / sr
    return (np.sin(ph) * np.exp(-t * 9)).astype(np.float32)


def _noise_hit(sr: int, dur: float, decay: float, band: tuple[float, float], rng) -> np.ndarray:
    n = int(dur * sr)
    t = np.arange(n) / sr
    lo = min(band[0], sr * 0.40) / (sr / 2)
    hi = min(band[1], sr * 0.49) / (sr / 2)
    b, a = butter(2, [lo, hi], btype="band") if lo < hi * 0.92 else butter(2, lo, btype="high")
    return (lfilter(b, a, rng.standard_normal(n)) * np.exp(-t * decay)).astype(np.float32)


def _snare(sr: int, rng) -> np.ndarray:
    n = int(0.25 * sr)
    t = np.arange(n) / sr
    body = 0.5 * np.sin(2 * np.pi * 185 * t) * np.exp(-t * 28)
    return (_noise_hit(sr, 0.25, 22, (1200, 5200), rng) * 1.4 + body).astype(np.float32)


def render(recipe: dict, sr: int = 22050, start_bar: int = 0, n_bars: int | None = None,
           ambience: bool = True) -> np.ndarray:
    """Render bars [start_bar, start_bar + n_bars) to a mono float32 signal."""
    bars = recipe["bars"] if n_bars is None else n_bars
    step = music.step_seconds(recipe)
    total = int((bars * 16 * step + 1.0) * sr)
    music_bus = np.zeros(total, np.float32)
    drum_bus = np.zeros(total, np.float32)
    duck = np.ones(total, np.float32)
    rng = np.random.default_rng(recipe["seed"])
    kick, snare = _kick(sr), _snare(sr, rng)
    hat = _noise_hit(sr, 0.06, 70, (6500, 10500), rng)
    ohat = _noise_hit(sr, 0.3, 9, (6000, 10500), rng)
    keys = recipe["keys"]
    lead = recipe["lead"]

    def add(buf, sig, at, gain):
        i = int(at * sr)
        if i >= len(buf):
            return
        j = min(len(buf), i + len(sig))
        buf[i:j] += sig[: j - i] * gain

    for k in range(bars):
        bar = start_bar + k
        if bar >= recipe["bars"]:
            break
        t0 = k * 16 * step
        for e in music.bar_events(recipe, bar):
            at = t0 + (e["t"] + music.swing_offset(recipe, e["t"])) * step
            ty = e["type"]
            if ty == "chord":
                for i, m in enumerate(e["notes"]):
                    add(music_bus, _tone(keys, mtof(m), e["dur"] * step, sr, rng), at + (0.028 if keys == "guitar" else 0.008) * i, e["vel"] * 0.16)
            elif ty == "arp":
                add(music_bus, _tone("bell" if keys == "pad" else keys, mtof(e["note"]), e["dur"] * step, sr, rng), at, e["vel"] * 0.3)
            elif ty == "bass":
                add(music_bus, _tone("bass", mtof(e["note"]), e["dur"] * step, sr, rng), at, e["vel"] * 0.34)
            elif ty == "mel":
                add(music_bus, _tone(lead, mtof(e["note"]), e["dur"] * step, sr, rng), at, e["vel"] * 0.32)
            elif ty == "kick":
                add(drum_bus, kick, at, e["vel"] * 0.8 * recipe["drums"])
                i = int(at * sr)
                n = min(len(duck) - i, int(0.25 * sr))
                if n > 0:
                    duck[i:i + n] = np.minimum(duck[i:i + n], 1 - 0.35 * np.exp(-np.arange(n) / sr * 12))
            elif ty == "snare":
                add(drum_bus, snare, at, e["vel"] * 0.32 * recipe["drums"])
            elif ty == "hat":
                add(drum_bus, hat, at, e["vel"] * 0.22 * recipe["drums"])
            elif ty == "ohat":
                add(drum_bus, ohat, at, e["vel"] * 0.12 * recipe["drums"])

    cutoff = recipe["cutoff"]
    b, a = butter(2, min(cutoff / (sr / 2), 0.99), btype="low")
    music_bus = lfilter(b, a, music_bus * duck).astype(np.float32)
    b, a = butter(1, min(9000 / (sr / 2), 0.99), btype="low")
    drum_bus = lfilter(b, a, drum_bus).astype(np.float32)
    out = music_bus + drum_bus

    if ambience:
        if recipe["vinyl"] > 0:
            hiss = lfilter(*butter(1, min(4000 / (sr / 2), 0.99), btype="low"), rng.standard_normal(total)).astype(np.float32)
            crackle = (rng.random(total) < 0.0009 * (0.5 + recipe["vinyl"])).astype(np.float32) * rng.uniform(0.2, 1, total).astype(np.float32)
            out += recipe["vinyl"] * (0.03 * hiss + 0.35 * crackle)
        if recipe.get("rain", 0) > 0:
            r = lfilter(*butter(2, [700 / (sr / 2), min(6000 / (sr / 2), 0.99)], btype="band"), rng.standard_normal(total)).astype(np.float32)
            lfo = 0.75 + 0.25 * np.sin(2 * np.pi * 0.13 * np.arange(total) / sr)
            out += recipe["rain"] * 0.09 * r * lfo

    # fade in/out at the song edges, soft-clip, normalise
    fade = int(1.5 * sr)
    if start_bar == 0:
        out[:fade] *= np.linspace(0, 1, fade)
    if start_bar + bars >= recipe["bars"]:
        out[-fade:] *= np.linspace(1, 0, fade)
    out = np.tanh(out * 1.6)
    peak = float(np.max(np.abs(out))) or 1.0
    return (out / peak * 0.89).astype(np.float32)


def to_wav_bytes(signal: np.ndarray, sr: int) -> bytes:
    pcm = (np.clip(signal, -1, 1) * 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()
