"""Language understanding: vibe prompts + the Barista chat.

`parse_vibe("rainy sunday, cozy but not too sad")` turns free text (slang and
emoji included) into a target point in the taste space, with a per-word
trace of *why*. Handles phrases, negation ("not too sad"), intensity
("super", "lowkey"), contrast ("... but ..."), typos (edit distance) and
durations ("25 min"). `chat()` adds intent detection on top.

Ported 1:1 to web/src/brain/nlp.ts; both read shared/lexicon.json.
"""
from __future__ import annotations

import json
import math
import re
from collections import Counter
from functools import lru_cache
from pathlib import Path

from .space import DIM_WORDS, DIMS

LEXICON_PATH = Path(__file__).resolve().parents[2] / "shared" / "lexicon.json"
STOP = set("a an the and or for to of in on at with my me i im i'm some something songs song music track tracks "
           "playlist play give want need like feel feeling vibe vibes mood is it its this that be am are just pls please "
           "while when during after before into all at much very min mins minute minutes hour hours hr hrs".split())
TAG_EMOJI = {"rainy": "🌧", "cozy": "☕", "sad": "🥀", "heartbreak": "💔", "happy": "✨", "summer": "☀", "sunset": "🌅",
             "night": "🌙", "focus": "🎧", "study": "📚", "sleep": "💤", "dreamy": "☁", "hype": "🔥", "workout": "🏃",
             "nostalgic": "📼", "vintage": "📼", "neon": "🌃", "city": "🌃", "gaming": "🎮", "nature": "🌿", "morning": "🌤",
             "cafe": "☕", "jazzy": "🎷"}
WORD_RE = re.compile(r"[a-z0-9]+(?:'[a-z]+)?")


@lru_cache(maxsize=1)
def lexicon() -> dict:
    return json.loads(LEXICON_PATH.read_text(encoding="utf-8"))


def _strip_emoji(ch: str) -> str:
    return ch.replace("️", "")


def tokenize(text: str) -> list[dict]:
    """Words and emoji, in order. Apostrophes are normalised to '."""
    text = text.lower().replace("’", "'").replace("‘", "'")
    out: list[dict] = []
    i = 0
    while i < len(text):
        ch = text[i]
        m = WORD_RE.match(text, i)
        if m:
            out.append({"text": m.group(0), "kind": "word"})
            i = m.end()
        elif ord(ch) >= 0x2190 and ch not in "️‍":
            out.append({"text": _strip_emoji(ch), "kind": "emoji"})
            i += 1
        else:
            if ch in ",.;!?\n" and out:
                out.append({"text": ch, "kind": "punct"})
            i += 1
    return out


