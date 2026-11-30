# ☕ lofi coffee radio — stories with a soundtrack

A story-first music site. A host narrates short stories **between** songs (podcast-style, over the first bars of each track); every song is **generated** live and lives on a physical object — a cassette whose reels wind as it plays, a CD, or a 12" record. No sidebar, no menus: the site reads like a magazine issue (tonight · the radio · the mixtape shelf · …) with a table of contents.

Underneath, a **contextual-bandit brain** learns from every play, skip and like and explains itself, and three senses feed it:

| part | what it does | where |
|---|---|---|
| 📻 **story engine** | Writes a narrated episode from your sentence ("the train home after finals, raining"): picks a setting, writes the talk breaks, scores it with songs. Liner-note episodes for every artist. Host voice via the browser's speech engine, with read-along captions as fallback. | `api/engine/stories.py` · `web/src/brain/stories.ts` · `web/src/state/radio.ts` |
| 🧠 **brain** | LinUCB contextual bandit over a 6-d taste space × 4 times of day. 30-second skip rule, likes, replays. Explains every pick. | `brain.py` · `brain.ts` |
| 💬 **NLP** | Vibe parsing with negation, "not too", contrast, emoji, typos; a chat "barista". | `nlp.py` · `nlp.ts` |
| 📷 **CV** | Photo → palette, light, texture → soundtrack. | `vision.py` · `vision.ts` |
| 👂 **DSP** | Upload a song → tempo, key, loudness, texture; it gets "burned" to CD on your shelf. | `dsp.py` · `ears.ts` |
| 🎻 **the band** | Synthesised violin (bowed, vibrato), nylon guitar (Karplus-Strong), upright piano, Rhodes, flute, glass bells, pads, bass, brushed drums — in both the WebAudio player and the numpy renderer. | `player.ts` · `synth.py` |

**The theatre** — the site opens with the cup putting its headphones on, plugging in and waking up, then the velvet curtains part. The cover is a stage (drapes, spotlights, a marquee); the page flows as one continuous ombre.

**Headliners** — a 3D carousel of real artists who built lofi (Nujabes, J Dilla, Lofi Girl, Idealism, Kupla, Tomppabeats, potsu, Jinsang). Their recordings are copyrighted, so they're never streamed here: each track links out to Spotify and YouTube, and "an episode inspired by…" writes a story in their spirit with lofi coffee's own songs.

**Read it to me** — upload a document (.docx, .pdf, .txt, .md, .html) or paste text, and it's performed aloud: a narrator plus a different voice for every character (found from “quoted dialogue” and attributions like *Maya whispered*, or `NAME: line` scripts), each line read with an emotion — happy, sad, excited, angry, tense, whispered, shouted, asking, hesitant, tender — that bends pitch, pace and volume, over a lofi soundtrack picked from the document's mood. Speech uses your device's voices (on a Mac: System Settings → Accessibility → Spoken Content to add more); each cast member also gets their own timbre, so characters stay distinct even with one voice. The script engine is mirrored in `web/src/brain/reader.ts` and `api/engine/reader.py` (`POST /api/read/script`, `POST /api/read/file`). PDFs open in the browser with pdf.js (loaded on demand) or on the server with pypdf.

**Your real songs** — drop mp3 / m4a / wav / ogg / flac files on the site (they're kept in the browser's IndexedDB), or put them in `api/music/` and the backend serves them; either way the browser decodes them, the DSP ears measure them, and they play on the deck like everything else. Name files `Artist - Title.mp3` for proper credits. `api/music/` is git-ignored.

**Palettes** — until you pick one, the site follows the hour:

| palette | colours | default for |
|---|---|---|
| coffee house | #291C0E · #6E473B · #A78D78 · #BEB5A9 · #E1D4C2 · #F4E6D2 | day (5am–5pm) |
| opening night | #2C0107 · #550416 · #C42759 · #D8D6D7 · #C3C3C3 · #ABABAB · #797878 | night |
| velvet hour | Teal Blue 19-4524 · Magenta Purple 19-2428 | — |
| rue madame | Classic Blue 19-4052 · Adobe 17-1340 | — |
| blueberry lemon | Pageant Blue 19-4111 · Blue Frost 14-4130 · lemon 938 C | — |
| begonia | Navy Blazer 19-4023 · Begonia Pink 15-2216 | — |

Headliner facts: [Music Finland](https://musicfinland.com/en/news/tomppabeats-kupla-and-idealism-superstars-of-low-fidelity-and-low-profile), [Cornell Daily Sun](https://cornellsun.com/article/2025/03/nujabes-artistry-a-musical-snapshot-of-his-seminal-tracks), [Hypebot](https://www.hypebot.com/an-intro-to-lofi-music-and-lofi-girl/), [Time Out](https://timeout.com/music/the-five-best-j-dilla-tracks), [EDM Sauce](https://www.edmsauce.com/2022/12/21/some-of-the-best-lofi-songs-ever-timeless-lofi-music-anthems/).

---|---|---|
| blueberry lemon | Pageant Blue 19-4111 · Blue Frost 14-4130 · lemon 938 C | morning |
| rue madame | Classic Blue 19-4052 · Adobe 17-1340 | afternoon |
| begonia | Navy Blazer 19-4023 · Begonia Pink 15-2216 | evening |
| velvet hour | Teal Blue 19-4524 · Magenta Purple 19-2428 | late night |

---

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
