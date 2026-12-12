from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query

from app.core.rate_limit import check_rate_limit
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
    check_rate_limit(f"sync_batch:{user['id']}", max_requests=30, window_seconds=60.0)
    results: List[Dict[str, Any]] = []

    for m in payload.mutations:
        p = m.payload or {}
        if m.entity_type == "problem_note":
            existing_by_id = db.select_one(
                "codeorbit_problem_notes",
                filters={"id": f"eq.{m.entity_id}"},
            )
            if existing_by_id and existing_by_id.get("user_id") != user["id"]:
                results.append({
                    "queue_id": m.queue_id,
                    "status": "error",
                    "detail": "Forbidden: note belongs to another user",
                })
                continue

            existing = existing_by_id
            if existing and existing["sync_version"] > m.base_sync_version:
                log_op = "delete" if m.operation == "delete" else "update"
                db.insert(
                    "codeorbit_sync_logs",
                    {
                        "user_id": user["id"],
                        "device_id": payload.device_id,
                        "entity_type": "problem_note",
                        "entity_id": m.entity_id,
                        "operation": log_op,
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

            problem_id = p.get("problem_id") or (existing.get("problem_id") if existing else None)
            if not problem_id:
                results.append({
                    "queue_id": m.queue_id,
                    "status": "error",
                    "detail": "Missing required field: problem_id",
                })
                continue

            next_ver = (existing["sync_version"] + 1) if existing else 1
            rows = db.upsert(
                "codeorbit_problem_notes",
                {
                    "id": m.entity_id,
                    "user_id": user["id"],
                    "problem_id": problem_id,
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
            enrollment_id = p.get("enrollment_id")
            daily_task_id = p.get("daily_task_id")
            status_val = p.get("status")
            if not enrollment_id or not daily_task_id or not status_val:
                results.append({
                    "queue_id": m.queue_id,
                    "status": "error",
                    "detail": "Missing required fields: enrollment_id, daily_task_id, status",
                })
                continue

            owned_enrollment = db.select_one(
                "codeorbit_roadmap_enrollments",
                columns="id",
                filters={"id": f"eq.{enrollment_id}", "user_id": f"eq.{user['id']}"},
            )
            if not owned_enrollment:
                results.append({
                    "queue_id": m.queue_id,
                    "status": "error",
                    "detail": "Enrollment not found",
                })
                continue

            existing = db.select_one(
                "codeorbit_task_progress",
                filters={
                    "user_id": f"eq.{user['id']}",
                    "enrollment_id": f"eq.{enrollment_id}",
                    "daily_task_id": f"eq.{daily_task_id}",
                },
            )
            next_ver = (existing["sync_version"] + 1) if existing else 1
            rows = db.upsert(
                "codeorbit_task_progress",
                {
                    "user_id": user["id"],
                    "enrollment_id": enrollment_id,
                    "daily_task_id": daily_task_id,
                    "status": status_val,
                    "scheduled_date": p.get("scheduled_date"),
                    "personal_note": p.get("personal_note"),
                    "completed_at": p.get("completed_at"),
                    "sync_version": next_ver,
                },
                on_conflict="user_id,enrollment_id,daily_task_id",
            )
            results.append({"queue_id": m.queue_id, "status": "applied", "server_sync_version": next_ver, "server_record": rows[0] if rows else None})

        elif m.entity_type == "problem_progress":
            problem_id = p.get("problem_id")
            status_val = p.get("status")
            if not problem_id or not status_val:
                results.append({
                    "queue_id": m.queue_id,
                    "status": "error",
                    "detail": "Missing required fields: problem_id, status",
                })
                continue

            existing = db.select_one(
                "codeorbit_problem_progress",
                filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}"},
            )
            next_ver = (existing["sync_version"] + 1) if existing else 1
            rows = db.upsert(
                "codeorbit_problem_progress",
                {
                    "user_id": user["id"],
                    "problem_id": problem_id,
                    "status": status_val,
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
            if not existing:
                results.append({
                    "queue_id": m.queue_id,
                    "status": "error",
                    "detail": "Revision not found",
                })
                continue

            next_ver = existing["sync_version"] + 1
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
            problem_id = p.get("problem_id")
            if not problem_id:
                results.append({
                    "queue_id": m.queue_id,
                    "status": "error",
                    "detail": "Missing required field: problem_id",
                })
                continue

            if m.operation == "delete":
                db.delete("codeorbit_problem_bookmarks", filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}"})
            else:
                db.upsert(
                    "codeorbit_problem_bookmarks",
                    {"user_id": user["id"], "problem_id": problem_id, "folder": p.get("folder", "default")},
                    on_conflict="user_id,problem_id",
                )
            results.append({"queue_id": m.queue_id, "status": "applied", "server_sync_version": 1})

        elif m.entity_type == "contest_reg":
            contest_id = p.get("contest_id")
            reg_status = p.get("registration_status")
            if not contest_id or not reg_status:
                results.append({
                    "queue_id": m.queue_id,
                    "status": "error",
                    "detail": "Missing required fields: contest_id, registration_status",
                })
                continue

            rows = db.upsert(
                "codeorbit_contest_registrations",
                {
                    "user_id": user["id"],
                    "contest_id": contest_id,
                    "registration_status": reg_status,
                    "post_contest_notes": p.get("post_contest_notes"),
                },
                on_conflict="user_id,contest_id",
            )
            results.append({"queue_id": m.queue_id, "status": "applied", "server_sync_version": 1, "server_record": rows[0] if rows else None})

        elif m.entity_type == "reminder":
            existing_by_id = db.select_one(
                "codeorbit_reminders",
                filters={"id": f"eq.{m.entity_id}"},
            )
            if existing_by_id and existing_by_id.get("user_id") != user["id"]:
                results.append({
                    "queue_id": m.queue_id,
                    "status": "error",
                    "detail": "Forbidden: reminder belongs to another user",
                })
                continue

            if m.operation == "delete":
                db.update("codeorbit_reminders", {"is_active": False}, filters={"id": f"eq.{m.entity_id}", "user_id": f"eq.{user['id']}"})
            else:
                contest_id = p.get("contest_id")
                remind_at_utc = p.get("remind_at_utc")
                if not contest_id or not remind_at_utc:
                    results.append({
                        "queue_id": m.queue_id,
                        "status": "error",
                        "detail": "Missing required fields: contest_id, remind_at_utc",
                    })
                    continue

                db.upsert(
                    "codeorbit_reminders",
                    {
                        "id": m.entity_id,
                        "user_id": user["id"],
                        "contest_id": contest_id,
                        "remind_before_minutes": p.get("remind_before_minutes"),
                        "remind_at_utc": remind_at_utc,
                        "is_active": p.get("is_active", True),
                    },
                    on_conflict="id",
                )
            results.append({"queue_id": m.queue_id, "status": "applied", "server_sync_version": 1})

    return {"results": results, "server_time_utc": datetime.now(timezone.utc).isoformat()}
