-- ============================================================================
-- CodeOrbit — Supabase Row Level Security (002_rls_policies.sql)
-- Description: Grants role privileges on codeorbit_* tables, enables RLS on
--              every codeorbit_* table, and enforces strict multi-user
--              isolation while allowing read access to published shared
--              curriculum and admin-only curriculum writes.
-- ============================================================================

-- 0. Grant Supabase role privileges on all codeorbit_* tables
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.codeorbit_is_admin(UUID) TO authenticated, service_role;

DO $$
DECLARE
    tbl RECORD;
BEGIN
    FOR tbl IN
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public' AND tablename LIKE 'codeorbit_%'
    LOOP
        EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', tbl.tablename);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', tbl.tablename);
    END LOOP;
END $$;

-- 1. Enable RLS on ALL application-owned tables
ALTER TABLE public.codeorbit_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_admin_roles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.codeorbit_roadmaps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_roadmap_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_roadmap_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_roadmap_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_day_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_day_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_resource_progress ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.codeorbit_problems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_day_problems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_problem_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_problem_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_problem_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_problem_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_problem_attempts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.codeorbit_roadmap_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_daily_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_task_progress ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.codeorbit_revision_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_revisions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.codeorbit_platform_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_platform_sync_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.codeorbit_contests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_contest_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_reminders ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.codeorbit_study_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codeorbit_sync_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.codeorbit_content_audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 2. USER-OWNED TABLES (Strict owner isolation via auth.uid())
-- ============================================================================

-- Profiles (id = auth.uid())
DROP POLICY IF EXISTS "profiles_select_own" ON public.codeorbit_profiles;
CREATE POLICY "profiles_select_own" ON public.codeorbit_profiles
    FOR SELECT TO authenticated USING (id = auth.uid());

DROP POLICY IF EXISTS "profiles_insert_own" ON public.codeorbit_profiles;
CREATE POLICY "profiles_insert_own" ON public.codeorbit_profiles
    FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "profiles_update_own" ON public.codeorbit_profiles;
CREATE POLICY "profiles_update_own" ON public.codeorbit_profiles
    FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- User Settings
DROP POLICY IF EXISTS "user_settings_all_own" ON public.codeorbit_user_settings;
CREATE POLICY "user_settings_all_own" ON public.codeorbit_user_settings
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Devices
DROP POLICY IF EXISTS "devices_all_own" ON public.codeorbit_devices;
CREATE POLICY "devices_all_own" ON public.codeorbit_devices
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Resource Progress
DROP POLICY IF EXISTS "resource_progress_all_own" ON public.codeorbit_resource_progress;
CREATE POLICY "resource_progress_all_own" ON public.codeorbit_resource_progress
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Problem Progress, Notes, Bookmarks, Attempts
DROP POLICY IF EXISTS "problem_progress_all_own" ON public.codeorbit_problem_progress;
CREATE POLICY "problem_progress_all_own" ON public.codeorbit_problem_progress
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "problem_notes_all_own" ON public.codeorbit_problem_notes;
CREATE POLICY "problem_notes_all_own" ON public.codeorbit_problem_notes
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "problem_bookmarks_all_own" ON public.codeorbit_problem_bookmarks;
CREATE POLICY "problem_bookmarks_all_own" ON public.codeorbit_problem_bookmarks
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "problem_attempts_all_own" ON public.codeorbit_problem_attempts;
CREATE POLICY "problem_attempts_all_own" ON public.codeorbit_problem_attempts
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Roadmap Enrollments & Task Progress
DROP POLICY IF EXISTS "enrollments_all_own" ON public.codeorbit_roadmap_enrollments;
CREATE POLICY "enrollments_all_own" ON public.codeorbit_roadmap_enrollments
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "task_progress_all_own" ON public.codeorbit_task_progress;
CREATE POLICY "task_progress_all_own" ON public.codeorbit_task_progress
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Revision Rules (default rules readable by all authenticated; user rules owned)
DROP POLICY IF EXISTS "revision_rules_select" ON public.codeorbit_revision_rules;
CREATE POLICY "revision_rules_select" ON public.codeorbit_revision_rules
    FOR SELECT TO authenticated USING (is_default = TRUE OR user_id = auth.uid());

