from datetime import date, datetime, timedelta, timezone
import re
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.rate_limit import check_rate_limit
from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import (
    BookmarkToggleRequest,
    ProblemAttemptCreate,
    ProblemNoteCreate,
    ProblemNoteUpdate,
    ProblemProgressPatch,
    ProblemRunRequest,
)
from app.services.problem_workspace import (
    fetch_problem_statement,
    run_code_against_cases,
    sync_linked_daily_tasks,
)

router = APIRouter(tags=["problems"])


def _schedule_revisions_for_solved(db: SupabaseRestClient, user_id: str, problem_id: str) -> None:
    settings_row = db.select_one("codeorbit_user_settings", filters={"user_id": f"eq.{user_id}"})
    intervals = (settings_row or {}).get("revision_intervals_days") or [1, 3, 7, 14, 30]
    today_dt = date.today()
    upserts = [
        {
            "user_id": user_id,
            "problem_id": problem_id,
            "interval_step": idx + 1,
            "interval_days": days,
            "due_date": (today_dt + timedelta(days=int(days))).isoformat(),
            "status": "pending",
        }
        for idx, days in enumerate(intervals)
    ]
    if upserts:
        db.upsert("codeorbit_revisions", upserts, on_conflict="user_id,problem_id,interval_step")


@router.get("/problems")
def list_problems(
    q: Optional[str] = Query(default=None),
    platform: Optional[str] = Query(default=None),
    difficulty: Optional[str] = Query(default=None),
    topic_id: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    bookmarked: Optional[bool] = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=30, ge=1, le=100),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    filters: Dict[str, str] = {}
    if platform:
        filters["platform"] = f"eq.{platform}"
    if difficulty:
        filters["difficulty"] = f"eq.{difficulty}"
    if q:
        safe_q = re.sub(r"[,()*%\\]", "", q).strip()[:120]
        if safe_q:
            filters["title"] = f"ilike.*{safe_q}*"

    if topic_id:
        pt_rows = db.select("codeorbit_problem_topics", columns="problem_id", filters={"topic_id": f"eq.{topic_id}"})
        pids = [r["problem_id"] for r in pt_rows]
        if not pids:
            return {"problems": [], "page": page, "limit": limit, "total": 0}
        filters["id"] = f"in.({','.join(pids)})"

    all_probs = db.select(
        "codeorbit_problems",
        columns="*,codeorbit_problem_topics(codeorbit_topics(id,topic_serial,name,level_name))",
        filters=filters,
        order="problem_serial.asc",
        limit=800,
    )

    prog_map = {
        p["problem_id"]: p
        for p in db.select("codeorbit_problem_progress", filters={"user_id": f"eq.{user['id']}"})
    }
    bookmark_map = {
        b["problem_id"]: b
        for b in db.select("codeorbit_problem_bookmarks", filters={"user_id": f"eq.{user['id']}"})
    }

    enriched: List[Dict[str, Any]] = []
    for p in all_probs:
        pp = prog_map.get(p["id"], {})
        u_status = pp.get("status", "not_started")
        is_bm = p["id"] in bookmark_map
        if status_filter and u_status != status_filter:
            continue
        if bookmarked is True and not is_bm:
            continue
        if bookmarked is False and is_bm:
            continue
        topic_links = p.pop("codeorbit_problem_topics", []) or []
        topics = [tl["codeorbit_topics"] for tl in topic_links if tl.get("codeorbit_topics")]
        enriched.append({
            **p,
            "topics": topics,
            "user_status": u_status,
            "solved_at": pp.get("solved_at"),
            "first_attempted_at": pp.get("first_attempted_at"),
            "time_spent_seconds": pp.get("time_spent_seconds", 0),
            "is_bookmarked": is_bm,
        })

    total = len(enriched)
    start = (page - 1) * limit
    return {"problems": enriched[start : start + limit], "page": page, "limit": limit, "total": total}


