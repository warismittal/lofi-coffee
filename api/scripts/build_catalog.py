"""Regenerate shared/catalog.json: design, render and *listen* to every track.

    python -m scripts.build_catalog      (run from the api/ folder)
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine import catalog  # noqa: E402

if __name__ == "__main__":
    t0 = time.time()
    tracks = catalog.write()
    print(f"built {len(tracks)} tracks in {time.time() - t0:.1f}s -> {catalog.CATALOG_PATH}")
    for t in tracks[:4]:
        print(t["id"], t["title"], t["key"], t["recipe"]["bpm"], "bpm", "heard:", t["measured"]["tempo_bpm"], t["measured"]["key"])
