from datetime import date, datetime, timedelta, timezone
import json
import re
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
import httpx

from app.core.rate_limit import check_rate_limit
from app.core.security import get_current_user
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import PlatformConnectRequest

router = APIRouter(prefix="/integrations", tags=["integrations"])


def _build_problem_url(platform: str, external_problem_id: Optional[str]) -> Optional[str]:
    if not external_problem_id:
        return None
    if platform == "leetcode":
        return f"https://leetcode.com/problems/{external_problem_id}/"
    if platform == "codeforces":
        m = re.match(r"^(\d+)([A-Za-z0-9]+)$", external_problem_id.strip())
        if m:
            cid, idx = m.group(1), m.group(2)
            return (
                f"https://codeforces.com/gym/{cid}/problem/{idx}"
                if int(cid) >= 100000
                else f"https://codeforces.com/problemset/problem/{cid}/{idx}"
            )
    return None


def _attach_submission_urls(rows: List[Dict[str, Any]], platform: str) -> List[Dict[str, Any]]:
    for r in rows:
        raw_url = (r.get("raw_payload") or {}).get("problem_url")
        r["problem_url"] = raw_url or _build_problem_url(platform, r.get("external_problem_id"))
    return rows


def _compute_max_streak(active_dates: List[date]) -> int:
    if not active_dates:
        return 0
    sorted_dates = sorted(set(active_dates))
    longest = 1
    run = 1
    for i in range(1, len(sorted_dates)):
        if (sorted_dates[i] - sorted_dates[i - 1]).days == 1:
            run += 1
            if run > longest:
                longest = run
        else:
            run = 1
    return longest


def _fetch_codeforces_data(handle: str) -> Dict[str, Any]:
    try:
        with httpx.Client(timeout=25.0) as client:
            info_resp = client.get("https://codeforces.com/api/user.info", params={"handles": handle})
            if info_resp.status_code != 200 or info_resp.json().get("status") != "OK":
                raise HTTPException(status_code=404, detail=f"Codeforces handle '{handle}' not found or API unavailable")
            user_info = info_resp.json()["result"][0]

            rating_resp = client.get("https://codeforces.com/api/user.rating", params={"handle": handle})
            ratings = rating_resp.json().get("result", []) if rating_resp.status_code == 200 and rating_resp.json().get("status") == "OK" else []

            # Fetch full submission history so total_solved and submission calendar reflect actual totals
            sub_resp = client.get("https://codeforces.com/api/user.status", params={"handle": handle, "from": 1})
            subs = sub_resp.json().get("result", []) if sub_resp.status_code == 200 and sub_resp.json().get("status") == "OK" else []
    except HTTPException:
        raise
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Codeforces API temporarily unreachable: {exc}",
        )

    solved_keys = set()
    tag_counts: Dict[str, int] = {}
    rating_dist: Dict[str, int] = {}
    submission_calendar: Dict[str, int] = {}
    easy_cnt = 0
    med_cnt = 0
    hard_cnt = 0

    for s in subs:
        ts = s.get("creationTimeSeconds")
        if ts is not None:
            day_str = datetime.fromtimestamp(ts, tz=timezone.utc).date().isoformat()
            submission_calendar[day_str] = submission_calendar.get(day_str, 0) + 1

        if s.get("verdict") == "OK":
            prob = s.get("problem", {})
            pkey = (
                str(prob.get("contestId") or prob.get("problemsetName") or ""),
                str(prob.get("index") or ""),
                str(prob.get("name") or ""),
            )
            if pkey not in solved_keys:
                solved_keys.add(pkey)
                for tg in prob.get("tags", []):
                    tag_counts[tg] = tag_counts.get(tg, 0) + 1
                p_rating = prob.get("rating")
                pr_label = str(p_rating) if p_rating is not None else "Unrated"
                rating_dist[pr_label] = rating_dist.get(pr_label, 0) + 1
                if p_rating is None or p_rating <= 1200:
                    easy_cnt += 1
                elif p_rating <= 1800:
                    med_cnt += 1
                else:
                    hard_cnt += 1

    active_dates = [date.fromisoformat(d) for d in submission_calendar.keys()]
    active_years = sorted({d.year for d in active_dates}, reverse=True)
    max_streak = _compute_max_streak(active_dates)

    return {
        "user_info": user_info,
        "rating_history": ratings[-30:],
        "recent_submissions": subs[:25],
        "total_solved": len(solved_keys),
        "easy_solved": easy_cnt,
        "medium_solved": med_cnt,
        "hard_solved": hard_cnt,
        "tag_counts": dict(sorted(tag_counts.items(), key=lambda x: x[1], reverse=True)[:15]),
        "rating_distribution": rating_dist,
        "submission_calendar": submission_calendar,
        "active_years": active_years,
        "total_active_days": len(active_dates),
        "max_streak": max_streak,
    }


