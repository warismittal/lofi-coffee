"""Music theory + deterministic arrangement for generative lofi tracks.

A track is a *recipe* (bpm, key, mode, progression, groove, textures).
`bar_events(recipe, bar)` turns one bar into note/drum events. This file is
ported 1:1 to web/src/audio/arrange.ts so the browser and the server play
the same song.
"""
from __future__ import annotations

from .rng import Mulberry32, mix

SCALES = {
    "major": [0, 2, 4, 5, 7, 9, 11],
    "minor": [0, 2, 3, 5, 7, 8, 10],
    "dorian": [0, 2, 3, 5, 7, 9, 10],
}
PENTA = {"major": [0, 1, 2, 4, 5], "minor": [0, 2, 3, 4, 6], "dorian": [0, 2, 3, 4, 6]}
PROGRESSIONS = {
    "major": [[1, 4, 0, 5], [0, 5, 3, 4], [3, 4, 2, 5], [0, 2, 3, 4], [3, 2, 1, 0]],
    "minor": [[0, 3, 6, 5], [0, 5, 3, 4], [0, 6, 5, 4], [3, 4, 0, 0], [0, 2, 5, 3]],
}
# 16th-note step positions per bar.
GROOVES = [
    {"kick": [0, 10], "snare": [4, 12]},
    {"kick": [0, 7, 10], "snare": [4, 12]},
    {"kick": [0, 3, 10], "snare": [4, 12]},
    {"kick": [0, 9], "snare": [8]},  # half-time, for the sleepy stuff
    {"kick": [0, 6, 8, 14], "snare": [4, 12]},
]
KEY_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]


def degree_to_midi(root: int, mode: str, degree: int) -> int:
    s = SCALES[mode]
    return root + s[degree % 7] + 12 * (degree // 7)


def section_of(recipe: dict, bar: int) -> str:
    bars = recipe["bars"]
    if bar < 4:
        return "intro"
    if bar >= bars - 4:
        return "outro"
    body = bars - 8
    rel = bar - 4
    # A A B A shape across the body of the song.
    q = body // 4
    return "B" if 2 * q <= rel < 3 * q else "A"


def chord_for(recipe: dict, bar: int) -> list[int]:
    prog = recipe["prog"]
    deg = prog[(bar // recipe["chordBars"]) % len(prog)]
    root = recipe["root"]
    notes = [degree_to_midi(root, recipe["mode"], deg + k) for k in (0, 2, 4, 6)]
    if recipe.get("ninth"):
        notes.append(degree_to_midi(root, recipe["mode"], deg + 8))
    # Keep voicings in a narrow, smooth register.
    return [n - 12 if n > root + 19 else n for n in notes]


def bar_events(recipe: dict, bar: int) -> list[dict]:
    """All events for one bar. Times are in 16th steps (0..16)."""
    sec = section_of(recipe, bar)
    ev: list[dict] = []
    rng = Mulberry32(mix(recipe["seed"], bar))
    chord = chord_for(recipe, bar)
    energy = recipe["energy"]

    # ---- chords --------------------------------------------------------
    style = recipe["chordStyle"]
    vel = 0.5 if sec != "intro" else 0.38
    if style == "sustain" or sec in ("intro", "outro"):
        ev.append({"type": "chord", "t": 0, "dur": 16, "notes": chord, "vel": vel})
    elif style == "stab":
        for t, d in ((0, 5), (6, 3), (10, 5)):
            ev.append({"type": "chord", "t": t, "dur": d, "notes": chord, "vel": vel * (0.9 + 0.2 * rng())})
    else:  # arp
        ev.append({"type": "chord", "t": 0, "dur": 16, "notes": chord[:2], "vel": vel * 0.6})
        for i in range(8):
            n = chord[(i * 2 + bar) % len(chord)] + 12
            ev.append({"type": "arp", "t": i * 2, "dur": 2, "note": n, "vel": 0.25 + 0.1 * rng()})

    # ---- bass ----------------------------------------------------------
    if recipe["bass"] and sec != "intro":
        b = chord[0] - 12
        while b > 45:
            b -= 12
        ev.append({"type": "bass", "t": 0, "dur": 6, "note": b, "vel": 0.75})
        ev.append({"type": "bass", "t": 10, "dur": 5, "note": b if rng() < 0.7 else b + 7, "vel": 0.6})

    # ---- drums ---------------------------------------------------------
    drums_on = sec in ("A", "B") or (sec == "intro" and bar >= 2)
    if drums_on:
        g = GROOVES[recipe["groove"]]
        full = sec in ("A", "B")
        if full:
            for t in g["kick"]:
                ev.append({"type": "kick", "t": t, "vel": 0.9 if t == 0 else 0.7})
            if rng() < energy * 0.35:
                ev.append({"type": "kick", "t": 14, "vel": 0.55})
            for t in g["snare"]:
                ev.append({"type": "snare", "t": t, "vel": 0.8})
            if rng() < 0.25 + energy * 0.3:
                ev.append({"type": "snare", "t": 15, "vel": 0.22})
            # fill at the end of every 8-bar phrase
            if bar % 8 == 7 and energy > 0.5:
                for t in (13, 14, 15):
                    ev.append({"type": "snare", "t": t, "vel": 0.35 + 0.1 * (t - 13)})
        hd = recipe["hatDensity"]
        for t in range(16):
            if t % 2 == 0:
                ev.append({"type": "hat", "t": t, "vel": (0.42 if t % 4 == 0 else 0.3) * (0.85 + 0.3 * rng())})
            elif rng() < hd:
                ev.append({"type": "hat", "t": t, "vel": 0.16 + 0.1 * rng()})
        if full and rng() < 0.2 + energy * 0.2:
            ev.append({"type": "ohat", "t": 14, "vel": 0.28})

    # ---- melody (repeats in 4-bar phrases so it sounds written) --------
    if sec in ("A", "B"):
        phrase = (bar - 4) % 4
        mseed = mix(recipe["seed"] + (7919 if sec == "B" else 0), phrase)
        mr = Mulberry32(mseed)
        dens = recipe["melDensity"] * (1.25 if sec == "B" else 1.0)
        pent = PENTA[recipe["mode"]]
        idx = mr.int(len(pent))
        t = 0
        while t < 16:
            if mr() < dens:
                idx = max(0, min(len(pent) * 2 - 1, idx + mr.pick([-2, -1, -1, 1, 1, 2, 0])))
                deg = pent[idx % len(pent)] + 7 * (idx // len(pent))
                note = degree_to_midi(recipe["root"] + 12, recipe["mode"], deg)
                dur = mr.pick([2, 2, 3, 4])
                ev.append({"type": "mel", "t": t, "dur": dur, "note": note, "vel": 0.32 + 0.12 * mr()})
                t += dur
            else:
                t += 2
    ev.sort(key=lambda e: e["t"])
    return ev


def step_seconds(recipe: dict) -> float:
    return 60.0 / recipe["bpm"] / 4.0


def bar_seconds(recipe: dict) -> float:
    return step_seconds(recipe) * 16


def duration_seconds(recipe: dict) -> float:
    return bar_seconds(recipe) * recipe["bars"]


def swing_offset(recipe: dict, t: float) -> float:
    """Delay applied to off-beat 16ths, in steps."""
    return recipe["swing"] * 0.6 if int(t) % 2 == 1 else 0.0


def key_name(recipe: dict) -> str:
    return f"{KEY_NAMES[recipe['root'] % 12]} {recipe['mode']}"