DROP POLICY IF EXISTS "revision_rules_write_own" ON public.codeorbit_revision_rules;
CREATE POLICY "revision_rules_write_own" ON public.codeorbit_revision_rules
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Revisions
DROP POLICY IF EXISTS "revisions_all_own" ON public.codeorbit_revisions;
CREATE POLICY "revisions_all_own" ON public.codeorbit_revisions
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- External Platform Profiles, Submissions & Sync Logs
DROP POLICY IF EXISTS "platform_profiles_all_own" ON public.codeorbit_platform_profiles;
CREATE POLICY "platform_profiles_all_own" ON public.codeorbit_platform_profiles
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "submissions_all_own" ON public.codeorbit_submissions;
CREATE POLICY "submissions_all_own" ON public.codeorbit_submissions
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "platform_sync_logs_all_own" ON public.codeorbit_platform_sync_logs;
CREATE POLICY "platform_sync_logs_all_own" ON public.codeorbit_platform_sync_logs
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Contest Registrations & Reminders (User-owned)
DROP POLICY IF EXISTS "contest_regs_all_own" ON public.codeorbit_contest_registrations;
CREATE POLICY "contest_regs_all_own" ON public.codeorbit_contest_registrations
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "reminders_all_own" ON public.codeorbit_reminders;
CREATE POLICY "reminders_all_own" ON public.codeorbit_reminders
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Study Sessions, Activity Logs & Sync Logs
DROP POLICY IF EXISTS "study_sessions_all_own" ON public.codeorbit_study_sessions;
CREATE POLICY "study_sessions_all_own" ON public.codeorbit_study_sessions
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "activity_logs_all_own" ON public.codeorbit_activity_logs;
CREATE POLICY "activity_logs_all_own" ON public.codeorbit_activity_logs
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "sync_logs_select_own" ON public.codeorbit_sync_logs;
CREATE POLICY "sync_logs_select_own" ON public.codeorbit_sync_logs
    FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "sync_logs_insert_own" ON public.codeorbit_sync_logs;
CREATE POLICY "sync_logs_insert_own" ON public.codeorbit_sync_logs
    FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- ============================================================================
-- 3. SHARED CURRICULUM & CONTEST TABLES (Authenticated Read, Admin Write)
-- ============================================================================

DROP POLICY IF EXISTS "roadmaps_read_published" ON public.codeorbit_roadmaps;
CREATE POLICY "roadmaps_read_published" ON public.codeorbit_roadmaps
    FOR SELECT TO authenticated USING (is_published = TRUE OR public.codeorbit_is_admin());

DROP POLICY IF EXISTS "roadmaps_admin_write" ON public.codeorbit_roadmaps;
CREATE POLICY "roadmaps_admin_write" ON public.codeorbit_roadmaps
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "roadmap_versions_read" ON public.codeorbit_roadmap_versions;
CREATE POLICY "roadmap_versions_read" ON public.codeorbit_roadmap_versions
    FOR SELECT TO authenticated USING (is_published = TRUE OR public.codeorbit_is_admin());

