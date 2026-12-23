# CivicFix — Shared API Contract (v1)

> **Purpose:** Agreed REST API contract between **Member 1 (Frontend & Citizen Module)**, **Member 2 (AI/ML Module)**, and **Member 3 (Backend, Admin & Cybersecurity)**.
>
> **Base URL (local dev):** `http://localhost:8000/api/v1`  
> **Frontend env vars:**
> - `VITE_API_MODE=mock` (default local persistence) or `VITE_API_MODE=api` (live FastAPI)
> - `VITE_API_BASE_URL=http://localhost:8000/api/v1`
> - `VITE_DEFAULT_LAT=12.9716`
> - `VITE_DEFAULT_LNG=77.5946`

---

## Scope & Exclusions

The following features are **deliberately excluded** from CivicFix and must NOT be implemented by any module unless explicitly re-approved by the team:
- ❌ Duplicate complaint detection
- ❌ Geographic hotspot detection / heatmap clustering

---

## Roles & Authentication

- **Auth scheme:** JWT Bearer token (`Authorization: Bearer <access_token>`)
- **Roles:** `citizen` | `official` | `admin`
- **Privacy rules:**
  - Public endpoints (e.g., `GET /issues/map`) **must never return** reporter `email`, `phone`, `full_name` (when `is_anonymous=true`), or private account metadata.
  - Citizens can only view full reporter details, edit (while `submitted`), withdraw (while `submitted`), or post citizen notes on **their own** complaints.
  - File uploads must be validated server-side by Member 3 (MIME type check, magic bytes, max 5 MB per file, max 4 images, randomized filenames, EXIF GPS stripping when `is_anonymous=true`).

---

## Enums

```json
{
  "issue_categories": [
    "pothole",
    "garbage",
    "damaged_road",
    "streetlight",
    "drainage",
    "other"
  ],
  "complaint_statuses": [
    "submitted",
    "under_review",
    "assigned",
    "in_progress",
    "resolved"
  ],
  "severity_levels": ["low", "medium", "high", "critical"],
  "departments": [
    { "id": "roads", "name": "Roads & Infrastructure Dept." },
    { "id": "sanitation", "name": "Solid Waste & Sanitation Dept." },
    { "id": "electrical", "name": "Street Lighting & Electrical Dept." },
    { "id": "drainage", "name": "Stormwater & Drainage Dept." },
    { "id": "general", "name": "Municipal General Works" }
  ]
}
```

---

## 1. Authentication (Member 3)

### `POST /auth/register`
Request:
```json
{
  "full_name": "Aarav Sharma",
  "email": "aarav@example.com",
  "phone": "+919876543210",
  "password": "StrongPassword@123"
}
```
Response `201 Created`:
```json
{
  "access_token": "eyJhbG...",
  "token_type": "bearer",
  "expires_in": 3600,
  "user": {
    "id": "usr_123",
    "full_name": "Aarav Sharma",
    "email": "aarav@example.com",
    "phone": "+919876543210",
    "role": "citizen",
    "default_anonymous": true,
    "email_notifications": true,
    "created_at": "2026-12-23T10:00:00Z"
  }
}
```

### `POST /auth/login`
Request: `{ "email": "aarav@example.com", "password": "StrongPassword@123" }`  
Response `200 OK`: Same shape as `/auth/register`.

### `GET /auth/me` *(Auth required)*
Response `200 OK`: Returns current `user` object.

### `PATCH /auth/me/preferences` *(Auth required)*
Request: `{ "default_anonymous": true, "email_notifications": false }`  
Response `200 OK`: Updated `user` object.

---

## 2. File Upload (Member 3)

### `POST /uploads/images` *(Auth required, `multipart/form-data`)*
- Form field: `files` (1–4 image files: `image/jpeg`, `image/png`, `image/webp`, max `5 MB` each)
- Response `201 Created`:
```json
{
  "images": [
    {
      "id": "img_01",
      "url": "https://api.civicfix.local/uploads/safe-uuid.jpg",
      "filename": "pothole-front.jpg",
      "mime_type": "image/jpeg",
      "size_bytes": 428190
    }
  ]
}
```

