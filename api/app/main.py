"""Lofi Coffee API — the server-side brain.

Run from the api/ folder:   uvicorn app.main:app --reload --port 8000
Interactive docs:           http://localhost:8000/docs
"""
from __future__ import annotations

import os
import secrets
import sys
import time
from pathlib import Path
from urllib.parse import quote
from typing import Optional

import jwt
import numpy as np
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import store  # noqa: E402
from engine import catalog, dsp, insights, music, nlp, reader, stories, synth, vision  # noqa: E402
from engine.brain import Brain, feats  # noqa: E402
from engine.space import DIMS, context_of, similarity  # noqa: E402

VERSION = "1.0.0"
def _secret() -> str:
    """LOFI_SECRET if set, else a random key generated once and kept in data/."""
    if os.environ.get("LOFI_SECRET"):
        return os.environ["LOFI_SECRET"]
    key = Path(__file__).resolve().parents[1] / "data" / "secret.key"
    key.parent.mkdir(parents=True, exist_ok=True)
    if not key.exists():
        key.write_text(secrets.token_hex(32))
    return key.read_text().strip()


SECRET = _secret()
CACHE = Path(__file__).resolve().parents[1] / "data" / "audio"
WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"

app = FastAPI(title="Lofi Coffee API", version=VERSION,
              description="Cognitive music engine: DSP ears, NLP vibes, CV eyes and a LinUCB brain.")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
store.init()


# ------------------------------------------------------------- models --
class SessionIn(BaseModel):
    name: str = "listener"


class OnboardIn(BaseModel):
    orders: list[str] = Field(default_factory=list)
    hour: int = 12


class RecommendIn(BaseModel):
    hour: int = 12
    n: int = 12
    vibe: Optional[dict] = None
    vibe_weight: float = 0.0
    similar_to: Optional[str] = None
    exclude: list[str] = Field(default_factory=list)
    alpha: Optional[float] = None


class FeedbackIn(BaseModel):
    track_id: str
    event: str
    position: float = 0.0
    duration: Optional[float] = None
    hour: int = 12
    exploring: bool = False


class TextIn(BaseModel):
    text: str


class StoryIn(BaseModel):
    kind: str = "story"          # story | liner | tonight
    prompt: str = ""
    artist_id: Optional[str] = None
    hour: int = 12
    n: int = 4


class AlphaIn(BaseModel):
    alpha: float


class LibraryIn(BaseModel):
    likes: list[str] = Field(default_factory=list)
    playlists: list[dict] = Field(default_factory=list)


# --------------------------------------------------------------- auth --
def current_user(authorization: Optional[str] = Header(None)) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Start a session first: POST /api/session")
    try:
        uid = jwt.decode(authorization[7:], SECRET, algorithms=["HS256"])["sub"]
    except Exception:
        raise HTTPException(status_code=401, detail="Session expired, start a new one")
    if not store.get_user(uid):
        raise HTTPException(status_code=401, detail="Unknown listener")
    return uid


def tracks_for(uid: str) -> list[dict]:
    return catalog.load() + store.load_library(uid)["uploads"]


def find_track(uid: str, tid: str) -> dict:
    for t in tracks_for(uid):
        if t["id"] == tid:
            return t
    raise HTTPException(status_code=404, detail=f"No track {tid}")


# ------------------------------------------------------------- routes --
@app.get("/api/health")
def health():
    return {"ok": True, "version": VERSION, "engine": "server", "tracks": len(catalog.load())}


@app.post("/api/session")
def new_session(body: SessionIn):
    user = store.create_user(body.name[:40] or "listener")
    token = jwt.encode({"sub": user["id"], "iat": int(time.time())}, SECRET, algorithm="HS256")
    return {"token": token, "user": user}


@app.get("/api/catalog")
def get_catalog():
    return {"dims": DIMS, "tracks": catalog.load(), "coffee": insights.coffee()["orders"]}


@app.get("/api/tracks/{track_id}/audio.wav")
def track_audio(track_id: str):
    t = catalog.by_id().get(track_id)
    if not t:
        raise HTTPException(status_code=404, detail=f"No track {track_id}")
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{track_id}.wav"
    if not path.exists():
        path.write_bytes(synth.to_wav_bytes(synth.render(t["recipe"], sr=22050), 22050))
    return FileResponse(path, media_type="audio/wav", filename=f"{t['title']}.wav")


@app.post("/api/onboarding")
def onboarding(body: OnboardIn, uid: str = Depends(current_user)):
    orders = {o["id"]: o for o in insights.coffee()["orders"]}
    chosen = [orders[o]["vector"] for o in body.orders if o in orders] or [[0.5] * 6]
    br = Brain()
    br.prime(np.mean(chosen, axis=0))
    br.order = ",".join(o for o in body.orders if o in orders) or None
    store.save_brain(uid, br)
    return br.state(context_of(body.hour))


