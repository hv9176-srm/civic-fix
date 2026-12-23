"""Create backend/.env from .env.example with fresh random secrets."""
import secrets
from pathlib import Path

here = Path(__file__).parent
target = here / ".env"
if target.exists():
    raise SystemExit(".env already exists; leaving it unchanged.")

text = (here / ".env.example").read_text(encoding="utf-8")
for key, size in (("JWT_SECRET", 48), ("AUDIT_SECRET", 48), ("DEMO_PASSWORD", 12)):
    text = text.replace(f"\n{key}=\n", f"\n{key}={secrets.token_urlsafe(size)}\n")
target.write_text(text, encoding="utf-8")
print("Created .env with random secrets.")
