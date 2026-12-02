# CodeOrbit — Android App API & Background Sync Contract (`api-app.md`)

**HTTP Client:** Retrofit 2 + OkHttp 4  
**Base URL:** `BuildConfig.API_BASE_URL` (FastAPI `/api/v1`) & `BuildConfig.SUPABASE_URL` (Supabase GoTrue Auth)

---

## 1. Supabase Auth REST Endpoints (8-Digit OTP)

| Purpose | Method & Path | Payload / Notes |
|---|---|---|
| Request 8-digit OTP | `POST /auth/v1/otp` | `{ "email": "user@example.com", "create_user": true }` + `apikey: SUPABASE_ANON_KEY` |
| Verify 8-digit OTP | `POST /auth/v1/verify` | `{ "email": "user@example.com", "token": "12345678", "type": "email" }` (exactly 8 digits) |
| Refresh Session | `POST /auth/v1/token?grant_type=refresh_token` | `{ "refresh_token": "..." }` invoked automatically by `TokenAuthenticator` on `401` |
| Change Email | `PUT /auth/v1/user` | `{ "email": "new@example.com" }` with user Bearer token |
| Logout | `POST /auth/v1/logout` | Revokes refresh token |

---

## 2. FastAPI Endpoints Consumed by Android (`CodeOrbitApiService`)

### Onboarding & Profile
- `GET /api/v1/users/me/onboarding` -> Determines Onboarding vs. Home routing
- `PUT /api/v1/users/me/onboarding` -> Persists partial onboarding step (`1..8`)
- `POST /api/v1/users/me/onboarding/complete` -> Atomically finalizes onboarding + enrollment
- `GET /api/v1/users/me/profile` & `PUT /api/v1/users/me/profile`
- `POST /api/v1/devices/register` -> Registers Android device & FCM token in `codeorbit_devices`
- `DELETE /api/v1/users/me/account` -> Account deletion flow

### Curriculum Bootstrap & Delta Sync
- `GET /api/v1/roadmaps/bootstrap?version_id=...` -> Downloads compressed/paginated roadmap days, 144 topics, 153 resources, and 720 problems into Room for offline use.
- `GET /api/v1/sync/pull?since=<iso_utc>` -> Pulls user progress, notes, bookmarks, revisions, enrollments, and contest registrations updated on Web since `since`.
- `POST /api/v1/sync/batch` -> Flushes `local_sync_queue` mutations in order:
  - Request item: `{ "queue_id": 12, "entity_type": "problem_note", "entity_id": "...", "operation": "upsert", "base_sync_version": 3, "client_updated_at": "...", "payload": { ... } }`
  - Response item: `{ "queue_id": 12, "status": "applied" | "conflict", "server_sync_version": 4, "server_record": { ... } }`

### Daily Learning, Problems, Revisions & Integrations
- `GET /api/v1/dashboard/today`
- `PATCH /api/v1/tasks/{task_id}/progress`
- `PATCH /api/v1/resources/{resource_id}/progress`
- `PATCH /api/v1/problems/{problem_id}/progress`
- `POST /api/v1/problems/{problem_id}/notes`, `PUT /api/v1/problems/notes/{note_id}`
- `GET /api/v1/revisions`, `PATCH /api/v1/revisions/{revision_id}`
- `GET /api/v1/integrations/leetcode`, `POST /api/v1/integrations/leetcode/sync`
- `GET /api/v1/integrations/codeforces`, `POST /api/v1/integrations/codeforces/sync`
- `POST /api/v1/study-sessions/start|pause|resume|end`

### Android-Exclusive Contest Discovery & Reminder Endpoints
- `GET /api/v1/contests/upcoming?platforms=leetcode,codeforces` -> Used by `ContestDiscoveryWorker` (and manual refresh) to fetch normalized upcoming contests.
- `PUT /api/v1/contests/{contest_id}/registration` -> Syncs user-confirmed registration/participation status and post-contest notes.
- `POST /api/v1/contests/{contest_id}/reminders` -> Creates/updates cloud backup of local reminder configuration.
- `DELETE /api/v1/reminders/{reminder_id}` -> Cancels reminder.

> **Admin Endpoints Excluded on Android:** Admin content management endpoints (`/api/v1/admin/*`) are Web Admin Panel workflows and are not exposed in the Android app.
