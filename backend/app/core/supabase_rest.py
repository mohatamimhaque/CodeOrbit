from typing import Any, Dict, List, Optional
import httpx
from fastapi import HTTPException, status

from app.core.config import get_settings


class SupabaseRestClient:
    """Lightweight synchronous PostgREST client using Supabase service role over HTTPS."""

    def __init__(self) -> None:
        settings = get_settings()
        self.base_url = f"{settings.SUPABASE_URL.rstrip('/')}/rest/v1"
        self.headers = {
            "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
            "Content-Type": "application/json",
        }

    def _request(
        self,
        method: str,
        path: str,
        params: Optional[Dict[str, Any]] = None,
        json_body: Any = None,
        extra_headers: Optional[Dict[str, str]] = None,
    ) -> Any:
        headers = {**self.headers, **(extra_headers or {})}
        try:
            resp = httpx.request(
                method,
                f"{self.base_url}/{path.lstrip('/')}",
                params=params,
                json=json_body,
                headers=headers,
                timeout=20.0,
            )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Supabase REST unreachable: {exc}",
            )
        if resp.status_code >= 400:
            detail = resp.text
            try:
                err_json = resp.json()
                detail = err_json.get("message") or err_json.get("details") or resp.text
            except Exception:
                pass
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY if resp.status_code >= 500 else resp.status_code,
                detail=f"Database error: {detail}",
            )
        if not resp.text:
            return []
        return resp.json()

    def select(
        self,
        table: str,
        columns: str = "*",
        filters: Optional[Dict[str, str]] = None,
        order: Optional[str] = None,
        limit: Optional[int] = None,
        offset: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        params: Dict[str, Any] = {"select": columns}
        if filters:
            params.update(filters)
        if order:
            params["order"] = order
        if limit is not None:
            params["limit"] = str(limit)
        if offset is not None:
            params["offset"] = str(offset)
        return self._request("GET", table, params=params)

    def select_one(
        self,
        table: str,
        columns: str = "*",
        filters: Optional[Dict[str, str]] = None,
    ) -> Optional[Dict[str, Any]]:
        rows = self.select(table, columns=columns, filters=filters, limit=1)
        return rows[0] if rows else None

    def insert(self, table: str, data: Any) -> List[Dict[str, Any]]:
        return self._request(
            "POST",
            table,
            json_body=data,
            extra_headers={"Prefer": "return=representation"},
        )

    def upsert(self, table: str, data: Any, on_conflict: str) -> List[Dict[str, Any]]:
        return self._request(
            "POST",
            table,
            params={"on_conflict": on_conflict},
            json_body=data,
            extra_headers={"Prefer": "resolution=merge-duplicates,return=representation"},
        )

    def update(self, table: str, data: Dict[str, Any], filters: Dict[str, str]) -> List[Dict[str, Any]]:
        return self._request(
            "PATCH",
            table,
            params=filters,
            json_body=data,
            extra_headers={"Prefer": "return=representation"},
        )

    def delete(self, table: str, filters: Dict[str, str]) -> List[Dict[str, Any]]:
        return self._request(
            "DELETE",
            table,
            params=filters,
            extra_headers={"Prefer": "return=representation"},
        )


def get_supabase() -> SupabaseRestClient:
    return SupabaseRestClient()
