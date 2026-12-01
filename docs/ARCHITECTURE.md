# Architecture

```
            ┌──────────── web (React 19) ────────────┐
 user ──▶   │ pages · shell · Now Brewing            │
            │        │ actions/store                 │
            │        ▼                               │
            │  Engine interface ──┬─ DeviceEngine ───┼─▶ brain/*.ts (in-browser port)
            │                     └─ ServerEngine ───┼─▶ FastAPI /api/*  ─▶ engine/*.py + SQLite
            │  audio/player.ts  (WebAudio synth)     │
            └────────────────────────────────────────┘
```

`pickEngine()` probes `/api/health` with a 900 ms timeout. If the probe succeeds, the frontend uses the server, which holds a per-user brain in SQLite behind a JWT session. Otherwise it runs the identical engine locally. Both share `shared/*.json`, and the RNGs (FNV-1a, mulberry32) are bit-identical, so a recipe renders the same song in Python and TypeScript.

## 1. The taste space

Six dimensions, each 0–1: **energy, valence (mood), tempo, warmth, density, dust**. Tracks, vibes, photos, coffee orders, uploaded songs and the brain's "sweet spot" all live in this one space. That shared space is what lets the NLP, CV and DSP senses feed the same brain.

Four contexts come from the local hour: morning 5–12, afternoon 12–17, evening 17–22, late night.

## 2. Music generation

A track is a **recipe** (seed, bpm, root, mode, progression, chord style, instrument choice, groove, swing, filter cutoff, vinyl, wobble, rain, bars).

`music.py` / `arrange.ts` expand it deterministically into bar events:
- **sections:** intro (4 bars) → A → B (third quarter) → outro (4 bars)
- **melody:** repeated in 4-bar phrases

`synth.py` renders WAV with numpy. `player.ts` schedules the same events live in WebAudio, using:
- rhodes, piano, pad, bell, flute, bass, kick, snare and hats
- sidechain ducking, a lowpass, wobble on the detune, and vinyl and rain beds

Catalogue features are **68 % designed + 32 % measured**: every track is rendered and run through the DSP ears, so the numbers are honest.

## 3. The brain — LinUCB contextual bandit

- Features: `x = [1, g, g², onehot(ctx) ⊗ g]` with `g = f − 0.5`, which gives 37 dimensions.
- Prior θ₀ encodes a bowl centred on the onboarding taste `t`: bias `0.5 − aΣu²`, linear `2a·u`, square `−a`, where `u = t − 0.5`.
- `A⁻¹` is updated with Sherman–Morrison (λ = 1.5). Score = `θᵀx + α·√(xᵀA⁻¹x)`.
- **Rewards:**

  | signal | reward | weight |
  |---|---|---|
  | complete | +1 | 1 |
  | like | +1 | 1.5 |
  | replay | +0.6 | 0.8 |
  | unlike | −0.3 | 0.6 |
  | dislike | −1 | 2 |
  | skip before 30 s | −1 | 1.6 if under 10 s, else 1.2 |
  | later skip | max(−0.4, 2·fraction − 1) | 0.8 |

- **Ranking:** UCB score → recency penalty → min-max normalisation → blend with vibe steering → MMR diversity → at most 2 tracks per artist. A pick whose mean-only rank is far below its UCB rank is flagged *exploring* ("wildcards").
- **Peaks:** the sweet spot per dimension is `0.5 − lin / (2·sq)`, which is the radar shown in the brain panel.
- **Explanations:** per-dimension contributions vs an average track, a "because you liked …" nearest neighbour, and a one-line "thought" after every signal.

## 4. NLP

Text is tokenised and fuzzy-matched (edit distance) against `lexicon.json`: phrases, words, emoji and ambience words.

Modifiers:
- **negators** flip the next effect
- **"not too X"** becomes a softener (×0.35)
- **intensifiers and softeners** scale the effect
- **contrast** ("but") weights the clause after it ×1.25

The sum is tanh-squashed around the user's current taste. Durations and song counts are extracted.

The barista classifies intents (play_vibe, adjust, similar, skip, like, dislike, explain, focus, ambience, stats, help). It uses exemplar regex plus trigram Jaccard with a 0.45 threshold, falling back to treating the message as a vibe.

## 5. Computer vision

Pixels are downsampled, then measured:
- k-means++ palette
- brightness, saturation and warmth (r − b)
- contrast
- Hasler–Süsstrunk colourfulness
- Sobel edge density and high-frequency grain

