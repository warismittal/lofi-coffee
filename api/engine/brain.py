"""The 'brain': a contextual bandit that learns a listener in real time.

Model
-----
LinUCB (Li et al., WWW 2010) over a 37-d feature map of each track:

    x = [1, g, g², onehot(context) ⊗ g]    g = f − 0.5,  f ∈ [0,1]^6 (taste space)

Centring on 0.5 plus the squared terms let a *linear* model learn a sweet
spot (e.g. medium energy) that moves toward what you finish and away from
what you skip; the context block learns that you like darker music late at
night.

    score = θᵀx  +  α · sqrt(xᵀ A⁻¹ x)        (exploit + explore)

A⁻¹ is kept up to date with Sherman–Morrison, so every play, skip or like
changes the next recommendation instantly. Cold start comes from the
'coffee order' onboarding, written in as a prior on θ.

Mirrors web/src/brain/brain.ts.
"""
from __future__ import annotations

import math
import time
from typing import Iterable

import numpy as np

from .space import CONTEXT_WORDS, CONTEXTS, DIM_WORDS, DIMS, NDIM, clamp01, similarity

D = 1 + NDIM + NDIM + len(CONTEXTS) * NDIM  # 37
LAMBDA = 1.5
PRIOR_STRENGTH = 1.0


def phi(f: np.ndarray, ctx: str) -> np.ndarray:
    g = np.asarray(f, float) - 0.5
    x = np.zeros(D)
    x[0] = 1.0
    x[1:1 + NDIM] = g
    x[1 + NDIM:1 + 2 * NDIM] = g * g
    c = CONTEXTS.index(ctx)
    o = 1 + 2 * NDIM + c * NDIM
    x[o:o + NDIM] = g
    return x


def feats(track: dict) -> np.ndarray:
    return np.array([track["features"][k] for k in DIMS], float)


def reward_of(event: str, position: float = 0.0, duration: float = 1.0) -> tuple[float, float] | None:
    """(reward in [-1, 1], weight) for an implicit or explicit signal."""
    if event == "complete":
        return 1.0, 1.0
    if event == "like":
        return 1.0, 1.5
    if event == "replay":
        return 0.6, 0.8
    if event == "unlike":
        return -0.3, 0.6
    if event == "dislike":
        return -1.0, 2.0
    if event == "skip":
        if position < 30:  # the 30-second rule: an early skip is a loud "no"
            return -1.0, 1.6 if position < 10 else 1.2
        frac = position / max(duration, 1.0)
        return max(-0.4, 2 * frac - 1), 0.8
    return None


def fmt_time(s: float) -> str:
    s = max(0, int(s))
    return f"{s // 60}:{s % 60:02d}"


