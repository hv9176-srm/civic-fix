"""Clean dataset/raw/<class>/ images and split into train (80%) and val (20%)."""
import hashlib
import random
import shutil
from pathlib import Path

from PIL import Image

from rules import ISSUES

ROOT = Path(__file__).parent / "dataset"
random.seed(42)
for split in ("train", "val"):
    shutil.rmtree(ROOT / split, ignore_errors=True)

seen = set()
for name in ISSUES:
    raw = ROOT / "raw" / name
    raw.mkdir(parents=True, exist_ok=True)
    good = []
    for path in sorted(raw.iterdir()):
        try:
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            if digest in seen:
                continue
            img = Image.open(path).convert("RGB")
        except Exception:
            print("Skipped:", path.name)
            continue
        seen.add(digest)
        good.append((digest, img))
    random.shuffle(good)
    n_val = max(1, len(good) // 5) if len(good) > 1 else 0
    for i, (digest, img) in enumerate(good):
        out = ROOT / ("val" if i < n_val else "train") / name
        out.mkdir(parents=True, exist_ok=True)
        img.thumbnail((640, 640))
        img.save(out / f"{digest[:16]}.jpg")
    print(f"{name}: {len(good)} usable images")
