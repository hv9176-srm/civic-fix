# Backend notes

`API_CONTRACT.md` is the shared contract, and the backend follows it. This file lists only what the
contract leaves open or where the backend differs. A live reference is at http://localhost:8000/docs.

## For Member 1 (citizen app)

Set `VITE_API_MODE=api` in `frontend/.env`. Points to know:

| Topic | Behaviour |
|---|---|
| Public map and shared links | With `PUBLIC_DETAILS=false`, people other than the reporter see only category, status, severity and a position rounded to about 100 m. The title becomes, for example, "Pothole reported", and photos, text and address are hidden. They are shown when `PUBLIC_DETAILS=true` (the default); set it to `false` in `backend/.env` to hide them. The landmark, notes and exact position stay hidden either way. |
| Photo links | Work in a plain `<img>`, but expire after 1 to 2 hours. Do not store them; load the complaint again. |
| `rejected` status | Extra status for spam or invalid reports. The reason is in the last `timeline` item. |
| `category_confidence` | `null` until Member 2's model is connected. |
| `priority_breakdown` | `null` if an admin changed the score by hand. |
| `department` | `null` until an admin assigns one. The suggestion is `ai_analysis.recommended_department_id`. |
| Edit and withdraw | Status 409 once review has started. Editing the title or description runs the analysis again. |
| Wrong file type | Status 415. Too many requests: 429. |
| Log out | Please also call `POST /auth/logout`, which cancels the token on the server. |
| Forgot password | `POST /auth/forgot-password` with `{ "email" }` always answers 202 with the same message. The emailed link opens `/reset-password#<token>`, which calls `POST /auth/reset-password` with `{ "token", "new_password" }` (204, or 400 if the link expired or was used). |
| `email_notifications` | Still in the API, but no emails are sent, so the citizen app no longer shows the switch. |

## For Member 2 (AI model)

Provide one Python function returning the `/ai/analyze` response from the contract:

```python
def analyze(title: str, description: str, category_hint: str | None, image_paths: list[str]) -> dict:
    return {
        "detected_category": "pothole",
        "category_confidence": 0.91,        # 0 to 1, or None
        "severity": "high",                 # low, medium, high or critical
        "severity_reason": "Wide cavity on an active lane.",
        "priority_score": 84,               # 0 to 100, the sum of the three below
        "priority_breakdown": {
            "severity_score": 38,           # 0 to 45
            "safety_impact_score": 28,      # 0 to 35
            "urgency_score": 18,            # 0 to 20
        },
        "summary": "Deep pothole beside a bus stop.",   # up to 500 characters
        "model_version": "civicfix-v1.0",
    }
```

- `image_paths` has 0 to 4 cleaned RGB JPEG files, each at most 2048 pixels on its longest side. **It can be empty.**
- `category_hint` is set when the citizen chose the category.
- Load the model once, not on every call. Several calls can run at the same time.
- The backend chooses the department, so `recommended_department_id` is not needed.

The model is in `ai-service/`, connected through `backend/ai_plugin.py`. To switch it on, from `backend/`:

1. `.venv\Scripts\python -m pip install -r ../ai-service/requirements.txt`
2. Set `AI_ANALYZER=ai_plugin:analyze` in `backend/.env`.
3. Restart the backend. The first start downloads about 1.8 GB; wait for "AI model is ready" in its window.

A module may also have a `warm_up()` function, which the backend runs once at startup.

Until then, or if the function fails, keyword rules are used and `model_version` is `keyword-rules-v1`. A model
error therefore never blocks a report; it appears in the backend log. Below 0.5 confidence, the category becomes `other`.

## Deadlines and escalation

Critical 24 hours, high 48, medium 96, low 168, as in the frontend. A missed deadline is level 1; 48 hours later it
becomes level 2. This is checked every minute.