class Brain:
    def __init__(self, alpha: float = 0.6):
        self.alpha = float(alpha)
        self.A_inv = np.eye(D) / LAMBDA
        self.b = np.zeros(D)
        self.liked: dict[str, list[float]] = {}
        self.disliked: set[str] = set()
        self.events: list[dict] = []
        self.thoughts: list[dict] = []
        self.history: list[dict] = []
        self.order: str | None = None
        self.updates = 0

    # ------------------------------------------------------------ model --
    @property
    def theta(self) -> np.ndarray:
        return self.A_inv @ self.b

    def prime(self, target: Iterable[float], strength: float = PRIOR_STRENGTH) -> None:
        """Cold start: score ≈ 0.5 − a·Σ(f − t)², a smooth peak at `target`."""
        u = np.asarray(list(target), float) - 0.5
        theta0 = np.zeros(D)
        theta0[0] = 0.5 - strength * float(np.sum(u * u))
        theta0[1:1 + NDIM] = 2 * strength * u
        theta0[1 + NDIM:1 + 2 * NDIM] = -strength
        # θ = A⁻¹ b  →  b = A θ0  (A = λI at cold start)
        self.b = np.linalg.inv(self.A_inv) @ theta0
        self._snapshot()

    def update(self, f: np.ndarray, ctx: str, reward: float, weight: float = 1.0) -> None:
        x = phi(f, ctx)
        Ax = self.A_inv @ x
        self.A_inv -= weight * np.outer(Ax, Ax) / (1.0 + weight * float(x @ Ax))
        self.b += weight * reward * x
        self.updates += 1
        self._snapshot()

    def mean_bonus(self, f: np.ndarray, ctx: str) -> tuple[float, float]:
        x = phi(f, ctx)
        return float(self.theta @ x), self.alpha * math.sqrt(max(0.0, float(x @ self.A_inv @ x)))

    def peaks(self, ctx: str) -> dict[str, float]:
        """Where this listener's sweet spot is on each dim, in this context."""
        th = self.theta
        c = CONTEXTS.index(ctx)
        out = {}
        for k in range(NDIM):
            lin = th[1 + k] + th[1 + 2 * NDIM + c * NDIM + k]
            sq = th[1 + NDIM + k]
            if sq < -0.02:
                p = clamp01(0.5 - lin / (2 * sq))
            else:
                p = 1.0 if lin > 0 else 0.0
            out[DIMS[k]] = round(p, 4)
        return out

    def contributions(self, f: np.ndarray, ctx: str) -> np.ndarray:
        th = self.theta
        c = CONTEXTS.index(ctx)
        lin = th[1:1 + NDIM] + th[1 + 2 * NDIM + c * NDIM:1 + 2 * NDIM + (c + 1) * NDIM]
        sq = th[1 + NDIM:1 + 2 * NDIM]
        g = np.asarray(f, float) - 0.5
        return lin * g + sq * g * g

    def _snapshot(self) -> None:
        self.history.append({"t": time.time(), "peaks": self.peaks("evening"), "n": self.updates})
        self.history = self.history[-240:]

    # -------------------------------------------------- recommendations --
    def recommend(self, tracks: list[dict], ctx: str, n: int = 12, vibe: dict | None = None,
                  vibe_weight: float = 0.0, exclude: Iterable[str] = (), alpha: float | None = None) -> list[dict]:
        exclude = set(exclude) | self.disliked
        cands = [t for t in tracks if t["id"] not in exclude]
        if not cands:
            return []
        a_save = self.alpha
        if alpha is not None:
            self.alpha = float(alpha)
        F = np.array([feats(t) for t in cands])
        mb = np.array([self.mean_bonus(f, ctx) for f in F])
        self.alpha = a_save
        means, bonus = mb[:, 0], mb[:, 1]
        raw = means + bonus
        recent = [e["track_id"] for e in self.events[-12:] if e["type"] in ("play", "complete", "skip")]
        for i, t in enumerate(cands):
            if t["id"] in recent:
                raw[i] -= 0.6 * (1 + recent[::-1].index(t["id"])) ** -0.5
        z = (raw - raw.min()) / (np.ptp(raw) or 1.0)
        vsim = np.zeros(len(cands))
        if vibe is not None and vibe_weight > 0:
            target = np.array([vibe["target"][k] for k in DIMS])
            w = np.array([max(0.15, vibe.get("weights", {}).get(k, 1.0)) for k in DIMS])
            vsim = np.array([similarity(f, target, w) for f in F])
            vsim = (vsim - vsim.min()) / (np.ptp(vsim) or 1.0)
        final = (1 - vibe_weight) * z + vibe_weight * vsim
        mean_rank = np.argsort(np.argsort(-means))

        chosen: list[int] = []
        per_artist: dict[str, int] = {}
        pool = list(range(len(cands)))
        while pool and len(chosen) < n:
            best, best_v = None, -1e9
            for i in pool:
                div = max((similarity(F[i], F[j]) for j in chosen), default=0.0)
                v = final[i] - 0.12 * max(0.0, div - 0.6) / 0.4
                if per_artist.get(cands[i]["artist"], 0) >= 2:
                    v -= 0.35
                if v > best_v:
                    best, best_v = i, v
            chosen.append(best)
            pool.remove(best)
            per_artist[cands[best]["artist"]] = per_artist.get(cands[best]["artist"], 0) + 1

        out = []
        for i in chosen:
            t = cands[i]
            exploring = bool(mean_rank[i] > max(n, 6) * 1.5 and vibe_weight < 0.5)
            out.append({
                "track_id": t["id"],
                "score": round(float(final[i]), 4),
                "mean": round(float(means[i]), 4),
                "bonus": round(float(bonus[i]), 4),
                "vibe_match": round(float(vsim[i]), 3) if vibe is not None else None,
                "exploring": exploring,
                "why": self.explain(t, ctx, exploring=exploring, tracks=tracks),
            })
        return out

    def explain(self, track: dict, ctx: str, exploring: bool = False, tracks: list[dict] | None = None) -> dict:
        f = feats(track)
        avg = np.full(NDIM, 0.5)
        if tracks:
            avg = np.mean([feats(t) for t in tracks], axis=0)
        delta = self.contributions(f, ctx) - self.contributions(avg, ctx)
        order = np.argsort(-delta)
        reasons = []
        for k in order[:3]:
            if delta[k] > 0.015 and len(reasons) < 2:
                lo, hi = DIM_WORDS[DIMS[k]]
                reasons.append(hi if f[k] >= 0.5 else lo)
        because = None
        best = 0.0
        for tid, lf in self.liked.items():
            if tid == track["id"]:
                continue
            s = similarity(f, np.array(lf))
            if s > best:
                best, because = s, tid
        if best < 0.86:
            because = None
        if exploring:
            far = int(np.argmax(np.abs(f - np.array(list(self.peaks(ctx).values())))))
            lo, hi = DIM_WORDS[DIMS[far]]
            text = f"something new: more {hi if f[far] >= 0.5 else lo} than you usually pick"
        elif reasons:
            text = " & ".join(reasons) + f" — your {ctx.replace('_', ' ')} sweet spot"
        else:
            pk = np.array(list(self.peaks(ctx).values()))
            near = [int(i) for i in np.argsort(np.abs(f - pk))[:2]]
            words = [DIM_WORDS[DIMS[i]][1] if f[i] >= 0.5 else DIM_WORDS[DIMS[i]][0] for i in near]
            text = " & ".join(words) + " — sits right where your taste is centred"
        return {"text": text, "reasons": reasons, "because": because, "exploring": exploring,
                "contributions": {DIMS[k]: round(float(delta[k]), 4) for k in range(NDIM)}}

    # ---------------------------------------------------------- feedback --
    def feedback(self, track: dict, event: str, ctx: str, position: float = 0.0,
                 duration: float | None = None, exploring: bool = False) -> dict:
        duration = duration or track.get("duration", 150.0)
        self.events.append({"t": time.time(), "track_id": track["id"], "type": event, "ctx": ctx,
                            "position": round(float(position), 1), "duration": round(float(duration), 1),
                            "exploring": bool(exploring)})
        self.events = self.events[-3000:]
        if event == "like":
            self.liked[track["id"]] = list(feats(track))
        elif event == "unlike":
            self.liked.pop(track["id"], None)
        elif event == "dislike":
            self.disliked.add(track["id"])
            self.liked.pop(track["id"], None)
        rw = reward_of(event, position, duration)
        if rw is None:
            return {}
        before = self.peaks(ctx)
        self.update(feats(track), ctx, rw[0], rw[1])
        after = self.peaks(ctx)
        thought = self._thought(track, event, position, before, after, rw[0])
        thought["ctx"] = ctx
        self.thoughts.append(thought)
        self.thoughts = self.thoughts[-60:]
        return thought

    def _thought(self, track: dict, event: str, position: float, before: dict, after: dict, reward: float) -> dict:
        f = feats(track)
        title = track["title"]
        dk = max(DIMS, key=lambda k: abs(after[k] - before[k]))
        shift = after[dk] - before[dk]
        word = DIM_WORDS[dk][1] if shift > 0 else DIM_WORDS[dk][0]
        trait_k = int(np.argmax(np.abs(f - 0.5)))
        lo, hi = DIM_WORDS[DIMS[trait_k]]
        trait = hi if f[trait_k] >= 0.5 else lo
        if event == "skip" and position < 30:
            text = f"skipped “{title}” at {fmt_time(position)} — that's a loud no. easing off {trait} stuff."
        elif event == "skip":
            text = f"skipped “{title}” at {fmt_time(position)}, after a fair listen. small nudge only."
        elif event == "complete":
            text = f"you finished “{title}” → more {trait} in the mix."
        elif event == "like":
            text = f"liked “{title}” 💚 → locking in that {trait} sound."
        elif event == "replay":
            text = f"replayed “{title}” → that one's a keeper."
        elif event == "dislike":
            text = f"never again for “{title}”. steering away from {trait}."
        else:
            text = f"un-liked “{title}”. noted."
        return {"t": time.time(), "text": text, "event": event, "track_id": track["id"], "reward": reward,
                "shift": {"dim": dk, "by": round(shift, 4), "word": word if abs(shift) > 0.004 else None}}

    # ----------------------------------------------------------- state --
    def state(self, ctx: str) -> dict:
        return {
            "alpha": self.alpha,
            "context": ctx,
            "peaks": self.peaks(ctx),
            "peaks_by_context": {c: self.peaks(c) for c in CONTEXTS},
            "updates": self.updates,
            "confidence": round(1 - math.exp(-self.updates / 25), 3),
            "thoughts": self.thoughts[-20:][::-1],
            "liked": list(self.liked),
            "order": self.order,
            "context_words": CONTEXT_WORDS[ctx],
        }

    def to_dict(self) -> dict:
        return {"alpha": self.alpha, "A_inv": self.A_inv.round(8).tolist(), "b": self.b.round(8).tolist(),
                "liked": self.liked, "disliked": sorted(self.disliked), "events": self.events,
                "thoughts": self.thoughts, "history": self.history, "order": self.order, "updates": self.updates}

    @classmethod
    def from_dict(cls, d: dict) -> "Brain":
        br = cls(d.get("alpha", 0.6))
        br.A_inv = np.array(d["A_inv"], float)
        br.b = np.array(d["b"], float)
        br.liked = d.get("liked", {})
        br.disliked = set(d.get("disliked", []))
        br.events = d.get("events", [])
        br.thoughts = d.get("thoughts", [])
        br.history = d.get("history", [])
        br.order = d.get("order")
        br.updates = d.get("updates", 0)
        return br