def edit_distance(a: str, b: str, cap: int = 3) -> int:
    """Optimal string alignment distance (handles swapped letters)."""
    if abs(len(a) - len(b)) > cap:
        return cap + 1
    prev2 = None
    prev = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        cur = [i] + [0] * len(b)
        for j in range(1, len(b) + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
            if prev2 is not None and i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                cur[j] = min(cur[j], prev2[j - 2] + 1)
        prev2, prev = prev, cur
    return prev[-1]


def fuzzy_word(word: str) -> str | None:
    if len(word) < 4 or not word.isalpha():
        return None
    limit = 1 if len(word) < 7 else 2
    best, best_d = None, limit + 1
    for key in lexicon()["words"]:
        if abs(len(key) - len(word)) > limit:
            continue
        d = edit_distance(word, key, limit)
        if d < best_d or (d == best_d and best is not None and key < best):
            best, best_d = key, d
    return best if best_d <= limit else None


def _squash(x: float) -> float:
    return 0.5 + 0.48 * math.tanh(x / 0.45)


def parse_vibe(text: str) -> dict:
    lex = lexicon()
    toks = tokenize(text)
    acc = {k: 0.0 for k in DIMS}
    trace: list[dict] = []
    modes: Counter = Counter()
    contexts: Counter = Counter()
    ambience: list[str] = []
    tags: Counter = Counter()
    phrases = sorted(lex["phrases"].keys(), key=lambda p: -len(p.split()))
    words_only = [t for t in toks]
    clause_w = 1.0
    content = matched = 0
    i = 0
    while i < len(words_only):
        tok = words_only[i]
        txt = tok["text"]
        if tok["kind"] == "punct":
            trace.append({"text": txt, "role": "punct"})
            i += 1
            continue
        if txt in lex["contrast"]:
            clause_w = 1.25
            trace.append({"text": txt, "role": "contrast"})
            i += 1
            continue
        entry, span, source, fuzzy = None, 1, txt, False
        if tok["kind"] == "word":
            for p in phrases:
                parts = p.split()
                seg = [t["text"] for t in words_only[i:i + len(parts)]]
                if seg == parts:
                    entry, span, source = lex["phrases"][p], len(parts), p
                    break
            if entry is None and txt in lex["words"]:
                entry = lex["words"][txt]
            if entry is None and txt not in STOP and txt not in lex["negators"] \
                    and txt not in lex["intensifiers"] and txt not in lex["softeners"]:
                fw = fuzzy_word(txt)
                if fw:
                    entry, source, fuzzy = lex["words"][fw], fw, True
        else:  # emoji
            for k, v in lex["emoji"].items():
                if txt.startswith(_strip_emoji(k)):
                    entry, source = v, k
                    break
        if entry is None:
            role = "stop"
            if txt in lex["negators"]:
                role = "negator"
            elif txt in lex["intensifiers"]:
                role = "intensifier"
            elif txt in lex["softeners"]:
                role = "softener"
            elif tok["kind"] == "word" and txt not in STOP and not txt.isdigit():
                role = "unknown"
                content += 1
            trace.append({"text": txt, "role": role})
            i += 1
            continue
        content += 1
        matched += 1
        # look back (within the clause) for modifiers
        scale, negated, too = 1.0, False, False
        j = len(trace) - 1
        looked = 0
        while j >= 0 and looked < 3:
            r = trace[j]
            if r["role"] in ("punct", "contrast", "vibe"):
                break
            if r["role"] == "negator":
                negated = True
            elif r["role"] == "intensifier":
                too = too or r["text"] == "too"
                scale *= lex["intensifiers"][r["text"]]
            elif r["role"] == "softener":
                scale *= lex["softeners"][r["text"]]
            j -= 1
            looked += 1
        if negated and too:  # "not too sad" = a little sad, not happy
            scale, negated = 0.35, False
        elif negated:
            scale *= -0.6
        scale *= clause_w
        effects = {}
        for k in DIMS:
            if k in entry:
                d = entry[k] * scale
                acc[k] += d
                effects[k] = round(d, 3)
        if not negated:
            if entry.get("mode"):
                modes[entry["mode"]] += 1
            if entry.get("context"):
                contexts[entry["context"]] += 1
            if entry.get("ambience") and entry["ambience"] not in ambience:
                ambience.append(entry["ambience"])
            for tg in entry.get("tags", []):
                tags[tg] += 1
        shown = " ".join(t["text"] for t in words_only[i:i + span])
        trace.append({"text": shown, "role": "vibe", "matched": source, "fuzzy": fuzzy, "negated": negated,
                      "scale": round(scale, 2), "effects": effects})
        i += span

    target = {k: round(_squash(acc[k]), 4) for k in DIMS}
    weights = {k: round(min(1.0, abs(acc[k]) / 0.25), 3) for k in DIMS}
    minutes = None
    m = re.search(r"(\d+(?:\.\d+)?)\s*(hours?|hrs?|h\b|minutes?|mins?|m\b)", text.lower())
    if m:
        n = float(m.group(1))
        minutes = int(round(n * 60 if m.group(2).startswith("h") else n))
    count = None
    m = re.search(r"(\d+)\s*(songs?|tracks?|tunes?)", text.lower())
    if m:
        count = int(m.group(1))
    top_tags = [t for t, _ in tags.most_common(3)]
    mode = modes.most_common(1)[0][0] if modes else None
    return {
        "text": text,
        "tokens": trace,
        "target": target,
        "weights": weights,
        "confidence": round(matched / content, 3) if content else 0.0,
        "mode": mode,
        "context": contexts.most_common(1)[0][0] if contexts else None,
        "ambience": ambience,
        "tags": top_tags,
        "minutes": minutes,
        "count": count,
        "title": make_title(top_tags, mode, target),
        "summary": summarize(target, weights),
    }


def make_title(tags: list[str], mode: str | None, target: dict) -> str:
    words = tags[:2] or ["house"]
    emoji = TAG_EMOJI.get(words[0], "☕")
    suffix = {"focus": "focus brew", "sleep": "sleep brew", "hype": "hype shot"}.get(mode or "", "brew")
    return f"{'-'.join(words)} {suffix} {emoji}"


def summarize(target: dict, weights: dict) -> str:
    parts = []
    for k in sorted(DIMS, key=lambda d: -weights[d]):
        if weights[k] < 0.3 or len(parts) >= 3:
            break
        lo, hi = DIM_WORDS[k]
        parts.append(hi if target[k] > 0.5 else lo)
    return ", ".join(parts) if parts else "a little of everything"


# --------------------------------------------------------------- chat ---
ADJUST = {
    "faster": ("tempo", 0.2), "slower": ("tempo", -0.2), "happier": ("valence", 0.2), "sadder": ("valence", -0.2),
    "chiller": ("energy", -0.2), "calmer": ("energy", -0.2), "softer": ("energy", -0.15), "hyper": ("energy", 0.2),
    "warmer": ("warmth", 0.2), "cooler": ("warmth", -0.2), "colder": ("warmth", -0.2), "dustier": ("dust", 0.2),
    "cleaner": ("dust", -0.2), "busier": ("density", 0.2), "simpler": ("density", -0.2), "sparser": ("density", -0.2),
}
COMPARATIVE = {"energy": ("calmer", "more energetic"), "valence": ("moodier", "brighter"), "tempo": ("slower", "faster"),
               "warmth": ("cooler", "warmer"), "density": ("sparser", "busier"), "dust": ("cleaner", "dustier")}
ADJUST_PHRASES = {"more energy": ("energy", 0.2), "less energy": ("energy", -0.2), "turn it up": ("energy", 0.2),
                  "tone it down": ("energy", -0.2), "more vinyl": ("dust", 0.2), "less vinyl": ("dust", -0.2)}


def _trigrams(s: str) -> set[str]:
    s = f"  {s.lower()} "
    return {s[i:i + 3] for i in range(len(s) - 2)}


def classify(text: str) -> tuple[str, float]:
    low = " " + re.sub(r"\s+", " ", text.lower().replace("’", "'")) + " "
    words = set(WORD_RE.findall(low))
    best, score = "unknown", 0.0
    tg = _trigrams(low.strip())
    for intent, exemplars in lexicon()["intents"].items():
        for ex in exemplars:
            if re.search(r"(?<![a-z])" + re.escape(ex) + r"(?![a-z])", low):
                s = 0.6 + 0.4 * min(1.0, len(ex) / 22)
            else:
                et = _trigrams(ex)
                s = 0.7 * len(tg & et) / max(1, len(tg | et))
            if s > score:
                best, score = intent, s
    if words & set(ADJUST) or any(p in low for p in ADJUST_PHRASES):
        if best in ("unknown", "play_vibe", "adjust") or score < 0.75:
            best, score = "adjust", max(score, 0.8)
    if low.strip().startswith("why"):
        best, score = "explain", 1.0
    if score < 0.45:
        best = "unknown"
    return best, round(score, 3)


def chat(text: str) -> dict:
    """Intent + actions for the 'Ask the Barista' panel."""
    intent, conf = classify(text)
    vibe = parse_vibe(text)
    low = text.lower()
    actions: list[dict] = []
    reply = ""
    if intent == "adjust":
        delta = {}
        for w in WORD_RE.findall(low):
            if w in ADJUST:
                k, d = ADJUST[w]
                delta[k] = delta.get(k, 0) + d
        for p, (k, d) in ADJUST_PHRASES.items():
            if p in low:
                delta[k] = delta.get(k, 0) + d
        if not delta:  # "more cozy", "less sad": reuse the vibe parser's pushes
            for t in vibe["tokens"]:
                for k, d in t.get("effects", {}).items():
                    delta[k] = delta.get(k, 0) + d * 0.6
        delta = {k: round(max(-0.4, min(0.4, v)), 3) for k, v in delta.items()}
        actions.append({"type": "nudge", "delta": delta})
        reply = "on it — making it a little " + " & ".join(
            (COMPARATIVE[k][1] if v > 0 else COMPARATIVE[k][0]) for k, v in delta.items()) + " ☕"
    elif intent == "similar":
        actions.append({"type": "similar"})
        reply = "more of this exact flavor, coming up ✨"
    elif intent == "skip":
        actions.append({"type": "skip"})
        reply = "skipped. noted that one wasn't it 🫡"
    elif intent == "like":
        actions.append({"type": "like"})
        reply = "saved to your liked songs 💚 (and my brain took notes)"
    elif intent == "dislike":
        actions.append({"type": "dislike"})
        actions.append({"type": "skip"})
        reply = "got it, never again. steering away from that sound."
    elif intent == "explain":
        actions.append({"type": "explain"})
        reply = "here's my reasoning ↓"
    elif intent == "focus":
        minutes = vibe["minutes"] or 25
        actions.append({"type": "focus", "minutes": minutes})
        reply = f"{minutes}-minute focus brew started. phone down, we lock in 🎧"
    elif intent == "ambience":
        sounds = vibe["ambience"] or [s for s in lexicon()["ambience_words"] if s in low] or ["rain"]
        actions.append({"type": "ambience", "sounds": sounds})
        reply = "layered in " + " + ".join(sounds) + " for you 🌧"
    elif intent == "stats":
        actions.append({"type": "stats"})
        reply = "pulling up your brew report 📊"
    elif intent == "help":
        reply = ("try: “rainy 2am coding, not too sad”, “faster”, “more like this”, “why this song?”, "
                 "“25 min focus session”, “add rain”, or “my stats”.")
    if intent in ("play_vibe", "unknown") and vibe["confidence"] > 0:
        intent = "play_vibe"
        actions = [{"type": "play_vibe", "vibe": vibe}]
        reply = f"say less. brewing “{vibe['title']}” — {vibe['summary']}."
    elif intent == "play_vibe":
        actions = [{"type": "play_vibe", "vibe": None}]
        reply = "pouring your usual ☕ — tell me a mood, place or moment and I'll get more specific."
    elif intent == "unknown":
        reply = "hmm, didn't catch a vibe there. describe a mood, a place or a moment — like “cozy cafe, rainy afternoon”."
    return {"intent": intent, "confidence": conf, "reply": reply, "actions": actions, "vibe": vibe}
