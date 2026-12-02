from datetime import date, timedelta
from typing import Any, Dict, List, Literal
from fastapi import APIRouter, Depends, Query

from app.api.v1.dashboard import compute_streaks
from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/overview")
def get_analytics_overview(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    progress_rows = db.select(
        "codeorbit_problem_progress",
        columns="status,solved_at,codeorbit_problems(difficulty)",
        filters={"user_id": f"eq.{user['id']}"},
        limit=1000,
    )
    diff_counts = {"Easy": 0, "Medium": 0, "Hard": 0}
    total_solved = 0
    for r in progress_rows:
        if r["status"] == "solved":
            total_solved += 1
            d = (r.get("codeorbit_problems") or {}).get("difficulty")
            if d in diff_counts:
                diff_counts[d] += 1

    sessions = db.select(
        "codeorbit_study_sessions",
        columns="focused_seconds",
        filters={"user_id": f"eq.{user['id']}"},
        limit=1000,
    )
    study_hours = round(sum(s["focused_seconds"] for s in sessions) / 3600.0, 1)

    act_rows = db.select("codeorbit_activity_logs", columns="activity_date", filters={"user_id": f"eq.{user['id']}"}, limit=2000)
    streaks = compute_streaks([date.fromisoformat(r["activity_date"]) for r in act_rows])

    revs = db.select("codeorbit_revisions", columns="status", filters={"user_id": f"eq.{user['id']}"}, limit=2000)
    rev_comp = sum(1 for r in revs if r["status"] == "completed")
    rev_pct = round((rev_comp / len(revs)) * 100, 1) if revs else 0.0

    return {
        "total_solved": total_solved,
        "difficulty_distribution": diff_counts,
        "study_hours": study_hours,
        "streaks": streaks,
        "revision_completion_pct": rev_pct,
        "active_days": len({r["activity_date"] for r in act_rows}),
    }


@router.get("/heatmap")
def get_activity_heatmap(
    year: int = Query(default=2026, ge=2020, le=2035),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    rows = db.select(
        "codeorbit_activity_logs",
        columns="activity_date,points,activity_type",
        filters={
            "user_id": f"eq.{user['id']}",
            "activity_date": f"gte.{year}-01-01",
        },
        limit=3000,
    )
    by_day: Dict[str, int] = {}
    for r in rows:
        d = r["activity_date"]
        if d.startswith(f"{year}-"):
            by_day[d] = by_day.get(d, 0) + (r.get("points") or 1)
    return {"year": year, "days": [{"date": k, "count": v} for k, v in sorted(by_day.items())]}


@router.get("/topic-mastery")
def get_topic_mastery(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    topics = db.select("codeorbit_topics", order="topic_serial.asc", limit=200)
    pt_rows = db.select("codeorbit_problem_topics", limit=1500)
    probs = {p["id"]: p for p in db.select("codeorbit_problems", columns="id,difficulty", limit=1000)}
    prog = {p["problem_id"]: p for p in db.select("codeorbit_problem_progress", filters={"user_id": f"eq.{user['id']}"}, limit=1000)}
    revs = db.select("codeorbit_revisions", filters={"user_id": f"eq.{user['id']}"}, limit=2000)

    rev_by_prob: Dict[str, List[Dict[str, Any]]] = {}
    for r in revs:
        rev_by_prob.setdefault(r["problem_id"], []).append(r)

    probs_by_topic: Dict[str, List[str]] = {}
    for pt in pt_rows:
        probs_by_topic.setdefault(pt["topic_id"], []).append(pt["problem_id"])

    weights = {"Easy": 1.0, "Medium": 2.0, "Hard": 3.0}
    today_dt = date.today()
    mastery_list = []

    for t in topics:
        pids = probs_by_topic.get(t["id"], [])
        total_w = sum(weights.get(probs.get(pid, {}).get("difficulty", "Easy"), 1.0) for pid in pids) or 1.0
        solved_w = 0.0
        solved_cnt = 0
        attempted_cnt = 0
        clean_ratio_sum = 0.0
        rev_total = 0
        rev_ok = 0
        latest_activity: date | None = None

        for pid in pids:
            pp = prog.get(pid)
            if pp:
                if pp["status"] in ("attempted", "solved", "needs_revision"):
                    attempted_cnt += 1
                if pp["status"] == "solved":
                    solved_cnt += 1
                    solved_w += weights.get(probs.get(pid, {}).get("difficulty", "Easy"), 1.0)
                    attempts = max(1, pp.get("attempt_count") or 1)
                    clean_ratio_sum += 1.0 / attempts
                if pp.get("updated_at"):
                    dt_d = date.fromisoformat(pp["updated_at"][:10])
                    if latest_activity is None or dt_d > latest_activity:
                        latest_activity = dt_d
            for rv in rev_by_prob.get(pid, []):
                rev_total += 1
                if rv["status"] == "completed":
                    rev_ok += 1

        # Multi-factor mastery: 40% weighted solve + 25% revision retention + 20% recency + 15% clean solve efficiency
        comp_score = (solved_w / total_w) * 40.0
        rev_score = ((rev_ok / rev_total) if rev_total else (1.0 if solved_cnt > 0 else 0.0)) * 25.0
        recency_score = 0.0
        if latest_activity:
            age = (today_dt - latest_activity).days
            recency_score = max(0.0, 1.0 - (age / 45.0)) * 20.0
        eff_score = ((clean_ratio_sum / solved_cnt) if solved_cnt else 0.0) * 15.0

        score = round(min(100.0, comp_score + rev_score + recency_score + eff_score), 1)
        mastery_list.append({
            "topic_id": t["id"],
            "topic_serial": t["topic_serial"],
            "topic_name": t["name"],
            "level_number": t["level_number"],
            "level_name": t["level_name"],
            "total_problems": len(pids),
            "attempted_problems": attempted_cnt,
            "solved_problems": solved_cnt,
            "mastery_score": score,
        })

    return {"topics": mastery_list}


@router.get("/reports")
def get_periodic_report(
    period: Literal["weekly", "monthly"] = Query(default="weekly"),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    days_win = 7 if period == "weekly" else 30
    today_dt = date.today()
    cur_start = today_dt - timedelta(days=days_win)
    prev_start = cur_start - timedelta(days=days_win)

    logs = db.select(
        "codeorbit_activity_logs",
        filters={"user_id": f"eq.{user['id']}", "activity_date": f"gte.{prev_start.isoformat()}"},
        limit=2000,
    )

    def summarize(start_d: date, end_d: date) -> Dict[str, Any]:
        window = [l for l in logs if start_d.isoformat() <= l["activity_date"] < end_d.isoformat()]
        return {
            "problems_solved": sum(1 for l in window if l["activity_type"] == "problem_solved"),
            "tasks_completed": sum(1 for l in window if l["activity_type"] == "task_completed"),
            "revisions_completed": sum(1 for l in window if l["activity_type"] == "revision_completed"),
            "active_days": len({l["activity_date"] for l in window}),
        }

    return {
        "period": period,
        "current": summarize(cur_start, today_dt + timedelta(days=1)),
        "previous": summarize(prev_start, cur_start),
    }
