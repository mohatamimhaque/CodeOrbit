# CodeOrbit — Master Database Schema (`codeorbit_*`)

**Database Engine:** Supabase PostgreSQL 15+  
**SQL Artifacts:** [`db/001_schema.sql`](../../db/001_schema.sql), [`db/002_rls_policies.sql`](../../db/002_rls_policies.sql)  
**Prefix Rule:** Every application-owned table uses the `codeorbit_` prefix.

---

## 1. Design Principles

1. **UUID Primary Keys:** All tables use `UUID DEFAULT gen_random_uuid()` primary keys.
2. **Auth Isolation:** Authentication identities, passwords (none), and 8-digit Email OTP tokens are managed exclusively by Supabase Auth (`auth.users`). Application tables never store OTP codes or passwords.
3. **Shared Content vs. User Isolation:** Roadmap curriculum, topics, resources, problems, and public contests are shared; all user progress, enrollments, notes, bookmarks, revisions, study sessions, and reminders are isolated by `user_id` + PostgreSQL Row Level Security (RLS).
4. **UTC Storage:** All timestamps are stored as `TIMESTAMPTZ` in UTC; clients render in the user's configured `timezone` (default `Asia/Dhaka`).
5. **Sync-Ready Versioning:** User-editable offline-capable entities (`codeorbit_task_progress`, `codeorbit_problem_progress`, `codeorbit_problem_notes`, `codeorbit_revisions`) carry `sync_version` and `updated_at` for Android Room conflict detection.
6. **Zero Redundant Duplication:** Unique resources (153) and problems (720) are stored once in master tables and linked to days via `codeorbit_day_resources` and `codeorbit_day_problems` (supporting both initial learning days and 108 spaced-revision references without duplicating problems).

---

## 2. Entity-Relationship Overview

```mermaid
erDiagram
    AUTH_USERS ||--|| CODEORBIT_PROFILES : "1:1"
    AUTH_USERS ||--|| CODEORBIT_USER_SETTINGS : "1:1"
    AUTH_USERS ||--o{ CODEORBIT_DEVICES : "owns"
    AUTH_USERS ||--o{ CODEORBIT_ROADMAP_ENROLLMENTS : "enrolls"

    CODEORBIT_ROADMAPS ||--o{ CODEORBIT_ROADMAP_VERSIONS : "versions"
    CODEORBIT_ROADMAP_VERSIONS ||--o{ CODEORBIT_ROADMAP_MONTHS : "contains"
    CODEORBIT_ROADMAP_MONTHS ||--o{ CODEORBIT_ROADMAP_DAYS : "contains"
    CODEORBIT_ROADMAP_DAYS ||--o{ CODEORBIT_DAY_TOPICS : "covers"
    CODEORBIT_TOPICS ||--o{ CODEORBIT_DAY_TOPICS : "assigned"
    CODEORBIT_ROADMAP_DAYS ||--o{ CODEORBIT_DAY_RESOURCES : "assigns"
    CODEORBIT_RESOURCES ||--o{ CODEORBIT_DAY_RESOURCES : "linked"
    CODEORBIT_ROADMAP_DAYS ||--o{ CODEORBIT_DAY_PROBLEMS : "assigns"
    CODEORBIT_PROBLEMS ||--o{ CODEORBIT_DAY_PROBLEMS : "linked"
    CODEORBIT_PROBLEMS ||--o{ CODEORBIT_PROBLEM_TOPICS : "tagged"
    CODEORBIT_TOPICS ||--o{ CODEORBIT_PROBLEM_TOPICS : "tags"

    CODEORBIT_ROADMAP_DAYS ||--o{ CODEORBIT_DAILY_TASKS : "defines"
    CODEORBIT_ROADMAP_ENROLLMENTS ||--o{ CODEORBIT_TASK_PROGRESS : "tracks"
    CODEORBIT_DAILY_TASKS ||--o{ CODEORBIT_TASK_PROGRESS : "instantiates"

    CODEORBIT_PROBLEMS ||--o{ CODEORBIT_PROBLEM_PROGRESS : "tracks"
    CODEORBIT_PROBLEMS ||--o{ CODEORBIT_PROBLEM_NOTES : "annotates"
    CODEORBIT_PROBLEMS ||--o{ CODEORBIT_PROBLEM_BOOKMARKS : "bookmarks"
    CODEORBIT_PROBLEMS ||--o{ CODEORBIT_PROBLEM_ATTEMPTS : "logs"
    CODEORBIT_PROBLEMS ||--o{ CODEORBIT_REVISIONS : "schedules"
```

