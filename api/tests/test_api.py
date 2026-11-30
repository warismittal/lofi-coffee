"""End-to-end API tests (pip install -r requirements-dev.txt; pytest)."""
import io
import os
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

os.environ["LOFI_DB"] = str(Path(tempfile.mkdtemp()) / "test.db")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from engine import synth  # noqa: E402

client = TestClient(app)


def _session():
    r = client.post("/api/session", json={"name": "waris"})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_health_and_catalog():
    assert client.get("/api/health").json()["ok"] is True
    cat = client.get("/api/catalog").json()
    assert len(cat["tracks"]) == 48 and len(cat["coffee"]) >= 6


def test_auth_required():
    assert client.post("/api/recommend", json={}).status_code == 401


def test_listen_learn_loop():
    h = _session()
    st = client.post("/api/onboarding", json={"orders": ["matcha"], "hour": 23}, headers=h).json()
    assert st["peaks"]["density"] < 0.4
    recs = client.post("/api/recommend", json={"hour": 23, "n": 5}, headers=h).json()["recs"]
    assert len(recs) == 5 and recs[0]["why"]["text"]
    tid = recs[0]["track_id"]
    r = client.post("/api/feedback", json={"track_id": tid, "event": "skip", "position": 5, "hour": 23}, headers=h).json()
    assert "loud no" in r["thought"]["text"]
    r = client.post("/api/feedback", json={"track_id": tid, "event": "like", "hour": 23}, headers=h).json()
    assert tid in r["brain"]["liked"]
    assert client.get("/api/library", headers=h).json()["likes"] == [tid]
    rep = client.get("/api/me/report?hour=23", headers=h).json()
    assert rep["skips"] == 1 and rep["persona"]["name"]
    m = client.get("/api/map?hour=23", headers=h).json()
    assert len(m["points"]) == 48


def test_vibe_and_similar():
    h = _session()
    v = client.post("/api/nlp/vibe", json={"text": "gym hype 🔥"}).json()
    recs = client.post("/api/recommend", json={"hour": 14, "n": 4, "vibe": v, "vibe_weight": 0.85}, headers=h).json()["recs"]
    assert len(recs) == 4
    sim = client.post("/api/recommend", json={"hour": 14, "n": 3, "similar_to": "t01"}, headers=h).json()["recs"]
    assert "t01" not in [r["track_id"] for r in sim]
    assert client.post("/api/nlp/chat", json={"text": "faster"}).json()["intent"] == "adjust"


def test_vision_upload():
    buf = io.BytesIO()
    Image.fromarray(np.full((64, 64, 3), [250, 160, 60], np.uint8)).save(buf, "PNG")
    r = client.post("/api/cv/vibe", files={"image": ("sunset.png", buf.getvalue(), "image/png")})
    assert r.status_code == 200 and r.json()["vector"]["warmth"] > 0.6


def test_audio_upload_and_wav():
    h = _session()
    sig = np.sin(2 * np.pi * 220 * np.arange(22050 * 5) / 22050).astype(np.float32) * 0.4
    wav = synth.to_wav_bytes(sig, 22050)
    r = client.post("/api/audio/analyze", files={"audio": ("tone.wav", wav, "audio/wav")}, data={"name": "my tone"}, headers=h)
    assert r.status_code == 200
    up = r.json()["track"]
    assert up["title"] == "my tone" and len(r.json()["sounds_like"]) == 4
    r = client.post("/api/feedback", json={"track_id": up["id"], "event": "complete", "hour": 9}, headers=h)
    assert r.status_code == 200
    wav = client.get("/api/tracks/t02/audio.wav")
    assert wav.status_code == 200 and wav.content[:4] == b"RIFF"


def test_story_episode():
    auth = _session()
    r = client.post("/api/story", json={"kind": "story", "prompt": "rainy hostel night before my exams", "n": 3}, headers=auth)
    assert r.status_code == 200
    ep = r.json()
    songs = [s for s in ep["segments"] if s["kind"] == "song"]
    talks = [s for s in ep["segments"] if s["kind"] == "talk"]
    assert len(songs) == 3 and len(talks) == 4
    assert ep["setting"] == "hostel"
    assert all(s[0].isupper() or s[0].isdigit() for t in talks for s in t["sentences"])
    assert "{" not in " ".join(s for t in talks for s in t["sentences"])
    liner = client.post("/api/story", json={"kind": "liner", "artist_id": "a11"}, headers=auth).json()
    assert liner["title"] == "liner notes: forest floor" and liner["setting"] == "cabin"
    tonight = client.post("/api/story", json={"kind": "tonight", "hour": 2}, headers=auth).json()
    assert tonight["kind"] == "tonight" and len(tonight["tracks"]) == 4


def test_music_folder(tmp_path, monkeypatch):
    import wave
    from app import main
    monkeypatch.setattr(main, "MUSIC_DIR", tmp_path)
    with wave.open(str(tmp_path / "Someone - A Song.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000); w.writeframes(b"\x00\x00" * 800)
    (tmp_path / "notes.txt").write_text("not audio")
    from fastapi.testclient import TestClient
    c = TestClient(main.app)
    files = c.get("/api/music").json()["files"]
    assert [f["name"] for f in files] == ["Someone - A Song.wav"]
    assert c.get("/api/music/Someone%20-%20A%20Song.wav").status_code == 200
    assert c.get("/api/music/notes.txt").status_code == 404
    assert c.get("/api/music/..%2Fsecret.key").status_code == 404


def test_read_endpoints():
    from fastapi.testclient import TestClient
    from app import main
    c = TestClient(main.app)
    r = c.post("/api/read/script", json={"text": '"Hello?" Maya whispered.', "title": "x"}).json()
    assert r["lines"][0]["speaker"] == "maya" and r["lines"][0]["emotion"] == "whisper"
    r = c.post("/api/read/file", files={"file": ("note.txt", b"Just a note.", "text/plain")}).json()
    assert r == {"title": "note", "text": "Just a note."}
    assert c.post("/api/read/file", files={"file": ("old.doc", b"x", "application/msword")}).status_code == 415
