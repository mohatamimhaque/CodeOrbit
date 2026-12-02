# CodeOrbit — Backend & Database Implementation Progress

**Status:** Planning & Schema Complete — Ready for Implementation  
**Scope:** Supabase PostgreSQL, Supabase Auth (8-digit OTP), FastAPI Services, Seeded Curriculum & Admin CRUD

---

## Milestone Checklist

### Phase 1: Supabase Database & Auth Setup
- [x] Design complete 35-table `codeorbit_*` schema (`db/001_schema.sql`)
- [x] Design Row Level Security & Storage policies (`db/002_rls_policies.sql`)
- [x] Parse `nine_month_dsa_curriculum_600plus_problems.md` into verified SQL seed scripts (`db/003_*.sql` – `db/005_*.sql`)
- [ ] Apply SQL migrations to target Supabase project and run verification count queries
- [ ] Configure Supabase Auth OTP length = `8` and update email template to `{{ .Token }}`
- [ ] Verify delivery and validation of an actual 8-digit OTP email

### Phase 2: FastAPI Core & Security
- [ ] Scaffold FastAPI application structure (`app/core`, `app/api/v1`, `app/services`, `app/schemas`)
- [ ] Implement Supabase JWT verification dependency (`get_current_user`) and admin guard (`require_admin`)
- [ ] Implement rate limiting middleware and structured error handlers
- [ ] Implement `GET/PUT /api/v1/users/me/onboarding` and atomic `POST /api/v1/users/me/onboarding/complete`
- [ ] Implement `GET/PUT /api/v1/users/me/profile` and `DELETE /api/v1/users/me/account`

### Phase 3: Admin Content Management & Version Control APIs
- [ ] Implement `GET/POST/PUT /api/v1/admin/roadmaps` and version publishing (`POST /api/v1/admin/roadmaps/{id}/versions`)
- [ ] Implement Admin CRUD endpoints for `days`, `topics`, `resources`, and `problems`
- [ ] Enforce `codeorbit_content_audit_logs` recording on every admin mutation
- [ ] Write automated tests verifying roadmap version updates preserve existing user enrollments & progress

### Phase 4: Core Learning, Problem & Revision APIs
- [ ] Implement roadmap browsing, version-pinned enrollment, pause/resume, and missed-task recovery calculator
- [ ] Implement daily dashboard & task/resource independent completion endpoints
- [ ] Implement problem catalogue search/filtering, progress, private Markdown notes, bookmarks, and attempts
- [ ] Implement spaced revision scheduler (`{1,3,7,14,30}` default & custom intervals) and revision queue/analytics APIs

### Phase 5: Integrations, Study Sessions, Analytics & Sync
- [ ] Implement Codeforces official API client with rate limiting and caching
- [ ] Implement LeetCode public GraphQL client with circuit breaker and TTL cache
- [ ] Implement contest aggregator service (for Android WorkManager consumption)
- [ ] Implement study session timer API (excluding paused intervals)
- [ ] Implement GitHub-style activity heatmap, multi-factor Topic Mastery, and weekly/monthly report endpoints
- [ ] Implement Android offline batch sync endpoint with `sync_version` conflict detection and `codeorbit_sync_logs`
