from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import EnrollRequest, EnrollmentPatchRequest
from app.services.problem_workspace import sanitize_theory_html

router = APIRouter(tags=["roadmaps"])

_IN_CHUNK_SIZE = 50


def _select_in_chunks(
    db: SupabaseRestClient,
    table: str,
    column: str,
    ids: List[str],
    *,
    columns: str = "*",
    extra_filters: Optional[Dict[str, str]] = None,
    order: Optional[str] = None,
    chunk_size: int = _IN_CHUNK_SIZE,
    max_rows: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Fetch rows matching `column IN (ids)` in chunks to avoid HTTP 414 URI Too Long."""
    if not ids:
        return []
    out: List[Dict[str, Any]] = []
    for i in range(0, len(ids), chunk_size):
        batch = ids[i : i + chunk_size]
        filters: Dict[str, str] = dict(extra_filters or {})
        filters[column] = f"in.({','.join(batch)})"
        remaining = (max_rows - len(out)) if max_rows is not None else None
        if remaining is not None and remaining <= 0:
            break
        rows = db.select(table, columns=columns, filters=filters, order=order, limit=remaining)
        out.extend(rows)
        if max_rows is not None and len(out) >= max_rows:
            return out[:max_rows]
    return out


@router.get("/roadmaps")
def list_roadmaps(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    roadmaps = db.select(
        "codeorbit_roadmaps",
        filters={"is_published": "eq.true"},
        order="created_at.asc",
    )
    versions = db.select("codeorbit_roadmap_versions", filters={"is_published": "eq.true"})
    version_map = {v["id"]: v for v in versions}
    enrollments = db.select(
        "codeorbit_roadmap_enrollments",
        filters={"user_id": f"eq.{user['id']}", "status": "in.(active,paused)"},
        order="enrolled_at.desc",
    )
    enroll_by_roadmap = {e["roadmap_id"]: e for e in enrollments}

    result = []
    for r in roadmaps:
        v = version_map.get(r.get("current_version_id"), {})
        e = enroll_by_roadmap.get(r["id"])
        result.append({
            **r,
            "version_number": v.get("version_number"),
            "version_label": v.get("version_label"),
            "total_months": v.get("total_months"),
            "total_days": v.get("total_days"),
            "total_topics": v.get("total_topics"),
            "total_problems": v.get("total_problems"),
            "enrollment_id": e["id"] if e else None,
            "enrollment_status": e["status"] if e else None,
            "current_day_number": e["current_day_number"] if e else None,
            "start_date": e["start_date"] if e else None,
        })
    return {"roadmaps": result}


@router.get("/roadmaps/bootstrap")
def bootstrap_curriculum(
    version_id: Optional[str] = Query(default=None),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    if version_id:
        version = db.select_one(
            "codeorbit_roadmap_versions",
            filters={"id": f"eq.{version_id}", "is_published": "eq.true"},
        )
    else:
        roadmaps = db.select("codeorbit_roadmaps", filters={"is_published": "eq.true"}, order="created_at.asc", limit=1)
        version = (
            db.select_one(
                "codeorbit_roadmap_versions",
                filters={"id": f"eq.{roadmaps[0]['current_version_id']}", "is_published": "eq.true"},
            )
            if roadmaps and roadmaps[0].get("current_version_id")
            else None
        )
    if not version:
        raise HTTPException(status_code=404, detail="Published roadmap version not found")

    roadmap = db.select_one(
        "codeorbit_roadmaps",
        filters={"id": f"eq.{version['roadmap_id']}", "is_published": "eq.true"},
    )
    if not roadmap:
        raise HTTPException(status_code=404, detail="Published roadmap not found")

    months = db.select("codeorbit_roadmap_months", filters={"roadmap_version_id": f"eq.{version['id']}"}, order="display_order.asc")
    topics = db.select("codeorbit_topics", order="topic_serial.asc", limit=500)
    days = db.select("codeorbit_roadmap_days", filters={"roadmap_version_id": f"eq.{version['id']}"}, order="day_number.asc", limit=500)
    day_ids = [d["id"] for d in days]

    day_topics = _select_in_chunks(db, "codeorbit_day_topics", "roadmap_day_id", day_ids)
    resources = db.select("codeorbit_resources", limit=500)
    day_resources = _select_in_chunks(db, "codeorbit_day_resources", "roadmap_day_id", day_ids, order="display_order.asc")
    problems = db.select("codeorbit_problems", order="problem_serial.asc", limit=1000)
    day_problems = _select_in_chunks(db, "codeorbit_day_problems", "roadmap_day_id", day_ids, order="display_order.asc")
    daily_tasks = _select_in_chunks(db, "codeorbit_daily_tasks", "roadmap_day_id", day_ids, order="display_order.asc")

    return {
        "roadmap": roadmap,
        "version": version,
        "months": months,
        "topics": topics,
        "days": days,
        "day_topics": day_topics,
        "resources": resources,
        "day_resources": day_resources,
        "problems": problems,
        "day_problems": day_problems,
        "daily_tasks": daily_tasks,
    }


def _enrich_days(
    db: SupabaseRestClient,
    user_id: str,
    days: List[Dict[str, Any]],
    month_map: Dict[str, Dict[str, Any]],
    enrollment: Optional[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    if not days:
        return []
    day_in = f"in.({','.join(d['id'] for d in days)})"
    day_topics = db.select("codeorbit_day_topics", columns="*,codeorbit_topics(*)", filters={"roadmap_day_id": day_in}, order="display_order.asc")
    day_resources = db.select("codeorbit_day_resources", columns="*,codeorbit_resources(*)", filters={"roadmap_day_id": day_in}, order="display_order.asc")
    day_problems = db.select("codeorbit_day_problems", columns="*,codeorbit_problems(*)", filters={"roadmap_day_id": day_in}, order="display_order.asc")
    theory_rows = db.select(
        "codeorbit_day_theory_articles",
        filters={"roadmap_day_id": day_in, "is_published": "eq.true"},
        order="display_order.asc",
    )

    res_prog = {r["resource_id"]: r for r in db.select("codeorbit_resource_progress", filters={"user_id": f"eq.{user_id}"})}
    prob_prog = {p["problem_id"]: p for p in db.select("codeorbit_problem_progress", filters={"user_id": f"eq.{user_id}"})}
    bookmarks = {b["problem_id"] for b in db.select("codeorbit_problem_bookmarks", columns="problem_id", filters={"user_id": f"eq.{user_id}"})}

    t_by_day: Dict[str, List[Dict[str, Any]]] = {d["id"]: [] for d in days}
    for dt in day_topics:
        t = dt.get("codeorbit_topics") or {}
        t_by_day[dt["roadmap_day_id"]].append({**t, "part_label": dt.get("part_label")})

    r_by_day: Dict[str, List[Dict[str, Any]]] = {d["id"]: [] for d in days}
    for dr in day_resources:
        res = dr.get("codeorbit_resources") or {}
        rp = res_prog.get(res.get("id"), {})
        r_by_day[dr["roadmap_day_id"]].append({
            **res,
            "user_status": rp.get("status", "not_started"),
            "is_bookmarked": rp.get("is_bookmarked", False),
        })

    p_by_day: Dict[str, List[Dict[str, Any]]] = {d["id"]: [] for d in days}
    for dp in day_problems:
        prob = dp.get("codeorbit_problems") or {}
        pp = prob_prog.get(prob.get("id"), {})
        p_by_day[dp["roadmap_day_id"]].append({
            **prob,
            "is_revision_reference": dp.get("is_revision_reference", False),
            "user_status": pp.get("status", "not_started"),
            "is_bookmarked": prob.get("id") in bookmarks,
        })

    th_by_day: Dict[str, List[Dict[str, Any]]] = {d["id"]: [] for d in days}
    for art in theory_rows:
        th_by_day[art["roadmap_day_id"]].append({
            **art,
            "content_html": sanitize_theory_html(art.get("content_html") or ""),
        })

    start_dt = date.fromisoformat(enrollment["start_date"]) if enrollment and enrollment.get("start_date") else None
    enriched = []
    for d in days:
        m = month_map.get(d.get("month_id"), {})
        sched_date = (start_dt + timedelta(days=d["day_number"] - 1)).isoformat() if start_dt else None
        enriched.append({
            **d,
            "month_number": m.get("month_number"),
            "month_title": m.get("title"),
            "scheduled_date": sched_date,
            "topics": t_by_day.get(d["id"], []),
            "resources": r_by_day.get(d["id"], []),
            "problems": p_by_day.get(d["id"], []),
            "theory_articles": th_by_day.get(d["id"], []),
        })
    return enriched


@router.get("/roadmaps/days/{day_number}")
def get_roadmap_day_detail(
    day_number: int,
    roadmap_id: Optional[str] = Query(default=None),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    if roadmap_id:
        roadmap = db.select_one("codeorbit_roadmaps", filters={"id": f"eq.{roadmap_id}", "is_published": "eq.true"})
    else:
        rms = db.select("codeorbit_roadmaps", filters={"is_published": "eq.true"}, order="created_at.asc", limit=1)
        roadmap = rms[0] if rms else None
    if not roadmap or not roadmap.get("current_version_id"):
        raise HTTPException(status_code=404, detail="Roadmap not found")

    enrollments = db.select(
        "codeorbit_roadmap_enrollments",
        filters={"user_id": f"eq.{user['id']}", "roadmap_id": f"eq.{roadmap['id']}"},
        order="enrolled_at.desc",
        limit=1,
    )
    enrollment = enrollments[0] if enrollments else None
    version_id = enrollment["roadmap_version_id"] if enrollment else roadmap["current_version_id"]
    version = db.select_one("codeorbit_roadmap_versions", filters={"id": f"eq.{version_id}"})

    day_row = db.select_one(
        "codeorbit_roadmap_days",
        filters={"roadmap_version_id": f"eq.{version_id}", "day_number": f"eq.{day_number}"},
    )
    if not day_row:
        raise HTTPException(status_code=404, detail=f"Day {day_number} not found in roadmap")

    months = db.select("codeorbit_roadmap_months", filters={"roadmap_version_id": f"eq.{version_id}"})
    month_map = {m["id"]: m for m in months}
    enriched_day = _enrich_days(db, user["id"], [day_row], month_map, enrollment)[0]

    task_rows = db.select(
        "codeorbit_daily_tasks",
        filters={"roadmap_day_id": f"eq.{day_row['id']}"},
        order="display_order.asc",
    )
    tp_map: Dict[str, Dict[str, Any]] = {}
    if enrollment:
        tp_rows = db.select(
            "codeorbit_task_progress",
            filters={"user_id": f"eq.{user['id']}", "enrollment_id": f"eq.{enrollment['id']}"},
            limit=2000,
        )
        tp_map = {tp["daily_task_id"]: tp for tp in tp_rows}

    tasks = [
        {
            **t,
            "user_status": tp_map.get(t["id"], {}).get("status", "not_started"),
            "completed_at": tp_map.get(t["id"], {}).get("completed_at"),
        }
        for t in task_rows
    ]
    completed_cnt = sum(1 for t in tasks if t["user_status"] == "completed")
    daily_pct = round((completed_cnt / len(tasks)) * 100, 1) if tasks else 0.0

    return {
        "roadmap": roadmap,
        "version": version,
        "enrollment": enrollment,
        "total_days": (version or {}).get("total_days") or roadmap.get("duration_days") or 270,
        "day": {**enriched_day, "tasks": tasks, "daily_completion_pct": daily_pct},
    }


@router.get("/roadmaps/{roadmap_id}/days")
def list_roadmap_days(
    roadmap_id: str,
    month: Optional[int] = Query(default=None, ge=1, le=12),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=30, ge=1, le=100),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    roadmap = db.select_one("codeorbit_roadmaps", filters={"id": f"eq.{roadmap_id}", "is_published": "eq.true"})
    if not roadmap or not roadmap.get("current_version_id"):
        raise HTTPException(status_code=404, detail="Roadmap not found")

    enrollments = db.select(
        "codeorbit_roadmap_enrollments",
        filters={"user_id": f"eq.{user['id']}", "roadmap_id": f"eq.{roadmap_id}"},
        order="enrolled_at.desc",
        limit=1,
    )
    enrollment = enrollments[0] if enrollments else None
    version_id = enrollment["roadmap_version_id"] if enrollment else roadmap["current_version_id"]

    months = db.select(
        "codeorbit_roadmap_months",
        filters={"roadmap_version_id": f"eq.{version_id}"},
        order="month_number.asc",
    )
    month_map = {m["id"]: m for m in months}

    day_filters: Dict[str, str] = {"roadmap_version_id": f"eq.{version_id}"}
    if month is not None:
        m_ids = [m["id"] for m in months if m["month_number"] == month]
        if not m_ids:
            return {
                "roadmap": roadmap,
                "months": months,
                "days": [],
                "enrollment": enrollment,
                "total": 0,
                "page": page,
                "limit": limit,
                "total_pages": 1,
            }
        day_filters["month_id"] = f"eq.{m_ids[0]}"

    all_matching_ids = db.select(
        "codeorbit_roadmap_days",
        columns="id",
        filters=day_filters,
        limit=1000,
    )
    total_days_count = len(all_matching_ids)
    total_pages = max(1, (total_days_count + limit - 1) // limit)

    days = db.select(
        "codeorbit_roadmap_days",
        filters=day_filters,
        order="day_number.asc",
        limit=limit,
        offset=(page - 1) * limit,
    )
    enriched = _enrich_days(db, user["id"], days, month_map, enrollment)

    return {
        "roadmap": roadmap,
        "months": months,
        "days": enriched,
        "enrollment": enrollment,
        "total": total_days_count,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


@router.post("/roadmaps/{roadmap_id}/enroll")
def enroll_in_roadmap(
    roadmap_id: str,
    payload: EnrollRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    roadmap = db.select_one("codeorbit_roadmaps", filters={"id": f"eq.{roadmap_id}", "is_published": "eq.true"})
    if not roadmap or not roadmap.get("current_version_id"):
        raise HTTPException(status_code=404, detail="Published roadmap not found")

    existing = db.select_one(
        "codeorbit_roadmap_enrollments",
        filters={
            "user_id": f"eq.{user['id']}",
            "roadmap_id": f"eq.{roadmap_id}",
            "roadmap_version_id": f"eq.{roadmap['current_version_id']}",
        },
    )
    if existing:
        if existing["status"] == "paused":
            rows = db.update(
                "codeorbit_roadmap_enrollments",
                {"status": "active", "paused_at": None},
                filters={"id": f"eq.{existing['id']}"},
            )
            existing = rows[0] if rows else existing
        return {"enrollment": existing}

    profile = db.select_one("codeorbit_profiles", filters={"id": f"eq.{user['id']}"}) or {}
    inserted = db.insert(
        "codeorbit_roadmap_enrollments",
        {
            "user_id": user["id"],
            "roadmap_id": roadmap_id,
            "roadmap_version_id": roadmap["current_version_id"],
            "status": "active",
            "start_date": (payload.start_date or date.today()).isoformat(),
            "current_day_number": 1,
            "daily_study_goal_minutes": payload.daily_study_goal_minutes or profile.get("daily_study_goal_minutes", 180),
            "preferred_study_days": payload.preferred_study_days or profile.get("preferred_study_days", ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]),
            "timezone": payload.timezone or profile.get("timezone", "Asia/Dhaka"),
        },
    )
    return {"enrollment": inserted[0] if inserted else None}


@router.patch("/enrollments/{enrollment_id}")
def update_enrollment(
    enrollment_id: str,
    payload: EnrollmentPatchRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    existing = db.select_one(
        "codeorbit_roadmap_enrollments",
        filters={"id": f"eq.{enrollment_id}", "user_id": f"eq.{user['id']}"},
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Enrollment not found")

    update_data: Dict[str, Any] = {}
    if payload.status is not None:
        update_data["status"] = payload.status
        if payload.status == "paused":
            update_data["paused_at"] = datetime.now(timezone.utc).isoformat()
        elif payload.status == "active":
            update_data["paused_at"] = None
        elif payload.status == "completed":
            update_data["completed_at"] = datetime.now(timezone.utc).isoformat()

    for col in ["current_day_number", "daily_study_goal_minutes", "preferred_study_days", "timezone"]:
        val = getattr(payload, col)
        if val is not None:
            update_data[col] = val

    if update_data:
        rows = db.update(
            "codeorbit_roadmap_enrollments",
            update_data,
            filters={"id": f"eq.{enrollment_id}", "user_id": f"eq.{user['id']}"},
        )
        return {"enrollment": rows[0] if rows else existing}
    return {"enrollment": existing}


@router.get("/enrollments/{enrollment_id}/recovery-plan")
def suggest_recovery_plan(
    enrollment_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    enrollment = db.select_one(
        "codeorbit_roadmap_enrollments",
        filters={"id": f"eq.{enrollment_id}", "user_id": f"eq.{user['id']}"},
    )
    if not enrollment:
        raise HTTPException(status_code=404, detail="Enrollment not found")

    prior_days = db.select(
        "codeorbit_roadmap_days",
        columns="id,day_number",
        filters={
            "roadmap_version_id": f"eq.{enrollment['roadmap_version_id']}",
            "day_number": f"lt.{enrollment['current_day_number']}",
        },
        order="day_number.asc",
    )
    if not prior_days:
        return {"missed_count": 0, "max_extra_per_day": 2, "suggestions": []}

    day_num_map = {d["id"]: d["day_number"] for d in prior_days}
    tasks = _select_in_chunks(
        db,
        "codeorbit_daily_tasks",
        "roadmap_day_id",
        [d["id"] for d in prior_days],
        order="display_order.asc",
        max_rows=200,
    )
    prog_rows = db.select(
        "codeorbit_task_progress",
        filters={"enrollment_id": f"eq.{enrollment_id}", "user_id": f"eq.{user['id']}"},
    )
    prog_map = {p["daily_task_id"]: p["status"] for p in prog_rows}

    missed = [t for t in tasks if prog_map.get(t["id"], "not_started") in ("not_started", "in_progress")][:30]
    today_dt = date.today()
    suggestions = [
        {
            "daily_task_id": t["id"],
            "title": t["title"],
            "original_day_number": day_num_map.get(t["roadmap_day_id"]),
            "suggested_date": (today_dt + timedelta(days=(idx // 2) + 1)).isoformat(),
        }
        for idx, t in enumerate(missed)
    ]
    return {"missed_count": len(missed), "max_extra_per_day": 2, "suggestions": suggestions}


@router.post("/enrollments/{enrollment_id}/recovery-plan/apply")
def apply_recovery_plan(
    enrollment_id: str,
    body: Dict[str, Any],
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    enrollment = db.select_one(
        "codeorbit_roadmap_enrollments",
        columns="id",
        filters={"id": f"eq.{enrollment_id}", "user_id": f"eq.{user['id']}"},
    )
    if not enrollment:
        raise HTTPException(status_code=404, detail="Enrollment not found")

    items = body.get("items", [])
    if not isinstance(items, list):
        raise HTTPException(status_code=400, detail="items must be a list")
    upserts = [
        {
            "user_id": user["id"],
            "enrollment_id": enrollment_id,
            "daily_task_id": item["daily_task_id"],
            "status": "not_started",
            "scheduled_date": item["suggested_date"],
        }
        for item in items
        if isinstance(item, dict) and item.get("daily_task_id") and item.get("suggested_date")
    ]
    if upserts:
        db.upsert("codeorbit_task_progress", upserts, on_conflict="user_id,enrollment_id,daily_task_id")
    return {"applied": len(upserts)}
