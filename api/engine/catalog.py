"""The Lofi Coffee catalog: 12 artists x 4 generative tracks.

`build()` designs a recipe for every track, renders a 16-bar excerpt with the
numpy synth, lets the DSP ears listen to it, and blends what the ears heard
with the intended vibe. Output: shared/catalog.json (read by API and web).
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import numpy as np

from . import dsp, music, synth
from .rng import Mulberry32, fnv1a
from .space import DIMS, clamp01

ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = ROOT / "shared" / "catalog.json"

#            name, album, vibe target (E,V,T,W,D,Dust), tags, motif, palette, titles
ARTISTS = [
    ("sleepy barista", "second cup", (0.35, 0.58, 0.40, 0.82, 0.40, 0.50), ["cafe", "cozy", "morning"], "cup",
     ["#2b1d16", "#8a5a3b", "#e9d6bf"], ["oat milk mornings", "second cup", "steam on the window", "tip jar lullaby"]),
    ("rain on tin", "gray sundays", (0.24, 0.30, 0.30, 0.50, 0.30, 0.72), ["rainy", "sad", "cozy"], "rain",
     ["#1c2330", "#4d5b70", "#a9c4e8"], ["puddle diary", "umbrella for one", "gray sunday", "drizzle & dial tone"]),
    ("tokyo 2am", "konbini glow", (0.42, 0.34, 0.46, 0.24, 0.52, 0.38), ["night", "city"], "city",
     ["#16131f", "#4a3f4b", "#e7b6cb"], ["last train home", "konbini glow", "neon puddles", "shibuya after hours"]),
    ("matcha minds", "deep work drip", (0.30, 0.56, 0.50, 0.50, 0.18, 0.28), ["study", "focus"], "leaf",
     ["#0f1c16", "#2e6b4a", "#cfe3c8"], ["flashcards & fog", "library hum", "highlighter haze", "deep work drip"]),
    ("golden hour club", "rooftop polaroids", (0.52, 0.82, 0.56, 0.86, 0.50, 0.34), ["sunset", "happy", "summer"], "sun",
     ["#3a1610", "#d9773b", "#f6d28b"], ["orange soda sky", "rooftop polaroid", "bike ride home", "sunburnt cassettes"]),
    ("velvet static", "attic letters", (0.34, 0.46, 0.36, 0.66, 0.44, 0.90), ["nostalgic", "vintage"], "cassette",
     ["#231a1f", "#806c79", "#f0d9e4"], ["grandma's radio", "vhs summers", "attic letters", "warped vinyl waltz"]),
    ("cloud nine collective", "floating on 4am", (0.18, 0.66, 0.24, 0.42, 0.14, 0.24), ["dreamy", "sleep"], "moon",
     ["#141a2b", "#5d6f9a", "#dfe7f7"], ["pillow fort", "floating on 4am", "moonlit laundry", "soft focus"]),
    ("lime soda club", "main character", (0.80, 0.76, 0.86, 0.52, 0.76, 0.18), ["hype", "workout", "summer"], "spark",
     ["#10230f", "#7ac943", "#effad3"], ["main character stride", "it's giving", "summer delulu", "lime green energy"]),
    ("paper hearts", "unsent", (0.30, 0.14, 0.34, 0.56, 0.34, 0.56), ["heartbreak", "sad", "night"], "heart",
     ["#2a0a10", "#7a0a1a", "#c1a0ac"], ["unsent texts", "read at 2:14", "your hoodie still", "cold coffee"]),
    ("neon arcade", "high score heart", (0.70, 0.56, 0.76, 0.20, 0.80, 0.20), ["neon", "gaming", "night"], "grid",
     ["#0d0f24", "#5b3fd0", "#7cf3d6"], ["pixel rain", "high score heart", "synth & sugar", "level 99 chill"]),
    ("forest floor", "dew point", (0.24, 0.72, 0.34, 0.62, 0.24, 0.30), ["morning", "nature", "calm"], "tree",
     ["#132015", "#5c8a4f", "#e7efcf"], ["dew point", "mossy steps", "birdsong buffer", "sunrise stretch"]),
    ("late shift trio", "booth 3", (0.46, 0.50, 0.46, 0.72, 0.66, 0.46), ["jazzy", "night", "cafe"], "sax",
     ["#1d1410", "#9a6b3f", "#e9c9a0"], ["diner booth 3", "espresso & sax", "closing time keys", "brushes on snare"]),
]


# the band: which instruments each artist actually plays (None = let the vibe decide)
INSTRUMENTS = {
    "sleepy barista": ("rhodes", "flute"),
    "rain on tin": ("piano", "violin"),
    "tokyo 2am": (None, "bell"),
    "matcha minds": ("piano", None),
    "golden hour club": ("guitar", "bell"),
    "velvet static": (None, "violin"),
    "cloud nine collective": ("pad", "violin"),
    "lime soda club": (None, None),
    "paper hearts": ("guitar", "violin"),
    "neon arcade": ("pad", "bell"),
    "forest floor": ("guitar", "flute"),
    "late shift trio": ("rhodes", "violin"),
}


# what each artist releases on: tape hiss, CD shine, or vinyl warmth
FORMATS = {
    "sleepy barista": "cassette", "rain on tin": "cassette", "tokyo 2am": "cd", "matcha minds": "cd",
    "golden hour club": "cassette", "velvet static": "vinyl", "cloud nine collective": "cd",
    "lime soda club": "cd", "paper hearts": "cassette", "neon arcade": "cd", "forest floor": "vinyl",
    "late shift trio": "vinyl",
}


def design_recipe(target: np.ndarray, seed: int, tags: list[str], inst: tuple | None = None) -> dict:
    r = Mulberry32(seed)
    e, v, t, w, d, dust = (float(x) for x in target)
    mode = "major" if v > 0.58 else ("dorian" if v > 0.42 else "minor")
    prog = r.pick(music.PROGRESSIONS["major" if mode == "major" else "minor"])
    groove = 3 if e < 0.3 else r.pick([0, 1, 2] + ([4, 4] if e > 0.65 else []))
    if d < 0.3:
        style = "sustain"
    elif d > 0.62:
        style = "stab"
    elif w < 0.38:
        style = "arp"
    else:
        style = r.pick(["sustain", "stab"])
    bpm = int(round(64 + t * 36))
    bar_sec = 60 / bpm * 4
    target_len = 135 + r() * 55
    bars = max(32, int(round(target_len / bar_sec / 4)) * 4)
    return {
        "seed": seed,
        "bpm": bpm,
        "root": 48 + r.int(8),
        "mode": mode,
        "prog": prog,
        "chordBars": 2 if t < 0.35 else 1,
        "ninth": r() < 0.6,
        "chordStyle": style,
        "keys": (inst and inst[0]) or ("rhodes" if w > 0.62 else ("pad" if w < 0.38 else "piano")),
        "lead": (inst and inst[1]) or ("flute" if w > 0.55 else "bell"),
        "bass": e > 0.2 or r() < 0.5,
        "groove": groove,
        "energy": round(float(e), 3),
        "drums": round(0.55 + 0.45 * float(e), 3),
        "hatDensity": round(0.08 + 0.5 * float(d), 3),
        "melDensity": round(0.18 + 0.42 * float(d), 3),
        "swing": round(0.15 + 0.35 * (1 - float(e)), 3),
        "cutoff": int(1500 + (1 - w) * 2800),
        "vinyl": round(0.05 + 0.3 * float(dust), 3),
        "wobble": round(2 + 10 * float(dust), 2),
        "rain": 0.55 if "rainy" in tags else 0.0,
        "bars": bars,
    }


def build(listen: bool = True) -> list[dict]:
    tracks = []
    n = 0
    for ai, (artist, album, base, tags, motif, palette, titles) in enumerate(ARTISTS):
        for ti, title in enumerate(titles):
            n += 1
            seed = fnv1a(f"{artist}/{title}")
            jit = Mulberry32(seed ^ 0xA5A5)
            target = np.array([clamp01(b + (jit() - 0.5) * 0.16) for b in base])
            recipe = design_recipe(target, seed, tags, INSTRUMENTS.get(artist))
            measured, heard = None, None
            if listen:
                sig = synth.render(recipe, sr=11025, start_bar=4, n_bars=16)
                res = dsp.analyze(sig, 11025)
                measured, heard = res["raw"], np.array([res["vector"][k] for k in DIMS])
                feats = 0.68 * target + 0.32 * heard
            else:
                feats = target
            tracks.append({
                "id": f"t{n:02d}",
                "title": title,
                "artist": artist,
                "artistId": f"a{ai + 1:02d}",
                "album": album,
                "duration": round(music.duration_seconds(recipe), 2),
                "key": music.key_name(recipe),
                "recipe": recipe,
                "features": {k: round(float(x), 3) for k, x in zip(DIMS, feats)},
                "intended": {k: round(float(x), 3) for k, x in zip(DIMS, target)},
                "measured": measured,
                "tags": tags,
                "motif": motif,
                "format": FORMATS[artist],
                "palette": palette,
            })
    return tracks


def write(path: Path = CATALOG_PATH) -> list[dict]:
    tracks = build()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"version": 1, "dims": DIMS, "tracks": tracks}, indent=1))
    return tracks


@lru_cache(maxsize=1)
def load() -> list[dict]:
    return json.loads(CATALOG_PATH.read_text())["tracks"]


def by_id() -> dict[str, dict]:
    return {t["id"]: t for t in load()}