def _parse_lc_calendar(raw_calendar_json: Optional[str]) -> Dict[str, int]:
    if not raw_calendar_json:
        return {}
    raw_map = json.loads(raw_calendar_json)
    out: Dict[str, int] = {}
    for ts_str, cnt in raw_map.items():
        day_str = datetime.fromtimestamp(int(ts_str), tz=timezone.utc).date().isoformat()
        out[day_str] = out.get(day_str, 0) + int(cnt)
    return out


def _fetch_leetcode_data(handle: str, year: Optional[int] = None) -> Dict[str, Any]:
    query = """
    query getUserProfile($username: String!, $year: Int) {
      matchedUser(username: $username) {
        username
        profile { ranking reputation }
        userCalendar(year: $year) {
          activeYears
          streak
          totalActiveDays
          submissionCalendar
        }
        submitStatsGlobal {
          acSubmissionNum { difficulty count submissions }
        }
      }
      userContestRanking(username: $username) {
        rating globalRanking attendedContestsCount
      }
      userContestRankingHistory(username: $username) {
        attended rating contest { title startTime }
      }
      recentAcSubmissionList(username: $username, limit: 20) {
        id title titleSlug timestamp
      }
    }
    """
    try:
        resp = httpx.post(
            "https://leetcode.com/graphql",
            json={"query": query, "variables": {"username": handle, "year": year}},
            headers={"Content-Type": "application/json", "Referer": "https://leetcode.com"},
            timeout=15.0,
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"LeetCode public GraphQL temporarily unreachable: {exc}",
        )

    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="LeetCode public endpoint returned an unexpected status",
        )
    try:
        body = resp.json() or {}
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="LeetCode public endpoint returned invalid JSON",
        )
    data = body.get("data") or {}
    matched = data.get("matchedUser")
    if not matched:
        raise HTTPException(status_code=404, detail=f"LeetCode user '{handle}' not found")
    return data


