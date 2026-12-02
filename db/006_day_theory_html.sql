-- ============================================================================
-- CodeOrbit — Theoretical HTML Resources per Roadmap Day (006_day_theory_html.sql)
-- Creates `codeorbit_day_theory_articles` table, index, updated_at trigger,
-- grants, and Row Level Security policies.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.codeorbit_day_theory_articles (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_day_id    UUID NOT NULL REFERENCES public.codeorbit_roadmap_days(id) ON DELETE CASCADE,
    slug              TEXT NOT NULL,
    title             TEXT NOT NULL,
    summary           TEXT,
    content_html      TEXT NOT NULL,
    estimated_minutes INTEGER NOT NULL DEFAULT 15,
    display_order     INTEGER NOT NULL DEFAULT 1,
    is_published      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (roadmap_day_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_codeorbit_day_theory_day
    ON public.codeorbit_day_theory_articles (roadmap_day_id, display_order);

DROP TRIGGER IF EXISTS trg_codeorbit_day_theory_articles_updated_at ON public.codeorbit_day_theory_articles;
CREATE TRIGGER trg_codeorbit_day_theory_articles_updated_at
    BEFORE UPDATE ON public.codeorbit_day_theory_articles
    FOR EACH ROW EXECUTE FUNCTION public.codeorbit_set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.codeorbit_day_theory_articles TO authenticated;
GRANT ALL ON TABLE public.codeorbit_day_theory_articles TO service_role;

ALTER TABLE public.codeorbit_day_theory_articles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "day_theory_articles_select" ON public.codeorbit_day_theory_articles;
CREATE POLICY "day_theory_articles_select" ON public.codeorbit_day_theory_articles
    FOR SELECT TO authenticated
    USING (is_published = TRUE OR public.codeorbit_is_admin());

DROP POLICY IF EXISTS "day_theory_articles_admin_write" ON public.codeorbit_day_theory_articles;
CREATE POLICY "day_theory_articles_admin_write" ON public.codeorbit_day_theory_articles
    FOR ALL TO authenticated
    USING (public.codeorbit_is_admin())
    WITH CHECK (public.codeorbit_is_admin());

COMMIT;
