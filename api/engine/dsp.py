"""The 'ears': audio feature extraction with plain numpy.

Same maths as web/src/brain/ears.ts. Measures loudness, brightness,
onset rate, tempo (onset autocorrelation), key/mode (Krumhansl profiles)
and texture (spectral flatness), then maps them into the taste space.
"""
from __future__ import annotations

import io
import wave

import numpy as np

from .space import DIMS, clamp01

KRUMHANSL_MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
KRUMHANSL_MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
KEYS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
TARGET_SR = 11025
FRAME, HOP = 1024, 512


def read_wav(data: bytes) -> tuple[np.ndarray, int]:
    with wave.open(io.BytesIO(data), "rb") as w:
        sr, ch, width, n = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()
        raw = w.readframes(n)
    if width == 2:
        x = np.frombuffer(raw, "<i2").astype(np.float32) / 32768
    elif width == 1:
        x = (np.frombuffer(raw, np.uint8).astype(np.float32) - 128) / 128
    elif width == 4:
        x = np.frombuffer(raw, "<i4").astype(np.float32) / 2147483648
    else:
        raise ValueError("unsupported WAV sample width")
    if ch > 1:
        x = x.reshape(-1, ch).mean(axis=1)
    return x, sr


def resample(x: np.ndarray, sr: int, target: int = TARGET_SR) -> np.ndarray:
    if sr == target:
        return x
    n = int(len(x) * target / sr)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)


def _frames(x: np.ndarray) -> np.ndarray:
    if len(x) < FRAME:
        x = np.pad(x, (0, FRAME - len(x)))
    n = 1 + (len(x) - FRAME) // HOP
    idx = np.arange(FRAME)[None, :] + HOP * np.arange(n)[:, None]
    return x[idx] * np.hanning(FRAME)[None, :]


def analyze(x: np.ndarray, sr: int) -> dict:
    """Return raw measurements + a taste-space vector for any mono signal."""
    x = resample(np.asarray(x, np.float32), sr)
    sr = TARGET_SR
    if len(x) > sr * 90:  # analyse the middle 90 s, like a person skimming
        mid = len(x) // 2
        x = x[mid - sr * 45: mid + sr * 45]
    fr = _frames(x)
    mag = np.abs(np.fft.rfft(fr, axis=1)) + 1e-9
    freqs = np.fft.rfftfreq(FRAME, 1 / sr)

    rms = np.sqrt(np.mean(fr ** 2, axis=1))
    loud = float(np.sqrt(np.mean(rms ** 2)))
    centroid = float(np.sum(mag * freqs, axis=1).mean() / np.sum(mag, axis=1).mean())
    flatness = float(np.mean(np.exp(np.mean(np.log(mag), axis=1)) / np.mean(mag, axis=1)))

    # onset envelope: positive spectral flux
    flux = np.maximum(0, np.diff(np.log1p(mag), axis=0)).sum(axis=1)
    flux = flux - np.convolve(flux, np.ones(16) / 16, mode="same")
    flux = np.maximum(flux, 0)
    fps = sr / HOP
    thr = flux.mean() + flux.std()
    onsets = int(np.sum((flux[1:-1] > thr) & (flux[1:-1] >= flux[:-2]) & (flux[1:-1] >= flux[2:])))
    onset_rate = onsets / max(1e-6, len(x) / sr)

    # tempo: autocorrelation of the onset envelope between 60 and 140 bpm
    env = flux - flux.mean()
    ac = np.correlate(env, env, mode="full")[len(env) - 1:]
    lags = np.arange(len(ac))
    bpm_of_lag = 60 * fps / np.maximum(lags, 1)
    ok = (bpm_of_lag >= 60) & (bpm_of_lag <= 140)
    if ok.any() and ac[0] > 0:
        weights = np.exp(-0.5 * (np.log2(bpm_of_lag / 85) / 0.5) ** 2)  # lofi prior around 85 bpm
        best = lags[ok][np.argmax(ac[ok] * weights[ok])]
        tempo = float(60 * fps / best)
        tempo_conf = float(ac[best] / ac[0])
    else:
        tempo, tempo_conf = 85.0, 0.0

    # chroma + key: longer frames for pitch resolution, whitened so noise
    # (hats, vinyl, rain) does not drown the harmony
    cf = 4096 if len(x) >= 4096 else FRAME
    n = 1 + (len(x) - cf) // (cf // 2)
    idx = np.arange(cf)[None, :] + (cf // 2) * np.arange(max(n, 1))[:, None]
    cmag = np.abs(np.fft.rfft(x[idx] * np.hanning(cf)[None, :], axis=1))
    cfreq = np.fft.rfftfreq(cf, 1 / sr)
    logm = np.log1p(cmag * 50)
    k = 31
    pad = np.pad(logm, ((0, 0), (k // 2, k // 2)), mode="edge")
    floor = np.stack([pad[:, i:i + logm.shape[1]] for i in range(0, k, 3)], 0).mean(0)
    peaks = np.maximum(logm - floor, 0)
    sel = (cfreq > 120) & (cfreq < 1800)
    pcs = ((np.round(12 * np.log2(cfreq[sel] / 440.0)) + 9) % 12).astype(int)
    spec = peaks[:, sel].mean(axis=0)
    chroma = np.bincount(pcs, weights=spec, minlength=12)
    chroma = chroma / (chroma.sum() or 1)
    best = (-2.0, 0, "major")
    for root in range(12):
        for name, prof in (("major", KRUMHANSL_MAJOR), ("minor", KRUMHANSL_MINOR)):
            r = float(np.corrcoef(chroma, np.roll(prof, root))[0, 1])
            if r > best[0]:
                best = (r, root, name)
    key_conf, key_root, mode = best

    raw = {
        "loudness": round(loud, 4),
        "centroid_hz": round(centroid, 1),
        "flatness": round(flatness, 4),
        "onset_rate": round(onset_rate, 3),
        "tempo_bpm": round(tempo, 1),
        "tempo_confidence": round(tempo_conf, 3),
        "key": f"{KEYS[key_root]} {mode}",
        "key_confidence": round(key_conf, 3),
        "duration_s": round(len(x) / sr, 1),
    }
    return {"raw": raw, "vector": to_taste(raw)}


def to_taste(raw: dict) -> dict:
    """Map measurements into the 0..1 taste space (calibrated on lofi)."""
    density = clamp01((raw["onset_rate"] - 0.4) / 2.5)
    energy = clamp01((raw["loudness"] - 0.07) / 0.20) * 0.55 + density * 0.45
    tempo = clamp01((raw["tempo_bpm"] - 60) / 50)
    warmth = clamp01(1 - (raw["centroid_hz"] - 900) / 1800)
    dust = clamp01((raw["flatness"] - 0.2) / 0.5)
    mode_major = raw["key"].endswith("major")
    valence = clamp01((0.62 if mode_major else 0.34) + (tempo - 0.5) * 0.15 + (energy - 0.5) * 0.1)
    v = {"energy": energy, "valence": valence, "tempo": tempo, "warmth": warmth, "density": density, "dust": dust}
    return {k: round(v[k], 4) for k in DIMS}
