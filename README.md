<p align="center">
  <img src="docs/banner.png" alt="lofi coffee — a cognitive lofi music app" width="100%">
</p>

<p align="center">
  <b>A lofi music app that composes its own songs, learns what you like while you listen, tells stories between tracks, and reads your documents aloud with a cast of voices.</b>
</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-7B466A?style=flat-square&logo=react&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-7B466A?style=flat-square&logo=typescript&logoColor=white">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-Python%203.10+-9F6496?style=flat-square&logo=fastapi&logoColor=white">
  <img alt="NumPy" src="https://img.shields.io/badge/NumPy-DSP%20%C2%B7%20bandit-9F6496?style=flat-square&logo=numpy&logoColor=white">
  <img alt="Web Audio" src="https://img.shields.io/badge/Web%20Audio-live%20synth-BA6E8F?style=flat-square">
  <img alt="Tests" src="https://img.shields.io/badge/tests-28%20passing-D391B0?style=flat-square">
</p>

<p align="center">
  <a href="#-the-five-rooms">Rooms</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="#-getting-started">Getting started</a> ·
  <a href="#-project-structure">Structure</a> ·
  <a href="#-api-reference">API</a> ·
  <a href="#-design">Design</a>
</p>

---

## ☕ What is this?

**lofi coffee** looks like a streaming app, but nothing in it is pre-recorded and nothing is hand-curated:

- **Every song is generated.** 48 tracks by 12 made-up artists are written as small *recipes* (tempo, key, chords, instruments, groove, vinyl dust) and played live by a synthesiser in your browser.
- **The radio learns you in real time.** A contextual bandit (LinUCB) watches what you finish, skip and like, and re-ranks the next pick after every signal. It also explains *why* it chose each song.
- **Words, photos and audio all speak the same language.** A mood you type, a photo, an uploaded MP3 and every song are mapped into one shared six-dimensional **taste space**. That is what lets language (NLP), vision (CV) and signal processing (DSP) all steer the same brain.
- **It talks to you.** A story engine writes short second-person radio episodes that play between songs, and a script engine turns any document into a performance with a narrator, a voice for each character and emotion in every line.

It runs in two modes with identical behaviour. On its own in the browser (even as a single offline HTML file), or with a **FastAPI** backend that keeps a per-user brain in SQLite.

<p align="center">
  <img src="docs/screenshots/home.jpg" alt="Home: hero with cassette, rooms and picks" width="100%">
</p>

---

## 🗂 Contents

