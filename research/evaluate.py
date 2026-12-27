"""Compares ways of recognising the issue category from a photo.

    ../backend/.venv/Scripts/python evaluate.py dev     choose a method on the dev photos
    ../backend/.venv/Scripts/python evaluate.py test    final numbers; run after choosing

Every method uses the same CLIP ViT-B/32 image model:
  single   one description per category (the version first connected to CivicFix)
  mean     six descriptions per category, averaged into one
  sum      six descriptions per category, probabilities added up (allows varied categories)
  probe    logistic regression on CLIP image features, trained on the 180 dev photos
"""
import csv
import json
import random
import sys
import time
from collections import Counter
from math import comb
from pathlib import Path

import torch
from PIL import Image

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "ai-service"))
import ai_service  # noqa: E402
import prompts  # noqa: E402

LABELS = list(prompts.SINGLE)
# In CivicFix both go to the Roads department, so mixing them up still reaches the right team.
ROADS = {LABELS.index("pothole"), LABELS.index("damaged_road")}
ROUNDS = 2000  # resamples for the 95% intervals
SAME_PHOTO = 0.95  # similarity above which two photos count as copies


def load(split: str) -> list[dict]:
    """Leaves out photos whose label does not fit our categories. Decided before any scoring:
    the "water_leak" folder shows mostly household pipes, and exclusions.csv lists single photos."""
    with open(HERE / "exclusions.csv", encoding="utf-8") as file:
        excluded = {row["file"] for row in csv.DictReader(file)}
    with open(HERE / "manifest.csv", encoding="utf-8") as file:
        return [
            row for row in csv.DictReader(file)
            if row["split"] == split and row["file"] not in excluded
            and not row["path"].startswith("water_leak/")
        ]


def without_copies(rows: list[dict], features: torch.Tensor) -> list[int]:
    """The real photos include rotated and stretched copies. Keep one photo of each."""
    kept: list[int] = []
    for i, row in enumerate(rows):
        same = [k for k in kept if rows[k]["label"] == row["label"]]
        if not same or float((features[same] @ features[i]).max()) < SAME_PHOTO:
            kept.append(i)
    return kept


