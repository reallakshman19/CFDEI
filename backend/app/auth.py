"""Zero-dependency HS256 JWT authentication helper (toggleable via AUTH_ENABLED)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import settings

bearer_scheme = HTTPBearer(auto_error=False)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    pad = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + pad)


def create_access_token(subject: str, role: str = "engineer", expires_minutes: int | None = None) -> str:
    if len(settings.jwt_secret_key.encode()) < 32:
        raise ValueError("JWT signing key not configured")
    ttl = (expires_minutes if expires_minutes is not None else settings.jwt_expire_minutes) * 60
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {"sub": subject, "role": role, "iat": int(time.time()), "exp": int(time.time()) + ttl}
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(settings.jwt_secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def verify_access_token(token: str) -> dict:
    if not isinstance(token, str) or not token.isascii() or len(token) > 8192 or len(settings.jwt_secret_key.encode()) < 32:
        raise ValueError("Invalid token configuration or size")
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Malformed JWT")
    h_b64, p_b64, s_b64 = parts
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    expected_sig = hmac.new(settings.jwt_secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    if not hmac.compare_digest(_b64url_encode(expected_sig), s_b64):
        raise ValueError("Invalid JWT signature")
    try:
        header = json.loads(_b64url_decode(h_b64))
        payload = json.loads(_b64url_decode(p_b64))
        if header != {"alg": "HS256", "typ": "JWT"} or not isinstance(payload, dict):
            raise ValueError("Malformed JWT claims")
        if (not isinstance(payload.get("sub"), str) or not 1 <= len(payload["sub"]) <= 128
                or type(payload.get("exp")) is not int or payload["exp"] <= time.time()
                or type(payload.get("iat")) is not int or payload["iat"] > time.time() + 30):
            raise ValueError("Invalid or expired JWT")
    except (ValueError, TypeError, UnicodeError, KeyError) as exc:
        raise ValueError("Invalid token") from exc
    return payload


def require_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)) -> dict:
    if not settings.auth_enabled:
        return {"sub": "local-demo", "role": "engineer"}
    if creds is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing Bearer token")
    try:
        return verify_access_token(creds.credentials)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
