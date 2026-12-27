import sys
import threading
import types

import pytest

from app import ai
from app.config import settings


@pytest.fixture
def model(monkeypatch):
    """A stand-in model whose loading can be held back."""
    module = types.ModuleType("slow_model")
    module.release, module.loaded = threading.Event(), threading.Event()

    def warm_up():
        module.release.wait(5)
        module.loaded.set()

    result = ai.analyze_with_rules("Pothole", "Pothole on the road").model_dump()
    module.warm_up = warm_up
    module.analyze = lambda **_: result | {"model_version": "test-model"}
    monkeypatch.setitem(sys.modules, "slow_model", module)
    monkeypatch.setattr(settings, "ai_analyzer", "slow_model:analyze")
    ai._load_model.cache_clear()
    yield module
    module.release.set()
    ai._load_model.cache_clear()


def wait_until_ready():
    for thread in threading.enumerate():
        if thread.name == "ai-warm-up":
            thread.join(5)


def version():
    return ai.analyze("Pothole", "Pothole on the road", None, []).model_version


def test_rules_are_used_until_the_model_is_ready(model):
    ai.warm_up()
    assert version() == ai.RULES_VERSION
    model.release.set()
    wait_until_ready()
    assert model.loaded.is_set()
    assert version() == "test-model"


def test_failed_loading_does_not_stop_reports(model, monkeypatch):
    monkeypatch.setattr(settings, "ai_analyzer", "missing_module:analyze")
    ai.warm_up()
    wait_until_ready()
    assert version() == ai.RULES_VERSION
