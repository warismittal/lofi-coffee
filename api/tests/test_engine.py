import io
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine import brain as B  # noqa: E402
from engine import catalog, dsp, insights, music, nlp, synth, vision  # noqa: E402
from engine.rng import Mulberry32, fnv1a, mix  # noqa: E402
from engine.space import DIMS, context_of  # noqa: E402

TRACKS = catalog.load()


# ------------------------------------------------------------------ rng --
def test_rng_matches_reference_values():
    # reference values produced by web/src/brain/rng.ts (see web/scripts/parity.ts)
    assert fnv1a("lofi coffee") == 1076506899
    r = Mulberry32(42)
    assert [round(r(), 8) for _ in range(3)] == [0.60110375, 0.44829056, 0.85246579]
    assert mix(123, 4) == 387276814


# ---------------------------------------------------------------- music --
def test_arrangement_is_deterministic_and_shaped():
    rec = TRACKS[0]["recipe"]
    assert music.bar_events(rec, 10) == music.bar_events(rec, 10)
    intro = {e["type"] for e in music.bar_events(rec, 0)}
    body = {e["type"] for e in music.bar_events(rec, 8)}
    assert "kick" not in intro and "chord" in intro
    assert {"kick", "snare", "hat", "chord"} <= body
    assert music.section_of(rec, rec["bars"] - 1) == "outro"


def test_synth_renders_expected_length():
    rec = TRACKS[3]["recipe"]
    sig = synth.render(rec, sr=8000, start_bar=4, n_bars=2)
    expect = 2 * music.bar_seconds(rec)
    assert abs(len(sig) / 8000 - (expect + 1.0)) < 0.05
    assert np.max(np.abs(sig)) <= 0.9 and np.std(sig) > 0.02


# ------------------------------------------------------------------ dsp --
def test_ears_hear_tempo_of_a_click_track():
    sr = 11025
    for bpm in (72, 90):
        x = np.zeros(sr * 20, np.float32)
        step = int(sr * 60 / bpm)
        for i in range(0, len(x) - 400, step):
            x[i:i + 400] += np.random.default_rng(i).standard_normal(400) * np.exp(-np.arange(400) / 60)
        got = dsp.analyze(x, sr)["raw"]["tempo_bpm"]
        assert abs(got - bpm) < 3, (bpm, got)


def test_ears_hear_major_vs_minor():
    sr = 11025
    t = np.arange(sr * 8) / sr

    def chord(notes):
        return sum(np.sin(2 * np.pi * 440 * 2 ** ((n - 69) / 12) * t) for n in notes).astype(np.float32)
    assert dsp.analyze(chord([60, 64, 67, 72]), sr)["raw"]["key"].endswith("major")
    assert dsp.analyze(chord([57, 60, 64, 69]), sr)["raw"]["key"].endswith("minor")


def test_wav_roundtrip():
    sig = np.sin(np.linspace(0, 400, 22050)).astype(np.float32) * 0.5
    x, sr = dsp.read_wav(synth.to_wav_bytes(sig, 22050))
    assert sr == 22050 and abs(len(x) - len(sig)) == 0


def test_catalog_features_in_range():
    assert len(TRACKS) == 48
    for t in TRACKS:
        assert all(0 <= t["features"][k] <= 1 for k in DIMS)
        assert 120 < t["duration"] < 200


# ------------------------------------------------------------------ nlp --
def test_vibe_parser_handles_slang_negation_and_typos():
    r = nlp.parse_vibe("rainy sunday, cozy but not too sad ☕")
    assert r["target"]["warmth"] > 0.8 and r["target"]["valence"] < 0.35
    assert "rain" in r["ambience"]
    happy = nlp.parse_vibe("not sad at all, lowkey happy")
    assert happy["target"]["valence"] > 0.75
    typo = nlp.parse_vibe("studdy music")
    assert typo["mode"] == "focus" and any(t.get("fuzzy") for t in typo["tokens"])
    assert nlp.parse_vibe("gym hype 🔥 10 songs")["count"] == 10
    assert nlp.parse_vibe("lofi for 1 hour")["minutes"] == 60


def test_chat_intents():
    cases = {"faster": "adjust", "skip": "skip", "why this song?": "explain", "add rain sounds": "ambience",
             "start a 50 min focus session": "focus", "play something like this": "similar",
             "cozy cafe afternoon": "play_vibe", "my stats": "stats", "banana": "unknown"}
    for text, intent in cases.items():
        assert nlp.chat(text)["intent"] == intent, text
    assert nlp.chat("start a 50 min focus session")["actions"][0]["minutes"] == 50


# --------------------------------------------------------------- vision --
def _img(color, noise=0.0, size=(96, 96)):
    rng = np.random.default_rng(1)
    a = np.ones((*size, 3)) * np.array(color) + rng.standard_normal((*size, 3)) * noise
    buf = io.BytesIO()
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(buf, "PNG")
    return buf.getvalue()


