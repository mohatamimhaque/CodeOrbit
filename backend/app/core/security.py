import base64
import hashlib
import hmac
import json
import time
from typing import Any, Dict, Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import httpx

from app.core.config import get_settings
from app.core.supabase_rest import SupabaseRestClient, get_supabase


bearer_scheme = HTTPBearer(auto_error=False)
_token_cache: Dict[str, tuple[float, Dict[str, Any]]] = {}
_TOKEN_CACHE_MAX_SIZE = 1000


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def _decode_hs256_jwt(token: str, secret: str) -> Optional[Dict[str, Any]]:
    parts = token.split(".")
    if len(parts) != 3:
        return None
    header_b64, payload_b64, sig_b64 = parts
    try:
        header = json.loads(_b64url_decode(header_b64))
        if header.get("alg") != "HS256":
            return None
        expected_sig = hmac.new(
            secret.encode("utf-8"),
            f"{header_b64}.{payload_b64}".encode("utf-8"),
            hashlib.sha256,
        ).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token signature")
        payload = json.loads(_b64url_decode(payload_b64))
        exp = payload.get("exp")
        if exp is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token missing expiration")
        if float(exp) < time.time():
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired")
        return payload
    except HTTPException:
        raise
    except Exception:
        return None


def verify_supabase_token(token: str) -> Dict[str, Any]:
    settings = get_settings()

    hs_payload = _decode_hs256_jwt(token, settings.SUPABASE_JWT_SECRET)
    if hs_payload is not None and hs_payload.get("sub"):
        return {
            "id": hs_payload["sub"],
            "email": hs_payload.get("email"),
            "role": hs_payload.get("role"),
        }

    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    cached = _token_cache.get(token_hash)
    if cached and cached[0] > time.time():
        return cached[1]

    try:
        resp = httpx.get(
            f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user",
            headers={
                "apikey": settings.SUPABASE_ANON_KEY,
                "Authorization": f"Bearer {token}",
            },
            timeout=10.0,
        )
    except httpx.HTTPError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to reach authentication service",
        )

    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
        )

    user_data = resp.json()
    user_info = {
        "id": user_data["id"],
        "email": user_data.get("email"),
        "role": user_data.get("role"),
    }
    now = time.time()
    if len(_token_cache) >= _TOKEN_CACHE_MAX_SIZE:
        expired_keys = [k for k, (exp_ts, _) in _token_cache.items() if exp_ts <= now]
        for k in expired_keys:
            _token_cache.pop(k, None)
        while len(_token_cache) >= _TOKEN_CACHE_MAX_SIZE:
            oldest_key = min(_token_cache.items(), key=lambda item: item[1][0])[0]
            _token_cache.pop(oldest_key, None)
    _token_cache[token_hash] = (now + 60.0, user_info)
    return user_info


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> Dict[str, Any]:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer authentication token",
        )
    return verify_supabase_token(credentials.credentials)


def require_admin(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
) -> Dict[str, Any]:
    row = db.select_one(
        "codeorbit_admin_roles",
        columns="role",
        filters={"user_id": f"eq.{user['id']}"},
    )
    if not row:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role required",
        )
    return {**user, "admin_role": row["role"]}
