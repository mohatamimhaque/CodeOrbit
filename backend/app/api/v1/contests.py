from datetime import datetime, timezone
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException, Query
import httpx

from app.core.rate_limit import check_rate_limit
from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import ContestRegistrationPatch, ContestReminderCreate

router = APIRouter(tags=["contests-android"])


def _refresh_upcoming_contests(db: SupabaseRestClient) -> None:
    now_ts = datetime.now(timezone.utc).timestamp()
    rows: List[Dict[str, Any]] = []

    # Codeforces official contest.list
    try:
        resp = httpx.get("https://codeforces.com/api/contest.list", params={"gym": "false"}, timeout=10.0)
        if resp.status_code == 200 and resp.json().get("status") == "OK":
            for c in resp.json()["result"]:
                if c.get("phase") == "BEFORE" and c.get("startTimeSeconds", 0) > now_ts:
                    start_dt = datetime.fromtimestamp(c["startTimeSeconds"], tz=timezone.utc)
                    dur = c.get("durationSeconds", 7200)
                    end_dt = datetime.fromtimestamp(c["startTimeSeconds"] + dur, tz=timezone.utc)
                    cid = str(c["id"])
                    rows.append({
                        "platform": "codeforces",
                        "external_contest_id": cid,
                        "title": c["name"],
                        "official_url": f"https://codeforces.com/contests/{cid}",
                        "registration_url": f"https://codeforces.com/contestRegistration/{cid}",
                        "start_time_utc": start_dt.isoformat(),
                        "end_time_utc": end_dt.isoformat(),
                        "duration_seconds": dur,
                        "status": "upcoming",
                    })
    except Exception:
        pass

    # LeetCode public GraphQL upcoming contests
    try:
        q = """
        query {
          topTwoContests {
            title titleSlug startTime duration
          }
        }
        """
        resp = httpx.post("https://leetcode.com/graphql", json={"query": q}, timeout=10.0)
        if resp.status_code == 200:
            for c in resp.json().get("data", {}).get("topTwoContests") or []:
                st = c.get("startTime", 0)
                if st > now_ts:
                    dur = c.get("duration", 5400)
                    slug = c["titleSlug"]
                    rows.append({
                        "platform": "leetcode",
                        "external_contest_id": slug,
                        "title": c["title"],
                        "official_url": f"https://leetcode.com/contest/{slug}/",
                        "registration_url": f"https://leetcode.com/contest/{slug}/",
                        "start_time_utc": datetime.fromtimestamp(st, tz=timezone.utc).isoformat(),
                        "end_time_utc": datetime.fromtimestamp(st + dur, tz=timezone.utc).isoformat(),
                        "duration_seconds": dur,
                        "status": "upcoming",
                    })
    except Exception:
        pass

    if rows:
        db.upsert("codeorbit_contests", rows, on_conflict="platform,external_contest_id")


@router.get("/contests/upcoming")
def get_upcoming_contests(
    refresh: bool = Query(default=False),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    if refresh:
        check_rate_limit(f"contests_refresh:{user['id']}", max_requests=5, window_seconds=300.0)
        _refresh_upcoming_contests(db)
    else:
        existing = db.select(
            "codeorbit_contests",
            filters={"start_time_utc": f"gte.{datetime.now(timezone.utc).isoformat()}"},
            limit=1,
        )
        if not existing:
            _refresh_upcoming_contests(db)

    contests = db.select(
        "codeorbit_contests",
        filters={"start_time_utc": f"gte.{datetime.now(timezone.utc).isoformat()}"},
        order="start_time_utc.asc",
        limit=50,
    )
    regs = {
        r["contest_id"]: r
        for r in db.select("codeorbit_contest_registrations", filters={"user_id": f"eq.{user['id']}"})
    }
    reminders = db.select(
        "codeorbit_reminders",
        filters={"user_id": f"eq.{user['id']}", "is_active": "eq.true"},
    )
    rem_by_contest: Dict[str, List[Dict[str, Any]]] = {}
    for rem in reminders:
        rem_by_contest.setdefault(rem["contest_id"], []).append(rem)

    enriched = []
    for c in contests:
        reg = regs.get(c["id"])
        enriched.append({
            **c,
            "registration_status": reg["registration_status"] if reg else "discovered",
            "post_contest_notes": reg.get("post_contest_notes") if reg else None,
            "reminders": rem_by_contest.get(c["id"], []),
        })
    return {"contests": enriched, "checked_at_utc": datetime.now(timezone.utc).isoformat()}


@router.put("/contests/{contest_id}/registration")
def update_contest_registration(
    contest_id: str,
    payload: ContestRegistrationPatch,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    rows = db.upsert(
        "codeorbit_contest_registrations",
        {
            "user_id": user["id"],
            "contest_id": contest_id,
            "registration_status": payload.registration_status,
            "post_contest_notes": payload.post_contest_notes,
            "registered_at": datetime.now(timezone.utc).isoformat() if payload.registration_status == "registered" else None,
        },
        on_conflict="user_id,contest_id",
    )
    return {"registration": rows[0] if rows else None}


@router.post("/contests/{contest_id}/reminders")
def create_contest_reminder(
    contest_id: str,
    payload: ContestReminderCreate,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    rows = db.insert(
        "codeorbit_reminders",
        {
            "user_id": user["id"],
            "contest_id": contest_id,
            "remind_before_minutes": payload.remind_before_minutes,
            "remind_at_utc": payload.remind_at_utc.astimezone(timezone.utc).isoformat(),
            "is_active": True,
        },
    )
    return {"reminder": rows[0] if rows else None}


@router.delete("/reminders/{reminder_id}")
def cancel_contest_reminder(
    reminder_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    existing = db.select_one(
        "codeorbit_reminders",
        filters={"id": f"eq.{reminder_id}", "user_id": f"eq.{user['id']}"},
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Reminder not found")
    db.update(
        "codeorbit_reminders",
        {"is_active": False},
        filters={"id": f"eq.{reminder_id}", "user_id": f"eq.{user['id']}"},
    )
    return {"deleted": True}