---

## 3. AI Analysis Endpoint (Member 2 → called by Member 3, optional preview for Member 1)

### `POST /ai/analyze` *(Auth required)*
Can accept either `multipart/form-data` (image + text) or JSON referencing uploaded image IDs/URLs.

Request (JSON):
```json
{
  "title": "Deep pothole near bus stop",
  "description": "Large crater causing two-wheelers to swerve during rain.",
  "category_hint": null,
  "image_urls": ["https://api.civicfix.local/uploads/safe-uuid.jpg"]
}
```

Response `200 OK`:
```json
{
  "detected_category": "pothole",
  "category_confidence": 0.91,
  "severity": "high",
  "severity_reason": "Wide surface cavity positioned on an active commuter lane.",
  "priority_score": 84,
  "priority_breakdown": {
    "severity_score": 38,
    "safety_impact_score": 28,
    "urgency_score": 18
  },
  "recommended_department_id": "roads",
  "summary": "Deep, water-prone pothole beside a bus stop creating an immediate hazard for two-wheelers and commuters.",
  "model_version": "civicfix-v1.0"
}
```

---

## 4. Complaints — Citizen Endpoints (Member 1 ↔ Member 3)

### `POST /complaints` *(Auth required)*
Member 3 persists the complaint, invokes Member 2's AI analysis service, assigns the department (or flags for review), sets `sla_deadline`, and logs an initial audit trail event.

Request:
```json
{
  "title": "Deep pothole near bus stop",
  "description": "Large crater causing two-wheelers to swerve during rain.",
  "category": "pothole",
  "auto_detect_category": true,
  "latitude": 12.9719,
  "longitude": 77.5937,
  "address": "MG Road, near Trinity Metro Exit 2",
  "landmark": "Bus Stop #14",
  "is_anonymous": true,
  "image_ids": ["img_01"]
}
```

Response `201 Created`: Full `Complaint` object (schema below).

### `GET /complaints/mine` *(Auth required)*
Query params: `status`, `category`, `severity`, `search`, `sort` (`newest` | `priority_desc` | `sla_asc`), `page`, `page_size`.

Response `200 OK`:
```json
{
  "items": [ /* Complaint[] */ ],
  "total": 12,
  "summary": {
    "total": 12,
    "active": 5,
    "in_progress": 3,
    "resolved": 6,
    "escalated": 1
  }
}
```

### `GET /complaints/{complaint_id}` *(Auth required for private owner fields; public sanitized subset if viewing from map)*
Returns full `Complaint` detail including `ai_analysis`, `timeline` (audit trail visible to citizen), and `resolution_proof` (if resolved).

### `PATCH /complaints/{complaint_id}` *(Owner only, while status is `submitted`)*
Allows updating `title`, `description`, `landmark`, or `is_anonymous`.

### `DELETE /complaints/{complaint_id}` *(Owner only, while status is `submitted`)*
Withdraws a newly submitted complaint. Returns `204 No Content`.

### `POST /complaints/{complaint_id}/notes` *(Owner only)*
Adds a follow-up citizen note to the complaint timeline.
Request: `{ "message": "Still filled with rainwater after today's shower." }`

---

## 5. Nearby Issues Map — Public Endpoint

### `GET /issues/map` *(Public or authenticated — anonymized)*
Query params: `north`, `south`, `east`, `west` (optional bbox), `category`, `status`, `severity`, `search`, `mine_only` (auth required if `true`).

> **Note:** Returns **individual issue markers only** — no clustering/hotspot scoring/heatmap aggregation.

