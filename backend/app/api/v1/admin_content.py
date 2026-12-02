import re
from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException

from app.core.security import require_admin
from app.core.supabase_rest import SupabaseRestClient, get_supabase
from app.schemas.models import AdminProblemUpsert, AdminResourceUpsert, AdminTopicUpsert

router = APIRouter(prefix="/admin", tags=["admin"])


def _slugify(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9]+", "-", text.lower()).strip("-")[:90]


def _audit(db: SupabaseRestClient, admin_id: str, action: str, entity_type: str, entity_id: str | None, changes: Dict[str, Any]) -> None:
    db.insert(
        "codeorbit_content_audit_logs",
        {
            "admin_user_id": admin_id,
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "changes": changes,
        },
    )


@router.get("/roadmaps")
def admin_list_roadmaps(
    admin: Dict[str, Any] = Depends(require_admin),
    db: SupabaseRestClient = Depends(get_supabase),
):
    roadmaps = db.select("codeorbit_roadmaps", order="created_at.asc")
    versions = db.select("codeorbit_roadmap_versions", order="version_number.desc")
    return {"roadmaps": roadmaps, "versions": versions}


@router.post("/topics")
def admin_create_topic(
    payload: AdminTopicUpsert,
    admin: Dict[str, Any] = Depends(require_admin),
    db: SupabaseRestClient = Depends(get_supabase),
):
    slug = f"{payload.topic_serial:03d}-{_slugify(payload.name)}"
    rows = db.upsert(
        "codeorbit_topics",
        {
            "topic_serial": payload.topic_serial,
            "slug": slug,
            "name": payload.name,
            "level_number": payload.level_number,
            "level_name": payload.level_name,
            "category": payload.category or payload.level_name,
            "description": payload.description,
            "target_problem_count": payload.target_problem_count,
            "display_order": payload.topic_serial,
        },
        on_conflict="topic_serial",
    )
    topic = rows[0] if rows else {}
    _audit(db, admin["id"], "upsert_topic", "topic", topic.get("id"), payload.model_dump())
    return {"topic": topic}


@router.post("/problems")
def admin_upsert_problem(
    payload: AdminProblemUpsert,
    admin: Dict[str, Any] = Depends(require_admin),
    db: SupabaseRestClient = Depends(get_supabase),
):
    rows = db.upsert(
        "codeorbit_problems",
        payload.model_dump(),
        on_conflict="platform,external_problem_id",
    )
    prob = rows[0] if rows else {}
    _audit(db, admin["id"], "upsert_problem", "problem", prob.get("id"), payload.model_dump())
    return {"problem": prob}


@router.put("/problems/{problem_id}")
def admin_update_problem(
    problem_id: str,
    payload: AdminProblemUpsert,
    admin: Dict[str, Any] = Depends(require_admin),
    db: SupabaseRestClient = Depends(get_supabase),
):
    rows = db.update("codeorbit_problems", payload.model_dump(), filters={"id": f"eq.{problem_id}"})
    if not rows:
        raise HTTPException(status_code=404, detail="Problem not found")
    _audit(db, admin["id"], "update_problem", "problem", problem_id, payload.model_dump())
    return {"problem": rows[0]}


@router.post("/resources")
def admin_upsert_resource(
    payload: AdminResourceUpsert,
    admin: Dict[str, Any] = Depends(require_admin),
    db: SupabaseRestClient = Depends(get_supabase),
):
    rows = db.upsert(
        "codeorbit_resources",
        {**payload.model_dump(), "slug": _slugify(payload.title)},
        on_conflict="url",
    )
    res = rows[0] if rows else {}
    _audit(db, admin["id"], "upsert_resource", "resource", res.get("id"), payload.model_dump())
    return {"resource": res}


@router.get("/audit-logs")
def admin_list_audit_logs(
    admin: Dict[str, Any] = Depends(require_admin),
    db: SupabaseRestClient = Depends(get_supabase),
):
    logs = db.select("codeorbit_content_audit_logs", order="created_at.desc", limit=100)
    return {"audit_logs": logs}