@app.post("/api/recommend")
def recommend(body: RecommendIn, uid: str = Depends(current_user)):
    br = store.load_brain(uid)
    ctx = context_of(body.hour)
    tracks = tracks_for(uid)
    vibe, weight = body.vibe, body.vibe_weight
    exclude = list(body.exclude)
    if body.similar_to:
        seed = find_track(uid, body.similar_to)
        vibe = {"target": seed["features"], "weights": {k: 1.0 for k in DIMS}}
        weight = max(weight, 0.7)
        exclude.append(seed["id"])
    recs = br.recommend(tracks, ctx, n=max(1, min(body.n, 48)), vibe=vibe, vibe_weight=weight,
                        exclude=exclude, alpha=body.alpha)
    return {"context": ctx, "recs": recs}


@app.post("/api/feedback")
def feedback(body: FeedbackIn, uid: str = Depends(current_user)):
    allowed = {"play", "complete", "skip", "like", "unlike", "dislike", "replay"}
    if body.event not in allowed:
        raise HTTPException(status_code=422, detail=f"event must be one of {sorted(allowed)}")
    br = store.load_brain(uid)
    t = find_track(uid, body.track_id)
    ctx = context_of(body.hour)
    thought = br.feedback(t, body.event, ctx, position=body.position, duration=body.duration,
                          exploring=body.exploring)
    store.save_brain(uid, br)
    store.log_event(uid, t["id"], body.event, body.position, ctx)
    if body.event in ("like", "unlike"):
        lib = store.load_library(uid)
        likes = [x for x in lib["likes"] if x != t["id"]]
        if body.event == "like":
            likes.insert(0, t["id"])
        lib["likes"] = likes
        store.save_library(uid, lib)
    return {"thought": thought or None, "brain": br.state(ctx)}


@app.get("/api/brain")
def brain_state(hour: int = 12, uid: str = Depends(current_user)):
    return store.load_brain(uid).state(context_of(hour))


@app.put("/api/brain/alpha")
def set_alpha(body: AlphaIn, uid: str = Depends(current_user)):
    br = store.load_brain(uid)
    br.alpha = max(0.0, min(2.0, body.alpha))
    store.save_brain(uid, br)
    return {"alpha": br.alpha}


@app.post("/api/brain/reset")
def reset_brain(uid: str = Depends(current_user)):
    store.save_brain(uid, Brain())
    return {"ok": True}


@app.post("/api/nlp/vibe")
def vibe(body: TextIn):
    return nlp.parse_vibe(body.text[:400])


@app.post("/api/nlp/chat")
def chat(body: TextIn):
    return nlp.chat(body.text[:400])


@app.post("/api/cv/vibe")
async def cv_vibe(image: UploadFile = File(...)):
    data = await image.read()
    if len(data) > 12 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image is larger than 12 MB")
    try:
        return vision.analyze_image(data)
    except Exception:
        raise HTTPException(status_code=415, detail="Could not read that image. Try a JPG or PNG.")


@app.post("/api/audio/analyze")
async def analyze_audio(audio: UploadFile = File(...), name: str = Form("my upload"),
                        uid: str = Depends(current_user)):
    data = await audio.read()
    try:
        x, sr = dsp.read_wav(data)
    except Exception:
        raise HTTPException(status_code=415, detail="Send a WAV file (the web app converts MP3s for you)")
    if len(x) < sr * 3:
        raise HTTPException(status_code=422, detail="Need at least 3 seconds of audio")
    res = dsp.analyze(x, sr)
    lib = store.load_library(uid)
    tid = f"u{int(time.time() * 1000) % 10 ** 9}"
    track = {"id": tid, "title": name[:80], "artist": "your upload", "artistId": "me", "album": "uploads",
             "duration": round(len(x) / sr, 2), "key": res["raw"]["key"], "features": res["vector"],
             "measured": res["raw"], "tags": ["upload"], "motif": "wave", "palette": ["#16131f", "#806c79", "#f0d9e4"],
             "upload": True}
    lib["uploads"] = [track] + lib["uploads"][:49]
    store.save_library(uid, lib)
    f = feats(track)
    near = sorted(catalog.load(), key=lambda t: -similarity(f, feats(t)))[:4]
    return {"track": track, "sounds_like": [t["id"] for t in near]}


@app.post("/api/story")
def story(body: StoryIn, uid: str = Depends(current_user)):
    """Write a narrated radio episode: a short story with songs woven in."""
    br = store.load_brain(uid)
    ctx = context_of(body.hour)
    tracks = tracks_for(uid)
    plan = stories.plan(body.kind, body.prompt[:300], body.artist_id, ctx, br.state(ctx)["peaks"], nlp.parse_vibe)
    if plan["artist_tracks"] is not None:
        picked = [t for t in tracks if t["id"] in plan["artist_tracks"]]
    else:
        recs = br.recommend(tracks, ctx, n=max(2, min(body.n, 6)), vibe=plan["vibe"], vibe_weight=plan["weight"],
                            alpha=0.35)
        by = {t["id"]: t for t in tracks}
        picked = [by[r["track_id"]] for r in recs]
    seed = stories.episode_seed(body.kind, plan["key"], [t["id"] for t in picked])
    return stories.compose(picked, plan["setting"], seed, body.kind, body.artist_id, body.prompt[:300])



