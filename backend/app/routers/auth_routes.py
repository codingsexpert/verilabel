from email.message import EmailMessage
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import time
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
import httpx
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import (
    AuthContext,
    _upsert_user_from_claims,
    create_access_token,
    enforce_rate_limit,
    get_optional_user,
)
from app.config import settings
from app.db import get_db
from app.models import Organization, UserAccount

router = APIRouter(prefix="/api/auth", tags=["auth"])

_PHONE_RE = re.compile(r"^\+\d{10,15}$")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class DevLoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    role: Literal["client", "annotator"] = "client"
    organization_id: UUID | None = None


class PhoneOtpSendRequest(BaseModel):
    phone: str = Field(min_length=10, max_length=20)
    role: Literal["client", "annotator"] = "client"


class PhoneOtpVerifyRequest(BaseModel):
    phone: str = Field(min_length=10, max_length=20)
    otp: str = Field(min_length=4, max_length=8)
    challenge_token: str = Field(min_length=10, max_length=2048)
    role: Literal["client", "annotator"] = "client"


class EmailOtpSendRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    role: Literal["client", "annotator"] = "client"


class EmailOtpVerifyRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    otp: str = Field(min_length=4, max_length=8)
    challenge_token: str = Field(min_length=10, max_length=2048)
    role: Literal["client", "annotator"] = "client"


def _normalize_phone(raw: str) -> str:
    stripped = re.sub(r"[\s\-()]", "", raw.strip())
    if re.fullmatch(r"\d{10}", stripped):
        return f"+91{stripped}"
    if not stripped.startswith("+") and re.fullmatch(r"\d{11,15}", stripped):
        return f"+{stripped}"
    return stripped


def _b64_enc(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64_dec(raw: str) -> bytes:
    return base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4))


def _sign_otp_challenge(
    subject_key: str,
    subject_val: str,
    otp: str,
    role: str,
    ttl_seconds: int = 300,
) -> str:
    nonce = secrets.token_hex(8)
    otp_hash = hashlib.sha256(f"{nonce}:{otp}".encode("utf-8")).hexdigest()
    payload = {
        subject_key: subject_val,
        "nonce": nonce,
        "otp_hash": otp_hash,
        "role": role,
        "exp": int(time.time()) + ttl_seconds,
    }
    body = _b64_enc(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = hmac.new(
        settings.auth_jwt_secret.encode("utf-8"),
        body.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return f"{body}.{_b64_enc(sig)}"


def _verify_otp_challenge(
    token: str,
    subject_key: str,
    subject_val: str,
    otp: str,
) -> dict[str, object]:
    parts = token.split(".")
    if len(parts) != 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP session. Please request a new OTP.",
        )
    body, sig_part = parts
    expected_sig = hmac.new(
        settings.auth_jwt_secret.encode("utf-8"),
        body.encode("ascii"),
        hashlib.sha256,
    ).digest()
    try:
        actual_sig = _b64_dec(sig_part)
        if not hmac.compare_digest(expected_sig, actual_sig):
            raise ValueError("bad_sig")
        payload = json.loads(_b64_dec(body))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP session. Please request a new OTP.",
        ) from exc

    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or exp < time.time():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OTP expired. Please request a new 6-digit code.",
        )
    if payload.get(subject_key) != subject_val:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{subject_key.title()} does not match the OTP request.",
        )
    nonce = str(payload.get("nonce") or "")
    expected_hash = str(payload.get("otp_hash") or "")
    actual_hash = hashlib.sha256(f"{nonce}:{otp}".encode("utf-8")).hexdigest()
    if not hmac.compare_digest(expected_hash, actual_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect 6-digit OTP. Please check and try again.",
        )
    return payload


def _send_email_otp_message(to_email: str, otp: str) -> bool:
    """Send 6-digit OTP via Resend API or SMTP if configured."""
    resend_key = os.getenv("RESEND_API_KEY", "").strip()
    if resend_key:
        from_addr = os.getenv("RESEND_FROM_EMAIL", "VeriLabel <onboarding@resend.dev>").strip()
        try:
            resp = httpx.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {resend_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": from_addr,
                    "to": [to_email],
                    "subject": f"{otp} is your VeriLabel sign-in code",
                    "html": (
                        f"<p>Your VeriLabel verification code is "
                        f"<strong style='font-size:18px;letter-spacing:2px'>{otp}</strong>.</p>"
                        f"<p>This code expires in 30 seconds.</p>"
                    ),
                },
                timeout=6.0,
            )
            if 200 <= resp.status_code < 300:
                return True
        except Exception:
            pass

    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_pass = os.getenv("SMTP_PASS", "").strip()
    if smtp_user and smtp_pass:
        smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
        smtp_port = int(os.getenv("SMTP_PORT", "587"))
        msg = EmailMessage()
        msg["Subject"] = f"{otp} is your VeriLabel sign-in code"
        msg["From"] = smtp_user
        msg["To"] = to_email
        msg.set_content(f"Your VeriLabel verification code is {otp}. Valid for 30 seconds.")
        try:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=8.0) as server:
                server.starttls()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
            return True
        except Exception:
            return False
    return False


