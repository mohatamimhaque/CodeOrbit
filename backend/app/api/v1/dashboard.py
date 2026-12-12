from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException

from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import ResourceProgressPatch, TaskProgressPatch
from app.services.problem_workspace import sanitize_theory_html, sync_linked_daily_tasks

router = APIRouter(tags=["dashboard"])


def compute_streaks(activity_dates: List[date]) -> Dict[str, int]:
    if not activity_dates:
        return {"current_streak": 0, "longest_streak": 0}
    unique_sorted = sorted(set(activity_dates))
    longest = 1
    run = 1
    for i in range(1, len(unique_sorted)):
        if (unique_sorted[i] - unique_sorted[i - 1]).days == 1:
            run += 1
            longest = max(longest, run)
        else:
            run = 1

    today_dt = date.today()
    cur = 0
    cursor_dt = today_dt
    date_set = set(unique_sorted)
    if cursor_dt not in date_set and (today_dt - timedelta(days=1)) in date_set:
        cursor_dt = today_dt - timedelta(days=1)
    while cursor_dt in date_set:
        cur += 1
        cursor_dt -= timedelta(days=1)
    return {"current_streak": cur, "longest_streak": longest}


@router.get("/dashboard/today")
def get_today_dashboard(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    enrollments = db.select(
        "codeorbit_roadmap_enrollments",
        columns="*,codeorbit_roadmaps(title,slug),codeorbit_roadmap_versions(version_label,total_days,total_topics,total_problems)",
        filters={"user_id": f"eq.{user['id']}", "status": "eq.active"},
        order="enrolled_at.desc",
        limit=1,
    )
    if not enrollments:
        return {
            "enrollment": None,
            "current_day": None,
            "topics": [],
            "theory_articles": [],
            "resources": [],
            "problems": [],
            "tasks": [],
            "daily_completion_pct": 0,
            "overall_completion_pct": 0,
            "revisions_due_today": [],
            "streaks": {"current_streak": 0, "longest_streak": 0},
            "recent_activity": [],
        }

    raw_e = enrollments[0]
    r_meta = raw_e.pop("codeorbit_roadmaps", {}) or {}
    v_meta = raw_e.pop("codeorbit_roadmap_versions", {}) or {}
    enrollment = {
        **raw_e,
        "roadmap_title": r_meta.get("title"),
        "roadmap_slug": r_meta.get("slug"),
        "version_label": v_meta.get("version_label"),
        "total_days": v_meta.get("total_days"),
        "total_topics": v_meta.get("total_topics"),
        "total_problems": v_meta.get("total_problems"),
    }

    current_day = db.select_one(
        "codeorbit_roadmap_days",
        columns="*,codeorbit_roadmap_months(month_number,title)",
        filters={
            "roadmap_version_id": f"eq.{enrollment['roadmap_version_id']}",
            "day_number": f"eq.{enrollment['current_day_number']}",
        },
    )

    topics: List[Dict[str, Any]] = []
    theory_articles: List[Dict[str, Any]] = []
    resources: List[Dict[str, Any]] = []
    problems: List[Dict[str, Any]] = []
    tasks: List[Dict[str, Any]] = []
    daily_pct = 0.0

    if current_day:
        m_meta = current_day.pop("codeorbit_roadmap_months", {}) or {}
        current_day["month_number"] = m_meta.get("month_number")
        current_day["month_title"] = m_meta.get("title")

        dt_rows = db.select(
            "codeorbit_day_topics",
            columns="part_label,codeorbit_topics(*)",
            filters={"roadmap_day_id": f"eq.{current_day['id']}"},
            order="display_order.asc",
        )
        topics = [{**(r.get("codeorbit_topics") or {}), "part_label": r.get("part_label")} for r in dt_rows]

        dr_rows = db.select(
            "codeorbit_day_resources",
            columns="codeorbit_resources(*)",
            filters={"roadmap_day_id": f"eq.{current_day['id']}"},
            order="display_order.asc",
        )
        res_prog = {
            r["resource_id"]: r
            for r in db.select("codeorbit_resource_progress", filters={"user_id": f"eq.{user['id']}"})
        }
        for r in dr_rows:
            res = r.get("codeorbit_resources") or {}
            rp = res_prog.get(res.get("id"), {})
            resources.append({
                **res,
                "user_status": rp.get("status", "not_started"),
                "is_bookmarked": rp.get("is_bookmarked", False),
                "personal_note": rp.get("personal_note"),
            })

        dp_rows = db.select(
            "codeorbit_day_problems",
            columns="is_revision_reference,codeorbit_problems(*)",
            filters={"roadmap_day_id": f"eq.{current_day['id']}"},
            order="display_order.asc",
        )
        prob_prog = {
            p["problem_id"]: p
            for p in db.select("codeorbit_problem_progress", filters={"user_id": f"eq.{user['id']}"})
        }
        bookmarks = {
            b["problem_id"]
            for b in db.select("codeorbit_problem_bookmarks", columns="problem_id", filters={"user_id": f"eq.{user['id']}"})
        }
        for r in dp_rows:
            prob = r.get("codeorbit_problems") or {}
            pp = prob_prog.get(prob.get("id"), {})
            problems.append({
                **prob,
                "is_revision_reference": r.get("is_revision_reference", False),
                "user_status": pp.get("status", "not_started"),
                "is_bookmarked": prob.get("id") in bookmarks,
            })

        task_rows = db.select(
            "codeorbit_daily_tasks",
            filters={"roadmap_day_id": f"eq.{current_day['id']}"},
            order="display_order.asc",
        )
        tp_rows = {
            tp["daily_task_id"]: tp
            for tp in db.select(
                "codeorbit_task_progress",
                filters={"user_id": f"eq.{user['id']}", "enrollment_id": f"eq.{enrollment['id']}"},
            )
        }
        for t in task_rows:
            tp = tp_rows.get(t["id"], {})
            tasks.append({
                **t,
                "user_status": tp.get("status", "not_started"),
                "scheduled_date": tp.get("scheduled_date"),
                "personal_note": tp.get("personal_note"),
                "completed_at": tp.get("completed_at"),
            })
        if tasks:
            completed_cnt = sum(1 for t in tasks if t["user_status"] == "completed")
            daily_pct = round((completed_cnt / len(tasks)) * 100, 1)

        th_rows = db.select(
            "codeorbit_day_theory_articles",
            filters={"roadmap_day_id": f"eq.{current_day['id']}", "is_published": "eq.true"},
            order="display_order.asc",
        )
        theory_articles = [
            {**art, "content_html": sanitize_theory_html(art.get("content_html") or "")}
            for art in th_rows
        ]

    completed_all = db.select(
        "codeorbit_task_progress",
        columns="id",
        filters={"user_id": f"eq.{user['id']}", "enrollment_id": f"eq.{enrollment['id']}", "status": "eq.completed"},
        limit=2000,
    )
    total_expected = max(1, (enrollment.get("total_problems") or 720) + (enrollment.get("total_days") or 270) * 3)
    overall_pct = round(min(100.0, (len(completed_all) / total_expected) * 100), 1)

    today_str = date.today().isoformat()
    rev_rows = db.select(
        "codeorbit_revisions",
        columns="*,codeorbit_problems(problem_serial,title,platform,difficulty,url)",
        filters={
            "user_id": f"eq.{user['id']}",
            "status": "in.(pending,rescheduled)",
            "due_date": f"lte.{today_str}",
        },
        order="due_date.asc",
        limit=20,
    )
    due_revisions = []
    for r in rev_rows:
        pm = r.pop("codeorbit_problems", {}) or {}
        due_revisions.append({
            **r,
            "problem_serial": pm.get("problem_serial"),
            "problem_title": pm.get("title"),
            "platform": pm.get("platform"),
            "difficulty": pm.get("difficulty"),
            "url": pm.get("url"),
        })

    act_rows = db.select(
        "codeorbit_activity_logs",
        columns="activity_date,points",
        filters={"user_id": f"eq.{user['id']}"},
        limit=2000,
    )
    act_dates = [date.fromisoformat(r["activity_date"]) for r in act_rows]
    streaks = compute_streaks(act_dates)
    activity_calendar: Dict[str, int] = {}
    for r in act_rows:
        d_str = r["activity_date"]
        activity_calendar[d_str] = activity_calendar.get(d_str, 0) + (r.get("points") or 1)
    active_years = sorted({d.year for d in act_dates}, reverse=True)
    recent_activity = db.select(
        "codeorbit_activity_logs",
        filters={"user_id": f"eq.{user['id']}"},
        order="created_at.desc",
        limit=10,
    )

    return {
        "enrollment": enrollment,
        "current_day": current_day,
        "topics": topics,
        "theory_articles": theory_articles,
        "resources": resources,
        "problems": problems,
        "tasks": tasks,
        "daily_completion_pct": daily_pct,
        "overall_completion_pct": overall_pct,
        "revisions_due_today": due_revisions,
        "streaks": streaks,
        "activity_calendar": activity_calendar,
        "active_years": active_years,
        "recent_activity": recent_activity,
    }


@router.patch("/tasks/{task_id}/progress")
def update_task_progress(
    task_id: str,
    payload: TaskProgressPatch,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    enrollment = db.select_one(
        "codeorbit_roadmap_enrollments",
        columns="id",
        filters={"id": f"eq.{payload.enrollment_id}", "user_id": f"eq.{user['id']}"},
    )
    if not enrollment:
        raise HTTPException(status_code=404, detail="Enrollment not found")

    task = db.select_one("codeorbit_daily_tasks", filters={"id": f"eq.{task_id}"})
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")

    existing = db.select_one(
        "codeorbit_task_progress",
        filters={
            "user_id": f"eq.{user['id']}",
            "enrollment_id": f"eq.{payload.enrollment_id}",
            "daily_task_id": f"eq.{task_id}",
        },
    )
    next_ver = (existing["sync_version"] + 1) if existing else 1
    completed_at = datetime.now(timezone.utc).isoformat() if payload.status == "completed" else None

    rows = db.upsert(
        "codeorbit_task_progress",
        {
            "user_id": user["id"],
            "enrollment_id": payload.enrollment_id,
            "daily_task_id": task_id,
            "status": payload.status,
            "scheduled_date": payload.scheduled_date.isoformat() if payload.scheduled_date else (existing.get("scheduled_date") if existing else None),
            "personal_note": payload.personal_note if payload.personal_note is not None else (existing.get("personal_note") if existing else None),
            "completed_at": completed_at,
            "sync_version": next_ver,
        },
        on_conflict="user_id,enrollment_id,daily_task_id",
    )

    if payload.status == "completed":
        db.insert(
            "codeorbit_activity_logs",
            {
                "user_id": user["id"],
                "activity_date": date.today().isoformat(),
                "activity_type": "task_completed",
                "reference_id": task_id,
                "points": 1,
            },
        )

    # Mirror checklist toggle to linked resource or problem
    if task.get("resource_id") and payload.status in ("completed", "not_started", "in_progress"):
        res_existing = db.select_one(
            "codeorbit_resource_progress",
            filters={"user_id": f"eq.{user['id']}", "resource_id": f"eq.{task['resource_id']}"},
        )
        res_ver = (res_existing["sync_version"] + 1) if res_existing else 1
        db.upsert(
            "codeorbit_resource_progress",
            {
                "user_id": user["id"],
                "resource_id": task["resource_id"],
                "status": payload.status,
                "is_bookmarked": res_existing.get("is_bookmarked", False) if res_existing else False,
                "completed_at": completed_at,
                "sync_version": res_ver,
            },
            on_conflict="user_id,resource_id",
        )
    elif task.get("problem_id") and payload.status in ("completed", "not_started", "in_progress"):
        prob_status = "solved" if payload.status == "completed" else ("attempted" if payload.status == "in_progress" else "not_started")
        prob_existing = db.select_one(
            "codeorbit_problem_progress",
            filters={"user_id": f"eq.{user['id']}", "problem_id": f"eq.{task['problem_id']}"},
        )
        prob_ver = (prob_existing["sync_version"] + 1) if prob_existing else 1
        now_iso = datetime.now(timezone.utc).isoformat()
        db.upsert(
            "codeorbit_problem_progress",
            {
                "user_id": user["id"],
                "problem_id": task["problem_id"],
                "status": prob_status,
                "first_attempted_at": (prob_existing or {}).get("first_attempted_at") or (now_iso if prob_status != "not_started" else None),
                "solved_at": (prob_existing or {}).get("solved_at") or (now_iso if prob_status == "solved" else None),
                "sync_version": prob_ver,
            },
            on_conflict="user_id,problem_id",
        )

    return {"task_progress": rows[0] if rows else None}


@router.patch("/resources/{resource_id}/progress")
def update_resource_progress(
    resource_id: str,
    payload: ResourceProgressPatch,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    res = db.select_one("codeorbit_resources", filters={"id": f"eq.{resource_id}"})
    if not res:
        raise HTTPException(status_code=404, detail="Resource not found")

    existing = db.select_one(
        "codeorbit_resource_progress",
        filters={"user_id": f"eq.{user['id']}", "resource_id": f"eq.{resource_id}"},
    )
    new_status = payload.status or (existing["status"] if existing else "not_started")
    new_bookmark = payload.is_bookmarked if payload.is_bookmarked is not None else (existing["is_bookmarked"] if existing else False)
    new_note = payload.personal_note if payload.personal_note is not None else (existing.get("personal_note") if existing else None)
    next_ver = (existing["sync_version"] + 1) if existing else 1
    completed_at = datetime.now(timezone.utc).isoformat() if new_status == "completed" else None

    rows = db.upsert(
        "codeorbit_resource_progress",
        {
            "user_id": user["id"],
            "resource_id": resource_id,
            "status": new_status,
            "is_bookmarked": new_bookmark,
            "personal_note": new_note,
            "completed_at": completed_at,
            "sync_version": next_ver,
        },
        on_conflict="user_id,resource_id",
    )
    if payload.status == "completed":
        db.insert(
            "codeorbit_activity_logs",
            {
                "user_id": user["id"],
                "activity_date": date.today().isoformat(),
                "activity_type": "resource_completed",
                "reference_id": resource_id,
                "points": 1,
            },
        )
    if payload.status:
        linked_task_status = "completed" if payload.status == "completed" else ("in_progress" if payload.status == "in_progress" else "not_started")
        sync_linked_daily_tasks(db, user["id"], "resource_id", resource_id, linked_task_status)
    return {"resource_progress": rows[0] if rows else None}