@router.get("/problems/{problem_id}")
def get_problem_detail(
    problem_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    problem = db.select_one(
        "codeorbit_problems",
        columns="*,codeorbit_problem_topics(codeorbit_topics(id,topic_serial,name,level_name))",
        filters={"id": f"eq.{problem_id}"},
    )
    if not problem:
        raise HTTPException(status_code=404, detail="Problem not found")

    topic_links = problem.pop("codeorbit_problem_topics", []) or []
    topics = [tl["codeorbit_topics"] for tl in topic_links if tl.get("codeorbit_topics")]

    progress = db.select_one(
        "codeorbit_problem_progress",
        filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}"},
    )
    notes = db.select(
        "codeorbit_problem_notes",
        filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}", "is_deleted": "eq.false"},
        order="updated_at.desc",
    )
    bookmark = db.select_one(
        "codeorbit_problem_bookmarks",
        filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}"},
    )
    attempts = db.select(
        "codeorbit_problem_attempts",
        filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}"},
        order="attempted_at.desc",
    )
    revisions = db.select(
        "codeorbit_revisions",
        filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}"},
        order="interval_step.asc",
    )

    return {
        "problem": {**problem, "topics": topics},
        "progress": progress or {"status": "not_started", "time_spent_seconds": 0, "attempt_count": 0},
        "is_bookmarked": bookmark is not None,
        "bookmark": bookmark,
        "notes": notes,
        "attempts": attempts,
        "revisions": revisions,
    }


@router.patch("/problems/{problem_id}/progress")
def update_problem_progress(
    problem_id: str,
    payload: ProblemProgressPatch,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    problem = db.select_one("codeorbit_problems", filters={"id": f"eq.{problem_id}"})
    if not problem:
        raise HTTPException(status_code=404, detail="Problem not found")

    existing = db.select_one(
        "codeorbit_problem_progress",
        filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}"},
    )
    now_iso = datetime.now(timezone.utc).isoformat()
    first_attempted = (existing or {}).get("first_attempted_at") or (
        now_iso if payload.status in ("attempted", "solved", "needs_revision") else None
    )
    solved_at = (existing or {}).get("solved_at") or (now_iso if payload.status == "solved" else None)
    next_ver = (existing["sync_version"] + 1) if existing else 1

    rows = db.upsert(
        "codeorbit_problem_progress",
        {
            "user_id": user["id"],
            "problem_id": problem_id,
            "status": payload.status,
            "first_attempted_at": first_attempted,
            "solved_at": solved_at,
            "time_spent_seconds": payload.time_spent_seconds if payload.time_spent_seconds is not None else (existing or {}).get("time_spent_seconds", 0),
            "saved_solution_ref": payload.saved_solution_ref if payload.saved_solution_ref is not None else (existing or {}).get("saved_solution_ref"),
            "sync_version": next_ver,
        },
        on_conflict="user_id,problem_id",
    )

    if payload.status == "solved" and (not existing or existing.get("status") != "solved"):
        _schedule_revisions_for_solved(db, user["id"], problem_id)
        db.insert(
            "codeorbit_activity_logs",
            {
                "user_id": user["id"],
                "activity_date": date.today().isoformat(),
                "activity_type": "problem_solved",
                "reference_id": problem_id,
                "points": 3 if problem["difficulty"] == "Hard" else (2 if problem["difficulty"] == "Medium" else 1),
            },
        )

    linked_task_status = "completed" if payload.status == "solved" else ("in_progress" if payload.status == "attempted" else "not_started")
    sync_linked_daily_tasks(db, user["id"], "problem_id", problem_id, linked_task_status)

    return {"progress": rows[0] if rows else None}


@router.post("/problems/{problem_id}/attempts")
def record_problem_attempt(
    problem_id: str,
    payload: ProblemAttemptCreate,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    rows = db.insert(
        "codeorbit_problem_attempts",
        {
            "user_id": user["id"],
            "problem_id": problem_id,
            "verdict": payload.verdict,
            "language": payload.language,
            "duration_seconds": payload.duration_seconds,
            "notes": payload.notes,
        },
    )
    existing = db.select_one(
        "codeorbit_problem_progress",
        filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}"},
    )
    db.upsert(
        "codeorbit_problem_progress",
        {
            "user_id": user["id"],
            "problem_id": problem_id,
            "status": existing["status"] if existing else "attempted",
            "first_attempted_at": (existing or {}).get("first_attempted_at") or datetime.now(timezone.utc).isoformat(),
            "attempt_count": ((existing or {}).get("attempt_count") or 0) + 1,
            "time_spent_seconds": ((existing or {}).get("time_spent_seconds") or 0) + (payload.duration_seconds or 0),
        },
        on_conflict="user_id,problem_id",
    )
    return {"attempt": rows[0] if rows else None}


