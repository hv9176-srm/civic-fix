import threading
import time
from collections import defaultdict, deque
from datetime import timedelta
from typing import Annotated

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import Role, User, utcnow

hasher = PasswordHasher()
# Checked when the email is unknown, so response time does not reveal who has an account.
DUMMY_HASH = hasher.hash("not-a-real-password")
bearer = HTTPBearer(auto_error=False)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def create_token(user: User) -> str:
    now = utcnow()
    claims = {
        "sub": str(user.id),
        "ver": user.token_version,
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_minutes),
    }
    return jwt.encode(claims, settings.jwt_secret, algorithm="HS256")


DB = Annotated[Session, Depends(get_db)]


def optional_user(
    db: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
) -> User | None:
    """The logged-in user, or None without a token. A bad token is always an error."""
    if credentials is None:
        return None
    error = HTTPException(401, "Please sign in again.", {"WWW-Authenticate": "Bearer"})
    try:
        claims = jwt.decode(
            credentials.credentials,
            settings.jwt_secret,
            algorithms=["HS256"],
            options={"require": ["exp", "sub", "ver"]},
        )
        user_id = int(claims["sub"])
    except (jwt.InvalidTokenError, ValueError):
        raise error from None
    # Role and active state come from the database, so changes apply immediately.
    user = db.get(User, user_id)
    if not user or not user.is_active or user.token_version != claims["ver"]:
        raise error
    return user


OptionalUser = Annotated[User | None, Depends(optional_user)]


def current_user(user: OptionalUser) -> User:
    if user is None:
        raise HTTPException(401, "Please sign in to continue.", {"WWW-Authenticate": "Bearer"})
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def require(*roles: Role):
    def check(user: CurrentUser) -> User:
        if user.role not in roles:
            raise HTTPException(403, "You do not have permission to do this.")
        return user

    return check


Admin = Annotated[User, Depends(require(Role.admin))]
Staff = Annotated[User, Depends(require(Role.admin, Role.official))]
Citizen = Annotated[User, Depends(require(Role.citizen))]


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


ClientIP = Annotated[str | None, Depends(client_ip)]


class RateLimiter:
    """Sliding window held in memory, so limits are per server process."""

    def __init__(self, limit: int, seconds: int):
        self.limit, self.seconds = limit, seconds
        self.hits: dict[str, deque[float]] = defaultdict(deque)
        self.lock = threading.Lock()

    def hit(self, key: str) -> None:
        now = time.monotonic()
        with self.lock:
            if len(self.hits) > 10_000:
                self.hits = defaultdict(
                    deque, {k: v for k, v in self.hits.items() if v and v[-1] > now - self.seconds}
                )
            window = self.hits[key]
            while window and window[0] <= now - self.seconds:
                window.popleft()
            if len(window) >= self.limit:
                wait = int(window[0] + self.seconds - now) + 1
                raise HTTPException(
                    429, "Too many attempts. Please try again later.", {"Retry-After": str(wait)}
                )
            window.append(now)

    def reset(self, key: str) -> None:
        with self.lock:
            self.hits.pop(key, None)


login_by_account = RateLimiter(5, 15 * 60)
login_by_ip = RateLimiter(50, 15 * 60)
register_by_ip = RateLimiter(20, 60 * 60)
resets_by_ip = RateLimiter(20, 60 * 60)
resets_by_account = RateLimiter(3, 60 * 60)
complaints_by_user = RateLimiter(20, 60 * 60)
# Uploads, AI previews and notes, each counted separately per user.
actions_by_user = RateLimiter(60, 60 * 60)
