# CivicFix backend and admin dashboard (Member 3)

`backend/` is the FastAPI API, database and security. `admin/` is the React dashboard for admins and officials.
The API follows [API_CONTRACT.md](../docs/API_CONTRACT.md), with details in [BACKEND_NOTES.md](../docs/BACKEND_NOTES.md).

## First-time setup (Windows PowerShell)

Needs Python 3.12+ and Node.js 22+. Start in the project folder.

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python setup_env.py
.venv\Scripts\python -m app.cli seed-demo
cd ..\admin
npm install
```

`setup_env.py` creates `backend/.env` with random secrets. Never commit or share that file.
`seed-demo` adds sample complaints and these accounts. They all use `DEMO_PASSWORD` from `backend/.env`:
`admin@example.com`, `citizen@example.com`, `roads@example.com`, `sanitation@example.com`, `electrical@example.com`, `drainage@example.com`.

For real use, skip `seed-demo` and create an admin with `.venv\Scripts\python -m app.cli create-admin`.

## Run

Use three terminals, each starting in the project folder:

```powershell
cd backend; .venv\Scripts\python -m uvicorn app.main:app --reload
```

```powershell
cd admin; npm run dev
```

```powershell
cd frontend; npm install; npm run dev
```

The citizen app uses the backend only when `frontend/.env` has `VITE_API_MODE=api` (copy it from `.env.example`).

- Citizen app: http://localhost:5173
- Dashboard: http://localhost:5174
- API documentation: http://localhost:8000/docs

## Test

```powershell
cd backend; .venv\Scripts\python -m pytest
```

## Switch to PostgreSQL

The backend uses a local SQLite file until you change this.

1. Install PostgreSQL. In its SQL shell run:
   `CREATE USER civicfix WITH PASSWORD 'choose-one';` then `CREATE DATABASE civicfix OWNER civicfix;`
2. In `backend/.env` set
   `DATABASE_URL=postgresql+psycopg://civicfix:choose-one@localhost:5432/civicfix`
3. Restart the backend. Tables are created automatically. Existing SQLite data is not copied, so run `seed-demo` or `create-admin` again.

New tables are added automatically, but changed columns are not. After changing a column in
`models.py`, recreate the development database (for SQLite, stop the backend and delete `backend/civicfix.db`).

## Password reset emails

Until a mail server is set, each email is saved as a text file in `backend/outbox/`; open the newest one to get the link.
To send real emails, fill in the `SMTP_` lines in `backend/.env` and restart the backend. For Gmail, turn on 2-step
verification, create an "app password" in your Google account and use that, never your normal password.

## Security measures

| Risk | Protection | Code |
|---|---|---|
| Stolen passwords | Argon2id hashing, 8-character minimum | `security.py` |
| Password guessing | 5 attempts per account and address in 15 minutes | `security.py` |
| Password reset abuse | Links are random, work once, expire in 30 minutes and are stored only as a hash; the reply never reveals whether an account exists | `password_reset.py` |
| Stolen or old tokens | Tokens expire after 2 hours; logout, password and role changes cancel them | `security.py` |
| Seeing other people's complaints | Every query is limited by role; others get "not found" or a reduced public version | `views.py` |
| Malicious uploads | Decoded and re-encoded, size limits, random names, signed links that expire | `images.py` |
| Location leaks | Photo GPS data removed; public map rounded to about 100 m | `images.py`, `views.py` |
| Reporter identity | Hidden from staff; an admin's request to see it is audited. Public only if the citizen chooses to show their name | `views.py` |
| Altered audit logs | Each entry is chained to the previous one with a keyed hash | `audit.py` |

Known limits: rate limits are held in memory, so they reset on restart and assume one server process.
New accounts do not have to confirm their email address. Use HTTPS if this is ever put online.
