"""Brew Report (our 'Wrapped') and the Taste Map (PCA)."""
from __future__ import annotations

import json
from collections import Counter
from functools import lru_cache
from pathlib import Path

import numpy as np

from .brain import Brain, feats
from .space import CONTEXTS, DIMS, describe, similarity

COFFEE_PATH = Path(__file__).resolve().parents[2] / "shared" / "coffee.json"


@lru_cache(maxsize=1)
def coffee() -> dict:
    return json.loads(COFFEE_PATH.read_text(encoding="utf-8"))


def persona(peaks: dict) -> dict:
    v = np.array([peaks[k] for k in DIMS])
    best = max(coffee()["orders"], key=lambda o: similarity(v, np.array(o["vector"])))
    return {"name": best["persona"], "emoji": best["emoji"], "blurb": best["blurb"], "order": best["label"]}


def brew_report(brain: Brain, tracks: list[dict], ctx: str) -> dict:
    by_id = {t["id"]: t for t in tracks}
    ev = [e for e in brain.events if e["track_id"] in by_id]
    plays = [e for e in ev if e["type"] == "play"]
    completes = [e for e in ev if e["type"] == "complete"]
    skips = [e for e in ev if e["type"] == "skip"]
    early = [e for e in skips if e["position"] < 30]
    seconds = sum(e["duration"] for e in completes) + sum(e["position"] for e in skips)
    score: Counter = Counter()
    for e in ev:
        score[e["track_id"]] += {"complete": 2, "like": 3, "replay": 2, "play": 1, "skip": -1}.get(e["type"], 0)
    top_tracks = [tid for tid, s in score.most_common(5) if s > 0]
    artists: Counter = Counter()
    for tid in top_tracks + [e["track_id"] for e in completes]:
        artists[by_id[tid]["artist"]] += 1
    ctx_counts = Counter(e["ctx"] for e in plays)
    finished = [feats(by_id[e["track_id"]]) for e in completes] or [feats(by_id[e["track_id"]]) for e in plays]
    mood = {k: round(float(np.mean([f[i] for f in finished])), 3) for i, k in enumerate(DIMS)} if finished else None
    wild = [e for e in plays if e.get("exploring")]
    wild_ok = sum(1 for e in wild if any(c["track_id"] == e["track_id"] and c["t"] >= e["t"] for c in completes))
    peaks = brain.peaks(ctx)
    return {
        "minutes": round(seconds / 60, 1),
        "plays": len(plays),
        "completes": len(completes),
        "skips": len(skips),
        "early_skips": len(early),
        "skip_rate": round(len(skips) / len(plays), 3) if plays else 0.0,
        "likes": len(brain.liked),
        "top_tracks": top_tracks,
        "top_artists": [a for a, _ in artists.most_common(3)],
        "contexts": {c: ctx_counts.get(c, 0) for c in CONTEXTS},
        "mood": mood,
        "mood_words": describe(np.array([mood[k] for k in DIMS])) if mood else [],
        "persona": persona(peaks),
        "peaks": peaks,
        "evolution": [{"n": h["n"], **h["peaks"]} for h in brain.history[-60:]],
        "wildcards": {"offered": len(wild), "kept": wild_ok},
        "learned": brain.updates,
    }


def taste_map(tracks: list[dict], peaks: dict | None = None) -> dict:
    X = np.array([feats(t) for t in tracks])
    mu = X.mean(0)
    U, S, Vt = np.linalg.svd(X - mu, full_matrices=False)
    comps = Vt[:2]
    # make each axis point toward its strongest positive loading for readable labels
    for i in range(2):
        if comps[i][np.argmax(np.abs(comps[i]))] < 0:
            comps[i] = -comps[i]
    P = (X - mu) @ comps.T
    scale = np.abs(P).max(0)
    scale[scale == 0] = 1
    P = P / scale
    axes = []
    for i in range(2):
        order = np.argsort(-np.abs(comps[i]))[:2]
        axes.append({"label": " + ".join(DIMS[j] for j in order), "loadings": dict(zip(DIMS, comps[i].round(3).tolist()))})
    you = None
    if peaks:
        p = (np.array([peaks[k] for k in DIMS]) - mu) @ comps.T / scale
        you = [round(float(p[0]), 4), round(float(p[1]), 4)]
    var = (S ** 2) / np.sum(S ** 2)
    return {"points": [{"track_id": t["id"], "x": round(float(p[0]), 4), "y": round(float(p[1]), 4)} for t, p in zip(tracks, P)],
            "axes": axes, "you": you, "explained": [round(float(v), 3) for v in var[:2]]}
