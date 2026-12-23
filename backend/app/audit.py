"""Tamper-evident audit trail.

Each entry's hash covers its content plus the previous entry's hash, keyed with
AUDIT_SECRET. Editing, deleting or reordering a row in the database breaks the chain.
"""
import hashlib
import hmac
import json

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .config import settings
from .models import AuditHead, AuditLog, User, utcnow

GENESIS = "0" * 64


def _hash(entry: AuditLog) -> str:
    body = json.dumps(
        [
            entry.previous_hash,
            entry.created_at.isoformat(),
            entry.actor_id,
            entry.actor_role,
            entry.action,
            entry.entity,
            entry.detail,
            entry.ip,
        ],
        sort_keys=True,
    )
    return hmac.new(settings.audit_secret.encode(), body.encode(), hashlib.sha256).hexdigest()


def record(
    db: Session,
    action: str,
    entity: str,
    actor: User | None = None,
    ip: str | None = None,
    **detail,
) -> None:
    """Add an entry to the caller's transaction, so it is saved only if the action is."""
    # The update takes the row lock before the hash is read, so two requests cannot
    # both link to the same previous entry.
    db.execute(update(AuditHead).where(AuditHead.id == 1).values(entries=AuditHead.entries + 1))
    previous = db.scalar(select(AuditHead.last_hash).where(AuditHead.id == 1))
    entry = AuditLog(
        created_at=utcnow(),
        actor_id=actor.id if actor else None,
        actor_role=actor.role.value if actor else "system",
        action=action,
        entity=entity,
        detail=detail,
        ip=ip,
        previous_hash=previous,
    )
    entry.entry_hash = _hash(entry)
    db.add(entry)
    db.execute(update(AuditHead).where(AuditHead.id == 1).values(last_hash=entry.entry_hash))


def verify(db: Session) -> dict:
    # Read the head first: entries added while we scan are then simply ignored.
    entries, last_hash = db.execute(select(AuditHead.entries, AuditHead.last_hash)).one()
    previous, count = GENESIS, 0
    query = select(AuditLog).order_by(AuditLog.id).limit(entries).execution_options(yield_per=500)
    for entry in db.scalars(query):
        if entry.previous_hash != previous or not hmac.compare_digest(entry.entry_hash, _hash(entry)):
            return {"valid": False, "entries": entries, "first_bad_id": entry.id}
        previous, count = entry.entry_hash, count + 1
    return {"valid": count == entries and previous == last_hash, "entries": entries, "first_bad_id": None}