Response `200 OK`:
```json
{
  "items": [
    {
      "id": "cmp_1001",
      "reference_code": "CFX-2026-1001",
      "title": "Deep pothole near bus stop",
      "category": "pothole",
      "status": "in_progress",
      "severity": "high",
      "priority_score": 84,
      "is_escalated": false,
      "latitude": 12.9719,
      "longitude": 77.5937,
      "area_label": "MG Road, Bengaluru",
      "reporter_display": "Anonymous Citizen",
      "summary": "Deep, water-prone pothole beside a bus stop...",
      "thumbnail_url": "https://...",
      "department_name": "Roads & Infrastructure Dept.",
      "sla_deadline": "2026-12-26T10:00:00Z",
      "created_at": "2026-12-23T10:00:00Z",
      "has_resolution_proof": false
    }
  ]
}
```

---

## Full `Complaint` Schema

```json
{
  "id": "cmp_1001",
  "reference_code": "CFX-2026-1001",
  "title": "Deep pothole near bus stop",
  "description": "Large crater causing two-wheelers to swerve during rain.",
  "category": "pothole",
  "status": "resolved",
  "is_anonymous": true,
  "reporter_display": "Anonymous Citizen",
  "owner_id": "usr_123",
  "location": {
    "latitude": 12.9719,
    "longitude": 77.5937,
    "address": "MG Road, near Trinity Metro Exit 2",
    "landmark": "Bus Stop #14",
    "area_label": "MG Road, Bengaluru"
  },
  "images": [
    {
      "id": "img_01",
      "url": "https://...",
      "filename": "pothole-front.jpg",
      "uploaded_at": "2026-12-23T10:00:00Z"
    }
  ],
  "ai_analysis": {
    "detected_category": "pothole",
    "category_confidence": 0.91,
    "severity": "high",
    "severity_reason": "Wide surface cavity positioned on an active commuter lane.",
    "priority_score": 84,
    "priority_breakdown": {
      "severity_score": 38,
      "safety_impact_score": 28,
      "urgency_score": 18
    },
    "recommended_department_id": "roads",
    "summary": "Deep, water-prone pothole beside a bus stop creating an immediate hazard for two-wheelers and commuters.",
    "model_version": "civicfix-v1.0"
  },
  "department": {
    "id": "roads",
    "name": "Roads & Infrastructure Dept."
  },
  "sla_deadline": "2026-12-26T10:00:00Z",
  "is_escalated": false,
  "escalation_level": 0,
  "escalation_reason": null,
  "resolution_proof": {
    "before_image_url": "https://...",
    "after_image_url": "https://...",
    "note": "Pothole cleared, compacted with wet-mix macadam, and sealed with hot asphalt.",
    "resolved_by_department": "Roads & Infrastructure Dept.",
    "resolved_at": "2026-12-25T14:20:00Z"
  },
  "timeline": [
    {
      "id": "evt_1",
      "action": "COMPLAINT_SUBMITTED",
      "label": "Complaint submitted",
      "detail": "Submitted by citizen with 1 photo.",
      "actor_role": "citizen",
      "actor_label": "Citizen",
      "timestamp": "2026-12-23T10:00:00Z"
    }
  ],
  "created_at": "2026-12-23T10:00:00Z",
  "updated_at": "2026-12-25T14:20:00Z"
}
```

---

## Standard Error Format

```json
{
  "detail": "Uploaded file exceeds 5 MB limit.",
  "code": "FILE_TOO_LARGE"
}
```

HTTP codes: `400` validation, `401` missing/expired JWT, `403` role/ownership forbidden, `404` not found, `413` payload too large, `422` FastAPI schema error.

---

## Member 3 Endpoints (Reference Only — Not Built in Member 1 UI)

- `GET /admin/complaints` (`admin` | `official`)
- `PATCH /admin/complaints/{id}/assign` (`admin`)
- `PATCH /admin/complaints/{id}/status` (`admin` | `official`)
- `POST /admin/complaints/{id}/resolution-proof` (`official` | `admin`, `multipart/form-data`)
- `POST /admin/escalations/run` (`admin` / scheduled job)
- `GET /admin/audit-logs` (`admin`)