1. [The five rooms](#-the-five-rooms)
2. [How it works](#-how-it-works)
   - [The taste space](#1-the-taste-space)
   - [Generative music](#2-generative-music)
   - [The brain: a contextual bandit](#3-the-brain-a-contextual-bandit)
   - [Language, ears and eyes](#4-language-ears-and-eyes)
   - [The podcast: a story engine](#5-the-podcast-a-story-engine)
   - [Read to me: document → performance](#6-read-to-me-document--performance)
   - [Two engines, one behaviour](#7-two-engines-one-behaviour)
3. [Tech stack](#-tech-stack)
4. [Getting started](#-getting-started)
5. [Project structure](#-project-structure)
6. [API reference](#-api-reference)
7. [Testing](#-testing)
8. [Design](#-design)
9. [Privacy](#-privacy)
10. [Credits](#-credits)

---

## 🚪 The five rooms

The whole app is five rooms in a nav bar that tucks away as you scroll down and slides back when you scroll up. On phones it becomes a bottom tab bar.

| | Room | What you do there | What's underneath |
|---|---|---|---|
| 🎵 | **Songs** | Browse and search every track, filter by mood | 48 generative tracks, each with its own cassette, CD or vinyl cover art drawn in code |
| 💿 | **Playlists** | Liked songs, mixtapes, and your own music files | Uploads are decoded and *measured* by the DSP ears (tempo, key, loudness, texture), then kept in IndexedDB so the brain can recommend around them |
| 📻 | **Radio** | Six endless stations: *for you, late night, deep focus, rainy café, morning light, lift me up* | Each station is a sentence parsed by the NLP into a target mood that steers the bandit; *for you* is pure learned taste |
| 🎙 | **Podcast** | Short story episodes told between songs, or write your own from one sentence | The story engine writes the script and the browser's speech engine hosts it, with the music ducked underneath |
| 📖 | **Read** | Drop in a `.pdf`, `.docx`, `.txt`, `.md` or `.html` file, or paste text, and hear it performed | Speaker attribution, emotion detection, a voice per character and a soundtrack picked to match the document's mood |

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/songs.jpg" alt="Songs"><p align="center"><sub><b>Songs</b>: search and mood filters</sub></p></td>
    <td width="50%"><img src="docs/screenshots/radio.jpg" alt="Radio"><p align="center"><sub><b>Radio</b>: stations steer the learning brain</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/podcast.jpg" alt="Podcast"><p align="center"><sub><b>Podcast</b>: generated episodes between songs</sub></p></td>
    <td width="50%"><img src="docs/screenshots/read.jpg" alt="Read"><p align="center"><sub><b>Read</b>: a PDF performed by a narrator and two characters</sub></p></td>
  </tr>
</table>

The app opens with a short intro: tap *connect*, the phone pairs with the cup's headphones, and the cup winks awake.

<p align="center">
  <img src="docs/screenshots/intro.jpg" alt="Intro: the cup pairing its headphones with a phone" width="70%">
</p>

<p align="center">
  <img src="docs/screenshots/mobile-home.jpg" alt="Mobile home" width="26%">
  &nbsp;
  <img src="docs/screenshots/mobile-radio.jpg" alt="Mobile radio" width="26%">
  &nbsp;
  <img src="docs/screenshots/mobile-read.jpg" alt="Mobile read" width="26%">
</p>

---

## 🧠 How it works

```mermaid
flowchart LR
    subgraph Inputs
        T["a mood you type<br/>'rainy 2am, not too sad'"]
        P[a photo]
        U[an uploaded song]
        D[a document]
    end
    subgraph Senses
        NLP["NLP<br/>parse_vibe"]
        CV["CV<br/>palette, light, edges"]
        DSP["DSP ears<br/>tempo, key, texture"]
        RD["Script engine<br/>speakers + emotion"]
    end
    TS(("6-d<br/>taste space"))
    B["Brain<br/>LinUCB bandit"]
    M["Generative music<br/>recipe → synth"]
    S["Story engine"]
    V["Speech<br/>Web Speech API"]

    T --> NLP --> TS
    P --> CV --> TS
    U --> DSP --> TS
    D --> RD
    RD -- mood --> TS
    TS --> B
    B -- next pick --> M
    M -- play / skip / like --> B
    B --> S --> V
    RD --> V
```

### 1. The taste space

Every track, mood, photo, upload and listener lives in the same six numbers between 0 and 1:

| dimension | low end | high end |
|---|---|---|
| `energy` | calm | high-energy |
| `valence` | moody | bright |
| `tempo` | slow | fast |
| `warmth` | cool-toned | warm |
| `density` | sparse | busy |
| `dust` | clean | dusty |

Listening also has a **context**, taken from your local hour: morning (5–12), afternoon (12–17), evening (17–22) and late night. The brain learns separately that, say, you like darker music late at night.

### 2. Generative music

A track is a **recipe**:

```json
{ "seed": 1733156337, "bpm": 78, "root": 49, "mode": "major", "prog": [1, 4, 0, 5],
  "chordStyle": "stab", "ninth": true, "keys": "rhodes", "lead": "flute", "groove": 1,
  "drums": 0.70, "swing": 0.38, "cutoff": 1887, "vinyl": 0.22, "wobble": 7.5, "rain": 0, "bars": 52 }
```
<sub>The recipe for <i>tip jar lullaby</i> by sleepy barista (track <code>t04</code>).</sub>

- **Arrangement** (`api/engine/music.py` ⇄ `web/src/audio/arrange.ts`) turns the recipe into note and drum events bar by bar. The song runs intro → A section → B section → outro, with melodies repeated in four-bar phrases.
- **Playback.** In the browser, `audio/player.ts` schedules those events live in Web Audio:
  - instruments: Rhodes, piano, guitar, pad, bell, violin, flute, bass, kick, snare and hats;
  - sidechain ducking, a low-pass filter, tape wobble, and vinyl-crackle and rain beds.
- **Server rendering.** On the server, `synth.py` renders the same events to WAV with NumPy.
- **Same song everywhere.** Both sides use a bit-identical seeded RNG (FNV-1a + mulberry32), so a track id is always the same song in Python and TypeScript.
- **Honest numbers.** `scripts/build_catalog.py` designs 12 artists × 4 tracks, renders each one and lets the DSP ears listen to it. Each track's stored features are **68 % what it was designed to be + 32 % what the ears measured**.

### 3. The brain: a contextual bandit

Recommendations come from **LinUCB** (Li et al., 2010), run over a 37-dimensional feature map of each track:

$$x = \big[\,1,\; g,\; g^2,\; \text{onehot}(\text{context}) \otimes g\,\big], \qquad g = f - 0.5$$

$$\text{score}(x) = \underbrace{\theta^\top x}_{\text{what you like}} + \underbrace{\alpha\sqrt{x^\top A^{-1} x}}_{\text{curiosity}}$$

- **Learning a sweet spot.** Centring on 0.5 and adding squared terms lets a *linear* model learn a sweet spot (medium energy, say) instead of "more is always better".
- **Updates after every signal.** `A⁻¹` is updated with Sherman–Morrison (λ = 1.5), so one play, skip or like changes the very next pick.
- **Rewards** come from what you do, including the 30-second rule:

| signal | reward | weight |
|---|---|---|
| finished the song | +1 | 1.0 |
| like | +1 | 1.5 |
| replay | +0.6 | 0.8 |
| unlike | −0.3 | 0.6 |
| dislike | −1 | 2.0 |
| skip in the first 30 s | −1 | 1.6 (under 10 s) / 1.2 |
| skip later | 2 × fraction played − 1 (at least −0.4) | 0.8 |

- **Ranking pipeline.** UCB score → recency penalty → min–max normalisation → blend with the station's mood ("vibe steering") → MMR diversity → at most two songs per artist.
- **Wildcards.** A pick that ranks high only because of the curiosity term is labelled *exploring*.
- **Explanations.** Each pick comes with per-dimension contributions, a "because you liked …" neighbour, and a one-line *thought* after every signal, all shown in the brain panel. That panel also exposes α, the explore/exploit dial.

### 4. Language, ears and eyes

**NLP: `parse_vibe`** (`nlp.py` ⇄ `nlp.ts`, sharing `shared/lexicon.json`)

- **Input.** Free text, slang and emoji included, such as `"rainy sunday, cozy but not too sad ☕"`.
- **Output.** A target point in the taste space plus a word-by-word trace of *why*.
- **What it handles:**
  - phrases;
  - negation (*not*);
  - softeners (*not too X* scales the effect by 0.35);
  - intensifiers (*super*, *lowkey*);
  - contrast (the clause after *but* counts 1.25×);
  - typos, via edit distance;
  - durations (*25 min*).
- **The barista chat** in the side panel adds intent detection on top: play, adjust, similar, skip, like, explain, focus, stats and more. It uses exemplar regexes plus trigram similarity.

**DSP ears** (`dsp.py` ⇄ `ears.ts`)

- **Preprocessing.** Audio is converted to mono and resampled to 11 025 Hz.
- **Measurements:**
  - RMS loudness;
  - spectral centroid and flatness;
  - spectral-flux onsets;
  - tempo, from onset autocorrelation;
  - key and mode, from chroma with Krumhansl–Schmuckler profiles.
- **Result.** Any song you upload becomes a real library track that the brain understands.

**CV eyes** (`vision.py` ⇄ `vision.ts`)

- **Measurements:**
  - a k-means++ colour palette;
  - brightness, saturation and warmth;
  - contrast;
  - Hasler–Süsstrunk colourfulness;
  - Sobel edge density and grain.
- **Result.** These map into the taste space and pick the nearest named scene. On the server, an optional OpenCV smile detector lifts the mood for selfies.

### 5. The podcast: a story engine

`stories.py` ⇄ `stories.ts` writes a short piece of second-person radio fiction around a handful of tracks.

- **Story beats.** Each episode has a place, a time, the weather, small details and a memory.
- **Song introductions.** Each song is introduced the way a late-night host would: how it feels, what it's played on, how fast it moves.
- **Sources.** Everything comes from `shared/stories.json` and a seeded RNG, so Python and TypeScript produce word-for-word the same episode.
- **Write your own.** Type one sentence ("hostel night before submission") and you get an episode built around it.

### 6. Read to me: document → performance

```mermaid
flowchart LR
    F[".pdf · .docx · .txt · .md · .html"] --> X["extract text<br/>pdf.js · zip+XML · DOMParser"]
    X --> C["split paragraphs<br/>quoted vs narration"]
    C --> SP["who's speaking?<br/>'…', Nora asked · NAME: line · pronouns · turn-taking"]
    SP --> E["how do they feel?<br/>punctuation · verbs · adverbs · lexicon"]
    E --> PR["emotion → prosody<br/>rate · pitch · volume"]
    PR --> VO["voice per character<br/>Web Speech API"]
    E --> MO["document mood → soundtrack"]
```

- **Extraction happens entirely in the browser.**
  - PDFs use a bundled **pdf.js**; paragraphs are rebuilt from line gaps and page numbers are dropped.
  - `.docx` files are unzipped with the native `DecompressionStream` and their XML is walked directly.
  - Plain text tries UTF-8, then UTF-16, then Windows-1252.
- **Who's speaking?** Speakers are found from attribution verbs (*said, whispered, shouted, asked…*) before or after a quote.
  - Role nouns become characters: *her grandfather* → **Grandfather**.
  - Scripts written as `NAME: line` are understood directly.
  - Pronouns and turn-taking fill the gaps.
- **How do they feel?** Each line gets one of 11 emotions: neutral, happy, sad, excited, angry, tense, whispered, shouted, asking, hesitant or tender. Each emotion bends rate, pitch and volume. For example, *whispered* is slower and at 40 % volume.
- **Casting.** Every character gets a different installed voice. If there are more characters than voices, they get distinct pitch and rate "timbres" instead.
- **Controls.** You can recast any character, audition voices, change expressiveness and speed, or tap any line to start there.
- **Soundtrack.** The document's overall mood is parsed by the NLP and steers a quiet lofi bed underneath.
- **Server parity.** The same engine is mirrored in `api/engine/reader.py`, with server-side extraction via `pypdf`. Both produce identical scripts for the same text.

### 7. Two engines, one behaviour

```mermaid
flowchart TB
    UI["React UI<br/>pages · shell · player"] --> ST["store + actions"]
    ST --> EI{{"Engine interface"}}
    EI -->|"/api/health answers"| SE["ServerEngine<br/>fetch + JWT"]
    EI -->|"offline / ?engine=device"| DE["DeviceEngine<br/>localStorage + IndexedDB"]
    SE --> API["FastAPI · engine/*.py"] --> DB[("SQLite<br/>users · brains · events")]
    DE --> TS["brain/*.ts<br/>TypeScript port of the engine"]
```

- **Choosing an engine.** On start, `pickEngine()` probes `/api/health` with a 900 ms timeout.
  - If it answers, you get an anonymous JWT session and a per-user brain stored in SQLite.
  - If not, the identical TypeScript port runs in the browser.
- **Shared data.** Both engines read the same `shared/*.json` files.
- **Kept in step.** The engine tests pin reference outputs (the RNG stream, arrangements, vibes, the reader's casting), and the TypeScript ports are checked against them.

---

## 🧰 Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Vite, a small custom store, `react-icons`, `react-aria` |
| Audio | Web Audio API (live synth, ambience, analyser), Web Speech API (host + reader voices) |
| Documents | `pdfjs-dist` (bundled, no worker file needed), native `DecompressionStream` for `.docx` |
| Backend | FastAPI, Uvicorn, Pydantic, PyJWT, SQLite |
| Maths | NumPy and SciPy (bandit, DSP, synth), Pillow (+ optional OpenCV) for vision, `pypdf` |
| Build | Vite for dev/prod; esbuild script for a single self-contained offline HTML file |
| Tests | pytest + httpx (engine, stories, reader, API), `tsc --noEmit` |

---

## 🚀 Getting started

### Prerequisites

- **Python 3.10+**
- **Node.js 20+** and npm
- A modern browser: Chrome, Edge or Safari (for Web Audio and speech)

### 1. Clone

```bash
git clone https://github.com/warismittal/lofi-coffee.git
cd lofi-coffee
```

### 2. Backend (FastAPI)

```bash
cd api
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload      # → http://localhost:8000/api/health
```

To regenerate the catalog from its recipes (optional, about 8 s), run `python -m scripts.build_catalog`.

### 3. Frontend (React + Vite)

In a second terminal:

```bash
cd web
npm install
npm run dev                        # → http://localhost:5173  (proxies /api → :8000)
```

Open **http://localhost:5173**, tap **connect**, and press play.

When FastAPI is reachable the app uses the **server brain**; otherwise it quietly runs the **on-device brain**. To check which mode you're in, run `lofi.state().engineKind` in the browser console. Add `?engine=device` to the URL to force on-device mode.

> **Frontend only?** Skip step 2: the app works fully in the browser without a backend.

### Production build

```bash
cd web && npm run build            # → web/dist (FastAPI serves it at /)
cd ../api && uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Single-file build

```bash
cd web && npm run single -- --out ../lofi-coffee.html
```

This produces one HTML file (about 2.3 MB) with all code, styles, logos and pdf.js inlined. Double-click it and it runs offline on the on-device brain.

### Configuration

| variable | default | what it does |
|---|---|---|
| `LOFI_SECRET` | random key saved in `api/data/` | JWT signing key |
| `LOFI_DB` | `api/data/lofi.db` | SQLite database path |
| `LOFI_MUSIC` | `api/music/` | folder of your own songs (mp3, m4a, wav, ogg, flac), served at `/api/music` |
| `VITE_API_URL` | same origin | where the frontend looks for the API |

### Speech troubleshooting

If the reader or podcast host is silent:

- check that the tab isn't muted;
- on a Mac, make sure a system voice is installed: *System Settings → Accessibility → Spoken Content*;
- read the status line under the cast panel, which says whether speech is working, waiting or blocked.

---

## 📁 Project structure

```
lofi-coffee/
├── shared/                  data both engines read
│   ├── catalog.json         48 generated tracks: recipe + features + cover palette
│   ├── lexicon.json         NLP vocabulary: words, phrases, emoji → taste-space nudges
│   ├── stories.json         places, details, memories and host lines for episodes
│   └── coffee.json          "coffee order" personas used for cold start and reports
│
├── api/                     Python backend
│   ├── app/
│   │   ├── main.py          FastAPI routes
│   │   └── store.py         SQLite: users, brains, libraries, event log
│   ├── engine/              the brain, in Python
│   │   ├── space.py         the 6-d taste space + listening contexts
│   │   ├── rng.py           seeded RNG, bit-identical to the TypeScript one
│   │   ├── music.py         recipe → bar-by-bar arrangement
│   │   ├── synth.py         NumPy renderer → WAV
│   │   ├── dsp.py           the ears: tempo, key, loudness, texture
│   │   ├── vision.py        the eyes: palette, light, edges → vibe
│   │   ├── nlp.py           parse_vibe + barista chat intents
│   │   ├── brain.py         LinUCB bandit, rewards, explanations
│   │   ├── stories.py       podcast episode writer
│   │   ├── reader.py        document → cast, lines, emotions
│   │   ├── catalog.py       designs + measures the 48-track catalog
│   │   └── insights.py      listening report + taste map (PCA)
│   ├── scripts/build_catalog.py
│   ├── music/               drop your own songs here
│   └── tests/               test_engine.py · test_api.py
│
├── web/                     React frontend
│   ├── index.html
│   ├── public/              logo + favicon PNG/SVG
│   ├── scripts/build-single.mjs
│   └── src/
│       ├── App.tsx          routes + intro + layout
│       ├── styles.css       the whole plum design system
│       ├── brain/           TypeScript ports: space, rng, nlp, brain, ears,
│       │                    vision, stories, reader, docs (file extraction)
│       ├── audio/           arrange.ts (song structure) · player.ts (Web Audio synth)
│       ├── engine/          DeviceEngine / ServerEngine behind one interface
│       ├── state/           store, actions, radio host, reader performer, file vault
│       ├── pages/           main (home, songs, playlists, radio, podcast),
│       │                    reader, story (episodes, artists, playlists)
│       └── ui/              shell (nav, deck, side panel), stage (intro),
│                            now (full-screen player), covers, instruments
│
└── docs/
    ├── ARCHITECTURE.md      deeper technical notes
    ├── banner.png
    ├── brand/               logo, wordmark and lockups (SVG) + palette
    └── screenshots/
```

---

## 🔌 API reference

All routes live under `/api`. Everything except `health` and `session` expects `Authorization: Bearer <token>` from `POST /api/session`.

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/health` | engine probe used by the frontend |
| `POST` | `/session` | create an anonymous user, returns a JWT |
| `GET` | `/catalog` | all tracks with recipes and features |
| `GET` | `/tracks/{id}/audio.wav` | server-rendered audio (cached) |
| `POST` | `/onboarding` | seed the brain's prior from coffee-order choices |
| `POST` | `/recommend` | ranked picks; optional `vibe`, `similar_to`, `alpha` |
| `POST` | `/feedback` | play / complete / skip / like / dislike → reward + a "thought" |
| `GET` | `/brain` | current state: peaks, α, recent thoughts |
| `PUT` | `/brain/alpha` | set the explore/exploit dial |
| `POST` | `/brain/reset` | forget everything |
| `POST` | `/nlp/vibe` | text → taste-space target + trace |
| `POST` | `/nlp/chat` | barista chat: intent + reply |
| `POST` | `/cv/vibe` | image upload → vibe |
| `POST` | `/audio/analyze` | WAV upload → measured features |
| `POST` | `/story` | write a podcast episode |
| `GET` | `/music` · `/music/{name}` | list or stream songs from your music folder |
| `POST` | `/read/script` | text → performance script |
| `POST` | `/read/file` | document upload → performance script |
| `GET` | `/me/report` | listening report |
| `GET` | `/map` | 2-D taste map (PCA) of the catalog |
| `GET` · `PUT` | `/library` | likes, playlists, history |
| `GET` | `/explain/{id}` | why the brain would (or wouldn't) pick a track |
| `GET` | `/arrangement/{id}` | the bar-by-bar arrangement of a track |

Interactive docs are at **http://localhost:8000/docs** while the server runs.

---

## ✅ Testing

```bash
cd api
pip install -r requirements-dev.txt
pytest -q                 # 28 tests: engine, music, NLP, bandit, stories, reader, API

cd ../web
npm run typecheck
```

The engine tests pin reference values (for example the seeded RNG stream) that the TypeScript ports in `web/src/brain/` were checked against. That is how a song, a story or a script comes out the same in both engines.

---

## 🎨 Design

One plum ombre runs through the whole app, from midnight to blush:

<p align="center"><img src="docs/brand/palette.png" alt="Palette: #0C0420 #5D3C64 #7B466A #9F6496 #BA6E8F #D391B0" width="100%"></p>

| token | hex | used for |
|---|---|---|
| night | `#0C0420` | page background, deepest shadow |
| plum | `#5D3C64` | surfaces, the bottom of the ombre |
| mauve | `#7B466A` | cards, the logo's glow |
| orchid | `#9F6496` | secondary accents |
| rose | `#BA6E8F` | hover states, highlights |
| blush | `#D391B0` | primary buttons, active nav, the italic *coffee* |

- **Type:**
  - *Instrument Serif* for display;
  - *Figtree* for UI text;
  - *JetBrains Mono* for numbers and timestamps;
  - the wordmark is *Lora* (regular + italic), converted to outlines so it renders the same everywhere.
- **Logo:** a winking coffee cup wearing headphones, inside a planet-like orb with an orbit ring. Files are in [`docs/brand/`](docs/brand):

| file | use |
|---|---|
| `logo.svg` | the full mark (512 px artboard) |
| `logo-small.svg` | simplified mark for favicons and sizes ≤ 48 px |
| `wordmark-dark.svg` / `wordmark-light.svg` | "lofi *coffee*" for dark / light backgrounds |
| `lockup-dark.svg` / `lockup-light.svg` | mark + wordmark side by side |

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.svg">
    <img src="docs/brand/lockup-light.svg" alt="lofi coffee lockup" width="420">
  </picture>
</p>

### Keyboard

| key | action |
|---|---|
| `Space` | play / pause |
| `Shift` + `←` / `→` | previous / next |
| `L` | like the current song |
| `Esc` | close panels |

---

## 🔒 Privacy

- **On-device mode:** everything stays in your browser. Your brain, library, uploads and documents live in `localStorage` and IndexedDB, and documents are parsed locally and never uploaded.
- **Server mode:** the backend stores an anonymous id, your brain's numbers, your library and a play/skip event log. Nothing else.

---

## 🙏 Credits

- **LinUCB:** L. Li, W. Chu, J. Langford, R. Schapire, *A Contextual-Bandit Approach to Personalized News Article Recommendation*, WWW 2010.
- **Key finding:** Krumhansl–Schmuckler key profiles.
- **Colourfulness:** D. Hasler & S. Süsstrunk, *Measuring Colourfulness in Natural Images*, 2003.
- **Software:** [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0), [Lora](https://fonts.google.com/specimen/Lora) and the Google Fonts above (SIL OFL), [react-icons](https://react-icons.github.io/react-icons/).

<p align="center">
  <img src="docs/brand/logo-512.png" width="72" alt=""><br>
  <sub>Built by <a href="https://github.com/warismittal">Waris</a> · brewed slowly, best served late at night</sub>
</p>
