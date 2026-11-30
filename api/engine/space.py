"""The shared 'taste space' every part of Lofi Coffee speaks.

Every track, prompt, photo and listener lives in the same six-dimensional
space, so the ears (DSP), the language model (NLP), the eyes (CV) and the
brain (bandit) can all talk to each other.
"""
from __future__ import annotations

import math
from typing import Iterable

import numpy as np

DIMS: list[str] = ["energy", "valence", "tempo", "warmth", "density", "dust"]
NDIM = len(DIMS)

# (low end, high end) words used in every explanation the app writes.
DIM_WORDS: dict[str, tuple[str, str]] = {
    "energy": ("calm", "high-energy"),
    "valence": ("moody", "bright"),
    "tempo": ("slow", "fast"),
    "warmth": ("cool-toned", "warm"),
    "density": ("sparse", "busy"),
    "dust": ("clean", "dusty"),
}

CONTEXTS: list[str] = ["morning", "afternoon", "evening", "late_night"]
CONTEXT_WORDS = {
    "morning": "in the morning",
    "afternoon": "in the afternoon",
    "evening": "in the evening",
    "late_night": "late at night",
}


def context_of(hour: int) -> str:
    """Map a local hour (0-23) to one of four listening contexts."""
    h = int(hour) % 24
    if 5 <= h < 12:
        return "morning"
    if 12 <= h < 17:
        return "afternoon"
    if 17 <= h < 22:
        return "evening"
    return "late_night"


def clamp01(x: float) -> float:
    return 0.0 if x < 0 else 1.0 if x > 1 else float(x)


def to_vec(d: dict | Iterable[float]) -> np.ndarray:
    if isinstance(d, dict):
        return np.array([float(d.get(k, 0.5)) for k in DIMS], dtype=float)
    return np.asarray(list(d), dtype=float)


def to_dict(v: Iterable[float]) -> dict[str, float]:
    return {k: round(float(x), 4) for k, x in zip(DIMS, v)}


def similarity(a: np.ndarray, b: np.ndarray, mask: np.ndarray | None = None) -> float:
    """1 = identical, 0 = opposite corners of the space."""
    w = np.ones(NDIM) if mask is None else np.asarray(mask, dtype=float)
    if w.sum() <= 0:
        return 0.0
    d = math.sqrt(float(np.sum(w * (a - b) ** 2)) / float(w.sum()))
    return 1.0 - d


def describe(v: np.ndarray, threshold: float = 0.17, limit: int = 2) -> list[str]:
    """Words for the dimensions furthest from neutral, e.g. ['warm', 'slow']."""
    dev = [(abs(x - 0.5), k, x) for k, x in zip(DIMS, v)]
    dev.sort(reverse=True)
    out = []
    for d, k, x in dev:
        if d < threshold or len(out) >= limit:
            break
        out.append(DIM_WORDS[k][1] if x > 0.5 else DIM_WORDS[k][0])
    return out
