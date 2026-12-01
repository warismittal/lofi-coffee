# ☕ lofi coffee

A clean, cognitive music site in one plum ombre (`#0C0420 → #5D3C64 → #7B466A`, accents `#D391B0 · #9F6496 · #BA6E8F`). Five rooms:

| room | what it is | under the hood |
|---|---|---|
| 🎵 **songs** | every track in one list — search and mood filters | 48 songs composed live from recipes (WebAudio in the browser, numpy on the server) |
| 💿 **playlists** | liked songs + your mixtapes, plus your own music files | uploads are decoded and measured by the DSP "ears" (tempo, key, loudness) and kept in IndexedDB; `api/music/` is served by the backend |
| 📻 **radio** | endless stations: for you, late night, deep focus, rainy café, morning light, lift me up | a LinUCB contextual bandit re-ranks every pick from your plays, skips (30-second rule) and likes; stations steer it with NLP-parsed moods |
| 🎙️ **podcast** | short stories told between songs; write your own from one sentence | story engine + speech synthesis, music ducked under the host |
| 📖 **read** | upload a .docx / .pdf / .txt / .md / .html — read aloud by a narrator and a different voice per character, with emotion | script engine (speaker attribution, emotion → prosody), bundled pdf.js, mirrored in `api/engine/reader.py` |

It opens with a short intro: the cup puts on its headphones, the phone pairs, the cup winks awake.

## Run it on your Mac

Requires Python 3.11+ and Node 20+.

```bash
# 1 — backend (FastAPI)
cd api
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m scripts.build_catalog      # optional: regenerates shared/catalog.json (~8 s)
uvicorn app.main:app --reload        # http://localhost:8000/api/health

# 2 — frontend (React + Vite), in a second terminal
cd web
npm install
npm run dev                          # http://localhost:5173 (proxies /api → :8000)
```

The sidebar pill shows **server brain** when the frontend reaches FastAPI, or **on-device brain** when it falls back to the in-browser port of the same engine. Force on-device with `?engine=device`.

### Production-ish

```bash
cd web && npm run build              # → web/dist, served by FastAPI at /
cd ../api && uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Set `LOFI_SECRET` (JWT signing key) and optionally `LOFI_DB` (SQLite path; default `api/data/lofi.db`).

### Single-file build

```bash
cd web && npm run single -- --out ../lofi-coffee.html
```

Everything (code, styles, logo) is inlined into one HTML file that runs offline on the on-device brain.

### Tests

```bash
cd api && pip install -r requirements-dev.txt && pytest -q    # 28 tests: engine, stories, reader, music folder + API
cd web && npm run typecheck
```

---

## Layout

```
shared/     catalog.json (48 generated tracks, 12 artists) · lexicon.json (NLP) · coffee.json (onboarding orders)
api/
  engine/   space · rng · music · synth · dsp · catalog · nlp · vision · brain · insights
  app/      main.py (FastAPI routes) · store.py (SQLite users, brains, events)
  scripts/  build_catalog.py
  tests/
web/src/
  brain/    TypeScript ports of the engine (bit-identical RNG)
  audio/    arrange.ts (song structure) · player.ts (WebAudio synth, ambience)
  engine/   DeviceEngine (localStorage) / ServerEngine (fetch + JWT)
  state/    store + actions
  ui/       shell, cover art, Now Brewing view
  pages/    browse · senses (vibe, photo, ears) · more (focus, map, report)
docs/ARCHITECTURE.md
```

## Keyboard

`space` play/pause · `shift + ← / →` prev/next · `L` like · `Esc` close panels

---

Built by Waris.
