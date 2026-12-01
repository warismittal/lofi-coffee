"""The reader: a document → a performance script (cast, emotions, prosody).

Python mirror of web/src/brain/reader.ts — same rules, same output shape:
  1. paragraphs → lines (sentences; quoted dialogue kept whole)
  2. who speaks each line: narrator, or a character from attribution ("…," Maya
     whispered), script format ("MAYA: …"), the name just before, or turn-taking
  3. the emotion of every line (punctuation, attribution verbs, an emotion lexicon,
     the NLP vibe model) → prosody (rate, pitch, volume, pause)
Also extracts text from .txt/.md/.html/.docx and (with pypdf) .pdf uploads.
"""
from __future__ import annotations

import html as htmlmod
import io
import re
import zipfile
from xml.etree import ElementTree as ET

from engine.nlp import parse_vibe

PROSODY = {
    "neutral": (1, 1, 1), "joy": (1.06, 1.15, 1), "sad": (0.84, 0.85, 0.8), "excited": (1.14, 1.13, 1),
    "angry": (1.08, 0.88, 1), "fear": (1.12, 1.08, 0.88), "whisper": (0.86, 1.02, 0.4), "shout": (1.06, 1.18, 1),
    "question": (0.98, 1.1, 1), "hesitant": (0.84, 0.96, 0.9), "tender": (0.9, 1.04, 0.85),
}
SAY = ("said|says|asked|asks|replied|replies|answered|whispered|whispers|murmured|muttered|mumbled|breathed|shouted|shouts|"
       "yelled|yells|screamed|cried|called|snapped|growled|hissed|laughed|laughs|giggled|sighed|sighs|sobbed|exclaimed|added|"
       "continued|began|insisted|pleaded|begged|admitted|joked|teased|warned|whimpered|stammered|stuttered|groaned|grumbled|"
       "roared|announced|declared|repeated|agreed|interrupted|demanded|wondered|gasped|smiled|grinned")
ROLE = r"(?:[Hh]er|[Hh]is|[Tt]heir|[Tt]he|[Mm]y|[Oo]ur|[Yy]our)\s+(?:old\s+|young\s+|little\s+)?(?:grandfather|grandmother|grandpa|grandma|mother|father|mom|mum|dad|brother|sister|uncle|aunt|friend|teacher|boy|girl|man|woman|stranger|captain|doctor|driver|waiter|barista|boss|neighbour|neighbor|child|baby|kid|guard|soldier|king|queen|prince|princess|wizard|witch|robot|voice|professor|nurse|officer|host|guest)"
WHO = rf"{ROLE}|[A-Z][\w'’-]+|[Hh]e|[Ss]he|[Tt]hey|I|[Ww]e"
ATTR_AFTER = re.compile(rf"^[\s,]*(?:({SAY})\s+({WHO})|({WHO})\s+({SAY}))\b")  # case matters: names are capitalised
ATTR_BEFORE = re.compile(rf"(?:({WHO})\s+({SAY})|({SAY})\s+({ROLE}|[A-Z][\w'’-]+))[^.!?\"“”]{{0,30}}[,:]?\s*$")
ROLE_RE = re.compile(rf"\b{ROLE}\b")


def role_name(r: str) -> str:
    """'her grandfather' → 'Grandfather'"""
    w = r.split()[-1].lower()
    return w[0].upper() + w[1:]


SCRIPT_LINE = re.compile(r"^([A-Z][A-Za-z .'’-]{0,24}|[A-Z0-9 ]{2,24})\s*:\s+(.+)$")
STOP = set((
    "the a an and but or then suddenly for oh it its it's i i'm im you you're he she they we did are right don't come maybe somewhere "
    "while when what why how yes no okay ok hey well so if in on at as after before this that there here his her their my our your mr mrs "
    "ms dr not now just still even only once again later soon today tonight tomorrow yesterday morning evening night chapter part one two "
    "three every each all some nobody someone everyone everything nothing something god lord sir madam mom mum dad mother father please "
    "thanks thank sorry hello hi goodbye bye good great wait look listen stop go let let's with from into out up down over under about "
    "around through across monday tuesday wednesday thursday friday saturday sunday january february march april may june july august "
    "september october november december english hindi india london paris tokyo delhi mumbai").split())
