from fastapi import APIRouter, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from .. import audit, security
from ..config import settings
from ..models import Role, User
from ..schemas import LoginIn, PasswordIn, PreferencesIn, RegisterIn, TokenOut, UserOut
from ..security import DB, ClientIP, CurrentUser, create_token, hasher, verify_password
from ..views import user_view

router = APIRouter(prefix="/auth", tags=["accounts"])


def token_response(user: User) -> dict:
    return {
        "access_token": create_token(user),
        "expires_in": settings.access_token_minutes * 60,
        "user": user_view(user),
    }


@router.post("/register", response_model=TokenOut, status_code=201)
def register(body: RegisterIn, db: DB, ip: ClientIP):
    """Public sign-up. Always creates a citizen; staff accounts are created by an admin."""
    security.register_by_ip.hit(str(ip))
    user = User(
        full_name=body.full_name,
        email=body.email,
        phone=body.phone,
        password_hash=hasher.hash(body.password),
        role=Role.citizen,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "An account with this email already exists.") from None
    audit.record(db, "user.registered", f"user:{user.id}", user, ip)
    db.commit()
    return token_response(user)


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, db: DB, ip: ClientIP):
    email = body.email.strip().lower()
    account_key = f"{email}|{ip}"
    security.login_by_ip.hit(str(ip))
    security.login_by_account.hit(account_key)
    user = db.scalar(select(User).where(User.email == email))
    password_ok = verify_password(body.password, user.password_hash if user else security.DUMMY_HASH)
    if not user or not password_ok or not user.is_active:
        audit.record(
            db, "auth.login_failed", f"user:{user.id}" if user else "user:unknown", None, ip
        )
        db.commit()
        raise HTTPException(401, "Invalid email or password.")
    security.login_by_account.reset(account_key)
    audit.record(db, "auth.login", f"user:{user.id}", user, ip)
    db.commit()
    return token_response(user)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser):
    return user_view(user)


@router.patch("/me/preferences", response_model=UserOut)
def update_preferences(body: PreferencesIn, user: CurrentUser, db: DB):
    for field, value in body.model_dump(exclude_none=True).items():
        setattr(user, field, value)
    db.commit()
    return user_view(user)


@router.post("/logout", status_code=204)
def logout(user: CurrentUser, db: DB, ip: ClientIP):
    """Ends every session of this user, on all devices."""
    user.token_version += 1
    audit.record(db, "auth.logout", f"user:{user.id}", user, ip)
    db.commit()


@router.post("/password", response_model=TokenOut)
def change_password(body: PasswordIn, user: CurrentUser, db: DB, ip: ClientIP):
    """Ends other sessions and returns a new token for this one."""
    key = f"password|{user.id}"
    security.login_by_account.hit(key)
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect.")
    security.login_by_account.reset(key)
    user.password_hash = hasher.hash(body.new_password)
    user.token_version += 1
    audit.record(db, "auth.password_changed", f"user:{user.id}", user, ip)
    db.commit()
    return token_response(user)
