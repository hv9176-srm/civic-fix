"""The single place where complaint analysis plugs in.

M2 provides `analyze(title, description, category_hint, image_paths) -> dict` returning the
fields of `Analysis` below. Point AI_ANALYZER in .env at it ("package.module:analyze").
Until then, or if it fails, keyword rules are used. Their results carry no confidence and
the model version RULES_VERSION, so nobody mistakes them for a trained model.
"""
import importlib
import logging
import re
import threading
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field

from .config import settings
from .models import Category, Severity

log = logging.getLogger("uvicorn.error")
_warming_up = threading.Event()
RULES_VERSION = "keyword-rules-v1"


class Breakdown(BaseModel):
    severity_score: int = Field(ge=0, le=45)
    safety_impact_score: int = Field(ge=0, le=35)
    urgency_score: int = Field(ge=0, le=20)


class Analysis(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    detected_category: Category
    category_confidence: float | None = Field(default=None, ge=0, le=1)
    severity: Severity
    severity_reason: str = Field(default="", max_length=300)
    priority_score: int = Field(ge=0, le=100)
    priority_breakdown: Breakdown
    summary: str = Field(min_length=1, max_length=500)
    model_version: str = Field(max_length=50)

    @property
    def from_rules(self) -> bool:
        return self.model_version == RULES_VERSION


CATEGORY_WORDS = {
    Category.pothole: ("pothole", "pot hole", "crater"),
    Category.garbage: ("garbage", "trash", "waste", "litter", "rubbish", "dustbin", "dump"),
    Category.streetlight: ("streetlight", "street light", "street lamp", "lamp post", "light pole"),
    Category.drainage: ("drain", "sewage", "sewer", "manhole", "waterlog", "water leak", "gutter"),
    Category.damaged_road: ("damaged road", "broken road", "asphalt", "footpath", "crack", "road"),
}
SEVERITY_WORDS = {
    Severity.critical: (
        "accident", "injur", "live wire", "open manhole", "collapse", "sinkhole", "electrocut",
        "collision",
    ),
    Severity.high: ("danger", "spark", "swerve", "flood", "block", "deep", "emergency", "fell"),
    Severity.low: ("minor", "small", "slight", "cosmetic"),
}
REASONS = {
    Severity.critical: "The description mentions an immediate danger to people.",
    Severity.high: "The description mentions a hazard or serious disruption.",
    Severity.medium: "No immediate danger is mentioned in the description.",
    Severity.low: "The description suggests a minor issue.",
}
SCORES = {
    Severity.critical: (42, 28, 17),
    Severity.high: (35, 22, 13),
    Severity.medium: (25, 15, 10),
    Severity.low: (15, 8, 7),
}
SENSITIVE_PLACES = ("school", "hospital", "highway", "main road", "junction", "bus stop")


def _has(text: str, words) -> bool:
    return any(re.search(rf"\b{re.escape(word)}", text) for word in words)


def analyze_with_rules(title: str, description: str, hint: Category | None = None) -> Analysis:
    text = f"{title}. {description}".lower()
    category = hint or next(
        (c for c, words in CATEGORY_WORDS.items() if _has(text, words)), Category.other
    )
    severity = next((s for s, words in SEVERITY_WORDS.items() if _has(text, words)), Severity.medium)
    severity_score, safety, urgency = SCORES[severity]
    if _has(text, SENSITIVE_PLACES):
        safety += 7
    source = " ".join((description or title).split()) or category.value
    return Analysis(
        detected_category=category,
        severity=severity,
        severity_reason=REASONS[severity],
        priority_score=severity_score + safety + urgency,
        priority_breakdown=Breakdown(
            severity_score=severity_score, safety_impact_score=safety, urgency_score=urgency
        ),
        summary=source if len(source) <= 160 else source[:157].rstrip() + "...",
        model_version=RULES_VERSION,
    )


@lru_cache
def _load_model():
    module, _, function = settings.ai_analyzer.partition(":")
    return getattr(importlib.import_module(module), function)


def warm_up() -> None:
    """Loads the model when the server starts. Until it is ready, keyword rules are used."""
    if not settings.ai_analyzer:
        return
    _warming_up.set()

    def load() -> None:
        try:
            _load_model()
            module = importlib.import_module(settings.ai_analyzer.partition(":")[0])
            getattr(module, "warm_up", lambda: None)()
            log.info("AI model is ready")
        except Exception:
            log.exception("AI model could not be loaded")
        finally:
            _warming_up.clear()

    threading.Thread(target=load, name="ai-warm-up", daemon=True).start()


def analyze(
    title: str, description: str, hint: Category | None, image_paths: list[Path]
) -> Analysis:
    if settings.ai_analyzer and not _warming_up.is_set():
        try:
            result = _load_model()(
                title=title,
                description=description,
                category_hint=hint.value if hint else None,
                image_paths=[str(path) for path in image_paths],
            )
            return Analysis.model_validate(result)
        except Exception:
            # A model problem must not stop a citizen from reporting an issue.
            log.exception("AI analyzer failed; using keyword rules")
    return analyze_with_rules(title, description, hint)
