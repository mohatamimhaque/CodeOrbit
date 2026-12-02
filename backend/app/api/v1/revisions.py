from datetime import date, datetime, timezone
from typing import Any, Dict, Literal
from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import RevisionPatchRequest

router = APIRouter(prefix="/revisions", tags=["revisions"])


@router.get("")
def list_revisions(
    bucket: Literal["due_today", "overdue", "upcoming", "completed", "all"] = Query(default="due_today"),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    today_str = date.today().isoformat()
    filters: Dict[str, str] = {"user_id": f"eq.{user['id']}"}
    if bucket == "due_today":
        filters["status"] = "in.(pending,rescheduled)"
        filters["due_date"] = f"eq.{today_str}"
    elif bucket == "overdue":
        filters["status"] = "in.(pending,rescheduled)"
        filters["due_date"] = f"lt.{today_str}"
    elif bucket == "upcoming":
        filters["status"] = "in.(pending,rescheduled)"
        filters["due_date"] = f"gt.{today_str}"
    elif bucket == "completed":
        filters["status"] = "eq.completed"

    rows = db.select(
        "codeorbit_revisions",
        columns="*,codeorbit_problems(problem_serial,title,platform,difficulty,url)",
        filters=filters,
        order="due_date.asc",
        limit=200,
    )
    items = []
    for r in rows:
        pm = r.pop("codeorbit_problems", {}) or {}
        items.append({
            **r,
            "problem_serial": pm.get("problem_serial"),
            "problem_title": pm.get("title"),
            "platform": pm.get("platform"),
            "difficulty": pm.get("difficulty"),
            "url": pm.get("url"),
        })
    return {"revisions": items, "bucket": bucket}


@router.patch("/{revision_id}")
def update_revision(
    revision_id: str,
    payload: RevisionPatchRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    existing = db.select_one(
        "codeorbit_revisions",
        filters={"id": f"eq.{revision_id}", "user_id": f"eq.{user['id']}"},
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Revision not found")

    update_data: Dict[str, Any] = {
        "status": payload.status,
        "sync_version": existing["sync_version"] + 1,
    }
    if payload.due_date is not None:
        update_data["due_date"] = payload.due_date.isoformat()
    if payload.revision_notes is not None:
        update_data["revision_notes"] = payload.revision_notes
    if payload.status == "completed":
        update_data["completed_at"] = datetime.now(timezone.utc).isoformat()

    rows = db.update(
        "codeorbit_revisions",
        update_data,
        filters={"id": f"eq.{revision_id}", "user_id": f"eq.{user['id']}"},
    )
    if payload.status == "completed":
        db.insert(
            "codeorbit_activity_logs",
            {
                "user_id": user["id"],
                "activity_date": date.today().isoformat(),
                "activity_type": "revision_completed",
                "reference_id": existing["problem_id"],
                "points": 1,
            },
        )
    return {"revision": rows[0] if rows else existing}


@router.get("/analytics")
def get_revision_analytics(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    all_revs = db.select(
        "codeorbit_revisions",
        columns="*,codeorbit_problems(problem_serial,title,platform,difficulty)",
        filters={"user_id": f"eq.{user['id']}"},
        limit=1000,
    )
    today_str = date.today().isoformat()
    total = len(all_revs)
    completed = sum(1 for r in all_revs if r["status"] == "completed")
    overdue = sum(1 for r in all_revs if r["status"] in ("pending", "rescheduled") and r["due_date"] < today_str)
    skipped = sum(1 for r in all_revs if r["status"] == "skipped")

    completion_pct = round((completed / total) * 100, 1) if total else 0.0
    forgotten: Dict[str, Dict[str, Any]] = {}
    for r in all_revs:
        if r["status"] in ("skipped", "rescheduled") or (r["status"] == "pending" and r["due_date"] < today_str):
            pid = r["problem_id"]
            pm = r.get("codeorbit_problems") or {}
            entry = forgotten.setdefault(pid, {"problem_id": pid, "title": pm.get("title"), "difficulty": pm.get("difficulty"), "miss_count": 0})
            entry["miss_count"] += 1

    return {
        "total_revisions": total,
        "completed_revisions": completed,
        "overdue_revisions": overdue,
        "skipped_revisions": skipped,
        "completion_percentage": completion_pct,
        "frequently_forgotten": sorted(forgotten.values(), key=lambda x: x["miss_count"], reverse=True)[:10],
    }
