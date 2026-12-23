"""One-time password reset links.

The link holds a random token. Only its hash is stored, so a leaked database does not
reveal working links. A link works once, for a limited time, and a newer one replaces it.
"""
import hashlib
import logging
import secrets
from datetime import timedelta

from sqlalchemy import delete, select

from . import audit
from .config import settings
from .db import SessionLocal
from .mail import send_email
from .models import PasswordReset, Role, User, utcnow

log = logging.getLogger("uvicorn.error")


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def send_reset_link(email: str, ip: str | None) -> None:
    """Runs after the response is sent, so timing does not reveal who has an account."""
    try:
        with SessionLocal() as db:
            user = db.scalar(select(User).where(User.email == email))
            if not user or not user.is_active:
                return
            token = secrets.token_urlsafe(32)
            db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
            db.add(
                PasswordReset(
                    token_hash=token_hash(token),
                    user_id=user.id,
                    expires_at=utcnow() + timedelta(minutes=settings.reset_minutes),
                )
            )
            audit.record(db, "auth.reset_requested", f"user:{user.id}", None, ip)
            db.commit()
        site = settings.citizen_app_url if user.role == Role.citizen else settings.admin_app_url
        # After "#", the token is never sent to a web server or written to its logs.
        link = f"{site.rstrip('/')}/reset-password#{token}"
        send_email(
            user.email,
            "Reset your CivicFix password",
            f"Hello {user.full_name},\n\n"
            f"Open this link to choose a new password:\n\n{link}\n\n"
            f"It works once and expires in {settings.reset_minutes} minutes.\n"
            "If you did not ask for this, ignore this email. Your password has not changed.\n",
        )
    except Exception:
        log.exception("Could not send a password reset email")