@router.get("/codeforces")
def get_codeforces_profile(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    profile = db.select_one(
        "codeorbit_platform_profiles",
        filters={"user_id": f"eq.{user['id']}", "platform": "eq.codeforces"},
    )
    submissions = db.select(
        "codeorbit_submissions",
        filters={"user_id": f"eq.{user['id']}", "platform": "eq.codeforces"},
        order="submitted_at.desc",
        limit=25,
    )
    return {"profile": profile, "submissions": _attach_submission_urls(submissions, "codeforces")}


def _sync_codeforces_handle(
    user_id: str, handle: str, db: SupabaseRestClient, allow_fail_update: bool
) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        data = _fetch_codeforces_data(handle)
        ui = data["user_info"]
        updated = db.upsert(
            "codeorbit_platform_profiles",
            {
                "user_id": user_id,
                "platform": "codeforces",
                "handle": ui.get("handle") or handle,
                "rating": ui.get("rating"),
                "max_rating": ui.get("maxRating"),
                "rank_title": ui.get("rank"),
                "max_rank_title": ui.get("maxRank"),
                "total_solved": data["total_solved"],
                "easy_solved": data["easy_solved"],
                "medium_solved": data["medium_solved"],
                "hard_solved": data["hard_solved"],
                "profile_data": {
                    "rating_history": [
                        {
                            "contestName": r.get("contestName"),
                            "newRating": r.get("newRating"),
                            "oldRating": r.get("oldRating"),
                            "date": datetime.fromtimestamp(r["ratingUpdateTimeSeconds"], tz=timezone.utc).date().isoformat(),
                        }
                        for r in data["rating_history"]
                    ],
                    "tag_counts": data["tag_counts"],
                    "rating_distribution": data["rating_distribution"],
                    "submission_calendar": data["submission_calendar"],
                    "active_years": data["active_years"],
                    "total_active_days": data["total_active_days"],
                    "max_streak": data["max_streak"],
                    "avatar": ui.get("avatar"),
                },
                "last_synced_at": now_iso,
                "sync_status": "ok",
            },
            on_conflict="user_id,platform",
        )

        sub_rows = []
        for s in data["recent_submissions"]:
            prob = s.get("problem", {})
            ext_id = f"{prob.get('contestId', '')}{prob.get('index', '')}"
            p_url = _build_problem_url("codeforces", ext_id)
            sub_rows.append({
                "user_id": user_id,
                "platform": "codeforces",
                "external_submission_id": str(s["id"]),
                "external_problem_id": ext_id,
                "problem_title": prob.get("name"),
                "verdict": s.get("verdict"),
                "language": s.get("programmingLanguage"),
                "submitted_at": datetime.fromtimestamp(s["creationTimeSeconds"], tz=timezone.utc).isoformat(),
                "raw_payload": {"problem_url": p_url} if p_url else {},
            })
        if sub_rows:
            db.upsert("codeorbit_submissions", sub_rows, on_conflict="user_id,platform,external_submission_id")

        db.insert(
            "codeorbit_platform_sync_logs",
            {
                "user_id": user_id,
                "platform": "codeforces",
                "status": "success",
                "records_fetched": data["total_solved"],
                "completed_at": now_iso,
            },
        )
        return {"profile": updated[0] if updated else None, "submissions": _attach_submission_urls(sub_rows, "codeforces")}
    except HTTPException as exc:
        if allow_fail_update:
            db.update(
                "codeorbit_platform_profiles",
                {"sync_status": "error"},
                filters={"user_id": f"eq.{user_id}", "platform": "eq.codeforces"},
            )
        db.insert(
            "codeorbit_platform_sync_logs",
            {
                "user_id": user_id,
                "platform": "codeforces",
                "status": "failed",
                "error_message": str(exc.detail),
                "completed_at": now_iso,
            },
        )
        raise


@router.post("/codeforces/connect")
def connect_codeforces(
    payload: PlatformConnectRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    return _sync_codeforces_handle(user["id"], payload.handle.strip(), db, allow_fail_update=False)


@router.post("/codeforces/sync")
def sync_codeforces(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    check_rate_limit(f"sync_cf:{user['id']}", max_requests=5, window_seconds=300.0)
    prof = db.select_one(
        "codeorbit_platform_profiles",
        filters={"user_id": f"eq.{user['id']}", "platform": "eq.codeforces"},
    )
    if not prof:
        raise HTTPException(status_code=400, detail="Connect a Codeforces handle first")
    return _sync_codeforces_handle(user["id"], prof["handle"], db, allow_fail_update=True)


@router.get("/leetcode")
def get_leetcode_profile(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    profile = db.select_one(
        "codeorbit_platform_profiles",
        filters={"user_id": f"eq.{user['id']}", "platform": "eq.leetcode"},
    )
    submissions = db.select(
        "codeorbit_submissions",
        filters={"user_id": f"eq.{user['id']}", "platform": "eq.leetcode"},
        order="submitted_at.desc",
        limit=25,
    )
    return {"profile": profile, "submissions": _attach_submission_urls(submissions, "leetcode")}


@router.get("/leetcode/calendar")
def get_leetcode_calendar_year(
    year: Optional[int] = Query(default=None, ge=2010, le=2035),
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    prof = db.select_one(
        "codeorbit_platform_profiles",
        filters={"user_id": f"eq.{user['id']}", "platform": "eq.leetcode"},
    )
    if not prof:
        raise HTTPException(status_code=404, detail="Connect a LeetCode username first")
    data = _fetch_leetcode_data(prof["handle"], year=year)
    cal = data["matchedUser"].get("userCalendar") or {}
    return {
        "submission_calendar": _parse_lc_calendar(cal.get("submissionCalendar")),
        "active_years": sorted(cal.get("activeYears") or [], reverse=True),
        "total_active_days": cal.get("totalActiveDays") or 0,
        "max_streak": cal.get("streak") or 0,
    }


def _sync_leetcode_handle(
    user_id: str, handle: str, db: SupabaseRestClient, allow_fail_update: bool
) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        data = _fetch_leetcode_data(handle, year=None)
        matched = data["matchedUser"]
        cal = matched.get("userCalendar") or {}
        sub_cal = _parse_lc_calendar(cal.get("submissionCalendar"))
        ac_nums = {
            item["difficulty"]: item["count"]
            for item in matched.get("submitStatsGlobal", {}).get("acSubmissionNum", [])
        }
        contest = data.get("userContestRanking") or {}
        contest_hist = [
            {
                "contestName": c.get("contest", {}).get("title"),
                "newRating": int(c["rating"]),
                "date": datetime.fromtimestamp(c["contest"]["startTime"], tz=timezone.utc).date().isoformat(),
            }
            for c in (data.get("userContestRankingHistory") or [])
            if c.get("attended") and c.get("rating") is not None and c.get("contest")
        ][-30:]
        recent = data.get("recentAcSubmissionList") or []

        updated = db.upsert(
            "codeorbit_platform_profiles",
            {
                "user_id": user_id,
                "platform": "leetcode",
                "handle": matched.get("username") or handle,
                "rating": int(contest["rating"]) if contest.get("rating") else None,
                "rank_title": f"Global #{contest['globalRanking']}" if contest.get("globalRanking") else None,
                "total_solved": ac_nums.get("All", 0),
                "easy_solved": ac_nums.get("Easy", 0),
                "medium_solved": ac_nums.get("Medium", 0),
                "hard_solved": ac_nums.get("Hard", 0),
                "profile_data": {
                    "ranking": matched.get("profile", {}).get("ranking"),
                    "attended_contests": contest.get("attendedContestsCount"),
                    "rating_history": contest_hist,
                    "submission_calendar": sub_cal,
                    "active_years": sorted(cal.get("activeYears") or [], reverse=True),
                    "total_active_days": cal.get("totalActiveDays") or len(sub_cal),
                    "max_streak": cal.get("streak") or 0,
                },
                "last_synced_at": now_iso,
                "sync_status": "ok",
            },
            on_conflict="user_id,platform",
        )

        sub_rows = []
        for s in recent:
            slug = s.get("titleSlug")
            p_url = _build_problem_url("leetcode", slug)
            sub_rows.append({
                "user_id": user_id,
                "platform": "leetcode",
                "external_submission_id": str(s["id"]),
                "external_problem_id": slug,
                "problem_title": s.get("title"),
                "verdict": "Accepted",
                "submitted_at": datetime.fromtimestamp(int(s["timestamp"]), tz=timezone.utc).isoformat(),
                "raw_payload": {"problem_url": p_url} if p_url else {},
            })
        if sub_rows:
            db.upsert("codeorbit_submissions", sub_rows, on_conflict="user_id,platform,external_submission_id")

        db.insert(
            "codeorbit_platform_sync_logs",
            {
                "user_id": user_id,
                "platform": "leetcode",
                "status": "success",
                "records_fetched": len(sub_rows),
                "completed_at": now_iso,
            },
        )
        return {"profile": updated[0] if updated else None, "submissions": _attach_submission_urls(sub_rows, "leetcode")}
    except HTTPException as exc:
        if allow_fail_update:
            db.update(
                "codeorbit_platform_profiles",
                {"sync_status": "error"},
                filters={"user_id": f"eq.{user_id}", "platform": "eq.leetcode"},
            )
        db.insert(
            "codeorbit_platform_sync_logs",
            {
                "user_id": user_id,
                "platform": "leetcode",
                "status": "failed",
                "error_message": str(exc.detail),
                "completed_at": now_iso,
            },
        )
        raise


@router.post("/leetcode/connect")
def connect_leetcode(
    payload: PlatformConnectRequest,
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    return _sync_leetcode_handle(user["id"], payload.handle.strip(), db, allow_fail_update=False)


@router.post("/leetcode/sync")
def sync_leetcode(
    user: Dict[str, Any] = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_supabase),
):
    check_rate_limit(f"sync_lc:{user['id']}", max_requests=5, window_seconds=300.0)
    prof = db.select_one(
        "codeorbit_platform_profiles",
        filters={"user_id": f"eq.{user['id']}", "platform": "eq.leetcode"},
    )
    if not prof:
        raise HTTPException(status_code=400, detail="Connect a LeetCode username first")
    return _sync_leetcode_handle(user["id"], prof["handle"], db, allow_fail_update=True)
