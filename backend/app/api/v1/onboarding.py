from datetime import date, datetime, timezone
from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import OnboardingCompleteRequest, OnboardingStepUpdate

router = APIRouter(prefix="/users/me", tags=["onboarding"])


def ensure_profile_exists(db: SupabaseRestClient, user_id: str) -> Dict[str, Any]:
    row = db.select_one("codeorbit_profiles", filters={"id": f"eq.{user_id}"})
    if row is None:
        db.upsert(
            "codeorbit_profiles",
            {
                "id": user_id,
                "onboarding_completed": False,
                "onboarding_current_step": 1,
                "timezone": "Asia/Dhaka",
            },
            on_conflict="id",
        )
        db.upsert("codeorbit_user_settings", {"user_id": user_id}, on_conflict="user_id")
        row = db.select_one("codeorbit_profiles", filters={"id": f"eq.{user_id}"})
    return row or {"id": user_id, "onboarding_completed": False, "onboarding_current_step": 1}


@router.get("/onboarding")
def get_onboarding_status(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    profile = ensure_profile_exists(db, user["id"])
    return {
        "onboarding_completed": profile.get("onboarding_completed", False),
        "onboarding_completed_at": profile.get("onboarding_completed_at"),
        "onboarding_current_step": profile.get("onboarding_current_step", 1),
        "profile_setup_completed": profile.get("profile_setup_completed", False),
        "profile": {**profile, "email": user.get("email")},
    }


def is_username_available(db: SupabaseRestClient, username: str, exclude_user_id: str) -> bool:
    escaped = username.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    rows = db.select(
        "codeorbit_profiles",
        columns="id",
        filters={"username": f"ilike.{escaped}", "id": f"neq.{exclude_user_id}"},
        limit=1,
    )
    return len(rows) == 0


def ensure_username_unique(db: SupabaseRestClient, username: str, exclude_user_id: str) -> None:
    if not is_username_available(db, username, exclude_user_id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username is already taken")


@router.put("/onboarding")
def save_onboarding_step(
    payload: OnboardingStepUpdate,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    ensure_profile_exists(db, user["id"])
    if payload.username:
        ensure_username_unique(db, payload.username, user["id"])

    update_data: Dict[str, Any] = {}
    for k, col in [
        ("current_step", "onboarding_current_step"),
        ("full_name", "full_name"),
        ("username", "username"),
        ("avatar_url", "avatar_url"),
        ("bio", "bio"),
        ("country", "country"),
        ("learning_goals", "learning_goals"),
        ("experience_level", "experience_level"),
        ("preferred_platforms", "preferred_platforms"),
        ("daily_study_goal_minutes", "daily_study_goal_minutes"),
        ("preferred_study_days", "preferred_study_days"),
        ("timezone", "timezone"),
    ]:
        val = getattr(payload, k)
        if val is not None:
            update_data[col] = val

    if update_data:
        db.update("codeorbit_profiles", update_data, filters={"id": f"eq.{user['id']}"})

    profile = db.select_one("codeorbit_profiles", filters={"id": f"eq.{user['id']}"})
    return {
        "onboarding_completed": profile["onboarding_completed"],
        "onboarding_current_step": profile["onboarding_current_step"],
        "profile": {**profile, "email": user.get("email")},
    }


@router.post("/onboarding/complete")
def complete_onboarding(
    payload: OnboardingCompleteRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    existing_profile = ensure_profile_exists(db, user["id"])
    ensure_username_unique(db, payload.username, user["id"])

    now_iso = datetime.now(timezone.utc).isoformat()
    update_data: Dict[str, Any] = {
        "full_name": payload.full_name,
        "username": payload.username,
        "onboarding_completed": True,
        "onboarding_completed_at": existing_profile.get("onboarding_completed_at") or now_iso,
        "onboarding_current_step": 9,
        "profile_setup_completed": True,
    }
    for field in [
        "avatar_url",
        "bio",
        "country",
        "learning_goals",
        "experience_level",
        "preferred_platforms",
        "daily_study_goal_minutes",
        "preferred_study_days",
        "timezone",
    ]:
        val = getattr(payload, field)
        if val is not None:
            update_data[field] = val

    updated_rows = db.update("codeorbit_profiles", update_data, filters={"id": f"eq.{user['id']}"})
    profile = updated_rows[0] if updated_rows else db.select_one("codeorbit_profiles", filters={"id": f"eq.{user['id']}"})

    roadmap = None
    if payload.roadmap_id:
        roadmap = db.select_one(
            "codeorbit_roadmaps",
            filters={"id": f"eq.{payload.roadmap_id}", "is_published": "eq.true"},
        )
    else:
        rows = db.select(
            "codeorbit_roadmaps",
            filters={"is_published": "eq.true"},
            order="created_at.asc",
            limit=1,
        )
        roadmap = rows[0] if rows else None

    enrollment = None
    if roadmap and roadmap.get("current_version_id"):
        existing_enroll = db.select_one(
            "codeorbit_roadmap_enrollments",
            filters={
                "user_id": f"eq.{user['id']}",
                "roadmap_id": f"eq.{roadmap['id']}",
                "roadmap_version_id": f"eq.{roadmap['current_version_id']}",
            },
        )
        if existing_enroll:
            enrollment = existing_enroll
        else:
            inserted = db.insert(
                "codeorbit_roadmap_enrollments",
                {
                    "user_id": user["id"],
                    "roadmap_id": roadmap["id"],
                    "roadmap_version_id": roadmap["current_version_id"],
                    "status": "active",
                    "start_date": (payload.start_date or date.today()).isoformat(),
                    "current_day_number": 1,
                    "daily_study_goal_minutes": profile.get("daily_study_goal_minutes", 180),
                    "preferred_study_days": profile.get("preferred_study_days", ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]),
                    "timezone": profile.get("timezone", "Asia/Dhaka"),
                },
            )
            enrollment = inserted[0] if inserted else None

    return {
        "onboarding_completed": True,
        "profile": {**profile, "email": user.get("email")},
        "enrollment": enrollment,
    }
