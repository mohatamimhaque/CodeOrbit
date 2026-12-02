-- ============================================================================
-- CodeOrbit — Supabase PostgreSQL Schema (001_schema.sql)
-- Description: Complete application schema using the `codeorbit_` prefix.
-- Target: Supabase PostgreSQL 15+ (uses auth.users and gen_random_uuid())
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- Shared Trigger Function: Maintain UTC updated_at timestamps
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.codeorbit_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = timezone('utc', now());
    RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. USERS, PROFILES, SETTINGS, DEVICES & ADMIN ROLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.codeorbit_profiles (
    id                          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name                   TEXT,
    username                    TEXT UNIQUE,
    avatar_url                  TEXT,
    bio                         TEXT,
    country                     TEXT,
    experience_level            TEXT CHECK (experience_level IN ('beginner', 'intermediate', 'advanced')),
    learning_goals              TEXT[] NOT NULL DEFAULT '{}',
    preferred_platforms         TEXT[] NOT NULL DEFAULT '{}',
    daily_study_goal_minutes    INTEGER NOT NULL DEFAULT 180 CHECK (daily_study_goal_minutes > 0 AND daily_study_goal_minutes <= 1440),
    preferred_study_days        TEXT[] NOT NULL DEFAULT ARRAY['mon','tue','wed','thu','fri','sat','sun'],
    timezone                    TEXT NOT NULL DEFAULT 'Asia/Dhaka',
    onboarding_completed        BOOLEAN NOT NULL DEFAULT FALSE,
    onboarding_completed_at     TIMESTAMPTZ,
    onboarding_current_step     INTEGER NOT NULL DEFAULT 1 CHECK (onboarding_current_step BETWEEN 1 AND 9),
    profile_setup_completed     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    CONSTRAINT chk_codeorbit_profiles_username_fmt CHECK (
        username IS NULL OR username ~ '^[a-zA-Z0-9_]{3,30}$'
    )
);

DROP INDEX IF EXISTS public.idx_codeorbit_profiles_username;
CREATE UNIQUE INDEX IF NOT EXISTS idx_codeorbit_profiles_username_unique
    ON public.codeorbit_profiles (lower(username))
    WHERE username IS NOT NULL;

