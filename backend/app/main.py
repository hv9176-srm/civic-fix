import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import DataError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import JSONResponse

from . import ai
from .config import settings
from .db import SessionLocal
from .routers import admin, auth, citizen, insights, staff
from .setup_db import init_db
from .workflow import delete_abandoned_uploads, escalate_overdue

log = logging.getLogger(__name__)


def _run_jobs() -> None:
    with SessionLocal() as db:
        escalate_overdue(db)
        delete_abandoned_uploads(db)


async def _job_loop() -> None:
    while True:
        try:
            await run_in_threadpool(_run_jobs)
        except Exception:
            log.exception("Background job failed; retrying at the next interval")
        await asyncio.sleep(settings.escalation_interval_seconds)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    ai.warm_up()
    task = asyncio.create_task(_job_loop())
    yield
    task.cancel()


class RequestGuard:
    """Limits request size and adds security headers."""

    HEADERS = [
        (b"x-content-type-options", b"nosniff"),
        (b"x-frame-options", b"DENY"),
        (b"referrer-policy", b"no-referrer"),
    ]

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                names = {name for name, _ in self.HEADERS}
                kept = [h for h in message.get("headers", []) if h[0].lower() not in names]
                if not any(h[0].lower() == b"cache-control" for h in kept):
                    kept.append((b"cache-control", b"no-store"))
                message = {**message, "headers": [*kept, *self.HEADERS]}
            await send(message)

        length = dict(scope["headers"]).get(b"content-length", b"0")
        if not length.isdigit() or int(length) > settings.max_request_bytes:
            response = JSONResponse({"detail": "Request is too large.", "code": "FILE_TOO_LARGE"}, 413)
            return await response(scope, receive, send_with_headers)

        received = 0

        async def limited_receive():
            # Also covers chunked uploads, which carry no content-length.
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > settings.max_request_bytes:
                raise HTTPException(413, "Request is too large.")
            return message

        await self.app(scope, limited_receive, send_with_headers)


app = FastAPI(title="CivicFix API", version="0.1.0", lifespan=lifespan)
app.add_middleware(RequestGuard)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
for module in (auth, citizen, staff, admin, insights):
    app.include_router(module.router, prefix="/api/v1")

ERROR_CODES = {
    400: "BAD_REQUEST", 401: "UNAUTHORIZED", 403: "FORBIDDEN", 404: "NOT_FOUND", 409: "CONFLICT",
    413: "FILE_TOO_LARGE", 415: "INVALID_FILE", 429: "RATE_LIMITED",
}


@app.exception_handler(StarletteHTTPException)
async def http_error(_request: Request, error: StarletteHTTPException) -> JSONResponse:
    code = ERROR_CODES.get(error.status_code, "HTTP_ERROR")
    return JSONResponse(
        {"detail": error.detail, "code": code}, error.status_code, headers=error.headers
    )


@app.exception_handler(DataError)
@app.exception_handler(UnicodeEncodeError)
async def unstorable_text(_request: Request, _error: Exception) -> JSONResponse:
    """Text with characters the database cannot store, such as a NUL byte."""
    return JSONResponse({"detail": "The text has invalid characters.", "code": "BAD_REQUEST"}, 400)


@app.get("/api/v1/health", tags=["public"])
def health() -> dict[str, str]:
    return {"status": "ok"}
