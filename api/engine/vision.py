"""The 'eyes': turn any picture into a vibe.

Colour palette (k-means++), light, saturation, warmth, contrast,
colourfulness (Hasler & Süsstrunk 2003), edge density (Sobel) and grain are
mapped into the taste space, then matched to a scene. On the server an
optional OpenCV Haar cascade spots faces and smiles for selfie mode.
Mirrors web/src/brain/vision.ts.
"""
from __future__ import annotations

import colorsys
import io

import numpy as np
from PIL import Image

from .rng import Mulberry32
from .space import DIMS, clamp01, to_dict

SCENES = [
    ("rainy night", [0.25, 0.28, 0.30, 0.40, 0.30, 0.70]),
    ("golden hour", [0.50, 0.82, 0.55, 0.90, 0.45, 0.35]),
    ("neon city", [0.70, 0.50, 0.70, 0.18, 0.75, 0.25]),
    ("cozy café", [0.35, 0.58, 0.40, 0.82, 0.45, 0.55]),
    ("misty morning", [0.22, 0.62, 0.30, 0.50, 0.18, 0.45]),
    ("deep forest", [0.30, 0.60, 0.35, 0.58, 0.55, 0.35]),
    ("summer daydream", [0.55, 0.85, 0.60, 0.70, 0.40, 0.20]),
    ("midnight blue", [0.28, 0.32, 0.35, 0.20, 0.25, 0.35]),
]
HUES = [(15, "red"), (45, "orange"), (70, "yellow"), (160, "green"), (200, "teal"), (255, "blue"), (290, "purple"), (335, "pink"), (360, "red")]


def hue_name(h: float) -> str:
    for edge, name in HUES:
        if h * 360 < edge:
            return name
    return "red"


def kmeans(px: np.ndarray, k: int = 5, iters: int = 10, seed: int = 7) -> tuple[np.ndarray, np.ndarray]:
    r = Mulberry32(seed)
    centers = [px[int(r() * len(px))]]
    for _ in range(1, k):
        d = np.min(((px[:, None, :] - np.array(centers)[None]) ** 2).sum(-1), axis=1)
        cum = np.cumsum(d)
        if cum[-1] <= 0:
            centers.append(px[int(r() * len(px))])
            continue
        centers.append(px[int(np.searchsorted(cum, r() * cum[-1]))])
    c = np.array(centers, float)
    for _ in range(iters):
        lab = np.argmin(((px[:, None, :] - c[None]) ** 2).sum(-1), axis=1)
        for j in range(k):
            m = lab == j
            if m.any():
                c[j] = px[m].mean(0)
    lab = np.argmin(((px[:, None, :] - c[None]) ** 2).sum(-1), axis=1)
    share = np.bincount(lab, minlength=k) / len(px)
    order = np.argsort(-share)
    return c[order], share[order]


def _sobel(l: np.ndarray) -> np.ndarray:
    p = np.pad(l, 1, mode="edge")
    gx = (p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])
    gy = (p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:])
    return np.hypot(gx, gy) / 4


