"""
CodeOrbit — Supabase SQL Upload & Verification Script (db/upload_sql.py)

Executes db/001_schema.sql through db/005_seed_days_and_tasks.sql against the
Supabase project configured in ../env.local and verifies seeded table counts.

Supports two sanctioned execution transports:
1. Direct PostgreSQL via psycopg (POSTGRES_URL_NON_POOLING / POSTGRES_URL)
2. Supabase Management API (requires SUPABASE_ACCESS_TOKEN in env.local or env)
"""

from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse
import os
import sys
from dotenv import dotenv_values
import httpx
import psycopg

DB_DIR = Path(__file__).resolve().parent
ROOT_DIR = DB_DIR.parent
ENV_LOCAL = ROOT_DIR / "env.local"

SQL_FILES = [
    "001_schema.sql",
    "002_rls_policies.sql",
    "003_seed_roadmap_topics_resources.sql",
    "004_seed_problems.sql",
    "005_seed_days_and_tasks.sql",
    "006_day_theory_html.sql",
]

VERIFY_QUERY = """
SELECT
    (SELECT COUNT(*) FROM public.codeorbit_roadmaps) AS roadmaps,
    (SELECT COUNT(*) FROM public.codeorbit_roadmap_versions) AS versions,
    (SELECT COUNT(*) FROM public.codeorbit_roadmap_months) AS months,
    (SELECT COUNT(*) FROM public.codeorbit_topics) AS topics,
    (SELECT COUNT(*) FROM public.codeorbit_resources) AS unique_resources,
    (SELECT COUNT(*) FROM public.codeorbit_problems) AS unique_problems,
    (SELECT COUNT(*) FROM public.codeorbit_roadmap_days) AS days,
    (SELECT COUNT(*) FROM public.codeorbit_day_topics) AS day_topic_links,
    (SELECT COUNT(*) FROM public.codeorbit_day_resources) AS day_resource_links,
    (SELECT COUNT(*) FROM public.codeorbit_day_problems) AS day_problem_links,
    (SELECT COUNT(*) FROM public.codeorbit_daily_tasks) AS daily_tasks,
    (SELECT COUNT(*) FROM public.codeorbit_day_theory_articles) AS day_theory_articles;
"""


def load_config() -> dict[str, str]:
    cfg: dict[str, str] = {}
    if ENV_LOCAL.exists():
        for k, v in dotenv_values(ENV_LOCAL).items():
            if v is not None:
                cfg[k] = v
    for k, v in os.environ.items():
        cfg[k] = v
    return cfg


def clean_postgres_dsn(raw_dsn: str) -> str:
    """Strip Prisma/Supavisor-only query params like `supa` or `pgbouncer` for libpq/psycopg."""
    if not raw_dsn:
        return ""
    parsed = urlparse(raw_dsn)
    qs = parse_qs(parsed.query)
    allowed = {k: v for k, v in qs.items() if k in ("sslmode", "connect_timeout")}
    if "sslmode" not in allowed:
        allowed["sslmode"] = ["require"]
    new_query = urlencode(allowed, doseq=True)
    return urlunparse(parsed._replace(query=new_query))


def extract_project_ref(cfg: dict[str, str]) -> str:
    url = cfg.get("SUPABASE_URL", "")
    host = urlparse(url).hostname or ""
    return host.split(".")[0] if host else ""


def upload_via_postgres(cfg: dict[str, str]) -> bool:
    candidates = []
    for key in ("POSTGRES_URL_NON_POOLING", "POSTGRES_URL", "POSTGRES_PRISMA_URL"):
        cleaned = clean_postgres_dsn(cfg.get(key, ""))
        if cleaned and cleaned not in candidates:
            candidates.append(cleaned)

    host = cfg.get("POSTGRES_HOST")
    pw = cfg.get("POSTGRES_PASSWORD")
    user = cfg.get("POSTGRES_USER", "postgres")
    db_name = cfg.get("POSTGRES_DATABASE", "postgres")
    if host and pw:
        direct = f"postgresql://{user}:{pw}@{host}:5432/{db_name}?sslmode=require"
        if direct not in candidates:
            candidates.append(direct)

    conn = None
    last_err = None
    for dsn in candidates:
        safe_target = urlparse(dsn).hostname
        port = urlparse(dsn).port
        print(f"[pg] Trying {safe_target}:{port} ...")
        try:
            conn = psycopg.connect(dsn, connect_timeout=8, autocommit=True)
            print(f"[pg] Connected to {safe_target}:{port}")
            break
        except Exception as exc:
            last_err = exc
            print(f"[pg] Failed ({safe_target}:{port}): {str(exc).splitlines()[0]}")

    if conn is None:
        print(f"[pg] No direct PostgreSQL endpoint reachable: {last_err}")
        return False

    try:
        with conn:
            for filename in SQL_FILES:
                sql_path = DB_DIR / filename
                print(f"[pg] Executing {filename} ({sql_path.stat().st_size} bytes)...")
                sql_text = sql_path.read_text(encoding="utf-8")
                conn.execute(sql_text)
                print(f"[pg] Completed {filename}")

            row = conn.execute(VERIFY_QUERY).fetchone()
            print("[pg] Verification counts:", row)
        return True
    finally:
        conn.close()


def upload_via_management_api(cfg: dict[str, str]) -> bool:
    token = cfg.get("SUPABASE_ACCESS_TOKEN", "").strip()
    project_ref = extract_project_ref(cfg)
    if not token or not project_ref:
        return False

    endpoint = f"https://api.supabase.com/v1/projects/{project_ref}/database/query"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }

    for filename in SQL_FILES:
        sql_path = DB_DIR / filename
        print(f"[mgmt-api] Uploading {filename}...")
        resp = httpx.post(
            endpoint,
            headers=headers,
            json={"query": sql_path.read_text(encoding="utf-8")},
            timeout=120.0,
        )
        if resp.status_code >= 400:
            print(f"[mgmt-api] Error in {filename} ({resp.status_code}): {resp.text}")
            return False
        print(f"[mgmt-api] Completed {filename}")

    v_resp = httpx.post(endpoint, headers=headers, json={"query": VERIFY_QUERY}, timeout=30.0)
    print("[mgmt-api] Verification counts:", v_resp.text)
    return v_resp.status_code < 400


def main() -> int:
    cfg = load_config()
    if cfg.get("SUPABASE_ACCESS_TOKEN", "").strip():
        if upload_via_management_api(cfg):
            print("SUCCESS: All CodeOrbit SQL schema and seed files uploaded via Supabase Management API.")
            return 0
        print("[mgmt-api] Falling back to direct PostgreSQL...")

    if upload_via_postgres(cfg):
        print("SUCCESS: All CodeOrbit SQL schema and seed files uploaded via PostgreSQL.")
        return 0

    print("\nBLOCKED: Could not upload SQL automatically from this machine:")
    print("  - Direct PostgreSQL endpoints in env.local timed out or failed DNS resolution.")
    print("  - SUPABASE_ACCESS_TOKEN is not set in env.local or environment for Management API.")
    print("Fix either:")
    print("  1) Set SUPABASE_ACCESS_TOKEN=<sbp_...> in env.local and re-run `python db/upload_sql.py`, OR")
    print("  2) Ensure outbound TCP 5432/6543 to aws-0-us-east-1.pooler.supabase.com is open, OR")
    print("  3) Paste db/001_schema.sql .. db/005_seed_days_and_tasks.sql into Supabase Dashboard SQL Editor.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