# ---------------------------------------------------------------- your real music --
# Drop your own songs (mp3, m4a, wav, ogg, flac) into api/music/ — or point LOFI_MUSIC
# at a folder. The browser fetches each file, decodes it, runs the DSP ears over it and
# shelves it next to the generated catalogue, so the brain learns from real tracks too.
MUSIC_DIR = Path(os.environ.get("LOFI_MUSIC", Path(__file__).resolve().parent.parent / "music"))
AUDIO_EXT = {".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".wav": "audio/wav", ".ogg": "audio/ogg", ".flac": "audio/flac", ".opus": "audio/ogg"}


@app.get("/api/music")
def music_list():
    if not MUSIC_DIR.is_dir():
        return {"files": [], "folder": str(MUSIC_DIR)}
    files = sorted(p for p in MUSIC_DIR.iterdir() if p.is_file() and p.suffix.lower() in AUDIO_EXT)
    return {"folder": str(MUSIC_DIR), "files": [{"name": p.name, "url": f"./api/music/{quote(p.name)}", "bytes": p.stat().st_size} for p in files]}


@app.get("/api/music/{name}")
def music_file(name: str):
    path = (MUSIC_DIR / name).resolve()
    if path.parent != MUSIC_DIR.resolve() or not path.is_file() or path.suffix.lower() not in AUDIO_EXT:
        raise HTTPException(404, "no such song in your music folder")
    return FileResponse(path, media_type=AUDIO_EXT[path.suffix.lower()])



# ------------------------------------------------------------------ read it to me --
class ReadIn(BaseModel):
    text: str = Field(..., max_length=400_000)
    title: str = "untitled"


@app.post("/api/read/script")
def read_script(body: ReadIn):
    """A document's text → a performance script: cast, emotion and prosody per line."""
    if not body.text.strip():
        raise HTTPException(400, "there's no text to read")
    return reader.build_script(body.text[:120_000], body.title[:120])


@app.post("/api/read/file")
async def read_file(file: UploadFile = File(...)):
    """Pull the text out of an uploaded .txt / .md / .html / .docx / .pdf."""
    data = await file.read()
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(413, "that file is over 25 MB")
    try:
        text = reader.extract_text(file.filename or "document.txt", data)
    except (ValueError, KeyError) as e:
        raise HTTPException(415, str(e)) from e
    except Exception as e:  # zip/xml/pdf parse errors
        raise HTTPException(422, f"couldn't read that document: {e}") from e
    title = Path(file.filename or "document").stem.replace("_", " ").replace("-", " ").strip() or "untitled"
    return {"title": title, "text": text}


@app.get("/api/me/report")
def report(hour: int = 12, uid: str = Depends(current_user)):
    return insights.brew_report(store.load_brain(uid), tracks_for(uid), context_of(hour))


@app.get("/api/map")
def tastemap(hour: int = 12, uid: str = Depends(current_user)):
    br = store.load_brain(uid)
    return insights.taste_map(tracks_for(uid), br.peaks(context_of(hour)))


@app.get("/api/library")
def get_library(uid: str = Depends(current_user)):
    return store.load_library(uid)


@app.put("/api/library")
def put_library(body: LibraryIn, uid: str = Depends(current_user)):
    lib = store.load_library(uid)
    lib["likes"] = body.likes[:2000]
    lib["playlists"] = body.playlists[:200]
    store.save_library(uid, lib)
    return lib


@app.get("/api/explain/{track_id}")
def explain(track_id: str, hour: int = 12, uid: str = Depends(current_user)):
    br = store.load_brain(uid)
    t = find_track(uid, track_id)
    return br.explain(t, context_of(hour), tracks=tracks_for(uid))


@app.get("/api/arrangement/{track_id}")
def arrangement(track_id: str, bar: int = 0):
    """The exact notes the synth plays for one bar (useful for debugging parity)."""
    t = catalog.by_id().get(track_id)
    if not t:
        raise HTTPException(status_code=404, detail=f"No track {track_id}")
    return {"bar": bar, "section": music.section_of(t["recipe"], bar), "events": music.bar_events(t["recipe"], bar)}


# Serve the built web app (npm run build) from the same origin, if present.
if WEB_DIST.exists():
    app.mount("/", StaticFiles(directory=str(WEB_DIST), html=True), name="web")
else:
    @app.get("/")
    def root():
        return Response("Lofi Coffee API is running. Build the web app (cd web && npm run build) or open /docs.",
                        media_type="text/plain")