@router.post("/problems/{problem_id}/notes")
def create_problem_note(
    problem_id: str,
    payload: ProblemNoteCreate,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    rows = db.insert(
        "codeorbit_problem_notes",
        {
            "user_id": user["id"],
            "problem_id": problem_id,
            "category": payload.category,
            "title": payload.title,
            "content_markdown": payload.content_markdown,
        },
    )
    return {"note": rows[0] if rows else None}


@router.put("/problems/notes/{note_id}")
def update_problem_note(
    note_id: str,
    payload: ProblemNoteUpdate,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    existing = db.select_one(
        "codeorbit_problem_notes",
        filters={"id": f"eq.{note_id}", "user_id": f"eq.{user['id']}"},
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Note not found")

    update_data: Dict[str, Any] = {"sync_version": existing["sync_version"] + 1}
    for k in ["category", "title", "content_markdown"]:
        val = getattr(payload, k)
        if val is not None:
            update_data[k] = val

    rows = db.update(
        "codeorbit_problem_notes",
        update_data,
        filters={"id": f"eq.{note_id}", "user_id": f"eq.{user['id']}"},
    )
    return {"note": rows[0] if rows else existing}


@router.delete("/problems/notes/{note_id}")
def delete_problem_note(
    note_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    existing = db.select_one(
        "codeorbit_problem_notes",
        filters={"id": f"eq.{note_id}", "user_id": f"eq.{user['id']}"},
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Note not found")
    db.update(
        "codeorbit_problem_notes",
        {"is_deleted": True, "sync_version": existing["sync_version"] + 1},
        filters={"id": f"eq.{note_id}", "user_id": f"eq.{user['id']}"},
    )
    return {"deleted": True}


@router.post("/problems/{problem_id}/bookmark")
def toggle_bookmark(
    problem_id: str,
    payload: BookmarkToggleRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    existing = db.select_one(
        "codeorbit_problem_bookmarks",
        filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}"},
    )
    should_bookmark = (not existing) if payload.bookmarked is None else payload.bookmarked
    if should_bookmark:
        rows = db.upsert(
            "codeorbit_problem_bookmarks",
            {"user_id": user["id"], "problem_id": problem_id, "folder": payload.folder},
            on_conflict="user_id,problem_id",
        )
        return {"bookmarked": True, "bookmark": rows[0] if rows else None}
    else:
        db.delete("codeorbit_problem_bookmarks", filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{problem_id}"})
        return {"bookmarked": False}


@router.get("/problems/{problem_id}/statement")
def get_problem_statement(
    problem_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    problem = db.select_one("codeorbit_problems", filters={"id": f"eq.{problem_id}"})
    if not problem:
        raise HTTPException(status_code=404, detail="Problem not found")
    return fetch_problem_statement(problem)


@router.post("/problems/{problem_id}/run")
def run_problem_code(
    problem_id: str,
    payload: ProblemRunRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    check_rate_limit(f"problem_run:{user['id']}", max_requests=15, window_seconds=60.0)
    problem = db.select_one("codeorbit_problems", filters={"id": f"eq.{problem_id}"})
    if not problem:
        raise HTTPException(status_code=404, detail="Problem not found")
    stmt = fetch_problem_statement(problem) if problem.get("platform") == "leetcode" else {}
    cases = [tc.model_dump() for tc in payload.test_cases] or (stmt.get("samples") or [{"name": "Case 1", "input": "", "expected_output": ""}])
    return run_code_against_cases(
        language=payload.language,
        code=payload.code,
        test_cases=cases,
        meta_data=stmt.get("meta_data"),
    )
