"""Story engine: turns a handful of tracks into a narrated radio episode.

An episode is a little piece of second-person fiction (a place, a time, the
weather, small details, a memory) told in beats, with each song introduced the
way a late-night radio host would: what it feels like, what it's played on,
how fast it moves. Everything comes from shared/stories.json and a seeded RNG,
so web/src/brain/stories.ts produces word-for-word the same episode.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

import numpy as np

from .rng import Mulberry32, fnv1a
from .space import DIMS, similarity

STORIES_PATH = Path(__file__).resolve().parents[2] / "shared" / "stories.json"
WORDS_PER_SECOND = 2.6
_SLOT = re.compile(r"\{(\w+)\}")
_SPLIT = re.compile(r"(?<=[.!?])\s+")
_WORD = re.compile(r"[a-z0-9']+")


@lru_cache(maxsize=1)
def data() -> dict:
    return json.loads(STORIES_PATH.read_text())


def settings() -> list[dict]:
    return data()["settings"]


def setting_by_id(sid: str) -> dict:
    return next(s for s in settings() if s["id"] == sid)


def choose_setting(prompt: str = "", vector=None) -> dict:
    """Keyword hits win; otherwise (and to break ties) the nearest vibe."""
    words = set(_WORD.findall((prompt or "").lower()))
    v = np.array(vector if vector is not None else [0.5] * len(DIMS), dtype=float)
    best, best_key = None, None
    for s in settings():
        hits = sum(1 for k in s["keywords"] if k in words)
        key = (hits, similarity(v, np.array(s["vector"], dtype=float)))
        if best_key is None or key > best_key:
            best, best_key = s, key
    return best


def spoken_key(key: str) -> str:
    if not key:
        return "a key of its own"
    note, *rest = key.split(" ")
    note = note[0] + note[1:].replace("b", " flat").replace("#", " sharp")
    return " ".join([note, *rest])


def feel(track: dict) -> str:
    f = track["features"]
    order = sorted(range(len(DIMS)), key=lambda i: (-abs(f[DIMS[i]] - 0.5), i))
    words = [data()["feel"][DIMS[i]][1 if f[DIMS[i]] > 0.5 else 0] for i in order[:2] if abs(f[DIMS[i]] - 0.5) > 0.08]
    return " and ".join(words) if words else "right down the middle"


def _shuffle(items: list, r: Mulberry32) -> list:
    out = list(items)
    for i in range(len(out) - 1, 0, -1):
        j = r.int(i + 1)
        out[i], out[j] = out[j], out[i]
    return out


def _sentences(text: str) -> list[str]:
    out = []
    for s in _SPLIT.split(text.strip()):
        s = s.strip()
        if s:
            out.append(s[0].upper() + s[1:])
    return out


def compose(tracks: list[dict], setting: dict, seed: int, kind: str = "story",
            artist_id: str | None = None, prompt: str = "") -> dict:
    d = data()
    r = Mulberry32(seed)
    scene = {
        "place": r.pick(setting["place"]),
        "time": r.pick(setting["time"]),
        "weather": r.pick(setting["weather"]),
        "short": setting["short"],
        "show": d["show"],
        "host": d["host"],
    }
    details = _shuffle(setting["details"], r)
    memories = _shuffle(setting["memories"], r)
    cursor = {"detail": 0, "memory": 0}

    def fill(template: str, track: dict | None = None, prev: dict | None = None) -> str:
        def slot(m: re.Match) -> str:
            k = m.group(1)
            if k == "detail":
                v = details[cursor["detail"] % len(details)]
                cursor["detail"] += 1
                return v
            if k == "memory":
                v = memories[cursor["memory"] % len(memories)]
                cursor["memory"] += 1
                return v
            if track is not None:
                if k == "title":
                    return track["title"]
                if k == "artist":
                    return track["artist"]
                if k in ("feel", "feel_cap"):
                    return feel(track)
                if k in ("inst", "inst_cap"):
                    rec = track.get("recipe") or {}
                    lead = rec.get("lead")
                    inst = lead if lead in ("violin", "flute") or not rec.get("keys") else rec["keys"]
                    return r.pick(d["instruments"].get(inst, d["instruments"]["piano"]))
                if k == "format":
                    return r.pick(d["formats"][track.get("format", "cd")])
                if k == "bpm":
                    return str((track.get("recipe") or {}).get("bpm", 80))
                if k == "key":
                    return spoken_key(track.get("key", ""))
            if prev is not None:
                if k == "prev_title":
                    return prev["title"]
                if k == "prev_artist":
                    return prev["artist"]
            return scene.get(k, m.group(0))
        return _SLOT.sub(slot, template)

    def intro(t: dict) -> list[str]:
        tpl = r.pick(d["intro"])
        if not (t.get("recipe")):  # uploads have no recipe: keep it to title/artist/feel
            tpl = d["intro"][3]
        return _sentences(fill(tpl, track=t))

    segments: list[dict] = []
    first: list[str] = []
    first += _sentences(fill(r.pick(d["open"])))
    if kind == "liner" and artist_id and artist_id in d["artists"]:
        first += _sentences(" ".join(d["artists"][artist_id]["bio"]))
    first += _sentences(fill(r.pick(d["notice"])))
    first += intro(tracks[0])
    segments.append({"kind": "talk", "sentences": first})
    segments.append({"kind": "song", "track_id": tracks[0]["id"]})
    beats = ["remember", "turn", "notice", "turn", "remember"]
    for i in range(1, len(tracks)):
        s = _sentences(fill(r.pick(d["back"]), prev=tracks[i - 1]))
        s += _sentences(fill(r.pick(d[beats[(i - 1) % len(beats)]])))
        s += intro(tracks[i])
        segments.append({"kind": "talk", "sentences": s})
        segments.append({"kind": "song", "track_id": tracks[i]["id"]})
    last = _sentences(fill(r.pick(d["back"]), prev=tracks[-1]))
    last += _sentences(r.pick(setting["close"]))
    last += _sentences(r.pick(d["closing"]))
    last += _sentences(fill(r.pick(d["signoff"])))
    segments.append({"kind": "talk", "sentences": last})

    if kind == "liner" and artist_id:
        title = f"liner notes: {tracks[0]['artist']}"
    else:
        title = r.pick(setting["titles"])
    words = sum(len(s.split()) for seg in segments if seg["kind"] == "talk" for s in seg["sentences"])
    talk_s = words / WORDS_PER_SECOND
    music_s = sum(t["duration"] for t in tracks)
    return {
        "id": f"ep-{seed:08x}",
        "kind": kind,
        "title": title,
        "show": d["show"],
        "host": d["host"],
        "setting": setting["id"],
        "setting_name": setting["name"],
        "prompt": prompt,
        "artist_id": artist_id,
        "tracks": [t["id"] for t in tracks],
        "segments": segments,
        "talk_seconds": round(talk_s, 1),
        "minutes": round((talk_s + music_s) / 60, 1),
        "summary": " ".join(segments[0]["sentences"][:2]),
    }


def episode_seed(kind: str, key: str, track_ids: list[str]) -> int:
    return fnv1a(f"{kind}|{key}|{','.join(track_ids)}")


CONTEXT_PROMPT = {"morning": "morning", "afternoon": "afternoon", "evening": "evening", "late_night": "late night"}


def plan(kind: str, prompt: str, artist_id: str | None, ctx: str, peaks: dict, parse_vibe) -> dict:
    """Decide the setting and how to pick songs. Mirrors plan() in stories.ts."""
    if kind == "liner" and artist_id in data()["artists"]:
        from . import catalog
        ids = [t["id"] for t in catalog.load() if t["artistId"] == artist_id][:3]
        return {"setting": setting_by_id(data()["artists"][artist_id]["setting"]), "artist_tracks": ids,
                "vibe": None, "weight": 0.0, "key": artist_id}
    if kind == "story" and prompt.strip():
        v = parse_vibe(prompt)
        target = [v["target"][k] for k in DIMS]
        st = choose_setting(prompt, target)
        blend = {k: round(0.6 * v["target"][k] + 0.4 * st["vector"][i], 4) for i, k in enumerate(DIMS)}
        weights = {k: max(0.5, float(v["weights"][k])) for k in DIMS}
        return {"setting": st, "artist_tracks": None, "vibe": {"target": blend, "weights": weights},
                "weight": 0.85, "key": prompt.strip().lower()}
    st = choose_setting(CONTEXT_PROMPT.get(ctx, ""), [peaks[k] for k in DIMS])
    return {"setting": st, "artist_tracks": None,
            "vibe": {"target": {k: st["vector"][i] for i, k in enumerate(DIMS)}, "weights": {k: 0.6 for k in DIMS}},
            "weight": 0.5, "key": f"tonight/{ctx}"}
