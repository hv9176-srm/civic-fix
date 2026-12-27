"""API for the backend (Member 3). Run: uvicorn app:app --reload --port 8000"""
import io

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from PIL import Image, ImageOps

import ai_service

app = FastAPI(title="CivicFix AI Service")
MAX_BYTES = 8 * 1024 * 1024


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/analyse")
def analyse(image: UploadFile = File(...),
            description: str = Form("", max_length=3000),
            repeat_reports: int = Form(0, ge=0),
            near_sensitive: bool = Form(False),
            days_open: int = Form(0, ge=0)):
    data = image.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Image larger than 8 MB")
    try:
        img = Image.open(io.BytesIO(data))
        if img.format not in {"JPEG", "PNG", "WEBP"}:
            raise ValueError("format")
        img = ImageOps.exif_transpose(img).convert("RGB")
    except Exception:
        raise HTTPException(400, "Upload a valid JPG, PNG or WEBP image")
    return ai_service.analyse(img, description, repeat_reports, near_sensitive, days_open)