---

## 3. Table Catalog (35 Tables)

### 3.1 Users, Onboarding & Devices
| Table | Purpose | RLS Owner |
|---|---|---|
| `codeorbit_profiles` | User profile, preferences, `onboarding_completed`, `onboarding_completed_at`, `onboarding_current_step`, `profile_setup_completed`, `timezone` (`Asia/Dhaka` default) | `id = auth.uid()` |
| `codeorbit_user_settings` | Theme (`dark`/`light`/`system`), revision intervals `{1,3,7,14,30}`, notification & contest reminder preferences | `user_id = auth.uid()` |
| `codeorbit_devices` | Registered web/Android devices, FCM tokens, app version, last active timestamp | `user_id = auth.uid()` |

### 3.2 Roadmap & Curriculum
| Table | Purpose | Access |
|---|---|---|
| `codeorbit_roadmaps` | Top-level roadmap metadata (`slug`, `title`, `duration_days`, `is_published`, `current_version_id`) | Public read (published) / Admin write |
| `codeorbit_roadmap_versions` | Immutable/versioned snapshots so roadmap updates never break existing user enrollments | Public read (published) / Admin write |
| `codeorbit_roadmap_months` | 9 monthly milestones (`month_number` 1..9) per roadmap version | Public read / Admin write |
| `codeorbit_topics` | 144 serialized DSA syllabus topics (`topic_serial` 1..144, `level_number` 0..10, `level_name`) | Public read / Admin write |
| `codeorbit_roadmap_days` | 270 days (`day_number` 1..270, `day_type`: `'study' | 'revision' | 'assessment'`) | Public read / Admin write |
| `codeorbit_day_topics` | Maps days to topics (with optional `part_label`, e.g., `Part 1/3`) | Public read / Admin write |
| `codeorbit_resources` | 153 deduplicated external learning resources (`youtube_video`, `youtube_playlist`, `website`, `course`, etc.) | Public read / Admin write |
| `codeorbit_day_resources` | 810 ordered assignments linking roadmap days & topics to resources | Public read / Admin write |
| `codeorbit_resource_progress` | Per-user resource completion, save-for-later, bookmark, and personal notes | `user_id = auth.uid()` |
| `codeorbit_roadmap_enrollments` | User enrollments pinned to a `roadmap_version_id`, `start_date`, `status`, `current_day_number` | `user_id = auth.uid()` |
| `codeorbit_daily_tasks` | Canonical task items per day (`study_resource`, `solve_problem`, `revision_problem`) | Public read / Admin write |
| `codeorbit_task_progress` | Per-user, per-enrollment task state (`not_started`, `in_progress`, `completed`, `skipped`, `saved_for_later`), `scheduled_date`, `sync_version` | `user_id = auth.uid()` |

### 3.3 Problem Catalogue & User Progress
| Table | Purpose | Access |
|---|---|---|
| `codeorbit_problems` | 720 unique verified problems (`UNIQUE(platform, external_problem_id)`, `problem_serial` 1..720, `difficulty`) | Public read / Admin write |
| `codeorbit_day_problems` | 828 day-to-problem links (720 initial assignments + 108 spaced-revision references) | Public read / Admin write |
| `codeorbit_problem_topics` | Many-to-many mapping between `codeorbit_problems` and `codeorbit_topics` | Public read / Admin write |
| `codeorbit_problem_progress` | Independent per-user problem status (`not_started`, `attempted`, `solved`, `needs_revision`), timestamps, `time_spent_seconds`, `sync_version` | `user_id = auth.uid()` |
| `codeorbit_problem_notes` | Private categorized Markdown notes (`key_observation`, `algorithmic_approach`, `mistakes`, `edge_cases`, `complexity_analysis`, `alternative_solution`, `revision_notes`), soft delete + `sync_version` | `user_id = auth.uid()` |
| `codeorbit_problem_bookmarks` | Private problem bookmarks with folder support | `user_id = auth.uid()` |
| `codeorbit_problem_attempts` | Chronological attempt history (verdict, language, duration, notes) | `user_id = auth.uid()` |

