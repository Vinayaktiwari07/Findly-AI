"""Two interchangeable image encoders, one reproducible late-fusion scorer."""

import os, json, re, math, threading, time
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from functools import lru_cache

BASE = Path(__file__).resolve().parents[1]
CAT = json.loads((BASE / "static/catalog.json").read_text("utf8"))
CLIP = os.getenv("FINDLY_ENGINE", "light") == "clip"
MODEL = os.getenv("FINDLY_MODEL", "openai/clip-vit-base-patch32")
LABELS = list(CAT["classes"])
ALIAS = {v: k for k, words in CAT["aliases"].items() for v in words.split()}
STOP = set(
    "the left lost found have with and this from for near about small case last item yesterday today there its was where has that some main very had seen please campus".split()
)


def tokens(text):
    return {
        ALIAS.get(x, x)
        for x in re.findall("[a-z0-9]+", text.lower())
        if len(x) > 1 and x not in STOP
    }


def norm(x):
    x = np.asarray(x, np.float32)
    return x / max(np.linalg.norm(x), 1e-8)


def cosine(a, b):
    return min(1.0, max(0.0, float(np.dot(a, b))))


def caption(x):
    return x["title"] + " " + x["description"]


@lru_cache(maxsize=1)
def model():
    import torch
    from transformers import CLIPModel, CLIPProcessor

    torch.set_num_threads(max(1, min(4, os.cpu_count() or 2)))
    net = CLIPModel.from_pretrained(MODEL, use_safetensors=False).eval()
    processor = CLIPProcessor.from_pretrained(MODEL, use_fast=False)
    return torch, net, processor


def array(result):
    return (
        (result if hasattr(result, "detach") else result.pooler_output)
        .detach()
        .cpu()
        .numpy()
    )


def texts(phrases):
    torch, net, p = model()
    with torch.inference_mode():
        d = p(
            text=phrases,
            truncation=True,
            padding=True,
            max_length=77,
            return_tensors="pt",
        )
        return np.stack([norm(x) for x in array(net.get_text_features(**d))])


@lru_cache(maxsize=1)
def classes():
    return texts(["a photo of " + x for x in CAT["classes"].values()])


def vision(images):
    torch, net, p = model()
    with torch.inference_mode():
        batch = p(images=images, return_tensors="pt")
        return np.stack([norm(x) for x in array(net.get_image_features(**batch))])


def descriptor(im):
    # Hellinger-normalized channel histograms and centered spatial features.
    im = ImageOps.fit(im.convert("RGB"), (64, 64))
    pix = np.asarray(im, np.float32) / 255
    hist = np.concatenate(
        [np.histogram(ch, bins=16, range=(0, 1))[0] for ch in pix.transpose(2, 0, 1)]
    )
    rgb = np.asarray(im.resize((8, 8)), np.float32) / 255
    gx, gy = np.gradient(pix.mean(axis=2))
    edge = np.hypot(gx, gy).reshape(8, 8, 8, 8).mean((1, 3))
    return norm(
        np.hstack(
            [
                norm(np.sqrt(hist)),
                norm((rgb - 0.5).flatten()),
                norm(edge.flatten()) * 0.75,
            ]
        )
    )


@lru_cache(maxsize=1)
def reference():
    return np.stack(
        [descriptor(Image.open(BASE / f"static/items/a{i}.jpg")) for i in range(12)]
    )


def inspect_image(im):
    v = vision([im])[0] if CLIP else descriptor(im)
    scores = classes() @ v if CLIP else reference() @ v
    i = int(np.argmax(scores))
    return v, (LABELS[i] if CLIP else CAT["samples"][i][1])


def encode(item, im):
    v, guess = inspect_image(im) if im is not None else (None, None)
    t = texts([caption(item)])[0] if CLIP else None
    return {
        "image": v.tolist() if v is not None else None,
        "text": t.tolist() if t is not None else None,
        "guess": guess,
        "engine": "clip" if CLIP else "light",
    }


def compare(a, b):
    aa, bb = a["features"], b["features"]
    same = aa["engine"] == bb["engine"]
    score = {}
    if same and aa["image"] and bb["image"]:
        raw = cosine(aa["image"], bb["image"])
        baseline = 0.49 if aa["engine"] == "clip" else 0.22
        score["Photo"] = max(0, (raw - baseline) / (1 - baseline))
    ta, tb = tokens(caption(a)), tokens(caption(b))
    word = len(ta & tb) / max(1, math.sqrt(len(ta) * len(tb)))
    if same and aa["text"] and bb["text"]:
        sim = cosine(aa["text"], bb["text"])
        score["Text"] = 0.65 * max(0, (sim - 0.38) / 0.62) + 0.35 * word
    else:
        score["Text"] = word
    if "Other" not in (a["category"], b["category"]):
        score["Category"] = float(a["category"] == b["category"])
    if "Other" not in (a["place"], b["place"]):
        score["Location"] = math.exp(
            -math.dist(CAT["places"][a["place"]], CAT["places"][b["place"]]) / 420
        )
    delta = (a["at"] - b["at"]) * (1 if a["kind"] == "found" else -1) / 86400000
    score["Time"] = math.exp(-abs(delta) / 5) * (0.35 if delta < -0.25 else 1)
    return fusion(score)


def fusion(score):
    w = {"Photo": 45, "Text": 25, "Category": 13, "Location": 10, "Time": 7}
    total = round(
        100 * sum(w[k] * v for k, v in score.items()) / sum(w[k] for k in score)
    )
    return {"score": total, "parts": {k: round(v * 100) for k, v in score.items()}}


class Gallery:
    """Immutable in-process search snapshot. A generation counter invalidates stale workers."""

    def __init__(self, records):
        self.rows = records
        self.indexes = {}
        if CLIP:
            import faiss

            for field in ("image", "text"):
                rows = [
                    (j, r["features"][field])
                    for j, r in enumerate(records)
                    if r["features"]["engine"] == "clip" and r["features"][field]
                ]
                if not rows:
                    continue
                ids, values = zip(*rows)
                m = np.asarray(values, dtype=np.float32)
                idx = (
                    faiss.IndexFlatIP(m.shape[1])
                    if len(ids) < 5000
                    else faiss.IndexHNSWFlat(m.shape[1], 24, faiss.METRIC_INNER_PRODUCT)
                )
                if hasattr(idx, "hnsw"):
                    idx.hnsw.efSearch = 96
                idx.add(m)
                self.indexes[field] = (idx, ids)

    def search(self, q, limit=8, photo_only=False):
        ids = set()
        for k, (idx, refs) in self.indexes.items():
            vec = q["features"][k]
            if vec and (not photo_only or k == "image"):
                result = idx.search(
                    np.asarray([vec], dtype=np.float32), min(150, len(refs))
                )[1][0]
                ids.update(refs[n] for n in result if n >= 0)
        if not ids or len(self.rows) <= 150:
            ids = range(len(self.rows))
        result = []
        for i in ids:
            row = self.rows[i]
            if row["id"] == q.get("id") or (
                not photo_only and row["kind"] == q["kind"]
            ):
                continue
            if photo_only:
                f, g = q["features"], row["features"]
                if not g["image"] or f["engine"] != g["engine"]:
                    continue
                score = fusion({"Photo": cosine(f["image"], g["image"])})
            else:
                score = compare(q, row)
            result.append({"id": row["id"], **score})
        return sorted(result, key=lambda x: (-x["score"], x["id"]))[:limit]
