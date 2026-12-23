from fastapi import APIRouter, BackgroundTasks, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from .. import audit, security
from ..config import settings
from ..models import PasswordReset, Role, User, utcnow
from ..password_reset import send_reset_link, token_hash
from ..schemas import (
    ForgotIn, LoginIn, MessageOut, PasswordIn, PreferencesIn, RegisterIn, ResetIn, TokenOut, UserOut,
)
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


@router.post("/forgot-password", response_model=MessageOut, status_code=202)
def forgot_password(body: ForgotIn, tasks: BackgroundTasks, ip: ClientIP):
    """Emails a reset link. The answer is the same whether or not the account exists."""
    email = body.email.strip().lower()
    security.resets_by_ip.hit(str(ip))
    security.resets_by_account.hit(email)
    tasks.add_task(send_reset_link, email, ip)
    return {"detail": "If an account uses this email, a reset link is on its way."}


@router.post("/reset-password", status_code=204)
def reset_password(body: ResetIn, db: DB, ip: ClientIP):
    """Uses up the emailed link, sets the new password and ends every session."""
    security.login_by_ip.hit(str(ip))
    # Deleting and checking in one step means two requests cannot both use the link.
    user_id = db.scalar(
        delete(PasswordReset)
        .where(
            PasswordReset.token_hash == token_hash(body.token),
            PasswordReset.expires_at > utcnow(),
        )
        .returning(PasswordReset.user_id)
    )
    user = db.get(User, user_id) if user_id else None
    if not user or not user.is_active:
        raise HTTPException(400, "This link has expired or was already used. Please ask for a new one.")
    user.password_hash = hasher.hash(body.new_password)
    user.token_version += 1
    audit.record(db, "auth.password_reset", f"user:{user.id}", user, ip)
    db.commit()
