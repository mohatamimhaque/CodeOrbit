from datetime import date, datetime, timezone
from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException

from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import StudySessionStartRequest

router = APIRouter(prefix="/study-sessions", tags=["study-sessions"])


def _parse_iso(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


@router.get("")
def list_study_sessions(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    sessions = db.select(
        "codeorbit_study_sessions",
        filters={"user_id": f"eq.{user['id']}"},
        order="started_at.desc",
        limit=50,
    )
    active = next((s for s in sessions if s["status"] in ("active", "paused")), None)
    return {"active_session": active, "sessions": sessions}


@router.post("/start")
def start_study_session(
    payload: StudySessionStartRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    if payload.enrollment_id:
        enrollment = db.select_one(
            "codeorbit_roadmap_enrollments",
            columns="id",
            filters={"id": f"eq.{payload.enrollment_id}", "user_id": f"eq.{user['id']}"},
        )
        if not enrollment:
            raise HTTPException(status_code=404, detail="Enrollment not found")

    now_iso = datetime.now(timezone.utc).isoformat()
    rows = db.insert(
        "codeorbit_study_sessions",
        {
            "user_id": user["id"],
            "enrollment_id": payload.enrollment_id,
            "topic_id": payload.topic_id,
            "problem_id": payload.problem_id,
            "status": "active",
            "started_at": now_iso,
            "last_resumed_at": now_iso,
            "focused_seconds": 0,
            "notes": payload.notes,
        },
    )
    return {"session": rows[0] if rows else None}


@router.post("/{session_id}/pause")
def pause_study_session(
    session_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    session = db.select_one(
        "codeorbit_study_sessions",
        filters={"id": f"eq.{session_id}", "user_id": f"eq.{user['id']}"},
    )
    if not session:
        raise HTTPException(status_code=404, detail="Study session not found")
    if session["status"] != "active":
        return {"session": session}

    now_dt = datetime.now(timezone.utc)
    delta = int(max(0, (now_dt - _parse_iso(session["last_resumed_at"])).total_seconds()))
    rows = db.update(
        "codeorbit_study_sessions",
        {
            "status": "paused",
            "focused_seconds": session["focused_seconds"] + delta,
        },
        filters={"id": f"eq.{session_id}", "user_id": f"eq.{user['id']}"},
    )
    return {"session": rows[0] if rows else session}


@router.post("/{session_id}/resume")
def resume_study_session(
    session_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    session = db.select_one(
        "codeorbit_study_sessions",
        filters={"id": f"eq.{session_id}", "user_id": f"eq.{user['id']}"},
    )
    if not session:
        raise HTTPException(status_code=404, detail="Study session not found")
    if session["status"] != "paused":
        return {"session": session}

    rows = db.update(
        "codeorbit_study_sessions",
        {"status": "active", "last_resumed_at": datetime.now(timezone.utc).isoformat()},
        filters={"id": f"eq.{session_id}", "user_id": f"eq.{user['id']}"},
    )
    return {"session": rows[0] if rows else session}


@router.post("/{session_id}/end")
def end_study_session(
    session_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    session = db.select_one(
        "codeorbit_study_sessions",
        filters={"id": f"eq.{session_id}", "user_id": f"eq.{user['id']}"},
    )
    if not session:
        raise HTTPException(status_code=404, detail="Study session not found")
    if session["status"] in ("completed", "abandoned"):
        return {"session": session}

    now_dt = datetime.now(timezone.utc)
    focused = session["focused_seconds"]
    if session["status"] == "active" and session.get("last_resumed_at"):
        focused += int(max(0, (now_dt - _parse_iso(session["last_resumed_at"])).total_seconds()))

    rows = db.update(
        "codeorbit_study_sessions",
        {
            "status": "completed",
            "focused_seconds": focused,
            "ended_at": now_dt.isoformat(),
        },
        filters={"id": f"eq.{session_id}", "user_id": f"eq.{user['id']}"},
    )
    db.insert(
        "codeorbit_activity_logs",
        {
            "user_id": user["id"],
            "activity_date": date.today().isoformat(),
            "activity_type": "study_session",
            "reference_id": session_id,
            "topic_id": session.get("topic_id"),
            "points": max(1, focused // 1800),
            "metadata": {"focused_seconds": focused},
        },
    )
    return {"session": rows[0] if rows else session}
