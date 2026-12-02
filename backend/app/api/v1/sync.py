from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query

from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import SyncBatchRequest

router = APIRouter(prefix="/sync", tags=["sync"])


@router.get("/pull")
def sync_pull(
    since: Optional[str] = Query(default=None),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    base_filter: Dict[str, str] = {"user_id": f"eq.{user['id']}"}
    if since:
        base_filter["updated_at"] = f"gte.{since}"

    return {
        "server_time_utc": datetime.now(timezone.utc).isoformat(),
        "profile": db.select_one("codeorbit_profiles", filters={"id": f"eq.{user['id']}"}),
        "enrollments": db.select("codeorbit_roadmap_enrollments", filters=base_filter),
        "task_progress": db.select("codeorbit_task_progress", filters=base_filter, limit=2000),
        "resource_progress": db.select("codeorbit_resource_progress", filters=base_filter, limit=500),
        "problem_progress": db.select("codeorbit_problem_progress", filters=base_filter, limit=1000),
        "problem_notes": db.select("codeorbit_problem_notes", filters=base_filter, limit=1000),
        "problem_bookmarks": db.select("codeorbit_problem_bookmarks", filters={"user_id": f"eq.{user['id']}"}, limit=1000),
        "revisions": db.select("codeorbit_revisions", filters=base_filter, limit=1000),
        "contest_registrations": db.select("codeorbit_contest_registrations", filters=base_filter, limit=200),
        "reminders": db.select("codeorbit_reminders", filters=base_filter, limit=200),
    }


@router.post("/batch")
def sync_batch(
    payload: SyncBatchRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    results: List[Dict[str, Any]] = []

    for m in payload.mutations:
        p = m.payload
        if m.entity_type == "problem_note":
            existing = db.select_one(
                "codeorbit_problem_notes",
                filters={"id": f"eq.{m.entity_id}", "user_id": f"eq.{user['id']}"},
            )
            if existing and existing["sync_version"] > m.base_sync_version:
                db.insert(
                    "codeorbit_sync_logs",
                    {
                        "user_id": user["id"],
                        "device_id": payload.device_id,
                        "entity_type": "problem_note",
                        "entity_id": m.entity_id,
                        "operation": m.operation,
                        "client_version": m.base_sync_version,
                        "server_version": existing["sync_version"],
                        "conflict_resolved_by": "flagged_for_user",
                    },
                )
                results.append({
                    "queue_id": m.queue_id,
                    "status": "conflict",
                    "server_sync_version": existing["sync_version"],
                    "server_record": existing,
                })
                continue

            next_ver = (existing["sync_version"] + 1) if existing else 1
            rows = db.upsert(
                "codeorbit_problem_notes",
                {
                    "id": m.entity_id,
                    "user_id": user["id"],
                    "problem_id": p["problem_id"],
                    "category": p.get("category", "general"),
                    "title": p.get("title"),
                    "content_markdown": p.get("content_markdown", ""),
                    "is_deleted": m.operation == "delete" or p.get("is_deleted", False),
                    "sync_version": next_ver,
                },
                on_conflict="id",
            )
            results.append({
                "queue_id": m.queue_id,
                "status": "applied",
                "server_sync_version": next_ver,
                "server_record": rows[0] if rows else None,
            })

        elif m.entity_type == "task_progress":
            existing = db.select_one(
                "codeorbit_task_progress",
                filters={
                    "user_id": f"eq.{user['id']}",
                    "enrollment_id": f"eq.{p['enrollment_id']}",
                    "daily_task_id": f"eq.{p['daily_task_id']}",
                },
            )
            next_ver = (existing["sync_version"] + 1) if existing else 1
            rows = db.upsert(
                "codeorbit_task_progress",
                {
                    "user_id": user["id"],
                    "enrollment_id": p["enrollment_id"],
                    "daily_task_id": p["daily_task_id"],
                    "status": p["status"],
                    "scheduled_date": p.get("scheduled_date"),
                    "personal_note": p.get("personal_note"),
                    "completed_at": p.get("completed_at"),
                    "sync_version": next_ver,
                },
                on_conflict="user_id,enrollment_id,daily_task_id",
            )
            results.append({"queue_id": m.queue_id, "status": "applied", "server_sync_version": next_ver, "server_record": rows[0] if rows else None})

        elif m.entity_type == "problem_progress":
            existing = db.select_one(
                "codeorbit_problem_progress",
                filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{p['problem_id']}"},
            )
            next_ver = (existing["sync_version"] + 1) if existing else 1
            rows = db.upsert(
                "codeorbit_problem_progress",
                {
                    "user_id": user["id"],
                    "problem_id": p["problem_id"],
                    "status": p["status"],
                    "first_attempted_at": p.get("first_attempted_at"),
                    "solved_at": p.get("solved_at"),
                    "time_spent_seconds": p.get("time_spent_seconds", 0),
                    "sync_version": next_ver,
                },
                on_conflict="user_id,problem_id",
            )
            results.append({"queue_id": m.queue_id, "status": "applied", "server_sync_version": next_ver, "server_record": rows[0] if rows else None})

        elif m.entity_type == "revision":
            existing = db.select_one(
                "codeorbit_revisions",
                filters={"id": f"eq.{m.entity_id}", "user_id": f"eq.{user['id']}"},
            )
            next_ver = (existing["sync_version"] + 1) if existing else 1
            rows = db.update(
                "codeorbit_revisions",
                {
                    "status": p.get("status", "pending"),
                    "due_date": p.get("due_date"),
                    "revision_notes": p.get("revision_notes"),
                    "completed_at": p.get("completed_at"),
                    "sync_version": next_ver,
                },
                filters={"id": f"eq.{m.entity_id}", "user_id": f"eq.{user['id']}"},
            )
            results.append({"queue_id": m.queue_id, "status": "applied", "server_sync_version": next_ver, "server_record": rows[0] if rows else None})

        elif m.entity_type == "bookmark":
            if m.operation == "delete":
                db.delete("codeorbit_problem_bookmarks", filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{p['problem_id']}"})
            else:
                db.upsert(
                    "codeorbit_problem_bookmarks",
                    {"user_id": user["id"], "problem_id": p["problem_id"], "folder": p.get("folder", "default")},
                    on_conflict="user_id,problem_id",
                )
            results.append({"queue_id": m.queue_id, "status": "applied", "server_sync_version": 1})

        elif m.entity_type == "contest_reg":
            rows = db.upsert(
                "codeorbit_contest_registrations",
                {
                    "user_id": user["id"],
                    "contest_id": p["contest_id"],
                    "registration_status": p["registration_status"],
                    "post_contest_notes": p.get("post_contest_notes"),
                },
                on_conflict="user_id,contest_id",
            )
            results.append({"queue_id": m.queue_id, "status": "applied", "server_sync_version": 1, "server_record": rows[0] if rows else None})

        elif m.entity_type == "reminder":
            if m.operation == "delete":
                db.update("codeorbit_reminders", {"is_active": False}, filters={"id": f"eq.{m.entity_id}", "user_id": f"eq.{user['id']}"})
            else:
                db.upsert(
                    "codeorbit_reminders",
                    {
                        "id": m.entity_id,
                        "user_id": user["id"],
                        "contest_id": p["contest_id"],
                        "remind_before_minutes": p.get("remind_before_minutes"),
                        "remind_at_utc": p["remind_at_utc"],
                        "is_active": p.get("is_active", True),
                    },
                    on_conflict="id",
                )
            results.append({"queue_id": m.queue_id, "status": "applied", "server_sync_version": 1})

    return {"results": results, "server_time_utc": datetime.now(timezone.utc).isoformat()}