LEX = {
    "joy": "laugh laughed laughing smile smiled grin grinned happy happily joy delight delighted wonderful beautiful love loved lovely glad yay hooray thank thanks lucky perfect amazing excellent brilliant cheerful giggled relief relieved fun celebrate warm",
    "sad": "sad sadly tears tear cried cry crying sobbed sob alone lonely lost miss missed sorry grief died dead death empty goodbye farewell faded fade broken hurt pain regret sigh sighed gone never rejected failed fail heavy grey gray cold",
    "angry": "angry anger furious rage hate hated damn slammed snapped growled shut idiot stupid enough how_dare fault liar unfair glared clenched",
    "fear": "afraid scared fear terrified trembling trembled shaking dark darkness suddenly danger dangerous run hide quiet shadow shadows pounding nervous panic flickered creaked scream screamed help",
    "excited": "wow amazing incredible finally yes come_on hurry quick right_now ran race rushed can't_wait look roaring",
    "tender": "gently softly tenderly darling dear sweetheart hug hugged held hand kiss kissed promise always together home",
}
LEX = {k: [w.replace('_', ' ') for w in v.split()] for k, v in LEX.items()}  # '_' joins phrases like 'come on'
VERB_EMO = [
    (re.compile(r"whisper|murmur|breathed|under (?:his|her|their) breath|mumbl", re.I), "whisper"),
    (re.compile(r"shout|yell|scream|roar|bellow|cried out", re.I), "shout"),
    (re.compile(r"laugh|giggl|grinn|smil|chuckl|beam", re.I), "joy"),
    (re.compile(r"sigh|sob|whimper|wept|cried\b|choked", re.I), "sad"),
    (re.compile(r"snap|growl|hiss|spat|snarl|glared", re.I), "angry"),
    (re.compile(r"gasp|stammer|stutter|trembl", re.I), "fear"),
    (re.compile(r"asked|wonder|enquir|inquir", re.I), "question"),
    (re.compile(r"softly|gently|tender|quietly", re.I), "tender"),
    (re.compile(r"nervous|anxious|fearful|shakily|uneasily", re.I), "fear"),
    (re.compile(r"sadly|sorrowful|miserabl|bitterly", re.I), "sad"),
    (re.compile(r"angrily|furious|coldly|sharply|groan|grumbl", re.I), "angry"),
    (re.compile(r"happily|cheerful|brightly|warmly", re.I), "joy"),
    (re.compile(r"excitedly|eagerly", re.I), "excited"),
]


def clamp(x, a, b):
    return max(a, min(b, x))


def nwords(s: str) -> int:
    return len(s.split())


def normalize(raw: str) -> str:
    t = raw.replace("\r\n", "\n").replace("\r", "\n")
    t = re.sub(r"^#{1,6}\s+", "", t, flags=re.M)
    t = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", t)
    t = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", t)
    t = re.sub(r"(\*\*|__|\*|_|`)(\S[\s\S]*?\S|\S)\1", r"\2", t)
    t = re.sub(r"^\s*[-*+]\s+", "", t, flags=re.M)
    t = re.sub(r"[ \t]+", " ", t)
    return re.sub(r"\n{3,}", "\n\n", t).strip()


def chunks(p: str):
    out, last = [], 0
    for m in re.finditer(r"“([^”]+)”|\"([^\"]+)\"", p):
        if m.start() > last:
            out.append((p[last:m.start()], False))
        out.append(((m.group(1) or m.group(2)).strip(), True))
        last = m.end()
    if last < len(p):
        out.append((p[last:], False))
    # a short quoted phrase with no end punctuation mid-sentence is a title or a term, not speech
    merged: list[list] = []
    for text, quoted in (c for c in out if c[0].strip()):
        prev = merged[-1] if merged else None
        title_like = (quoted and prev is not None and not prev[1] and nwords(text) <= 6
                      and not re.search(r"[.!?,;:…—-]$", text.strip()) and not re.search(r"[:,]\s*$", prev[0])
                      and not ATTR_BEFORE.search(prev[0]))
        if title_like:
            prev[0] += f"“{text}”"
        elif prev is not None and not prev[1] and not quoted:
            prev[0] += text
        else:
            merged.append([text, quoted])
    return [(t, q) for t, q in merged]


