"""Adapter connecting Member 2's CLIP + DistilBART AI service to Member 3's FastAPI backend.

Exposes:
    analyze(title, description, category_hint, image_paths) -> dict

Matches docs/BACKEND_NOTES.md and docs/API_CONTRACT.md:
- Categories: pothole, garbage, damaged_road, streetlight, drainage, other
- Severity: low, medium, high, critical
- No duplicate / repeat_reports scoring (excluded by project spec)
"""
from __future__ import annotations

import logging
import re
import sys
from pathlib import Path

from PIL import Image, ImageOps

AI_DIR = Path(__file__).resolve().parent
if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))

import ai_service  # Member 2's module (CLIP, DistilBART, optional MobileNetV3)

log = logging.getLogger("uvicorn.error")

# CivicFix contract prompts aligned with backend/app/models.py Category enum.
CONTRACT_PROMPTS = {
    "pothole": "a photo of a pothole on a road",
    "garbage": "a photo of a pile of garbage or overflowing trash bins on a street",
    "damaged_road": "a photo of a cracked, broken, or damaged asphalt road surface",
    "streetlight": "a photo of a broken or damaged street light pole or lamp",
    "drainage": "a photo of an overflowing drain, sewer, or waterlogged street gutter",
    "other": "a photo of a person, animal, indoor room or unrelated object",
}

# Map Member 2's optional trained MobileNetV3 class names to CivicFix contract enums.
CLASS_ALIAS = {
    "pothole": "pothole",
    "garbage": "garbage",
    "broken_streetlight": "streetlight",
    "streetlight": "streetlight",
    "water_leakage": "drainage",
    "sewage_overflow": "drainage",
    "drainage": "drainage",
    "damaged_road": "damaged_road",
    "other": "other",
}

CATEGORY_WORDS = {
    "pothole": ("pothole", "pot hole", "crater"),
    "garbage": ("garbage", "trash", "waste", "litter", "rubbish", "dustbin", "dump"),
    "streetlight": ("streetlight", "street light", "street lamp", "lamp post", "light pole"),
    "drainage": ("drain", "sewage", "sewer", "manhole", "waterlog", "water leak", "gutter", "overflow"),
    "damaged_road": ("damaged road", "broken road", "asphalt", "footpath", "crack", "road"),
}

CRITICAL_WORDS = (
    "accident", "injur", "live wire", "open manhole", "collapse", "sinkhole", "electrocut",
    "collision", "fire",
)
HIGH_WORDS = (
    "danger", "spark", "swerve", "flood", "block", "deep", "emergency", "fell", "burst",
    "electric", "overflow",
)
LOW_WORDS = ("minor", "small", "slight", "cosmetic")
SENSITIVE_PLACES = ("school", "hospital", "highway", "main road", "junction", "bus stop")

SEVERITY_ORDER = ("low", "medium", "high", "critical")
SCORE_PARTS = {
    "critical": (42, 28, 17),
    "high": (35, 22, 13),
    "medium": (25, 15, 10),
    "low": (15, 8, 7),
}
SEVERITY_REASONS = {
    "critical": "Critical safety hazard detected from complaint description.",
    "high": "Serious civic hazard or disruption detected from image/description.",
    "medium": "Moderate infrastructure issue requiring scheduled maintenance.",
    "low": "Minor issue with low immediate safety impact.",
}


def _has(text: str, words: tuple[str, ...]) -> bool:
    return any(re.search(rf"\b{re.escape(word)}", text) for word in words)


def _text_category(text: str) -> str:
    for cat, words in CATEGORY_WORDS.items():
        if _has(text, words):
            return cat
    return "other"


def _text_severity(text: str) -> str:
    if _has(text, CRITICAL_WORDS):
        return "critical"
    if _has(text, HIGH_WORDS):
        return "high"
    if _has(text, LOW_WORDS):
        return "low"
    return "medium"


def _max_severity(a: str, b: str) -> str:
    return max((a, b), key=SEVERITY_ORDER.index)


