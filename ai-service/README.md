# CivicFix AI Service (Member 2)

## Setup (Python 3.10 to 3.12, open this folder in VS Code)
    python -m venv venv
    venv\Scripts\activate          # Mac/Linux: source venv/bin/activate
    pip install -r requirements.txt
    uvicorn app:app --reload --port 8000

Open http://127.0.0.1:8000/docs, choose POST /analyse, "Try it out", upload a photo.
The first request downloads pretrained models (well over 1 GB), so it is slow and needs internet.

## Train your own classifier (optional)
1. Put photos in dataset/raw/<class>/ for: pothole, garbage, broken_streetlight,
   water_leakage, sewage_overflow, other. Aim for 100+ per class.
   (Run `python prepare_data.py` once to create the folders.)
2. `python prepare_data.py`
3. `python train.py`
4. Restart the server. The response now shows "model": "trained".

## For the backend (Member 3)
POST /analyse (multipart/form-data): image, description, repeat_reports, near_sensitive, days_open.
Returns: issue, confidence, model, needs_review, severity, priority{score,label,breakdown}, summary.
Call it from the backend only; it has no authentication, so do not expose it publicly.

## Limitations
Severity is a rough estimate from CLIP plus keywords. Keywords do not understand negation
("no accident" still counts). Priority weights are chosen by hand; agree on them as a team.
