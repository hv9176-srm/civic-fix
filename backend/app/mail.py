"""Sends plain-text email, or saves it to backend/outbox/ when no mail server is set."""
import logging
import smtplib
import ssl
import uuid
from email.message import EmailMessage

from .config import settings

log = logging.getLogger("uvicorn.error")


def send_email(to: str, subject: str, body: str) -> None:
    message = EmailMessage()
    message["To"] = to
    message["From"] = settings.mail_from or settings.smtp_user or "civicfix@localhost"
    message["Subject"] = subject
    message.set_content(body)

    if not settings.smtp_host:
        settings.outbox_dir.mkdir(parents=True, exist_ok=True)
        path = settings.outbox_dir / f"{uuid.uuid4().hex}.txt"
        path.write_text(f"To: {to}\nSubject: {subject}\n\n{body}", encoding="utf-8")
        log.warning("No mail server is set. Email saved to %s", path)
        return

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as server:
        server.starttls(context=ssl.create_default_context())
        if settings.smtp_user:
            server.login(settings.smtp_user, settings.smtp_password)
        server.send_message(message)
