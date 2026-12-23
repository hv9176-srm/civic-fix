from collections.abc import Iterator

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings

is_sqlite = settings.database_url.startswith("sqlite")
engine = create_engine(
    settings.database_url,
    pool_pre_ping=not is_sqlite,
    connect_args={"check_same_thread": False, "timeout": 15} if is_sqlite else {},
)

if is_sqlite:

    @event.listens_for(engine, "connect")
    def _enable_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")


SessionLocal = sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def begin_change(db: Session) -> None:
    """Call before reading a row in order to change it.

    PostgreSQL locks the row through SELECT ... FOR UPDATE. SQLite ignores that, so two
    simultaneous clicks could both pass the same check; here it locks the database instead.
    """
    if is_sqlite:
        db.execute(text("BEGIN IMMEDIATE"))


def get_db() -> Iterator[Session]:
    with SessionLocal() as db:
        yield db