DROP POLICY IF EXISTS "roadmap_versions_admin_write" ON public.codeorbit_roadmap_versions;
CREATE POLICY "roadmap_versions_admin_write" ON public.codeorbit_roadmap_versions
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "roadmap_months_read" ON public.codeorbit_roadmap_months;
CREATE POLICY "roadmap_months_read" ON public.codeorbit_roadmap_months
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "roadmap_months_admin_write" ON public.codeorbit_roadmap_months;
CREATE POLICY "roadmap_months_admin_write" ON public.codeorbit_roadmap_months
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "topics_read" ON public.codeorbit_topics;
CREATE POLICY "topics_read" ON public.codeorbit_topics
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "topics_admin_write" ON public.codeorbit_topics;
CREATE POLICY "topics_admin_write" ON public.codeorbit_topics
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "roadmap_days_read" ON public.codeorbit_roadmap_days;
CREATE POLICY "roadmap_days_read" ON public.codeorbit_roadmap_days
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "roadmap_days_admin_write" ON public.codeorbit_roadmap_days;
CREATE POLICY "roadmap_days_admin_write" ON public.codeorbit_roadmap_days
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "day_topics_read" ON public.codeorbit_day_topics;
CREATE POLICY "day_topics_read" ON public.codeorbit_day_topics
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "day_topics_admin_write" ON public.codeorbit_day_topics;
CREATE POLICY "day_topics_admin_write" ON public.codeorbit_day_topics
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "resources_read" ON public.codeorbit_resources;
CREATE POLICY "resources_read" ON public.codeorbit_resources
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "resources_admin_write" ON public.codeorbit_resources;
CREATE POLICY "resources_admin_write" ON public.codeorbit_resources
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "day_resources_read" ON public.codeorbit_day_resources;
CREATE POLICY "day_resources_read" ON public.codeorbit_day_resources
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "day_resources_admin_write" ON public.codeorbit_day_resources;
CREATE POLICY "day_resources_admin_write" ON public.codeorbit_day_resources
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "problems_read" ON public.codeorbit_problems;
CREATE POLICY "problems_read" ON public.codeorbit_problems
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "problems_admin_write" ON public.codeorbit_problems;
CREATE POLICY "problems_admin_write" ON public.codeorbit_problems
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "day_problems_read" ON public.codeorbit_day_problems;
CREATE POLICY "day_problems_read" ON public.codeorbit_day_problems
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "day_problems_admin_write" ON public.codeorbit_day_problems;
CREATE POLICY "day_problems_admin_write" ON public.codeorbit_day_problems
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "problem_topics_read" ON public.codeorbit_problem_topics;
CREATE POLICY "problem_topics_read" ON public.codeorbit_problem_topics
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "problem_topics_admin_write" ON public.codeorbit_problem_topics;
CREATE POLICY "problem_topics_admin_write" ON public.codeorbit_problem_topics
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "daily_tasks_read" ON public.codeorbit_daily_tasks;
CREATE POLICY "daily_tasks_read" ON public.codeorbit_daily_tasks
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "daily_tasks_admin_write" ON public.codeorbit_daily_tasks;
CREATE POLICY "daily_tasks_admin_write" ON public.codeorbit_daily_tasks
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

DROP POLICY IF EXISTS "contests_read" ON public.codeorbit_contests;
CREATE POLICY "contests_read" ON public.codeorbit_contests
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "contests_admin_write" ON public.codeorbit_contests;
CREATE POLICY "contests_admin_write" ON public.codeorbit_contests
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

-- ============================================================================
-- 4. ADMIN & AUDIT TABLES (Admin-Only Access)
-- ============================================================================

DROP POLICY IF EXISTS "admin_roles_read_own_or_admin" ON public.codeorbit_admin_roles;
CREATE POLICY "admin_roles_read_own_or_admin" ON public.codeorbit_admin_roles
    FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.codeorbit_is_admin());

DROP POLICY IF EXISTS "content_audit_logs_admin" ON public.codeorbit_content_audit_logs;
CREATE POLICY "content_audit_logs_admin" ON public.codeorbit_content_audit_logs
    FOR ALL TO authenticated USING (public.codeorbit_is_admin()) WITH CHECK (public.codeorbit_is_admin());

-- ============================================================================
-- 5. SUPABASE STORAGE BUCKET (Optional Profile Avatars)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('codeorbit-avatars', 'codeorbit-avatars', TRUE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
CREATE POLICY "avatars_public_read" ON storage.objects
    FOR SELECT USING (bucket_id = 'codeorbit-avatars');

DROP POLICY IF EXISTS "avatars_owner_upload" ON storage.objects;
CREATE POLICY "avatars_owner_upload" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'codeorbit-avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatars_owner_update" ON storage.objects;
CREATE POLICY "avatars_owner_update" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id = 'codeorbit-avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatars_owner_delete" ON storage.objects;
CREATE POLICY "avatars_owner_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'codeorbit-avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

NOTIFY pgrst, 'reload schema';