@torch.no_grad()
def image_features(rows: list[dict]) -> tuple[torch.Tensor, float]:
    clip = ai_service.clip()
    features, seconds = [], []
    for row in rows:
        image = Image.open(HERE / "data" / row["file"]).convert("RGB")
        begin = time.perf_counter()
        pixels = clip.image_processor(images=image, return_tensors="pt")
        features.append(clip.model.get_image_features(**pixels)[0])
        seconds.append(time.perf_counter() - begin)
    features = torch.stack(features)
    return features / features.norm(dim=-1, keepdim=True), sorted(seconds)[len(seconds) // 2] * 1000


@torch.no_grad()
def text_features(texts: list[str]) -> torch.Tensor:
    clip = ai_service.clip()
    features = clip.model.get_text_features(**clip.tokenizer(texts, padding=True, return_tensors="pt"))
    return features / features.norm(dim=-1, keepdim=True)


def zero_shot(images: torch.Tensor, descriptions: dict[str, list[str]], how: str) -> torch.Tensor:
    scale = ai_service.clip().model.logit_scale.exp().detach()
    if how == "mean":
        text = torch.stack([text_features(descriptions[label]).mean(0) for label in LABELS])
        text = text / text.norm(dim=-1, keepdim=True)
        return (scale * images @ text.T).softmax(-1)
    counts = {len(descriptions[label]) for label in LABELS}
    assert len(counts) == 1, "every category needs equally many descriptions"
    text = text_features([d for label in LABELS for d in descriptions[label]])
    probabilities = (scale * images @ text.T).softmax(-1)
    return probabilities.view(len(images), len(LABELS), counts.pop()).sum(-1)


def fit_probe(features: torch.Tensor, labels: list[int], penalty: float) -> torch.nn.Linear:
    torch.manual_seed(0)
    model = torch.nn.Linear(features.shape[1], len(LABELS))
    target = torch.tensor(labels)
    optimizer = torch.optim.LBFGS(model.parameters(), max_iter=300, line_search_fn="strong_wolfe")

    def closure():
        optimizer.zero_grad()
        loss = torch.nn.functional.cross_entropy(model(features), target)
        loss = loss + penalty * model.weight.square().sum()
        loss.backward()
        return loss

    optimizer.step(closure)
    return model


def cross_validated(features: torch.Tensor, labels: list[int], penalty: float) -> torch.Tensor:
    """Predictions for each dev photo from a model that never saw that photo."""
    order = list(range(len(labels)))
    random.Random(0).shuffle(order)
    order.sort(key=lambda i: labels[i])  # neighbours share a label, so folds are balanced
    result = torch.zeros(len(labels), len(LABELS))
    for fold in range(5):
        held = order[fold::5]
        rest = [i for i in order if i not in set(held)]
        model = fit_probe(features[rest], [labels[i] for i in rest], penalty)
        result[held] = model(features[held]).softmax(-1).detach()
    return result


def macro_f1(truth: list[int], guess: list[int], classes: list[int]) -> float:
    scores = []
    for c in classes:
        hit = sum(t == g == c for t, g in zip(truth, guess))
        wrong = sum((t == c) != (g == c) for t, g in zip(truth, guess))
        scores.append(2 * hit / (2 * hit + wrong) if hit or wrong else 0.0)
    return sum(scores) / len(scores)


def interval(values: list[float]) -> list[float]:
    values = sorted(values)
    return [round(values[int(q * (len(values) - 1))], 3) for q in (0.025, 0.975)]


def score(truth: list[int], probabilities: torch.Tensor) -> dict:
    guess = probabilities.argmax(-1).tolist()
    sure = probabilities.max(-1).values.tolist()
    n, classes, rng = len(truth), sorted(set(truth)), random.Random(0)
    right = [t == g for t, g in zip(truth, guess)]
    # Resample inside each category, so every resample keeps the same balance.
    by_class = [[i for i in range(n) if truth[i] == c] for c in classes]
    samples = [[i for group in by_class for i in rng.choices(group, k=len(group))] for _ in range(ROUNDS)]
    kept = [r for r, s in zip(right, sure) if s >= 0.5]
    per_class = {}
    for c in classes:
        hit = sum(t == g == c for t, g in zip(truth, guess))
        said, real = guess.count(c), truth.count(c)
        per_class[LABELS[c]] = {
            "photos": real, "recall": round(hit / real, 3), "precision": round(hit / said, 3) if said else None,
        }
    return {
        "photos": n,
        "accuracy": round(sum(right) / n, 3),
        "accuracy_95": interval([sum(right[i] for i in s) / n for s in samples]),
        # Added after seeing the results, so treat it as exploratory.
        "right_department": round(sum(r or {t, g} == ROADS for r, t, g in zip(right, truth, guess)) / n, 3),
        "macro_f1": round(macro_f1(truth, guess, classes), 3),
        "macro_f1_95": interval(
            [macro_f1([truth[i] for i in s], [guess[i] for i in s], classes) for s in samples]
        ),
        "share_at_least_50_percent_sure": round(len(kept) / n, 3),
        "accuracy_when_sure": round(sum(kept) / len(kept), 3) if kept else None,
        "per_class": per_class,
        "confusion_rows_true_columns_predicted": {
            LABELS[c]: {LABELS[k]: v for k, v in sorted(Counter(g for t, g in zip(truth, guess) if t == c).items())}
            for c in classes
        },
        "right": right,
    }


def mcnemar(a: list[bool], b: list[bool]) -> dict:
    """Exact test: do two methods differ on the same photos by more than chance?"""
    only_a = sum(x and not y for x, y in zip(a, b))
    only_b = sum(y and not x for x, y in zip(a, b))
    n, k = only_a + only_b, min(only_a, only_b)
    p = min(1.0, 2 * sum(comb(n, i) for i in range(k + 1)) / 2**n) if n else 1.0
    return {"only_first_right": only_a, "only_second_right": only_b, "p": float(f"{p:.3g}")}


def main(split: str) -> None:
    dev = load("dev")
    dev_features, _ = image_features(dev)
    dev_truth = [LABELS.index(r["label"]) for r in dev]
    if split == "dev":
        for name, descriptions, how in (
            ("single", {k: [v] for k, v in prompts.SINGLE.items()}, "sum"),
            ("mean", prompts.DESCRIPTIONS, "mean"),
            ("sum", prompts.DESCRIPTIONS, "sum"),
        ):
            s = score(dev_truth, zero_shot(dev_features, descriptions, how))
            print(f"{name:8} accuracy {s['accuracy']}  macro F1 {s['macro_f1']}  sure {s['share_at_least_50_percent_sure']}")
            print("        ", s["confusion_rows_true_columns_predicted"])
        for penalty in (1e-5, 1e-4, 1e-3, 1e-2):
            s = score(dev_truth, cross_validated(dev_features, dev_truth, penalty))
            print(f"probe {penalty:g} accuracy {s['accuracy']}  macro F1 {s['macro_f1']}  sure {s['share_at_least_50_percent_sure']}")
        return

    probe = fit_probe(dev_features, dev_truth, prompts.PROBE_PENALTY)
    results = {}
    for which in ("bench", "real"):
        rows = [r for r in load("test") if r["set"] == which]
        features, milliseconds = image_features(rows)
        if which == "real":
            kept = without_copies(rows, features)
            print("real photos:", len(rows), "after removing copies:", len(kept))
            rows, features = [rows[i] for i in kept], features[kept]
        truth = [LABELS.index(r["label"]) for r in rows]
        methods = {
            "single": zero_shot(features, {k: [v] for k, v in prompts.SINGLE.items()}, "sum"),
            "mean": zero_shot(features, prompts.DESCRIPTIONS, "mean"),
            "sum": zero_shot(features, prompts.DESCRIPTIONS, "sum"),
            "probe": probe(features).softmax(-1).detach(),
        }
        scores = {name: score(truth, p) for name, p in methods.items()}
        with open(HERE / f"predictions_{which}.csv", "w", newline="", encoding="utf-8") as file:
            writer = csv.writer(file)
            writer.writerow(["file", "true", *(f"{m}_{x}" for m in methods for x in ("predicted", "confidence"))])
            for i, row in enumerate(rows):
                cells = [(LABELS[int(p[i].argmax())], round(float(p[i].max()), 3)) for p in methods.values()]
                writer.writerow([row["file"], row["label"], *(x for cell in cells for x in cell)])
        results[which] = {
            "always_same_answer": round(max(Counter(truth).values()) / len(truth), 3),
            "median_ms_per_photo": round(milliseconds),
            "differences_from_single": {
                name: mcnemar(scores["single"]["right"], scores[name]["right"])
                for name in scores if name != "single"
            },
            "methods": {n: {k: v for k, v in s.items() if k != "right"} for n, s in scores.items()},
        }
        for name, s in scores.items():
            print(which, f"{name:7}", s["accuracy"], s["accuracy_95"], "F1", s["macro_f1"], "sure", s["share_at_least_50_percent_sure"], s["accuracy_when_sure"])
            print("        ", {k: v["recall"] for k, v in s["per_class"].items()})
        print(which, "vs single", results[which]["differences_from_single"])
    (HERE / "results.json").write_text(json.dumps(results, indent=2), encoding="utf-8")


if __name__ == "__main__":
    if sys.argv[1:] not in (["dev"], ["test"]):
        raise SystemExit(__doc__)
    main(sys.argv[1])