def _send_twilio_sms(phone: str, otp: str) -> bool:
    sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    from_num = os.getenv("TWILIO_FROM_NUMBER", "").strip()
    if not (sid and token and from_num):
        return False
    try:
        resp = httpx.post(
            f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
            auth=(sid, token),
            data={
                "To": phone,
                "From": from_num,
                "Body": f"Your VeriLabel verification code is {otp}. Valid for 30 seconds.",
            },
            timeout=6.0,
        )
        return 200 <= resp.status_code < 300
    except Exception:
        return False


@router.get("/me")
def get_me(user: AuthContext | None = Depends(get_optional_user)) -> dict[str, object]:
    """Return the authenticated user's profile and RBAC role."""
    if user is None:
        return {
            "authenticated": False,
            "auth_enforced": settings.is_auth_enforced,
            "role": "anonymous_dev",
        }
    return {
        "authenticated": True,
        "auth_enforced": settings.is_auth_enforced,
        "user_id": str(user.user_id) if user.user_id else None,
        "email": user.email,
        "phone": user.phone,
        "role": user.role,
        "organization_id": str(user.organization_id) if user.organization_id else None,
    }


@router.post("/phone-otp/send", dependencies=[Depends(enforce_rate_limit("phone_otp_send", 6, 60))])
def send_phone_otp(payload: PhoneOtpSendRequest) -> dict[str, object]:
    """Generate a 6-digit OTP and deliver via Twilio SMS or instant in-app fallback."""
    phone = _normalize_phone(payload.phone)
    if not _PHONE_RE.fullmatch(phone):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Enter a valid mobile number with country code (e.g. +919876543210).",
        )
    otp = f"{secrets.randbelow(900000) + 100000}"
    challenge_token = _sign_otp_challenge("phone", phone, otp, payload.role, ttl_seconds=30)
    sms_sent = _send_twilio_sms(phone, otp)

    if not sms_sent:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SMS delivery is not configured on this server. Please sign in with Email OTP or Google.",
        )

    return {
        "sent": True,
        "phone": phone,
        "delivery": "sms",
        "expires_in_seconds": 30,
        "challenge_token": challenge_token,
    }


