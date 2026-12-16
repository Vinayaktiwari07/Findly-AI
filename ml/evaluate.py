"""Paired-view retrieval experiment. Inputs are intentionally independent of verification."""

import hashlib, json
from pathlib import Path
from PIL import Image
from server import rank
from server.rank import CAT, BASE

ALT = [
    "Lost my black wrist watch with a flexible band",
    "Olive day bag with tan patch, canvas",
    "White Bluetooth buds and charging box",
    "Chestnut coloured billfold, leather",
    "Blue steel thermos",
    "Black circular prescription specs",
    "Metal keychain on a red ribbon",
    "Dark red hooded sweatshirt",
    "Black padded headset",
    "Dark blue rucksack, bright orange pulls",
    "Mustard spiral diary",
    "Purple mobile phone",
]


def record(i, lost):
    title, category, place, txt = CAT["samples"][i]
    if lost:
        title = ALT[i]
        txt = ""
        if i % 3 == 0:
            place = list(CAT["places"])[i % 10 + 1]
        if i in (4, 8, 11):
            category = "Other"
    return dict(
        id=("b" if lost else "a") + str(i),
        kind="lost" if lost else "found",
        title=title,
        description=txt,
        category=category,
        place=place,
        at=86400000 * (2 + i % 4) - int(lost) * (i + 1) * 3600000,
    )


def run():
    records = [record(i, lost) for lost in [False, True] for i in range(12)]
    distractors = []
    for i, (title, desc) in enumerate(
        zip(
            [
                "Round smartwatch",
                "Olive backpack",
                "White earbuds",
                "Tan wallet",
                "Blue water bottle",
                "Black glasses",
                "Red keychain",
                "Burgundy sweatshirt",
                "Black headphones",
                "Navy backpack",
                "Yellow notebook",
                "Purple phone",
            ],
            [
                "Orange side button and round face",
                "Plain with side mesh and no logo",
                "Round clamshell charging box",
                "Leather with snap button",
                "Plastic cap with loop",
                "Rectangular eyeglass frame",
                "Red plastic circle fob",
                "Pullover with no zip",
                "Has a wired audio cable",
                "Silver zipper pulls",
                "Spiral and purple elastic",
                "Screen lit at the stop",
            ],
        )
    ):
        distractors.append(
            {
                **record(i, False),
                "title": title,
                "description": desc,
                "id": "c" + str(i),
            }
        )
    for x in records + distractors:
        im = Image.open(BASE / "static/items" / (x["id"] + ".jpg")).convert("RGB")
        x["features"] = rank.encode(x, im)
    # Opaque, reproducible identifiers keep the intended pair from winning every
    # tie simply because gallery filenames start with "a" and distractors with "c".
    pool = distractors + records[:12]
    names = {hashlib.sha256(r["id"].encode()).hexdigest(): r["id"] for r in pool}
    gallery = rank.Gallery([dict(r, id=k) for k, r in zip(names, pool)])
    output = {}
    for mode in ["Photo", "Text", "Fused"]:
        rows = []
        for q in records[12:]:
            if mode == "Fused":
                scores = gallery.search(q, 24)
            elif mode == "Photo":
                scores = gallery.search(q, 24, photo_only=True)
            else:
                scores = sorted(
                    gallery.search(q, 24), key=lambda s: (-s["parts"]["Text"], s["id"])
                )
            for entry in scores:
                entry["id"] = names[entry["id"]]
            pos = [s["id"] for s in scores].index("a" + q["id"][1:]) + 1
            rows.append({"query": q["id"], "top": scores[0]["id"], "rank": pos})
        output[mode] = dict(
            top1=sum(r["rank"] == 1 for r in rows),
            top3=sum(r["rank"] <= 3 for r in rows),
            mrr=round(sum(1 / r["rank"] for r in rows) / len(rows), 3),
            rows=rows,
        )
    output["category_hits"] = sum(
        x["features"]["guess"] == CAT["samples"][i % 12][1]
        for i, x in enumerate(records)
    )
    output["category_predictions"] = [x["features"]["guess"] for x in records]
    output["query_count"] = 12
    output["gallery_count"] = 24
    output["engine"] = "clip" if rank.CLIP else "light"
    output["note"] = (
        "Two synthetic views per object. The gallery contains 12 paired views and 12 similar distractors with the same place, time and category as the corresponding gallery target. Ground truth is the same position in both sheets. Ties use SHA-256 of the gallery ID independently of scores in other modes."
    )
    (BASE / "docs" / ("benchmark-" + output["engine"] + ".json")).write_text(
        json.dumps(output, indent=2)
    )
    print(
        {k: v["top1"] for k, v in output.items() if isinstance(v, dict)},
        output["category_hits"],
    )
    if rank.CLIP:
        words = list(CAT["aliases"]) + [s.lower() for s in rank.LABELS]
        words = sorted(set(words))
        allvec = rank.texts(["a photograph of " + s for s in words])
        import numpy as np

        center = np.mean(allvec, axis=0)
        lex = {
            w: np.round(rank.norm(v - center) * 500).astype(int).tolist()
            for w, v in zip(words, allvec)
        }
        (BASE / "static/model/lexicon.json").write_text(
            json.dumps(lex, separators=(",", ":"))
        )


if __name__ == "__main__":
    run()
