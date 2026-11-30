"""Deterministic RNG that matches web/src/brain/rng.ts bit for bit.

Both the browser synth and the Python renderer derive every drum hit and
melody note from these functions, so a track id always sounds the same.
"""
from __future__ import annotations

M32 = 0xFFFFFFFF


def imul(a: int, b: int) -> int:
    return (a * b) & M32


def fnv1a(text: str) -> int:
    h = 0x811C9DC5
    for ch in text.encode("utf-8"):
        h ^= ch
        h = imul(h, 0x01000193)
    return h & M32


def mix(seed: int, n: int) -> int:
    return (seed ^ imul(n + 1, 0x9E3779B1)) & M32


class Mulberry32:
    def __init__(self, seed: int):
        self.a = seed & M32

    def __call__(self) -> float:
        self.a = (self.a + 0x6D2B79F5) & M32
        t = self.a
        t = imul(t ^ (t >> 15), t | 1)
        t = ((t + imul(t ^ (t >> 7), t | 61)) & M32) ^ t
        return ((t ^ (t >> 14)) & M32) / 4294967296.0

    def int(self, n: int) -> int:
        return int(self() * n)

    def pick(self, seq):
        return seq[self.int(len(seq))]