CREATE TRIGGER trg_codeorbit_profiles_updated_at
    BEFORE UPDATE ON public.codeorbit_profiles
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_user_settings (
    user_id                         UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    theme                           TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light', 'system')),
    revision_intervals_days         INTEGER[] NOT NULL DEFAULT ARRAY[1, 3, 7, 14, 30],
    notifications_enabled           BOOLEAN NOT NULL DEFAULT TRUE,
    daily_study_reminder_enabled    BOOLEAN NOT NULL DEFAULT TRUE,
    daily_reminder_time             TIME DEFAULT '20:00:00',
    contest_reminders_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
    default_contest_reminder_mins   INTEGER NOT NULL DEFAULT 60 CHECK (default_contest_reminder_mins >= 5),
    email_digest_enabled            BOOLEAN NOT NULL DEFAULT FALSE,
    created_at                      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at                      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_codeorbit_user_settings_updated_at
    BEFORE UPDATE ON public.codeorbit_user_settings
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_devices (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    device_identifier   TEXT NOT NULL,
    device_name         TEXT,
    platform            TEXT NOT NULL CHECK (platform IN ('web', 'android')),
    fcm_token           TEXT,
    app_version         TEXT,
    last_active_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (user_id, device_identifier)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_devices_user_id
    ON public.codeorbit_devices (user_id);

CREATE TRIGGER trg_codeorbit_devices_updated_at
    BEFORE UPDATE ON public.codeorbit_devices
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_admin_roles (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    role        TEXT NOT NULL DEFAULT 'content_admin' CHECK (role IN ('super_admin', 'content_admin')),
    granted_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    granted_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Security-definer helper for RLS policies
CREATE OR REPLACE FUNCTION public.codeorbit_is_admin(check_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.codeorbit_admin_roles ar
        WHERE ar.user_id = check_user_id
    );
$$;

-- Trigger: Automatically provision profile & settings when Supabase Auth creates a user
CREATE OR REPLACE FUNCTION public.codeorbit_handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.codeorbit_profiles (id, full_name, onboarding_completed, onboarding_current_step, timezone)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', NULL),
        FALSE,
        1,
        'Asia/Dhaka'
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.codeorbit_user_settings (user_id)
    VALUES (NEW.id)
    ON CONFLICT (user_id) DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_codeorbit ON auth.users;
CREATE TRIGGER on_auth_user_created_codeorbit
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_handle_new_user();

-- ============================================================================
-- 2. ROADMAP, VERSIONS, MONTHS, TOPICS, DAYS & LEARNING RESOURCES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.codeorbit_roadmaps (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug                TEXT NOT NULL UNIQUE,
    title               TEXT NOT NULL,
    subtitle            TEXT,
    description         TEXT,
    duration_months     INTEGER NOT NULL DEFAULT 9 CHECK (duration_months > 0),
    duration_days       INTEGER NOT NULL DEFAULT 270 CHECK (duration_days > 0),
    daily_hours_target  NUMERIC(4,2) NOT NULL DEFAULT 3.00,
    is_published        BOOLEAN NOT NULL DEFAULT FALSE,
    current_version_id  UUID,
    created_by          UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_codeorbit_roadmaps_updated_at
    BEFORE UPDATE ON public.codeorbit_roadmaps
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_roadmap_versions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_id      UUID NOT NULL REFERENCES public.codeorbit_roadmaps(id) ON DELETE CASCADE,
    version_number  INTEGER NOT NULL CHECK (version_number > 0),
    version_label   TEXT NOT NULL,
    changelog       TEXT,
    is_published    BOOLEAN NOT NULL DEFAULT FALSE,
    published_at    TIMESTAMPTZ,
    total_months    INTEGER NOT NULL DEFAULT 0,
    total_days      INTEGER NOT NULL DEFAULT 0,
    total_topics    INTEGER NOT NULL DEFAULT 0,
    total_problems  INTEGER NOT NULL DEFAULT 0,
    created_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (roadmap_id, version_number)
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_codeorbit_roadmaps_current_version'
    ) THEN
        ALTER TABLE public.codeorbit_roadmaps
            ADD CONSTRAINT fk_codeorbit_roadmaps_current_version
            FOREIGN KEY (current_version_id)
            REFERENCES public.codeorbit_roadmap_versions(id)
            ON DELETE SET NULL;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.codeorbit_roadmap_months (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_version_id  UUID NOT NULL REFERENCES public.codeorbit_roadmap_versions(id) ON DELETE CASCADE,
    month_number        INTEGER NOT NULL CHECK (month_number > 0),
    title               TEXT NOT NULL,
    description         TEXT,
    display_order       INTEGER NOT NULL,
    UNIQUE (roadmap_version_id, month_number)
);

CREATE TABLE IF NOT EXISTS public.codeorbit_topics (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    topic_serial            INTEGER NOT NULL UNIQUE CHECK (topic_serial > 0),
    slug                    TEXT NOT NULL UNIQUE,
    name                    TEXT NOT NULL,
    level_number            INTEGER NOT NULL DEFAULT 0 CHECK (level_number >= 0),
    level_name              TEXT NOT NULL,
    category                TEXT,
    description             TEXT,
    target_problem_count    INTEGER NOT NULL DEFAULT 0,
    display_order           INTEGER NOT NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_topics_level
    ON public.codeorbit_topics (level_number, display_order);

CREATE TRIGGER trg_codeorbit_topics_updated_at
    BEFORE UPDATE ON public.codeorbit_topics
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_roadmap_days (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_version_id  UUID NOT NULL REFERENCES public.codeorbit_roadmap_versions(id) ON DELETE CASCADE,
    month_id            UUID REFERENCES public.codeorbit_roadmap_months(id) ON DELETE SET NULL,
    day_number          INTEGER NOT NULL CHECK (day_number > 0),
    day_type            TEXT NOT NULL DEFAULT 'study' CHECK (day_type IN ('study', 'revision', 'assessment')),
    title               TEXT NOT NULL,
    description         TEXT,
    estimated_minutes   INTEGER NOT NULL DEFAULT 180 CHECK (estimated_minutes > 0),
    display_order       INTEGER NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (roadmap_version_id, day_number)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_roadmap_days_version_day
    ON public.codeorbit_roadmap_days (roadmap_version_id, day_number);

CREATE TRIGGER trg_codeorbit_roadmap_days_updated_at
    BEFORE UPDATE ON public.codeorbit_roadmap_days
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_day_topics (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_day_id  UUID NOT NULL REFERENCES public.codeorbit_roadmap_days(id) ON DELETE CASCADE,
    topic_id        UUID NOT NULL REFERENCES public.codeorbit_topics(id) ON DELETE CASCADE,
    part_label      TEXT,
    display_order   INTEGER NOT NULL DEFAULT 1,
    UNIQUE (roadmap_day_id, topic_id)
);

CREATE TABLE IF NOT EXISTS public.codeorbit_resources (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug                        TEXT NOT NULL UNIQUE,
    title                       TEXT NOT NULL,
    resource_type               TEXT NOT NULL CHECK (resource_type IN (
        'youtube_video', 'youtube_playlist', 'website', 'article', 'course', 'documentation', 'other'
    )),
    url                         TEXT NOT NULL UNIQUE,
    publisher_or_channel        TEXT,
    description                 TEXT,
    estimated_duration_minutes  INTEGER,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_codeorbit_resources_updated_at
    BEFORE UPDATE ON public.codeorbit_resources
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_day_resources (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_day_id  UUID NOT NULL REFERENCES public.codeorbit_roadmap_days(id) ON DELETE CASCADE,
    resource_id     UUID NOT NULL REFERENCES public.codeorbit_resources(id) ON DELETE CASCADE,
    topic_id        UUID REFERENCES public.codeorbit_topics(id) ON DELETE SET NULL,
    display_order   INTEGER NOT NULL DEFAULT 1,
    UNIQUE (roadmap_day_id, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_day_resources_day
    ON public.codeorbit_day_resources (roadmap_day_id, display_order);

CREATE TABLE IF NOT EXISTS public.codeorbit_resource_progress (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    resource_id         UUID NOT NULL REFERENCES public.codeorbit_resources(id) ON DELETE CASCADE,
    status              TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed', 'saved_for_later')),
    is_bookmarked       BOOLEAN NOT NULL DEFAULT FALSE,
    personal_note       TEXT,
    completed_at        TIMESTAMPTZ,
    sync_version        INTEGER NOT NULL DEFAULT 1,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (user_id, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_resource_progress_user
    ON public.codeorbit_resource_progress (user_id, status);

CREATE TRIGGER trg_codeorbit_resource_progress_updated_at
    BEFORE UPDATE ON public.codeorbit_resource_progress
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

-- ============================================================================
-- 3. PROBLEMS, PROBLEM TOPICS, PROGRESS, NOTES, BOOKMARKS & ATTEMPTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.codeorbit_problems (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    problem_serial      INTEGER UNIQUE CHECK (problem_serial > 0),
    platform            TEXT NOT NULL CHECK (platform IN ('leetcode', 'codeforces', 'cses', 'atcoder', 'codechef', 'other')),
    external_problem_id TEXT NOT NULL,
    title               TEXT NOT NULL,
    url                 TEXT NOT NULL,
    difficulty          TEXT NOT NULL CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
    tags                TEXT[] NOT NULL DEFAULT '{}',
    description_ref     TEXT,
    source_collection   TEXT NOT NULL DEFAULT 'nine_month_dsa_curriculum',
    is_verified         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (platform, external_problem_id)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_problems_platform_diff
    ON public.codeorbit_problems (platform, difficulty);
CREATE INDEX IF NOT EXISTS idx_codeorbit_problems_serial
    ON public.codeorbit_problems (problem_serial);

CREATE TRIGGER trg_codeorbit_problems_updated_at
    BEFORE UPDATE ON public.codeorbit_problems
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_day_problems (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_day_id          UUID NOT NULL REFERENCES public.codeorbit_roadmap_days(id) ON DELETE CASCADE,
    problem_id              UUID NOT NULL REFERENCES public.codeorbit_problems(id) ON DELETE CASCADE,
    is_revision_reference   BOOLEAN NOT NULL DEFAULT FALSE,
    display_order           INTEGER NOT NULL DEFAULT 1,
    UNIQUE (roadmap_day_id, problem_id, is_revision_reference)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_day_problems_day
    ON public.codeorbit_day_problems (roadmap_day_id, display_order);

CREATE TABLE IF NOT EXISTS public.codeorbit_problem_topics (
    problem_id  UUID NOT NULL REFERENCES public.codeorbit_problems(id) ON DELETE CASCADE,
    topic_id    UUID NOT NULL REFERENCES public.codeorbit_topics(id) ON DELETE CASCADE,
    PRIMARY KEY (problem_id, topic_id)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_problem_topics_topic
    ON public.codeorbit_problem_topics (topic_id);

CREATE TABLE IF NOT EXISTS public.codeorbit_problem_progress (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    problem_id          UUID NOT NULL REFERENCES public.codeorbit_problems(id) ON DELETE CASCADE,
    status              TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'attempted', 'solved', 'needs_revision')),
    first_attempted_at  TIMESTAMPTZ,
    solved_at           TIMESTAMPTZ,
    time_spent_seconds  INTEGER NOT NULL DEFAULT 0 CHECK (time_spent_seconds >= 0),
    attempt_count       INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    saved_solution_ref  TEXT,
    sync_version        INTEGER NOT NULL DEFAULT 1,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (user_id, problem_id)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_problem_progress_user_status
    ON public.codeorbit_problem_progress (user_id, status);

CREATE TRIGGER trg_codeorbit_problem_progress_updated_at
    BEFORE UPDATE ON public.codeorbit_problem_progress
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_problem_notes (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    problem_id          UUID NOT NULL REFERENCES public.codeorbit_problems(id) ON DELETE CASCADE,
    category            TEXT NOT NULL DEFAULT 'general' CHECK (category IN (
        'key_observation', 'algorithmic_approach', 'mistakes', 'edge_cases',
        'complexity_analysis', 'alternative_solution', 'revision_notes', 'general'
    )),
    title               TEXT,
    content_markdown    TEXT NOT NULL,
    sync_version        INTEGER NOT NULL DEFAULT 1,
    is_deleted          BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_problem_notes_user_prob
    ON public.codeorbit_problem_notes (user_id, problem_id) WHERE is_deleted = FALSE;

CREATE TRIGGER trg_codeorbit_problem_notes_updated_at
    BEFORE UPDATE ON public.codeorbit_problem_notes
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_problem_bookmarks (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    problem_id  UUID NOT NULL REFERENCES public.codeorbit_problems(id) ON DELETE CASCADE,
    folder      TEXT NOT NULL DEFAULT 'default',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (user_id, problem_id)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_problem_bookmarks_user
    ON public.codeorbit_problem_bookmarks (user_id, folder);

CREATE TABLE IF NOT EXISTS public.codeorbit_problem_attempts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    problem_id          UUID NOT NULL REFERENCES public.codeorbit_problems(id) ON DELETE CASCADE,
    verdict             TEXT NOT NULL DEFAULT 'attempted',
    language            TEXT,
    duration_seconds    INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    notes               TEXT,
    attempted_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_problem_attempts_user_prob
    ON public.codeorbit_problem_attempts (user_id, problem_id, attempted_at DESC);

-- ============================================================================
-- 4. ENROLLMENTS, DAILY TASKS & USER TASK PROGRESS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.codeorbit_roadmap_enrollments (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    roadmap_id                  UUID NOT NULL REFERENCES public.codeorbit_roadmaps(id) ON DELETE CASCADE,
    roadmap_version_id          UUID NOT NULL REFERENCES public.codeorbit_roadmap_versions(id) ON DELETE RESTRICT,
    status                      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'abandoned')),
    start_date                  DATE NOT NULL DEFAULT CURRENT_DATE,
    current_day_number          INTEGER NOT NULL DEFAULT 1 CHECK (current_day_number > 0),
    daily_study_goal_minutes    INTEGER NOT NULL DEFAULT 180 CHECK (daily_study_goal_minutes > 0),
    preferred_study_days        TEXT[] NOT NULL DEFAULT ARRAY['mon','tue','wed','thu','fri','sat','sun'],
    timezone                    TEXT NOT NULL DEFAULT 'Asia/Dhaka',
    enrolled_at                 TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    paused_at                   TIMESTAMPTZ,
    completed_at                TIMESTAMPTZ,
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (user_id, roadmap_id, roadmap_version_id)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_enrollments_user_status
    ON public.codeorbit_roadmap_enrollments (user_id, status);

CREATE TRIGGER trg_codeorbit_enrollments_updated_at
    BEFORE UPDATE ON public.codeorbit_roadmap_enrollments
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_daily_tasks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_day_id  UUID NOT NULL REFERENCES public.codeorbit_roadmap_days(id) ON DELETE CASCADE,
    task_type       TEXT NOT NULL CHECK (task_type IN ('study_resource', 'solve_problem', 'revision_problem', 'assessment')),
    resource_id     UUID REFERENCES public.codeorbit_resources(id) ON DELETE CASCADE,
    problem_id      UUID REFERENCES public.codeorbit_problems(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    display_order   INTEGER NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (roadmap_day_id, task_type, display_order)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_daily_tasks_day
    ON public.codeorbit_daily_tasks (roadmap_day_id, display_order);

CREATE TABLE IF NOT EXISTS public.codeorbit_task_progress (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    enrollment_id   UUID NOT NULL REFERENCES public.codeorbit_roadmap_enrollments(id) ON DELETE CASCADE,
    daily_task_id   UUID NOT NULL REFERENCES public.codeorbit_daily_tasks(id) ON DELETE CASCADE,
    status          TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN (
        'not_started', 'in_progress', 'completed', 'skipped', 'saved_for_later'
    )),
    scheduled_date  DATE,
    personal_note   TEXT,
    completed_at    TIMESTAMPTZ,
    sync_version    INTEGER NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (user_id, enrollment_id, daily_task_id)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_task_progress_user_sched
    ON public.codeorbit_task_progress (user_id, enrollment_id, scheduled_date, status);

CREATE TRIGGER trg_codeorbit_task_progress_updated_at
    BEFORE UPDATE ON public.codeorbit_task_progress
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

-- ============================================================================
-- 5. SPACED REVISION RULES & QUEUE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.codeorbit_revision_rules (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    roadmap_id      UUID REFERENCES public.codeorbit_roadmaps(id) ON DELETE CASCADE,
    enrollment_id   UUID REFERENCES public.codeorbit_roadmap_enrollments(id) ON DELETE CASCADE,
    rule_name       TEXT NOT NULL DEFAULT 'Default Spaced Revision',
    intervals_days  INTEGER[] NOT NULL DEFAULT ARRAY[1, 3, 7, 14, 30],
    is_default      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_codeorbit_revision_rules_updated_at
    BEFORE UPDATE ON public.codeorbit_revision_rules
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_revisions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    problem_id      UUID NOT NULL REFERENCES public.codeorbit_problems(id) ON DELETE CASCADE,
    interval_step   INTEGER NOT NULL DEFAULT 1 CHECK (interval_step > 0),
    interval_days   INTEGER NOT NULL CHECK (interval_days > 0),
    due_date        DATE NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'skipped', 'rescheduled')),
    revision_notes  TEXT,
    completed_at    TIMESTAMPTZ,
    sync_version    INTEGER NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (user_id, problem_id, interval_step)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_revisions_user_due
    ON public.codeorbit_revisions (user_id, status, due_date);

CREATE TRIGGER trg_codeorbit_revisions_updated_at
    BEFORE UPDATE ON public.codeorbit_revisions
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

-- ============================================================================
-- 6. EXTERNAL PLATFORM INTEGRATIONS (LEETCODE & CODEFORCES)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.codeorbit_platform_profiles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    platform        TEXT NOT NULL CHECK (platform IN ('leetcode', 'codeforces')),
    handle          TEXT NOT NULL,
    rating          INTEGER,
    max_rating      INTEGER,
    rank_title      TEXT,
    max_rank_title  TEXT,
    total_solved    INTEGER NOT NULL DEFAULT 0,
    easy_solved     INTEGER NOT NULL DEFAULT 0,
    medium_solved   INTEGER NOT NULL DEFAULT 0,
    hard_solved     INTEGER NOT NULL DEFAULT 0,
    profile_data    JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_synced_at  TIMESTAMPTZ,
    sync_status     TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'ok', 'error')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (user_id, platform)
);

CREATE TRIGGER trg_codeorbit_platform_profiles_updated_at
    BEFORE UPDATE ON public.codeorbit_platform_profiles
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_submissions (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    platform                TEXT NOT NULL CHECK (platform IN ('leetcode', 'codeforces')),
    external_submission_id  TEXT NOT NULL,
    problem_id              UUID REFERENCES public.codeorbit_problems(id) ON DELETE SET NULL,
    external_problem_id     TEXT,
    problem_title           TEXT,
    verdict                 TEXT,
    language                TEXT,
    submitted_at            TIMESTAMPTZ,
    raw_payload             JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (user_id, platform, external_submission_id)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_submissions_user_time
    ON public.codeorbit_submissions (user_id, platform, submitted_at DESC);

CREATE TABLE IF NOT EXISTS public.codeorbit_platform_sync_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    platform        TEXT NOT NULL CHECK (platform IN ('leetcode', 'codeforces')),
    status          TEXT NOT NULL CHECK (status IN ('started', 'success', 'failed')),
    records_fetched INTEGER NOT NULL DEFAULT 0,
    error_message   TEXT,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    completed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_platform_sync_logs_user
    ON public.codeorbit_platform_sync_logs (user_id, started_at DESC);

-- ============================================================================
-- 7. CONTESTS & REMINDERS (ANDROID-EXCLUSIVE UI, SHARED CLOUD SYNC)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.codeorbit_contests (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform            TEXT NOT NULL CHECK (platform IN ('leetcode', 'codeforces', 'atcoder', 'codechef')),
    external_contest_id TEXT NOT NULL,
    title               TEXT NOT NULL,
    official_url        TEXT NOT NULL,
    registration_url    TEXT,
    start_time_utc      TIMESTAMPTZ NOT NULL,
    end_time_utc        TIMESTAMPTZ,
    duration_seconds    INTEGER,
    status              TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'running', 'finished')),
    discovered_at       TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (platform, external_contest_id)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_contests_start
    ON public.codeorbit_contests (start_time_utc, platform);

CREATE TRIGGER trg_codeorbit_contests_updated_at
    BEFORE UPDATE ON public.codeorbit_contests
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_contest_registrations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    contest_id          UUID NOT NULL REFERENCES public.codeorbit_contests(id) ON DELETE CASCADE,
    registration_status TEXT NOT NULL DEFAULT 'discovered' CHECK (registration_status IN (
        'discovered', 'registered', 'participated', 'missed', 'completed'
    )),
    post_contest_notes  TEXT,
    registered_at       TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (user_id, contest_id)
);

CREATE TRIGGER trg_codeorbit_contest_registrations_updated_at
    BEFORE UPDATE ON public.codeorbit_contest_registrations
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_reminders (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    contest_id              UUID NOT NULL REFERENCES public.codeorbit_contests(id) ON DELETE CASCADE,
    remind_before_minutes   INTEGER CHECK (remind_before_minutes IS NULL OR remind_before_minutes > 0),
    remind_at_utc           TIMESTAMPTZ NOT NULL,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    is_triggered            BOOLEAN NOT NULL DEFAULT FALSE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_reminders_user_active
    ON public.codeorbit_reminders (user_id, is_active, remind_at_utc);

CREATE TRIGGER trg_codeorbit_reminders_updated_at
    BEFORE UPDATE ON public.codeorbit_reminders
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

-- ============================================================================
-- 8. STUDY SESSIONS, ACTIVITY HEATMAP LOGS & OFFLINE SYNC LOGS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.codeorbit_study_sessions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    enrollment_id   UUID REFERENCES public.codeorbit_roadmap_enrollments(id) ON DELETE SET NULL,
    topic_id        UUID REFERENCES public.codeorbit_topics(id) ON DELETE SET NULL,
    problem_id      UUID REFERENCES public.codeorbit_problems(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'abandoned')),
    started_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    last_resumed_at TIMESTAMPTZ DEFAULT timezone('utc', now()),
    ended_at        TIMESTAMPTZ,
    focused_seconds INTEGER NOT NULL DEFAULT 0 CHECK (focused_seconds >= 0),
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_study_sessions_user_time
    ON public.codeorbit_study_sessions (user_id, started_at DESC);

CREATE TRIGGER trg_codeorbit_study_sessions_updated_at
    BEFORE UPDATE ON public.codeorbit_study_sessions
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

CREATE TABLE IF NOT EXISTS public.codeorbit_activity_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    activity_date   DATE NOT NULL,
    activity_type   TEXT NOT NULL CHECK (activity_type IN (
        'problem_solved', 'task_completed', 'resource_completed', 'revision_completed', 'study_session'
    )),
    reference_id    UUID,
    topic_id        UUID REFERENCES public.codeorbit_topics(id) ON DELETE SET NULL,
    points          INTEGER NOT NULL DEFAULT 1,
    metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_activity_logs_user_date
    ON public.codeorbit_activity_logs (user_id, activity_date DESC);

CREATE TABLE IF NOT EXISTS public.codeorbit_sync_logs (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    device_id               UUID REFERENCES public.codeorbit_devices(id) ON DELETE SET NULL,
    entity_type             TEXT NOT NULL,
    entity_id               UUID NOT NULL,
    operation               TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete')),
    client_version          INTEGER,
    server_version          INTEGER,
    conflict_resolved_by    TEXT,
    synced_at               TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_sync_logs_user_time
    ON public.codeorbit_sync_logs (user_id, synced_at DESC);

-- ============================================================================
-- 9. ADMINISTRATIVE AUDIT LOGS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.codeorbit_content_audit_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_user_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    action          TEXT NOT NULL,
    entity_type     TEXT NOT NULL,
    entity_id       UUID,
    changes         JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_content_audit_logs_time
    ON public.codeorbit_content_audit_logs (created_at DESC);
