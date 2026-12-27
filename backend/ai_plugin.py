"""Thin bridge letting backend/.env point AI_ANALYZER=ai_plugin:analyze to ai-service/."""
import sys
from pathlib import Path

AI_SERVICE_DIR = Path(__file__).resolve().parent.parent / "ai-service"
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

from civicfix_adapter import analyze, warm_up  # noqa: E402,F401
