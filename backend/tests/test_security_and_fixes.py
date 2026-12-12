import base64
import hashlib
import hmac
import json
import time
from typing import Any, Dict, List, Optional
from unittest.mock import MagicMock, patch

from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest

from app.api.v1.dashboard import update_task_progress
from app.api.v1.problems import list_problems
from app.api.v1.roadmaps import (
    apply_recovery_plan,
    bootstrap_curriculum,
    suggest_recovery_plan,
)
from app.api.v1.study_sessions import end_study_session, start_study_session
from app.api.v1.sync import sync_batch
from app.core.rate_limit import check_rate_limit, reset_rate_limits
from app.core.security import _decode_hs256_jwt
from app.schemas.models import (
    StudySessionStartRequest,
    SyncBatchRequest,
    SyncMutationItem,
    TaskProgressPatch,
)
from app.services.problem_workspace import run_code_against_cases, sanitize_theory_html


class FakeDB:
    def __init__(self) -> None:
        self.select_calls: List[Dict[str, Any]] = []
        self.select_one_handlers: Dict[str, Any] = {}
        self.select_handlers: Dict[str, Any] = {}
        self.inserts: List[tuple[str, Any]] = []
        self.upserts: List[tuple[str, Any, str]] = []
        self.updates: List[tuple[str, Any, Dict[str, str]]] = []
        self.deletes: List[tuple[str, Dict[str, str]]] = []

    def select_one(
        self,
        table: str,
        columns: str = "*",
        filters: Optional[Dict[str, str]] = None,
    ) -> Optional[Dict[str, Any]]:
        self.select_calls.append({"method": "select_one", "table": table, "filters": filters or {}})
        handler = self.select_one_handlers.get(table)
        if callable(handler):
            return handler(filters or {})
        return handler

    def select(
        self,
        table: str,
        columns: str = "*",
        filters: Optional[Dict[str, str]] = None,
        order: Optional[str] = None,
        limit: Optional[int] = None,
        offset: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        self.select_calls.append(
            {"method": "select", "table": table, "filters": filters or {}, "limit": limit}
        )
        handler = self.select_handlers.get(table)
        if callable(handler):
            return handler(filters or {}, limit)
        return list(handler or [])

    def insert(self, table: str, data: Any) -> List[Dict[str, Any]]:
        self.inserts.append((table, data))
        return [data] if isinstance(data, dict) else list(data)

    def upsert(self, table: str, data: Any, on_conflict: str) -> List[Dict[str, Any]]:
        self.upserts.append((table, data, on_conflict))
        return [data] if isinstance(data, dict) else list(data)

    def update(self, table: str, data: Dict[str, Any], filters: Dict[str, str]) -> List[Dict[str, Any]]:
        self.updates.append((table, data, filters))
        return [data]

    def delete(self, table: str, filters: Dict[str, str]) -> List[Dict[str, Any]]:
        self.deletes.append((table, filters))
        return []


def _make_hs256_jwt(payload: Dict[str, Any], secret: str) -> str:
    def b64u(obj: Dict[str, Any]) -> str:
        raw = json.dumps(obj, separators=(",", ":")).encode("utf-8")
        return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")

    h = b64u({"alg": "HS256", "typ": "JWT"})
    p = b64u(payload)
    sig = hmac.new(secret.encode("utf-8"), f"{h}.{p}".encode("utf-8"), hashlib.sha256).digest()
    s = base64.urlsafe_b64encode(sig).rstrip(b"=").decode("ascii")
    return f"{h}.{p}.{s}"


def setup_function() -> None:
    reset_rate_limits()


def test_sync_batch_rejects_cross_user_note_and_reminder_idor() -> None:
    db = FakeDB()
    db.select_one_handlers["codeorbit_problem_notes"] = {
        "id": "note-victim",
        "user_id": "victim-user",
        "problem_id": "prob-1",
        "sync_version": 2,
    }
    db.select_one_handlers["codeorbit_reminders"] = {
        "id": "rem-victim",
        "user_id": "victim-user",
        "contest_id": "contest-1",
    }

    req = SyncBatchRequest(
        mutations=[
            SyncMutationItem(
                queue_id=1,
                entity_type="problem_note",
                entity_id="note-victim",
                operation="upsert",
                base_sync_version=1,
                payload={"problem_id": "prob-1", "content_markdown": "hijack"},
            ),
            SyncMutationItem(
                queue_id=2,
                entity_type="reminder",
                entity_id="rem-victim",
                operation="upsert",
                payload={"contest_id": "contest-1", "remind_at_utc": "2026-12-12T00:00:00Z"},
            ),
        ]
    )
    res = sync_batch(req, user={"id": "attacker-user"}, db=db)  # type: ignore[arg-type]
    assert [r["status"] for r in res["results"]] == ["error", "error"]
    assert db.upserts == []
    assert db.updates == []


def test_sync_batch_maps_upsert_conflict_operation_to_update_and_handles_missing_keys() -> None:
    db = FakeDB()
    db.select_one_handlers["codeorbit_problem_notes"] = {
        "id": "note-1",
        "user_id": "user-1",
        "problem_id": "prob-1",
        "sync_version": 5,
    }

    req = SyncBatchRequest(
        mutations=[
            SyncMutationItem(
                queue_id=10,
                entity_type="problem_note",
                entity_id="note-1",
                operation="upsert",
                base_sync_version=2,
                payload={"problem_id": "prob-1", "content_markdown": "stale"},
            ),
            SyncMutationItem(
                queue_id=11,
                entity_type="problem_progress",
                entity_id="pp-1",
                operation="upsert",
                payload={},  # missing required keys -> should return error, not KeyError
            ),
        ]
    )
    res = sync_batch(req, user={"id": "user-1"}, db=db)  # type: ignore[arg-type]
    assert res["results"][0]["status"] == "conflict"
    assert res["results"][1]["status"] == "error"
    assert len(db.inserts) == 1
    table, log_row = db.inserts[0]
    assert table == "codeorbit_sync_logs"
    assert log_row["operation"] == "update"


def test_sync_batch_caps_mutations_length() -> None:
    items = [
        SyncMutationItem(
            queue_id=i,
            entity_type="bookmark",
            entity_id=f"b-{i}",
            operation="upsert",
            payload={"problem_id": f"p-{i}"},
        )
        for i in range(201)
    ]
    with pytest.raises(ValidationError):
        SyncBatchRequest(mutations=items)


def test_enrollment_ownership_enforced_across_endpoints() -> None:
    db = FakeDB()
    db.select_one_handlers["codeorbit_roadmap_enrollments"] = None  # not owned by user

    with pytest.raises(HTTPException) as exc1:
        apply_recovery_plan("enr-other", {"items": []}, user={"id": "user-1"}, db=db)  # type: ignore[arg-type]
    assert exc1.value.status_code == 404

    with pytest.raises(HTTPException) as exc2:
        update_task_progress(
            "task-1",
            TaskProgressPatch(enrollment_id="enr-other", status="completed"),
            user={"id": "user-1"},
            db=db,  # type: ignore[arg-type]
        )
    assert exc2.value.status_code == 404

    with pytest.raises(HTTPException) as exc3:
        start_study_session(
            StudySessionStartRequest(enrollment_id="enr-other"),
            user={"id": "user-1"},
            db=db,  # type: ignore[arg-type]
        )
    assert exc3.value.status_code == 404

    sync_res = sync_batch(
        SyncBatchRequest(
            mutations=[
                SyncMutationItem(
                    queue_id=1,
                    entity_type="task_progress",
                    entity_id="tp-1",
                    operation="upsert",
                    payload={"enrollment_id": "enr-other", "daily_task_id": "t-1", "status": "completed"},
                )
            ]
        ),
        user={"id": "user-1"},
        db=db,  # type: ignore[arg-type]
    )
    assert sync_res["results"][0]["status"] == "error"
    assert db.upserts == []


def test_bootstrap_and_recovery_plan_chunk_in_queries_to_prevent_414() -> None:
    db = FakeDB()
    days = [{"id": f"00000000-0000-0000-0000-{i:012d}", "day_number": i + 1} for i in range(130)]

    db.select_one_handlers["codeorbit_roadmap_versions"] = {"id": "ver-1", "roadmap_id": "rm-1"}
    db.select_one_handlers["codeorbit_roadmaps"] = {"id": "rm-1", "is_published": True}
    db.select_one_handlers["codeorbit_roadmap_enrollments"] = {
        "id": "enr-1",
        "user_id": "user-1",
        "roadmap_version_id": "ver-1",
        "current_day_number": 131,
    }
    db.select_handlers["codeorbit_roadmap_days"] = days
    db.select_handlers["codeorbit_daily_tasks"] = lambda filters, limit: [
        {"id": f"t-{filters['roadmap_day_id'][:12]}", "roadmap_day_id": days[0]["id"], "title": "Task"}
    ]

    bootstrap_curriculum(version_id="ver-1", user={"id": "user-1"}, db=db)  # type: ignore[arg-type]
    day_task_calls = [c for c in db.select_calls if c["table"] == "codeorbit_daily_tasks"]
    assert len(day_task_calls) == 3  # 50 + 50 + 30
    for c in day_task_calls:
        in_val = c["filters"]["roadmap_day_id"]
        assert in_val.startswith("in.(") and in_val.endswith(")")
        assert len(in_val[4:-1].split(",")) <= 50

    # Verify published filter is enforced on version & roadmap
    ver_call = next(c for c in db.select_calls if c["table"] == "codeorbit_roadmap_versions")
    assert ver_call["filters"].get("is_published") == "eq.true"

    db.select_calls.clear()
    suggest_recovery_plan("enr-1", user={"id": "user-1"}, db=db)  # type: ignore[arg-type]
    rec_task_calls = [c for c in db.select_calls if c["table"] == "codeorbit_daily_tasks"]
    assert len(rec_task_calls) == 3
    for c in rec_task_calls:
        assert len(c["filters"]["roadmap_day_id"][4:-1].split(",")) <= 50


def test_end_study_session_is_idempotent_for_completed_sessions() -> None:
    db = FakeDB()
    db.select_one_handlers["codeorbit_study_sessions"] = {
        "id": "sess-1",
        "user_id": "user-1",
        "status": "completed",
        "focused_seconds": 1800,
    }
    res = end_study_session("sess-1", user={"id": "user-1"}, db=db)  # type: ignore[arg-type]
    assert res["session"]["status"] == "completed"
    assert db.updates == []
    assert db.inserts == []


def test_jwt_requires_exp_claim() -> None:
    secret = "test-secret-key"
    token_no_exp = _make_hs256_jwt({"sub": "user-1", "email": "a@b.com"}, secret)
    with pytest.raises(HTTPException) as exc:
        _decode_hs256_jwt(token_no_exp, secret)
    assert exc.value.status_code == 401

    valid_token = _make_hs256_jwt({"sub": "user-1", "exp": int(time.time()) + 300}, secret)
    decoded = _decode_hs256_jwt(valid_token, secret)
    assert decoded is not None and decoded["sub"] == "user-1"


def test_theory_sanitizer_blocks_svg_data_uri_and_id_attr() -> None:
    raw = '<div id="clobber"><img src="data:image/svg+xml;base64,PHN2Zy8+"><svg id="s1" viewBox="0 0 10 10"><rect width="5" height="5"/></svg></div>'
    clean = sanitize_theory_html(raw)
    assert "data:image/svg+xml" not in clean
    assert 'id="' not in clean
    assert "<svg" in clean and "<rect" in clean


def test_wandbox_runtime_error_with_compiler_warning_not_misclassified_as_compile_error() -> None:
    fake_resp = MagicMock()
    fake_resp.status_code = 200
    fake_resp.json.return_value = {
        "compiler_error": "warning: unused variable 'x'",
        "program_output": "",
        "program_error": "Segmentation fault",
        "signal": "SIGSEGV",
        "status": "139",
    }
    with patch("app.services.problem_workspace.httpx.post", return_value=fake_resp):
        res = run_code_against_cases(
            language="cpp",
            code="int main(){int x=0;return 0;}",
            test_cases=[{"name": "Case 1", "input": "", "expected_output": "1"}],
        )
    assert res["compiled"] is True
    assert res["results"][0]["status"] == "Runtime Error"


def test_list_problems_sanitizes_postgrest_query_and_rate_limiter_enforces_429() -> None:
    db = FakeDB()
    list_problems(
        q="two,id.eq.1(*%\\)",
        platform=None,
        difficulty=None,
        topic_id=None,
        status_filter=None,
        bookmarked=None,
        page=1,
        limit=30,
        user={"id": "user-1"},
        db=db,  # type: ignore[arg-type]
    )
    prob_call = next(c for c in db.select_calls if c["table"] == "codeorbit_problems")
    assert prob_call["filters"]["title"] == "ilike.*twoid.eq.1*"

    check_rate_limit("k-test", max_requests=2, window_seconds=60.0)
    check_rate_limit("k-test", max_requests=2, window_seconds=60.0)
    with pytest.raises(HTTPException) as exc:
        check_rate_limit("k-test", max_requests=2, window_seconds=60.0)
    assert exc.value.status_code == 429
