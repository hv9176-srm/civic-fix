"""Model loading and inference. Uses models/civicfix.pt if trained, else CLIP (no training needed)."""
import os
import re
from functools import lru_cache
from pathlib import Path

# Must be set before importing transformers: stops it downloading each model a second time.
os.environ.setdefault("DISABLE_SAFETENSORS_CONVERSION", "1")

import torch
from torchvision import models, transforms
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer, pipeline

import rules

MODEL_PATH = Path(__file__).parent / "models" / "civicfix.pt"
SUMMARY_MODEL = "sshleifer/distilbart-cnn-12-6"
# The original file is in an old format that PyTorch 2.6+ refuses to load. This revision, made by
# Hugging Face's conversion bot, holds the same model in the safe "safetensors" format.
SUMMARY_REVISION = "e9f0c28b06171c3fc52cd02cc8481cb7350fd32e"

TRANSFORM = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
])

PROMPTS = {
    "pothole": "a photo of a pothole on a road",
    "garbage": "a photo of a pile of garbage on a street",
    "broken_streetlight": "a photo of a broken street light",
    "water_leakage": "a photo of water leaking from a pipe on a street",
    "sewage_overflow": "a photo of an overflowing sewer or open drain",
    "other": "a photo of a person, animal, indoor room or unrelated object",
}


def build_model(num_classes, pretrained=False):
    weights = models.MobileNet_V3_Small_Weights.DEFAULT if pretrained else None
    net = models.mobilenet_v3_small(weights=weights)
    net.classifier[3] = torch.nn.Linear(net.classifier[3].in_features, num_classes)
    return net


@lru_cache
def clip():
    return pipeline("zero-shot-image-classification", model="openai/clip-vit-base-patch32")


@lru_cache
def trained():
    ckpt = torch.load(MODEL_PATH, map_location="cpu", weights_only=True)
    net = build_model(len(ckpt["classes"]))
    net.load_state_dict(ckpt["state"])
    return net.eval(), ckpt["classes"]


@lru_cache
def summarizer():
    return (AutoTokenizer.from_pretrained(SUMMARY_MODEL, revision=SUMMARY_REVISION),
            AutoModelForSeq2SeqLM.from_pretrained(
                SUMMARY_MODEL, revision=SUMMARY_REVISION, use_safetensors=True))


def classify(image):
    if MODEL_PATH.exists():
        net, classes = trained()
        with torch.no_grad():
            probs = net(TRANSFORM(image).unsqueeze(0)).softmax(1)[0]
        best = int(probs.argmax())
        return classes[best], float(probs[best]), "trained"
    by_prompt = {v: k for k, v in PROMPTS.items()}
    top = clip()(image, candidate_labels=list(by_prompt), hypothesis_template="{}")[0]
    return by_prompt[top["label"]], float(top["score"]), "clip"


def image_severity(image, issue):
    """Rough visual estimate. 'other' is always Low."""
    if issue == "other":
        return "Low"
    name = issue.replace("_", " ")
    prompts = {f"a minor, small {name} problem": "Low",
               f"a moderate {name} problem": "Medium",
               f"a severe, dangerous {name} problem": "High"}
    top = clip()(image, candidate_labels=list(prompts), hypothesis_template="{}")[0]
    return prompts[top["label"]]


@lru_cache(maxsize=256)  # the preview and the final report use the same text
def summarize(text):
    text = " ".join(text.split())
    if len(text.split()) < 30:  # already short; a model would only distort it
        return text
    tok, model = summarizer()
    inputs = tok(text, return_tensors="pt", truncation=True, max_length=1024)
    out = model.generate(**inputs, max_new_tokens=60, min_new_tokens=10, num_beams=2)
    summary = re.sub(r"\s+([.,!?])", r"\1", tok.decode(out[0], skip_special_tokens=True)).strip()
    # The length limit can cut the last sentence short: keep only complete sentences.
    complete = re.match(r".*[.!?](?=\s|$)", summary, re.S)
    return complete.group() if complete else summary


def analyse(image, description="", repeat_reports=0, near_sensitive=False, days_open=0):
    issue, confidence, source = classify(image)
    severity = rules.combine_severity(image_severity(image, issue),
                                      rules.text_severity(description))
    return {
        "issue": issue,
        "confidence": round(confidence, 3),
        "model": source,
        "needs_review": confidence < 0.6 or issue == "other",
        "severity": severity,
        "priority": rules.priority(issue, severity, repeat_reports, near_sensitive, days_open),
        "summary": summarize(description) if description.strip() else
                   f"{severity} severity {issue.replace('_', ' ')} reported.",
    }