### 3.4 Spaced Revision
| Table | Purpose | Access |
|---|---|---|
| `codeorbit_revision_rules` | Global default (`{1,3,7,14,30}`) and user/enrollment custom revision intervals | Public read (default) / Owner CRUD |
| `codeorbit_revisions` | Scheduled revision queue referencing original `problem_id` (`pending`, `completed`, `skipped`, `rescheduled`), `due_date`, `sync_version` | `user_id = auth.uid()` |

### 3.5 External Platform Integrations
| Table | Purpose | Access |
|---|---|---|
| `codeorbit_platform_profiles` | Connected LeetCode / Codeforces public handles, cached stats JSONB, ratings, `last_synced_at` | `user_id = auth.uid()` |
| `codeorbit_submissions` | Cached external submissions (`UNIQUE(user_id, platform, external_submission_id)`) | `user_id = auth.uid()` |
| `codeorbit_platform_sync_logs` | Sync health, fetched record counts, and error diagnostics | `user_id = auth.uid()` |

### 3.6 Contests (Android-Only UI, Shared Cloud Persistence)
| Table | Purpose | Access |
|---|---|---|
| `codeorbit_contests` | Discovered upcoming LeetCode / Codeforces contests (`UNIQUE(platform, external_contest_id)`) | Authenticated read / Service/Admin write |
| `codeorbit_contest_registrations` | User registration/participation status (`discovered`, `registered`, `participated`, `missed`, `completed`) & post-contest notes | `user_id = auth.uid()` |
| `codeorbit_reminders` | Scheduled Android participation reminders (`remind_before_minutes`, `remind_at_utc`, `is_active`) | `user_id = auth.uid()` |

### 3.7 Analytics, Study Sessions & Sync
| Table | Purpose | Access |
|---|---|---|
| `codeorbit_study_sessions` | Focused study timer sessions (`active`, `paused`, `completed`, `abandoned`); excludes paused duration from `focused_seconds` | `user_id = auth.uid()` |
| `codeorbit_activity_logs` | Immutable daily event ledger powering GitHub-style heatmap, streaks, and weekly/monthly reports | `user_id = auth.uid()` |
| `codeorbit_sync_logs` | Cross-device offline conflict audit log (`client_version`, `server_version`, `conflict_resolved_by`) | `user_id = auth.uid()` |

### 3.8 Administration & Audit Logs
| Table | Purpose | Access |
|---|---|---|
| `codeorbit_admin_roles` | Role-based admin authorization (`super_admin`, `content_admin`) checked by `codeorbit_is_admin()` | Admin read / Service role manage |
| `codeorbit_content_audit_logs` | Audit trail for admin CRUD modifications to roadmaps, topics, resources, and problems | Admin read / Admin insert |

---

## 4. Database Triggers & Functions

1. **`codeorbit_handle_new_user()`** (`AFTER INSERT ON auth.users`): Automatically inserts baseline `codeorbit_profiles` (`onboarding_completed = FALSE`, `timezone = 'Asia/Dhaka'`) and `codeorbit_user_settings` rows when a user signs up via 8-digit Email OTP.
2. **`codeorbit_set_updated_at()`**: Automatically maintains `updated_at = NOW()` on all mutable tables.
3. **`codeorbit_is_admin(check_user_id UUID)`** (`SECURITY DEFINER`): Checks `codeorbit_admin_roles` safely inside RLS policies without recursive policy evaluation.
4. **`codeorbit_schedule_next_revision()`** / Service-layer hook: When a problem transitions to `'solved'`, spaced revisions at `{1, 3, 7, 14, 30}` days (or user-configured intervals) are generated without duplicating problem rows.
