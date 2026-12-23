from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    database_url: str = "sqlite:///./civicfix.db"
    jwt_secret: str = Field(min_length=32)
    audit_secret: str = Field(min_length=32)
    access_token_minutes: int = 120
    cors_origins: list[str] = [
        f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 5174)
    ]
    public_details: bool = False

    upload_dir: Path = BACKEND_DIR / "uploads"
    max_image_bytes: int = 5 * 1024 * 1024
    max_image_pixels: int = 40_000_000
    max_images: int = 4
    max_request_bytes: int = 22 * 1024 * 1024

    ai_analyzer: str = ""
    ai_min_confidence: float = 0.5

    # Hours allowed to resolve a complaint, by severity.
    sla_hours_critical: int = 24
    sla_hours_high: int = 48
    sla_hours_medium: int = 96
    sla_hours_low: int = 168
    # Hours after the missed deadline before level 1 becomes level 2.
    escalation_step_hours: int = 48
    escalation_interval_seconds: int = 60

    # Password reset emails. Without smtp_host they are saved in outbox_dir instead.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    mail_from: str = ""
    outbox_dir: Path = BACKEND_DIR / "outbox"
    reset_minutes: int = 30
    citizen_app_url: str = "http://localhost:5173"
    admin_app_url: str = "http://localhost:5174"

    demo_password: str = ""

    @field_validator("database_url")
    @classmethod
    def _sqlite_in_backend_dir(cls, url: str) -> str:
        # Otherwise each start folder would silently get its own database.
        prefix = "sqlite:///./"
        return f"sqlite:///{(BACKEND_DIR / url[len(prefix):]).as_posix()}" if url.startswith(prefix) else url


settings = Settings()
