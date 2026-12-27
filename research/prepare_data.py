"""Chooses and downloads the evaluation photos. Run once; needs internet (about 1 GB).

Two published sets are used, both pinned to an exact version:
- MunicipalBench: computer-generated city scenes with checked labels. Split into "dev", used to
  choose between methods, and "test", used only for the final numbers.
- Civic_Issues: real photos. Used only as an extra test, never to choose anything.

The choice is random but repeatable (fixed seed). manifest.csv records every photo used.
"""
import csv
import io
import json
import random
import time
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

HERE = Path(__file__).parent
DATA = HERE / "data"
HUB = "https://huggingface.co"
BENCH = ("govtech/municipalbench-full", "b9641d1d6d8e69e79c0744520be6008c861be951")
REAL = ("anshumanshahu/Civic_Issues", "dab364c0662c376e87bf616c6cb3fd881b2155cc")
SEED = 2026
DEV, TEST, REAL_PER_FOLDER = 30, 50, 100

# MunicipalBench class -> CivicFix category. Written before any model was run.
BENCH_CLASSES = {
    "U33": "pothole",
    "U03": "garbage", "U04": "garbage", "U17": "garbage",  # litter, dumping, overflowing bins
    "U14": "damaged_road", "U35": "damaged_road",  # damaged and cracked footpaths
    "U29": "streetlight", "U55": "streetlight",  # street lights and park lights
    # flooded streets, choked drains, damaged drains, flooding, missing gratings
    "U34": "drainage", "U65": "drainage", "U66": "drainage", "U67": "drainage", "U69": "drainage",
}
# Close to one of our categories but not clearly inside it. Photos with these are left out.
UNCLEAR = {"U02", "U10", "U27", "U30", "U32", "U37", "U68", "U70", "U72", "U86"}
REAL_FOLDERS = {
    "pothole": "pothole", "garbage": "garbage", "water_leak": "drainage", "unknown": "other",
}


def fetch(url: str) -> bytes:
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as reply:
                return reply.read()
        except OSError:
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))


def files_in(dataset: str, revision: str, folder: str) -> list[str]:
    url, found = f"{HUB}/api/datasets/{dataset}/tree/{revision}/{folder}?limit=1000", []
    while url:
        with urllib.request.urlopen(url, timeout=60) as reply:
            found += [f["path"] for f in json.load(reply) if f["type"] == "file"]
            link = reply.headers.get("Link") or ""
        url = link.split("<")[1].split(">")[0] if 'rel="next"' in link else None
    return sorted(found)


def bench_label(violations: list[dict]) -> str | None:
    classes = {v["use_case_id"] for v in violations}
    if classes & UNCLEAR:
        return None
    ours = {BENCH_CLASSES[c] for c in classes if c in BENCH_CLASSES}
    if len(ours) > 1:
        return None  # shows two of our categories, so there is no single right answer
    return ours.pop() if ours else "other"


def choose() -> list[dict]:
    dataset, revision = BENCH
    truth = json.loads(fetch(f"{HUB}/datasets/{dataset}/resolve/{revision}/annotations/ground_truth.json"))
    paths = {}
    for number in range(12):
        for path in files_in(dataset, revision, f"data/test/images/{number:03d}"):
            paths[Path(path).stem] = path
    groups = defaultdict(list)
    for item in truth:
        label = bench_label(item["gold"]["violations"])
        if label and item["image_id"] in paths:
            groups[label].append(item["image_id"])
    rows, rng = [], random.Random(SEED)
    for label in sorted(groups):
        print("available:", label, len(groups[label]))
        chosen = rng.sample(sorted(groups[label]), DEV + TEST)
        for i, image_id in enumerate(chosen):
            rows.append({"set": "bench", "split": "dev" if i < DEV else "test", "label": label,
                         "dataset": dataset, "path": paths[image_id]})
    dataset, revision = REAL
    for folder, label in REAL_FOLDERS.items():
        for path in rng.sample(files_in(dataset, revision, folder), REAL_PER_FOLDER):
            rows.append({"set": "real", "split": "test", "label": label,
                         "dataset": dataset, "path": path})
    for i, row in enumerate(rows):
        row["file"] = f"{row['set']}_{i:04d}.jpg"
    return rows


def download(row: dict) -> None:
    target = DATA / row["file"]
    if target.exists():
        return
    revision = dict([BENCH, REAL])[row["dataset"]]
    path = urllib.request.quote(row["path"])
    image = Image.open(io.BytesIO(fetch(f"{HUB}/datasets/{row['dataset']}/resolve/{revision}/{path}")))
    image = image.convert("RGB")
    image.thumbnail((1024, 1024))
    image.save(target, quality=90)


def main() -> None:
    DATA.mkdir(exist_ok=True)
    manifest = HERE / "manifest.csv"
    if manifest.exists():
        with open(manifest, encoding="utf-8") as file:
            rows = list(csv.DictReader(file))
    else:
        rows = choose()
        with open(manifest, "w", newline="", encoding="utf-8") as file:
            writer = csv.DictWriter(file, ["file", "set", "split", "label", "dataset", "path"])
            writer.writeheader()
            writer.writerows(rows)
    with ThreadPoolExecutor(6) as pool:
        for done, _ in enumerate(pool.map(download, rows), 1):
            if done % 100 == 0:
                print(done, "of", len(rows), flush=True)
    print(Counter((r["set"], r["split"], r["label"]) for r in rows))


if __name__ == "__main__":
    main()