def analyze_pixels(rgb: np.ndarray) -> dict:
    """rgb: HxWx3 floats in 0..1 (already downscaled to ~128px)."""
    px = rgb.reshape(-1, 3)
    R, G, B = px[:, 0], px[:, 1], px[:, 2]
    mx, mn = px.max(1), px.min(1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    lum = 0.299 * R + 0.587 * G + 0.114 * B
    L = lum.reshape(rgb.shape[:2])
    brightness = float(mx.mean())
    saturation = float(sat.mean())
    warmth = clamp01((float((R - B).mean()) + 0.3) / 0.6)
    contrast = clamp01(float(lum.std()) / 0.3)
    rg, yb = R - G, 0.5 * (R + G) - B
    colorful = clamp01((np.hypot(rg.std(), yb.std()) + 0.3 * np.hypot(rg.mean(), yb.mean())) / 0.45)
    edges = clamp01(float((_sobel(L) > 0.12).mean()) / 0.35)
    blur = (np.pad(L, 1, mode="edge")[:-2, 1:-1] + np.pad(L, 1, mode="edge")[2:, 1:-1]
            + np.pad(L, 1, mode="edge")[1:-1, :-2] + np.pad(L, 1, mode="edge")[1:-1, 2:]) / 4
    grain = clamp01(float(np.abs(L - blur).mean()) / 0.06)
    # dominant hue, weighted by saturation
    hues = np.array([colorsys.rgb_to_hsv(*p)[0] for p in px[:: max(1, len(px) // 2500)]])
    w = sat[:: max(1, len(px) // 2500)] + 1e-3
    hist = np.bincount(np.minimum((hues * 24).astype(int), 23), weights=w, minlength=24)
    dom_hue = (int(np.argmax(hist)) + 0.5) / 24

    centers, share = kmeans(px[:: max(1, len(px) // 4000)])
    palette = [{"hex": "#%02x%02x%02x" % tuple(int(round(c * 255)) for c in col), "share": round(float(s), 3)}
               for col, s in zip(centers, share)]

    metrics = {"brightness": brightness, "saturation": saturation, "warmth": warmth, "contrast": contrast,
               "colorfulness": colorful, "edges": edges, "grain": grain}
    vec = np.array([
        clamp01(0.1 + 0.5 * colorful + 0.35 * edges + 0.2 * contrast - 0.15 * (1 - brightness)),
        clamp01(0.05 + 0.55 * brightness + 0.25 * saturation + 0.2 * warmth - 0.1 * (1 - brightness) * (1 - warmth)),
        0.0,
        clamp01(0.15 + 0.75 * warmth),
        clamp01(0.08 + 0.9 * edges + 0.3 * grain),
        clamp01(0.15 + 0.5 * (1 - saturation) * (1 - abs(brightness - 0.5)) + 0.35 * grain),
    ])
    vec[2] = clamp01(0.25 + 0.6 * (vec[0] - 0.2) + 0.15 * edges)
    scene = min(SCENES, key=lambda s: float(np.sum((np.array(s[1]) - vec) ** 2)))[0]
    light = "bright" if brightness > 0.66 else "dim" if brightness < 0.38 else "soft-lit"
    tone = "warm" if warmth > 0.58 else "cool" if warmth < 0.42 else "neutral"
    texture = "busy, detailed" if edges > 0.55 else "calm, soft-edged" if edges < 0.25 else "gently textured"
    caption = f"{light}, {tone} {hue_name(dom_hue)}s, {texture} → reads like a {scene}"
    return {
        "palette": palette,
        "metrics": {k: round(float(v), 3) for k, v in metrics.items()},
        "dominant_hue": hue_name(dom_hue),
        "vector": to_dict(vec),
        "scene": scene,
        "caption": caption,
    }


def load_image(data: bytes, size: int = 128) -> tuple[Image.Image, np.ndarray]:
    img = Image.open(io.BytesIO(data))
    img = img.convert("RGB")
    small = img.copy()
    small.thumbnail((size, size))
    return img, np.asarray(small, float) / 255.0


def detect_faces(img: Image.Image) -> dict:
    """Optional selfie mode. Needs opencv-python; returns {} without it."""
    try:
        import cv2
    except Exception:
        return {}
    arr = np.asarray(img.convert("L"))
    scale = 480 / max(arr.shape)
    if scale < 1:
        arr = cv2.resize(arr, (int(arr.shape[1] * scale), int(arr.shape[0] * scale)))
    try:
        face_c = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
        smile_c = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_smile.xml")
    except Exception:
        return {}
    if face_c.empty() or smile_c.empty():
        return {}
    faces = face_c.detectMultiScale(arr, 1.1, 5, minSize=(40, 40))
    smiles = 0
    for (x, y, w, h) in faces:
        roi = arr[y + h // 2: y + h, x: x + w]
        if len(smile_c.detectMultiScale(roi, 1.7, 20, minSize=(20, 10))):
            smiles += 1
    return {"faces": int(len(faces)), "smiles": int(smiles)}


def analyze_image(data: bytes) -> dict:
    img, rgb = load_image(data)
    res = analyze_pixels(rgb)
    faces = detect_faces(img)
    if faces:
        res["faces"] = faces
        if faces.get("smiles"):
            v = res["vector"]
            v["valence"] = round(clamp01(v["valence"] + 0.15), 4)
            v["energy"] = round(clamp01(v["energy"] + 0.05), 4)
            res["caption"] += " · smile detected, brightening it up"
    return res


def vec_of(res: dict) -> np.ndarray:
    return np.array([res["vector"][k] for k in DIMS])
