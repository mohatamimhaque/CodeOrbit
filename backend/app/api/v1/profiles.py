from datetime import datetime, timezone
from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException, Query, status
import httpx

from app.api.v1.onboarding import ensure_profile_exists, ensure_username_unique, is_username_available
from app.core.config import get_settings
from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import DeleteAccountRequest, DeviceRegisterRequest, ProfileUpdateRequest

router = APIRouter(tags=["profiles"])


@router.get("/users/me/profile")
def get_my_profile(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    profile = ensure_profile_exists(db, user["id"])
    settings_row = db.select_one("codeorbit_user_settings", filters={"user_id": f"eq.{user['id']}"})
    admin_row = db.select_one("codeorbit_admin_roles", columns="role", filters={"user_id": f"eq.{user['id']}"})
    return {
        "profile": {
            **profile,
            "email": user.get("email"),
            "is_admin": bool(admin_row),
            "admin_role": admin_row["role"] if admin_row else None,
        },
        "settings": settings_row,
    }


@router.put("/users/me/profile")
def update_my_profile(
    payload: ProfileUpdateRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    ensure_profile_exists(db, user["id"])
    if payload.username is not None:
        ensure_username_unique(db, payload.username, user["id"])

    profile_data = {
        k: getattr(payload, k)
        for k in [
            "full_name",
            "username",
            "avatar_url",
            "bio",
            "country",
            "learning_goals",
            "experience_level",
            "preferred_platforms",
            "daily_study_goal_minutes",
            "preferred_study_days",
            "timezone",
        ]
        if getattr(payload, k) is not None
    }
    if profile_data:
        db.update("codeorbit_profiles", profile_data, filters={"id": f"eq.{user['id']}"})

    settings_data = {
        k: getattr(payload, k)
        for k in [
            "theme",
            "notifications_enabled",
            "contest_reminders_enabled",
            "daily_study_reminder_enabled",
            "default_contest_reminder_mins",
            "revision_intervals_days",
        ]
        if getattr(payload, k) is not None
    }
    if settings_data:
        db.upsert("codeorbit_user_settings", {"user_id": user["id"], **settings_data}, on_conflict="user_id")

    return get_my_profile(user=user, db=db)


@router.get("/users/me/username-available")
def check_username_available(
    username: str = Query(..., min_length=3, max_length=30, pattern=r"^[A-Za-z0-9_]{3,30}$"),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    return {"username": username, "available": is_username_available(db, username, user["id"])}


@router.post("/devices/register")
def register_device(
    payload: DeviceRegisterRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    rows = db.upsert(
        "codeorbit_devices",
        {
            "user_id": user["id"],
            "device_identifier": payload.device_identifier,
            "device_name": payload.device_name,
            "platform": payload.platform,
            "fcm_token": payload.fcm_token,
            "app_version": payload.app_version,
            "last_active_at": datetime.now(timezone.utc).isoformat(),
        },
        on_conflict="user_id,device_identifier",
    )
    return {"device": rows[0] if rows else None}


@router.delete("/users/me/account")
def delete_my_account(
    payload: DeleteAccountRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    if payload.confirmation_text.strip() != "DELETE MY ACCOUNT":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Confirmation text must exactly match 'DELETE MY ACCOUNT'",
        )

    settings = get_settings()
    resp = httpx.delete(
        f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/admin/users/{user['id']}",
        headers={
            "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
        },
        timeout=15.0,
    )
    if resp.status_code not in (200, 204):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to delete account from authentication provider",
        )
    return {"deleted": True, "user_id": user["id"]}