def sentences(text: str) -> list[str]:
    s = re.sub(r"\s+", " ", text).strip()
    if not s:
        return []
    parts = re.findall(r"[^.!?…]+(?:[.!?…]+[\"'”’)]*|$)", s) or [s]
    out: list[str] = []
    for x in (p.strip() for p in parts):
        if not x:
            continue
        while len(x) > 240:
            c = x.rfind(",", 0, 220)
            cut = c + 1 if c > 80 else x.rfind(" ", 0, 220)
            out.append(x[:cut].strip())
            x = x[cut:].strip()
        if out and (re.fullmatch(r"[\W_]+", x) or (re.search(r"(\.\.\.|…)$", out[-1]) and re.match(r"[a-z]", x))):
            out[-1] += " " + x
        else:
            out.append(x)
    return out


def names_in(text: str, known: set) -> list[str]:
    out, start = [role_name(m.group(0)) for m in ROLE_RE.finditer(text)], True
    toks = re.findall(r"[A-Za-z][\w'’-]*|[.!?]", text)
    for k, w in enumerate(toks):
        if w in ".!?":
            start = True
            continue
        base = re.sub(r"['’]s$", "", w)
        if re.match(r"^[A-Z][a-z]", base) and base.lower() not in STOP:
            nxt = toks[k + 1] if k + 1 < len(toks) else ""
            verbish = bool(re.search(r"(ed|s)$", nxt)) or bool(re.fullmatch(SAY, nxt, re.I)) or bool(re.search(r"['’]s$", w))
            if not start or base in known or verbish:
                out.append(base)
        start = False
    return out


def detect_emotion(text: str, kind: str, attr: str, mood: dict | None):
    score: dict[str, float] = {}

    def add(e, v):
        score[e] = score.get(e, 0) + v
    t = text.strip()
    low = f" {t.lower()} "
    caps = len([w for w in re.findall(r"\b[A-Z]{2,}\b", t) if w != "I"])
    if re.search(r"!{2,}", t) or caps >= 2 or (caps >= 1 and "!" in t):
        add("shout", 1.6)
    if re.search(r"!\s*[\"”’]?$", t):
        add("excited", 1.1)
    if re.search(r"\?\s*[\"”’]?$", t):
        add("question", 1.15)
    if re.search(r"…|\.\.\.|—\s*$|\b\w+\b—", t):
        add("hesitant", 0.7)
    if re.fullmatch(r"\(.*\)", t):
        add("whisper", 1.4)
    carried = attr.startswith("~")
    for rx, e in VERB_EMO:
        if rx.search(attr):
            add(e, 1.5 if carried else 2.2)
    for e, lst in LEX.items():
        for w in lst:
            if any(f" {w}{p}" in low for p in " ,.!?"):
                add(e, 0.8 if kind == "dialogue" else 0.55)
    if mood and mood["confidence"] > 0.15:
        v, en, conf = mood["target"]["valence"], mood["target"]["energy"], mood["confidence"]
        if v < 0.36:
            add("sad", 0.9 * conf)
        if v > 0.66:
            add("joy", 0.8 * conf)
        if en > 0.68:
            add("excited", 0.7 * conf)
        if en < 0.3 and v >= 0.45:
            add("tender", 0.5 * conf)
    best, best_v = "neutral", 0.75
    for e, v in score.items():
        if v > best_v:
            best, best_v = e, v
    return best, clamp((best_v - 0.5) / 2, 0.25, 1)


