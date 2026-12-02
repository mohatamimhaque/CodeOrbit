# CodeOrbit — Shared FastAPI Backend Technical Requirements Document (TRD)

**Service:** CodeOrbit Core API  
**Framework:** Python 3.11+ / FastAPI / Pydantic v2  
**Database & Auth:** Supabase PostgreSQL + Supabase Auth + Supabase Storage  
**Deployment:** Render / Railway / Containerized VPS (long-running worker support; no short-lived serverless cron limitations)

---

## 1. Architecture Responsibilities

Both the **Web Application** and **Android Application** communicate with the same FastAPI backend and Supabase project.

The FastAPI backend is responsible for:
1. **Authentication Token Verification:** Validating Supabase Auth JWTs (HS256/RS256/JWKS) on every protected endpoint and extracting `user_id` (`sub`).
2. **Onboarding & Profile Orchestration:** Exposing atomic onboarding persistence, username uniqueness checks, schedule generation, and cascading account deletion (via Supabase Admin API while preserving shared curriculum).
3. **Database-Native Roadmap & Daily Schedule Engine:** Serving roadmap hierarchies, versioning enrollments, generating daily schedules, and computing realistic missed-task recovery plans.
4. **Admin Content Management APIs:** Standard CRUD endpoints for authorized admins (`codeorbit_admin_roles`) to create/update roadmaps, versions, days, topics, resources, and problems directly in Supabase (no runtime `.md` file upload; initial curriculum is seeded via `db/` SQL migrations from `nine_month_dsa_curriculum_600plus_problems.md`).
5. **Spaced Revision Engine:** Scheduling `{1, 3, 7, 14, 30}`-day (or custom) revisions upon problem completion and tracking retention analytics.
6. **External Platform Integrations:**
   - **Codeforces:** Official Codeforces REST API (`user.info`, `user.status`, `user.rating`, `contest.list`) with caching and rate limiting (max 1 req / 2s per Codeforces rules).
   - **LeetCode:** Public GraphQL profile/contest queries wrapped with circuit breakers, graceful failure handling, and TTL caching (never storing LeetCode passwords).
7. **Contest Feed Aggregation (for Android):** Caching upcoming LeetCode & Codeforces contests in `codeorbit_contests` so Android WorkManager clients receive normalized UTC schedules cleanly.
8. **Offline Batch Sync Endpoint:** Accepting queued mutations from Android Room, verifying `sync_version`, performing field-level merges or returning structured conflict payloads, and logging to `codeorbit_sync_logs`.
9. **Analytics Aggregation:** Computing GitHub-style activity heatmaps, multi-factor Topic Mastery scores, streaks (respecting user `timezone`), and weekly/monthly comparison reports.

---

## 2. Project Module Structure

```text
backend/
├── app/
│   ├── main.py                     # FastAPI app, CORS, rate limiter, lifespan
│   ├── core/
│   │   ├── config.py               # Pydantic Settings (SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, JWT_SECRET)
│   │   ├── security.py             # Bearer JWT verification, get_current_user, require_admin
│   │   ├── database.py             # Async PostgreSQL pool (asyncpg/psycopg) + Supabase client
│   │   └── rate_limit.py           # SlowAPI / Redis-backed rate limiting
│   ├── api/v1/
│   │   ├── router.py
│   │   ├── auth_session.py         # Session metadata / device registration
│   │   ├── onboarding.py           # GET/PUT /users/me/onboarding, POST /complete
│   │   ├── profiles.py             # GET/PUT /users/me/profile, DELETE /users/me/account
│   │   ├── roadmaps.py             # Public roadmaps, enrollment, pause/resume, recovery schedule
│   │   ├── dashboard.py            # Daily dashboard, tasks, resources
│   │   ├── problems.py             # Catalogue search, progress, notes, bookmarks, attempts
│   │   ├── revisions.py            # Queue (due, overdue, upcoming), complete/skip/reschedule
│   │   ├── integrations.py         # LeetCode & Codeforces connect/sync/stats
│   │   ├── contests.py             # Contest feed & Android registration/reminder sync
│   │   ├── study_sessions.py       # Start, pause, resume, end focused sessions
│   │   ├── analytics.py            # Heatmap, topic mastery, weekly/monthly reports
│   │   ├── sync.py                 # Android offline batch sync & delta pull
│   │   └── admin_content.py        # Admin CRUD for roadmaps, versions, days, topics, problems & audit logs
│   ├── services/
│   │   ├── schedule_engine.py      # Daily schedule & missed-task recovery calculator
│   │   ├── revision_engine.py      # Spaced repetition scheduler
│   │   ├── mastery_calculator.py   # Multi-factor Topic Mastery algorithm
│   │   ├── leetcode_client.py      # Resilient public GraphQL client + TTL cache
│   │   └── codeforces_client.py    # Official CF API client + rate limiter
│   └── schemas/                    # Pydantic v2 request/response DTOs
├── tests/
└── pyproject.toml
```

---

## 3. Security & Isolation Rules

1. **Zero Service-Role Exposure:** `SUPABASE_SERVICE_ROLE_KEY` lives strictly in FastAPI server environment variables, never shipped to Web or Android clients.
2. **No Custom OTP Storage:** FastAPI never generates, emails, or stores OTP codes. Clients call Supabase Auth directly for 8-digit OTP requests and verification, then present the resulting JWT to FastAPI.
3. **Admin Enforcement:** All `/api/v1/admin/*` routes verify the caller's JWT AND confirm membership in `codeorbit_admin_roles`, writing every mutation to `codeorbit_content_audit_logs`.
4. **Input Validation & Limits:** URLs validated (`http`/`https` only); usernames validated (`^[a-zA-Z0-9_]{3,30}$`); admin CRUD inputs validated via Pydantic v2 schemas.

---

## 4. Topic Mastery Formula (Non-Trivial)

Per PRD §13.2, Topic Mastery must **not** be calculated solely from solved problem count. FastAPI computes a weighted score `[0..100]` per topic:
- **40%** Weighted Problem Completion (Easy=1, Medium=2, Hard=3 points vs. topic total weight)
- **25%** Spaced Revision Retention (completed on-time revisions vs. overdue/skipped)
- **20%** Recency & Consistency (decay factor if not practiced within 30 days)
- **15%** Accuracy / Mistake Penalty (ratio of clean solves vs. repeated failed attempts or `needs_revision` flags)

---

## 5. Study Session Duration Integrity

To satisfy PRD §14 ("avoid counting paused time as focused study time"):
- `started_at` and `last_resumed_at` are tracked server-side.
- On `pause`: `focused_seconds += now - last_resumed_at`, `status = 'paused'`.
- On `resume`: `last_resumed_at = now`, `status = 'active'`.
- On `end`: if `status == 'active'`, add `now - last_resumed_at`; if `'paused'`, finalize `focused_seconds` without adding paused interval.
