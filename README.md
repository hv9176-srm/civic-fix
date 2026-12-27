# CivicFix — Frontend & Citizen Module (Member 1)

AI-powered civic issue reporting and tracking web application. This repository contains the **Member 1 React + Leaflet Citizen Frontend** and the **shared API contract** (`docs/API_CONTRACT.md`) for integration with Member 2 (AI/ML) and Member 3 (FastAPI Backend, Admin & Cybersecurity).

## Features Implemented (Citizen Scope)
- **Authentication:** Registration, login, password strength validation, JWT-style session persistence, protected routes, and logout.
- **Complaint Submission:** Image upload (drag & drop, preview, MIME/size validation up to 4 images × 5 MB), interactive Leaflet + OpenStreetMap location picker (click/drag pin, GPS location, Nominatim address search), anonymous reporting toggle, and optional "Auto-detect with AI" flow.
- **AI Analysis Integration:** Displays detected issue category & confidence, severity rating, smart priority score breakdown (severity / safety impact / urgency), recommended department, and AI complaint summary.
- **Nearby Issues Map:** Interactive Leaflet + OpenStreetMap map with individual status/severity-coded markers, category/status/severity/search/"My Reports" filters, synced side list, and anonymized reporter labels.
- **Live Complaint Tracking:** Citizen dashboard with stats, filters, sorting, status progression stepper, SLA countdown, escalation banner, activity/audit timeline, follow-up notes, withdrawal (while `submitted`), and live refresh polling.
- **Resolution Proof Display:** Interactive draggable **Before / After** image comparison slider + side-by-side toggle with resolving department notes and verification timestamp.
- **Privacy & Profile:** Anonymity defaults and active session status.

> **Explicit Exclusions:** Duplicate complaint detection and geographic hotspot detection are deliberately excluded per project specification.

## Quick Start

```powershell
cd frontend
npm install
npm run dev
```

Open the URL shown by Vite (usually `http://localhost:5173`).

## Demo Account (Mock Mode)
When running in `mock` mode (the default), a seeded citizen account is ready to sign in with realistic complaints (including a **Resolved** complaint with before/after proof and an **Escalated** complaint past SLA):
- **Email:** `aarav@civicfix.demo`
- **Password:** `CivicFix@2026`

You can also register a brand-new citizen account; all accounts, complaints, uploaded images, notes, and preferences persist in browser storage (`localStorage` + `IndexedDB`).

## Switching Between Mock Mode and Member 3's FastAPI Backend

Copy `frontend/.env.example` to `frontend/.env`:

```env
# Use "mock" for standalone persistent frontend dev, or "api" for live FastAPI
VITE_API_MODE=api
VITE_API_BASE_URL=http://localhost:8000/api/v1
VITE_DEFAULT_LAT=12.9716
VITE_DEFAULT_LNG=77.5946
```

Restart `npm run dev` after editing `.env`. No UI code changes are required — all requests route through `frontend/src/services/api.js`.

## Backend and Admin Dashboard (Member 3)

Setup, run and test instructions are in [backend/README.md](backend/README.md).

## AI and Research

- `ai-service/` recognises the issue from the photo. To switch it on, see "For Member 2" in [docs/BACKEND_NOTES.md](docs/BACKEND_NOTES.md).
- [research/README.md](research/README.md) has the AI experiment: method, results, limits and how to repeat it.

## Structure

```text
civicfix/
├── docs/
│   └── API_CONTRACT.md      # Shared v1 contract for Members 1, 2 & 3
├── frontend/
│   ├── src/
│   │   ├── components/      # Reusable UI, MapPicker, BeforeAfterSlider, Badges
│   │   ├── context/         # AuthContext (JWT session + profile)
│   │   ├── pages/           # Landing, Login, Register, Map, Report, Dashboard, Detail, Profile
│   │   ├── services/        # Switchable API client, HTTP wrapper, IndexedDB mock adapter
│   │   ├── styles/          # Design system tokens & responsive layout CSS
│   │   └── utils/           # Constants, validation, formatting, demo SVG artwork
│   └── .env.example
└── README.md
```