def prosody_for(e: str, intensity: float, expressiveness: float = 1.0) -> dict:
    r, p, v = PROSODY[e]
    k = intensity * expressiveness
    return {"rate": round(1 + (r - 1) * k, 3), "pitch": round(1 + (p - 1) * k, 3), "volume": round(clamp(1 + (v - 1) * k, 0.2, 1), 3)}


def build_script(raw: str, title: str = "untitled") -> dict:
    text = normalize(raw)
    paras = [re.sub(r"\n", " ", p).strip() for p in re.split(r"\n\s*\n|\n(?=[A-Z][A-Za-z .'’-]{0,24}:\s)", text)]
    paras = [p for p in paras if p]
    mood = parse_vibe(text[:4000])
    known: set = set()
    cast: dict[str, dict] = {}

    def member(name: str) -> str:
        cid = "narrator" if name == "narrator" else re.sub(r"[^a-z0-9]+", "-", name.lower())
        if cid not in cast:
            cast[cid] = {"id": cid, "name": name, "lines": 0, "words": 0, "color": len(cast)}
        if cid != "narrator":
            known.add(name)
        return cid

    member("narrator")
    lines: list[dict] = []
    st = {"last": None, "prev": None, "named": None}

    def resolve(who):
        if not who:
            return None
        if re.fullmatch(r"he|she|they|i|we", who, re.I):
            others = [k for k in cast if k not in ("narrator", st["last"])]
            if st["last"] and st["prev"] and st["prev"] != st["last"] and st["prev"] in cast:
                return st["prev"]
            if st["named"] and st["named"] != st["last"]:
                return member(st["named"])
            return others[0] if others else (member(st["named"]) if st["named"] else None)
        if re.fullmatch(ROLE, who, re.I):
            return member(role_name(who))
        if who.lower() in STOP:
            return None
        return member(who[0].upper() + re.sub(r"['’]s$", "", who[1:]))

    def push(txt, speaker, kind, para, verb, end_of_para):
        for n, s in enumerate(sentences(txt)):
            attr = verb if n == 0 else (f"~{verb}" if verb else "")
            emo, inten = detect_emotion(s, kind, attr, parse_vibe(s) if nwords(s) > 3 else None)
            c = cast[speaker]
            c["lines"] += 1
            c["words"] += nwords(s)
            lines.append({"i": len(lines), "para": para, "text": s, "speaker": speaker, "kind": kind, "emotion": emo,
                          "intensity": round(inten, 3), "prosody": prosody_for(emo, inten), "pause": 260})
        if lines:
            ln = lines[-1]
            ln["pause"] = 700 if end_of_para else (380 if kind == "dialogue" else 300)
            if ln["emotion"] in ("hesitant", "sad"):
                ln["pause"] += 250

    for pi, p in enumerate(paras):
        sm = SCRIPT_LINE.match(p)
        if sm and not re.fullmatch(r"note|chapter|part|scene|act|title|http|https", sm.group(1).strip(), re.I):
            raw_name = sm.group(1).strip()
            name = raw_name[0] + raw_name[1:].lower() if raw_name == raw_name.upper() else raw_name
            cid = member(name)
            st["prev"], st["last"] = st["last"], cid
            push(sm.group(2), cid, "dialogue", pi, "", True)
            continue
        cs = chunks(p)
        para_verb = ""
        for ci, (ctext, quoted) in enumerate(cs):
            if not quoted:
                for nm in names_in(ctext, known):
                    st["named"] = nm
                am = ATTR_AFTER.match(ctext) if ci > 0 and cs[ci - 1][1] else None
                rest = ctext
                if am:
                    stripped = ctext.lstrip(" ,")
                    fm = re.match(r"^[^.!?]*[.!?]?", stripped)
                    first = fm.group(0) if fm else ""
                    tail_words = nwords(first) - nwords(am.group(0))
                    rest = (stripped[:1].upper() + stripped[1:]) if tail_words > 2 else stripped[len(first):]
                rest = re.sub(r"^[\s,.;:—-]+", "", rest)
                if rest.strip():
                    push(rest, "narrator", "narration", pi, "", ci == len(cs) - 1)
                continue
            nxt = cs[ci + 1] if ci + 1 < len(cs) and not cs[ci + 1][1] else None
            prv = cs[ci - 1] if ci > 0 and not cs[ci - 1][1] else None
            after = ATTR_AFTER.match(nxt[0]) if nxt else None
            before = ATTR_BEFORE.search(prv[0]) if prv else None
            speaker, verb = None, ""
            if after:
                speaker = resolve(after.group(2) or after.group(3))
                verb = nxt[0][: len(after.group(0)) + 28]
            elif before:
                speaker = resolve(before.group(1) or before.group(4))
                verb = before.group(0)
            elif ci >= 2 and cs[ci - 2][1] and para_verb and st["last"]:
                verb = para_verb
            para_verb = verb or para_verb
            if not speaker and prv:
                ns = names_in(prv[0], known)
                if ns:
                    speaker = member(ns[-1])
            if not speaker and ci > 0 and any(q for _, q in cs[:ci]) and st["last"]:
                speaker = st["last"]
            if not speaker:
                if st["prev"] and st["prev"] != st["last"] and st["prev"] in cast:
                    speaker = st["prev"]
                elif st["named"] and member(st["named"]) != st["last"]:
                    speaker = member(st["named"])
                else:
                    speaker = member("someone else" if st["last"] else "someone")
            if speaker != st["last"]:
                st["prev"], st["last"] = st["last"], speaker
            folded = bool(after and ci + 1 == len(cs) - 1 and len(after.group(0)) + 2 >= len(cs[ci + 1][0].strip()))
            push(ctext, speaker, "dialogue", pi, verb, ci == len(cs) - 1 or folded)

    total = sum(nwords(ln["text"]) for ln in lines)
    emotions: dict[str, int] = {}
    for ln in lines:
        emotions[ln["emotion"]] = emotions.get(ln["emotion"], 0) + 1
    members = [c for c in cast.values() if c["lines"] > 0 or c["id"] == "narrator"]
    return {"title": title, "lines": lines, "cast": members, "paragraphs": len(paras), "words": total,
            "minutes": total / 150 + sum(ln["pause"] for ln in lines) / 60000, "mood": mood, "emotions": emotions}