def test_vision_reads_warm_vs_cold_light():
    sunset = vision.analyze_image(_img([0.98, 0.62, 0.25]))
    night = vision.analyze_image(_img([0.08, 0.10, 0.22]))
    assert sunset["vector"]["warmth"] > night["vector"]["warmth"] + 0.3
    assert sunset["vector"]["valence"] > night["vector"]["valence"] + 0.3
    assert len(sunset["palette"]) == 5 and sunset["palette"][0]["hex"].startswith("#")
    grainy = vision.analyze_image(_img([0.5, 0.5, 0.5], noise=0.2))
    assert grainy["vector"]["dust"] > vision.analyze_image(_img([0.5, 0.5, 0.5]))["vector"]["dust"]


# ---------------------------------------------------------------- brain --
def _track(tid):
    return next(t for t in TRACKS if t["id"] == tid)


def test_prime_sets_sweet_spot():
    br = B.Brain()
    br.prime([0.3, 0.7, 0.4, 0.8, 0.3, 0.5])
    p = br.peaks("evening")
    assert abs(p["energy"] - 0.3) < 1e-6 and abs(p["warmth"] - 0.8) < 1e-6


def test_skips_teach_the_brain():
    br = B.Brain(alpha=0.0)
    br.prime([0.5] * 6)
    hype = [t for t in TRACKS if t["artist"] == "lime soda club"]
    calm = [t for t in TRACKS if t["artist"] == "cloud nine collective"]
    before = br.mean_bonus(B.feats(hype[0]), "late_night")[0] - br.mean_bonus(B.feats(calm[0]), "late_night")[0]
    for t in hype[1:]:
        br.feedback(t, "skip", "late_night", position=6)
    for t in calm[1:]:
        br.feedback(t, "complete", "late_night")
    after = br.mean_bonus(B.feats(hype[0]), "late_night")[0] - br.mean_bonus(B.feats(calm[0]), "late_night")[0]
    assert after < before - 0.3
    recs = br.recommend(TRACKS, "late_night", n=5)
    assert hype[0]["id"] not in [r["track_id"] for r in recs]
    assert br.thoughts and "loud no" in br.thoughts[0]["text"]


def test_context_is_learned_separately():
    br = B.Brain(alpha=0.0)
    br.prime([0.5] * 6)
    night = [t for t in TRACKS if t["artist"] in ("tokyo 2am", "neon arcade")]
    for _ in range(3):
        for t in night:
            br.feedback(t, "complete", "late_night")
    assert br.peaks("late_night")["warmth"] < br.peaks("morning")["warmth"]


def test_vibe_steers_recommendations():
    br = B.Brain()
    br.prime([0.5] * 6)
    vibe = nlp.parse_vibe("gym hype 🔥")
    recs = br.recommend(TRACKS, "afternoon", n=4, vibe=vibe, vibe_weight=0.85)
    assert np.mean([_track(r["track_id"])["features"]["energy"] for r in recs]) > 0.55


def test_serialisation_roundtrip():
    br = B.Brain()
    br.prime([0.4] * 6)
    br.feedback(TRACKS[0], "like", "evening")
    br2 = B.Brain.from_dict(br.to_dict())
    assert np.allclose(br.theta, br2.theta, atol=1e-6)
    assert br2.liked.keys() == br.liked.keys()


def test_reports_and_map():
    br = B.Brain()
    br.prime([0.35, 0.62, 0.45, 0.75, 0.4, 0.45])
    for t in TRACKS[:6]:
        br.feedback(t, "play", "evening")
        br.feedback(t, "complete", "evening")
    rep = insights.brew_report(br, TRACKS, "evening")
    assert rep["completes"] == 6 and rep["persona"]["name"]
    m = insights.taste_map(TRACKS, br.peaks("evening"))
    assert len(m["points"]) == 48 and m["you"] is not None


def test_context_of_hours():
    assert [context_of(h) for h in (7, 13, 19, 2)] == ["morning", "afternoon", "evening", "late_night"]


def test_reader_casts_and_feels():
    from engine import reader
    story = ('The platform was empty when Maya arrived.\n\n"Did I miss it?" she asked.\n\n'
             'Arjun looked up and smiled. "You\'re lucky."\n\n"Arjun?" Maya whispered. "Are you there?"\n\n'
             '"THE TRAIN!" Maya shouted.')
    s = reader.build_script(story, "t")
    who = [(l["speaker"], l["emotion"]) for l in s["lines"] if l["kind"] == "dialogue"]
    assert who[0] == ("maya", "question")
    assert who[1][0] == "arjun"
    assert ("maya", "whisper") in who and who[-1] == ("maya", "shout")
    assert {c["id"] for c in s["cast"]} == {"narrator", "maya", "arjun"}
    whisper = next(l for l in s["lines"] if l["emotion"] == "whisper")
    assert whisper["prosody"]["volume"] < 0.7


def test_reader_script_format_and_docx():
    import io
    import zipfile
    from engine import reader
    s = reader.build_script("HOST: Welcome back!\nGUEST: Thanks for having me.\nHOST: So what happened?", "pod")
    assert [l["speaker"] for l in s["lines"]] == ["host", "guest", "host"]
    assert s["lines"][2]["emotion"] == "question"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
                   '<w:p><w:r><w:t>Hello there.</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Second </w:t></w:r><w:r><w:t>para.</w:t></w:r></w:p></w:body></w:document>')
    assert reader.extract_text("a.docx", buf.getvalue()) == "Hello there.\n\nSecond para."
