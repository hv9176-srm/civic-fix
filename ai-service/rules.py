"""Transparent rules for severity words and priority score."""
ISSUES = ["pothole", "garbage", "broken_streetlight", "water_leakage", "sewage_overflow", "other"]
LEVELS = ["Low", "Medium", "High"]

HIGH_WORDS = ["accident", "injur", "danger", "electric", "live wire", "flood", "collapse",
              "burst", "open manhole", "fire", "emergency"]
MEDIUM_WORDS = ["large", "deep", "smell", "stink", "blocked", "overflow", "dark",
                "mosquito", "for days", "for weeks"]

HAZARD = {"sewage_overflow": 20, "pothole": 16, "water_leakage": 14,
          "broken_streetlight": 12, "garbage": 10, "other": 0}


def text_severity(text):
    t = text.lower()
    if any(w in t for w in HIGH_WORDS):
        return "High"
    if any(w in t for w in MEDIUM_WORDS):
        return "Medium"
    return "Low"


def combine_severity(a, b):
    return max(a, b, key=LEVELS.index)


def priority(issue, severity, repeat_reports=0, near_sensitive=False, days_open=0):
    """Score out of 100, with the reason for every point."""
    parts = {
        "severity": {"Low": 20, "Medium": 35, "High": 50}[severity],
        "issue_type": HAZARD[issue],
        "repeat_reports": min(repeat_reports * 5, 15),
        "near_school_or_hospital": 10 if near_sensitive else 0,
        "days_open": min(days_open, 5),
    }
    score = sum(parts.values())
    label = "High" if score >= 70 else "Medium" if score >= 45 else "Low"
    return {"score": score, "label": label, "breakdown": parts}