def _classify_image_contract(image: Image.Image) -> tuple[str, float, str]:
    # Use Member 2's fine-tuned MobileNetV3 if present; otherwise CLIP zero-shot.
    if ai_service.MODEL_PATH.exists():
        raw_issue, confidence, _ = ai_service.classify(image)
        return CLASS_ALIAS.get(raw_issue, "other"), float(confidence), "trained-mnv3+rules"

    by_prompt = {prompt: cat for cat, prompt in CONTRACT_PROMPTS.items()}
    top = ai_service.clip()(image, candidate_labels=list(by_prompt), hypothesis_template="{}")[0]
    return by_prompt[top["label"]], float(top["score"]), "clip-vit-b32+rules"


def _image_severity_contract(image: Image.Image, category: str) -> str:
    if category == "other":
        return "low"
    label = category.replace("_", " ")
    prompts = {
        f"a minor, small {label} problem": "low",
        f"a moderate {label} problem": "medium",
        f"a severe, dangerous {label} problem": "high",
    }
    top = ai_service.clip()(image, candidate_labels=list(prompts), hypothesis_template="{}")[0]
    return prompts[top["label"]]


def _build_summary(title: str, description: str, category: str, severity: str) -> str:
    raw = " ".join((description or title).split())
    if not raw:
        return f"{severity.title()} severity {category.replace('_', ' ')} reported."
    try:
        summary = ai_service.summarize(raw)
    except Exception:
        log.exception("Summary model failed; using the original text")
        summary = raw
    summary = " ".join(summary.split())
    return summary[:497].rstrip() + "..." if len(summary) > 500 else summary


def warm_up() -> None:
    """Load every model once, so the first citizen does not have to wait for it."""
    blank = Image.new("RGB", (224, 224))
    _classify_image_contract(blank)
    _image_severity_contract(blank, "pothole")
    ai_service.summarizer()


def analyze(
    title: str,
    description: str,
    category_hint: str | None = None,
    image_paths: list[str] | None = None,
) -> dict:
    """Analyze a civic complaint using Member 2's CLIP/MobileNetV3 + DistilBART + rules."""
    text = f"{title}. {description}".lower()
    image_paths = image_paths or []

    detected_category = category_hint if category_hint in CONTRACT_PROMPTS else None
    confidence: float | None = None
    visual_severity = "low"
    model_version = "rules+distilbart-v1"

    first_valid_image: Image.Image | None = None
    for p in image_paths:
        path = Path(p)
        if path.is_file():
            with Image.open(path) as img:
                first_valid_image = ImageOps.exif_transpose(img).convert("RGB")
            break

    if first_valid_image is not None:
        pred_cat, pred_conf, source = _classify_image_contract(first_valid_image)
        model_version = source
        if detected_category is None:
            detected_category = pred_cat
            confidence = round(max(0.0, min(1.0, pred_conf)), 3)
        else:
            # Keep citizen's manual hint, but record visual model confidence on the image.
            confidence = round(max(0.0, min(1.0, pred_conf)), 3) if pred_cat == detected_category else None
        visual_severity = _image_severity_contract(first_valid_image, detected_category)
    elif detected_category is None:
        detected_category = _text_category(text)

    if detected_category == "other" and first_valid_image is None:
        # Text-only unknown complaint stays medium unless text indicates danger.
        severity = _text_severity(text)
    else:
        severity = _max_severity(visual_severity, _text_severity(text))

    sev_score, safety_score, urgency_score = SCORE_PARTS[severity]
    if _has(text, SENSITIVE_PLACES):
        safety_score = min(35, safety_score + 7)

    priority_score = min(100, sev_score + safety_score + urgency_score)
    summary = _build_summary(title, description, detected_category, severity)

    return {
        "detected_category": detected_category,
        "category_confidence": confidence,
        "severity": severity,
        "severity_reason": SEVERITY_REASONS[severity],
        "priority_score": priority_score,
        "priority_breakdown": {
            "severity_score": sev_score,
            "safety_impact_score": safety_score,
            "urgency_score": urgency_score,
        },
        "summary": summary,
        "model_version": model_version,
    }