# ------------------------------------------------------------------ extraction --
def extract_text(name: str, data: bytes) -> str:
    ext = name.lower().rsplit(".", 1)[-1] if "." in name else "txt"
    if ext == "docx":
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            xml = z.read("word/document.xml")
        ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        root = ET.fromstring(xml)
        paras = []
        for p in root.iter(f"{ns}p"):
            buf = []
            for el in p.iter():
                if el.tag == f"{ns}t":
                    buf.append(el.text or "")
                elif el.tag == f"{ns}tab":
                    buf.append(" ")
                elif el.tag in (f"{ns}br", f"{ns}cr"):
                    buf.append("\n")
            t = "".join(buf).strip()
            if t:
                paras.append(t)
        return "\n\n".join(paras)
    if ext == "pdf":
        try:
            from pypdf import PdfReader
        except ImportError as e:  # pragma: no cover
            raise ValueError("reading pdfs on the server needs `pip install pypdf`") from e
        reader = PdfReader(io.BytesIO(data))
        return "\n\n".join((pg.extract_text() or "").strip() for pg in reader.pages[:300])
    if ext in ("html", "htm"):
        t = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", "", data.decode("utf-8", "replace"))
        t = re.sub(r"(?i)<br\s*/?>", "\n", t)
        t = re.sub(r"(?i)</?(p|div|h[1-6]|li|blockquote|section|article|tr)[^>]*>", "\n\n", t)
        return htmlmod.unescape(re.sub(r"<[^>]+>", "", t))
    if ext in ("doc", "pages", "odt", "rtf"):
        raise ValueError(f".{ext} files can't be read — save it as .docx, .pdf or .txt first")
    return data.decode("utf-8", "replace")