@router.post("/phone-otp/verify", dependencies=[Depends(enforce_rate_limit("phone_otp_verify", 10, 60))])
def verify_phone_otp(
    payload: PhoneOtpVerifyRequest,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Verify the 6-digit OTP and issue a scoped VeriLabel session JWT."""
    phone = _normalize_phone(payload.phone)
    otp_clean = payload.otp.strip()
    if not re.fullmatch(r"\d{6}", otp_clean):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please enter the 6-digit numeric OTP.",
        )

    claims = _verify_otp_challenge(payload.challenge_token, "phone", phone, otp_clean)
    role = str(claims.get("role") or payload.role or "client")
    user = _upsert_user_from_claims(
        db,
        phone=phone,
        default_role=role,
    )
    token = create_access_token(
        email=user.email,
        phone=user.phone,
        role=user.role,
        organization_id=user.organization_id,
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "role": user.role,
        "phone": user.phone,
        "organization_id": str(user.organization_id) if user.organization_id else None,
    }


def _send_supabase_email_otp(to_email: str) -> tuple[bool, str | None]:
    """Fallback to Supabase Auth Email OTP when Resend free-tier blocks non-owner recipients."""
    api_key = settings.supabase_api_key
    if not settings.supabase_url or not api_key:
        return False, None
    try:
        resp = httpx.post(
            f"{settings.supabase_url.rstrip('/')}/auth/v1/otp",
            headers={
                "apikey": api_key,
                "Content-Type": "application/json",
            },
            json={"email": to_email, "create_user": True},
            timeout=8.0,
        )
        if 200 <= resp.status_code < 300:
            return True, None
        try:
            err_body = resp.json()
            msg = err_body.get("msg") or err_body.get("error_description") or err_body.get("message")
        except Exception:
            msg = None
        return False, str(msg) if msg else f"Supabase OTP error ({resp.status_code})"
    except Exception:
        return False, None


def _verify_supabase_email_otp(to_email: str, otp: str) -> dict[str, object]:
    """Verify a Supabase Auth email OTP via /auth/v1/verify."""
    api_key = settings.supabase_api_key
    if not settings.supabase_url or not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase email verification is not configured.",
        )
    try:
        resp = httpx.post(
            f"{settings.supabase_url.rstrip('/')}/auth/v1/verify",
            headers={
                "apikey": api_key,
                "Content-Type": "application/json",
            },
            json={"email": to_email, "token": otp, "type": "email"},
            timeout=8.0,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not reach authentication server to verify OTP.",
        ) from exc

    if resp.status_code >= 400:
        try:
            err = resp.json()
            detail = err.get("msg") or err.get("error_description") or "Invalid or expired OTP."
        except Exception:
            detail = "Invalid or expired OTP."
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(detail))

    data = resp.json()
    user_obj = data.get("user") if isinstance(data, dict) else None
    if not isinstance(user_obj, dict) or not user_obj.get("email"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP verification response.",
        )
    return user_obj


@router.post("/email-otp/send", dependencies=[Depends(enforce_rate_limit("email_otp_send", 6, 60))])
def send_email_otp(payload: EmailOtpSendRequest) -> dict[str, object]:
    """Generate a 6-digit OTP and deliver via Resend/SMTP or Supabase Auth fallback."""
    email = payload.email.strip().lower()
    if not _EMAIL_RE.fullmatch(email):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Enter a valid email address (e.g. you@example.com).",
        )
    otp = f"{secrets.randbelow(900000) + 100000}"
    challenge_token = _sign_otp_challenge("email", email, otp, payload.role, ttl_seconds=30)
    email_sent = _send_email_otp_message(email, otp)

    if email_sent:
        return {
            "sent": True,
            "email": email,
            "delivery": "email",
            "expires_in_seconds": 30,
            "challenge_token": challenge_token,
        }

    sb_sent, sb_err = _send_supabase_email_otp(email)
    if sb_sent:
        return {
            "sent": True,
            "email": email,
            "delivery": "supabase",
            "expires_in_seconds": 60,
            "challenge_token": "supabase",
        }

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=sb_err
        or "Could not deliver OTP to this email address. Check the email or use Continue with Google.",
    )


@router.post("/email-otp/verify", dependencies=[Depends(enforce_rate_limit("email_otp_verify", 10, 60))])
def verify_email_otp(
    payload: EmailOtpVerifyRequest,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Verify the email OTP and issue a scoped VeriLabel session JWT."""
    email = payload.email.strip().lower()
    otp_clean = payload.otp.strip()
    if not re.fullmatch(r"\d{6,8}", otp_clean):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please enter the 6-digit numeric OTP.",
        )

    if payload.challenge_token == "supabase":
        sb_user = _verify_supabase_email_otp(email, otp_clean)
        role = payload.role if payload.role in {"client", "annotator"} else "client"
        user = _upsert_user_from_claims(
            db,
            email=str(sb_user.get("email") or email),
            supabase_uid=str(sb_user.get("id")) if sb_user.get("id") else None,
            default_role=role,
        )
    else:
        claims = _verify_otp_challenge(payload.challenge_token, "email", email, otp_clean)
        role = str(claims.get("role") or payload.role or "client")
        user = _upsert_user_from_claims(
            db,
            email=email,
            default_role=role,
        )

    token = create_access_token(
        email=user.email,
        phone=user.phone,
        role=user.role,
        organization_id=user.organization_id,
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "role": user.role,
        "email": user.email,
        "organization_id": str(user.organization_id) if user.organization_id else None,
    }


@router.post("/dev-login")
def dev_login(
    payload: DevLoginRequest,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Issue a signed JWT in non-production environments for role testing and local login."""
    if settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Dev login is disabled in production. Use Google or Phone OTP.",
        )

    email = payload.email.strip().lower()
    org_id = payload.organization_id
    if org_id is None and payload.role == "client":
        first_org = db.scalar(select(Organization).order_by(Organization.created_at.asc()))
        org_id = first_org.id if first_org else None

    user = db.scalar(select(UserAccount).where(UserAccount.email == email))
    if user is None:
        user = UserAccount(
            email=email,
            role=payload.role,
            organization_id=org_id,
        )
        db.add(user)
    else:
        user.role = payload.role
        if org_id is not None:
            user.organization_id = org_id
    db.commit()
    db.refresh(user)

    token = create_access_token(
        email=user.email,
        role=user.role,
        organization_id=user.organization_id,
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "role": user.role,
        "email": user.email,
        "organization_id": str(user.organization_id) if user.organization_id else None,
    }
