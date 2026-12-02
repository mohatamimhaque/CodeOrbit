# CodeOrbit — Web API Contract & Integration Specification

**Base URL:** `${VITE_API_BASE_URL}/api/v1`  
**Auth Header:** `Authorization: Bearer <supabase_access_token>` (required on all endpoints below)

---

## 1. Authentication (Direct Supabase Auth JS SDK)

Web does **not** call FastAPI to send or verify OTPs:
- `supabase.auth.signInWithOtp({ email })` — triggers 8-digit numeric email OTP.
- `supabase.auth.verifyOtp({ email, token, type: 'email' })` — verifies 8-digit OTP & establishes session.
- `supabase.auth.updateUser({ email: newEmail })` — verified email change flow.
- `supabase.auth.signOut()` — revokes session.

---

## 2. Onboarding & Profile Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/users/me/onboarding` | Returns `{ onboarding_completed, onboarding_current_step, profile_draft }` for login routing |
| `PUT` | `/users/me/onboarding` | Saves partial onboarding step (`1..8`) safely without marking complete |
| `POST` | `/users/me/onboarding/complete` | Validates required fields, creates enrollment + daily schedule, sets `onboarding_completed = true` atomically |
| `GET` | `/users/me/profile` | Returns full profile, settings, and `is_admin` flag |
| `PUT` | `/users/me/profile` | Updates profile fields & preferences (validates username uniqueness; never resets onboarding/progress) |
| `GET` | `/users/me/username-available?username=...` | Live username availability check |
| `DELETE` | `/users/me/account` | Requires explicit confirmation token/phrase; deletes user data & `auth.users` while preserving shared curriculum |

---

## 3. Roadmap, Dashboard & Daily Tasks

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/roadmaps` | Lists published roadmaps with summary counts |
| `GET` | `/roadmaps/{roadmap_id}/days?month=1&page=1&limit=30` | Paginated roadmap days, topics, resources, and problems |
| `POST` | `/roadmaps/{roadmap_id}/enroll` | Enrolls user (pinned to current published `roadmap_version_id`) |
| `PATCH` | `/enrollments/{enrollment_id}` | Pause, resume, or update study days / daily target |
| `GET` | `/enrollments/{enrollment_id}/recovery-plan` | Returns non-destructive recovery schedule suggestion for missed days |
| `POST` | `/enrollments/{enrollment_id}/recovery-plan/apply` | Applies user-confirmed rescheduled dates |
| `GET` | `/dashboard/today` | Consolidated today's day, tasks, resources, problems, due revisions, streaks |
| `PATCH` | `/tasks/{task_id}/progress` | Updates task state (`not_started`, `in_progress`, `completed`, `skipped`, `saved_for_later`), note, or reschedule date |
| `PATCH` | `/resources/{resource_id}/progress` | Independent resource completion, save-for-later, bookmark, and note |

---

## 4. Problems, Notes, Bookmarks & Revisions

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/problems?q=&platform=&difficulty=&topic_id=&status=&day=&bookmarked=&revision_due=&page=1` | Paginated problem catalogue search & filter |
| `GET` | `/problems/{problem_id}` | Full problem detail, user progress, attempt history, notes, revision history |
| `PATCH` | `/problems/{problem_id}/progress` | Update status (`not_started`, `attempted`, `solved`, `needs_revision`), solution ref, time spent; triggers spaced revision when solved |
| `POST` | `/problems/{problem_id}/attempts` | Record a problem attempt (verdict, language, duration) |
| `POST` | `/problems/{problem_id}/notes` | Create categorized Markdown note |
| `PUT` | `/problems/notes/{note_id}` | Update Markdown note |
| `DELETE` | `/problems/notes/{note_id}` | Soft-delete Markdown note |
| `POST` | `/problems/{problem_id}/bookmark` | Toggle/set bookmark folder |
| `GET` | `/revisions?bucket=due_today\|overdue\|upcoming\|completed` | Fetch revision queue |
| `PATCH` | `/revisions/{revision_id}` | Complete, skip, reschedule, or add revision notes |
| `GET` | `/revisions/analytics` | Retention rate, overdue counts, weak topics |

---

## 5. External Integrations, Study Sessions & Analytics

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/integrations/leetcode/connect` | Save public LeetCode handle & trigger initial sync |
| `POST` | `/integrations/leetcode/sync` | Refresh cached LeetCode profile & submissions |
| `GET` | `/integrations/leetcode` | Get cached LeetCode dashboard & `last_synced_at` |
| `POST` | `/integrations/codeforces/connect` | Save Codeforces handle & trigger official API sync |
| `POST` | `/integrations/codeforces/sync` | Refresh rating history, submissions, tag stats |
| `GET` | `/integrations/codeforces` | Get cached Codeforces dashboard & `last_synced_at` |
| `POST` | `/study-sessions/start` | Start focused study session |
| `POST` | `/study-sessions/{id}/pause` | Pause session (freezes focused time) |
| `POST` | `/study-sessions/{id}/resume` | Resume session |
| `POST` | `/study-sessions/{id}/end` | End session & log focused duration |
| `GET` | `/analytics/overview` | Overall completion, difficulty breakdown, streaks |
| `GET` | `/analytics/heatmap?year=2026` | Daily activity counts for GitHub-style heatmap |
| `GET` | `/analytics/topic-mastery` | Multi-factor mastery score across 144 topics |
| `GET` | `/analytics/reports?period=weekly\|monthly` | Period-over-period comparison metrics |

---

## 6. Admin Content Management Endpoints (`AdminGuard`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/admin/roadmaps` | Admin roadmap list & version management |
| `POST` | `/admin/roadmaps` | Create new roadmap |
| `POST` | `/admin/roadmaps/{roadmap_id}/versions` | Create/publish new roadmap version (preserves existing enrollments) |
| `PUT` | `/admin/days/{day_id}` | Update roadmap day title, type, or topic/resource/problem assignments |
| `POST` / `PUT` | `/admin/topics` / `/admin/topics/{topic_id}` | Create or update syllabus topic |
| `POST` / `PUT` | `/admin/resources` / `/admin/resources/{resource_id}` | Create or update learning resource |
| `POST` / `PUT` | `/admin/problems` / `/admin/problems/{problem_id}` | Create or update catalogue problem metadata & difficulty |
| `GET` | `/admin/audit-logs` | Paginated `codeorbit_content_audit_logs` |

> **Excluded Endpoints:** Web does not call or expose UI for `/contests/*` reminder scheduling endpoints, and does not provide `.md` file upload endpoints (curriculum is seeded via `db/` SQL migrations).