These map linearly into the taste space, and a nearest named scene is chosen. The server adds OpenCV Haar smile detection when it is available (a smile lifts the mood).

## 6. DSP ears

Audio is converted to mono and resampled to 11 025 Hz, then measured:
- RMS loudness
- spectral centroid and flatness
- spectral-flux onsets → onset rate
- tempo by onset autocorrelation with an 85 bpm prior
- chroma (4096-sample frames, whitened) → Krumhansl–Schmuckler key and mode

Uploaded songs become playable library tracks with measured features, so the brain can recommend around them.

## 7. API

| method | path | |
|---|---|---|
| GET | `/api/health` | engine probe |
| POST | `/api/session` | anonymous user + JWT |
| GET | `/api/catalog` | tracks |
| GET | `/api/tracks/{id}/audio.wav` | server-rendered audio (cached) |
| POST | `/api/onboarding` | coffee orders → prior |
| POST | `/api/recommend` | ranked picks (+ `vibe`, `similar_to`, `alpha`) |
| POST | `/api/feedback` | play/skip/like/… → reward → thought |
| GET / PUT / POST | `/api/brain`, `/api/brain/alpha`, `/api/brain/reset` | |
| POST | `/api/nlp/vibe`, `/api/nlp/chat` | |
| POST | `/api/cv/vibe` | image upload |
| POST | `/api/audio/analyze` | WAV upload |
| POST | `/api/story` | write a podcast episode |
| GET | `/api/music`, `/api/music/{name}` | songs from `api/music/` (or `LOFI_MUSIC`) |
| POST | `/api/read/script`, `/api/read/file` | text or document → performance script |
| GET | `/api/me/report`, `/api/map` | insights |
| GET / PUT | `/api/library` | likes, playlists, history |
| GET | `/api/explain/{id}`, `/api/arrangement/{id}` | |

## 8. Story engine (podcast)

`stories.py` / `stories.ts` build an episode from a setting (rainy café, rooftop, hostel at 3am, seaside, late diner, …) and 3–4 tracks.

- **Segments.** Talk segments alternate with songs.
- **Talk.** Talk is assembled from `shared/stories.json` beats: opening scene, small details, a memory, a song introduction (feel, instrument, bpm and key), and a sign-off.
- **Determinism.** A seeded RNG keeps Python and TypeScript word-for-word identical.
- **Liner-notes episodes.** These are written around one artist's tracks, using their backstory.
- **Hosting.** In the browser, `state/radio.ts` speaks the talk with the Web Speech API and ducks the music under the host.

## 9. Read to me (document performer)

1. **Extract** (`brain/docs.ts`):
   - PDF via bundled pdf.js on the main thread; paragraphs come from y-gaps and page-number lines are dropped;
   - `.docx` via an in-house zip reader + `DecompressionStream('deflate-raw')` → `<w:p>/<w:t>`;
   - HTML via DOMParser;
   - text tries UTF-8, then UTF-16 BOM, then Windows-1252.
   The server mirror (`reader.extract_text`) uses pypdf.
2. **Chunk:** paragraphs are split into quoted speech and narration. Short unpunctuated quotes are treated as titles, not speech.
3. **Attribute:**
   - `"…," Nora asked` / `Nora asked, "…"` (case-sensitive: a role noun, a capitalised name or a pronoun);
   - role nouns become characters ("her grandfather" → *Grandfather*);
   - `NAME: line` scripts are read directly;
   - pronoun resolution, then turn-taking for unattributed lines.
4. **Feel:** punctuation, speech verbs and adverbs, and a lexicon pick one of 11 emotions with an intensity. The document mood comes from `parseVibe`.
5. **Perform** (`state/performer.ts`):
   - `PROSODY[emotion]` bent by intensity × expressiveness sets rate, pitch and volume;
   - each character gets its own voice, or a pitch/rate timbre when voices run out;
   - speech is unlocked inside the click, a status line reports problems, and failures fall back to the default voice;
   - a lofi bed is steered by the document's mood.

## 10. Persistence

- **Server:** SQLite `users(id, name, created, brain, library)` + `events` log.
- **Device:** `localStorage` (`lofi.brain.v1`, `lofi.library.v1`, `lofi.read.v1`) plus IndexedDB for uploaded audio files. Access is guarded so the app still works when storage is blocked.
