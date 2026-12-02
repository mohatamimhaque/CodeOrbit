# CodeOrbit — Supabase Database Schema & Seed Data (`db/`)

This folder contains the **Supabase-compatible PostgreSQL schema**, **Row Level Security (RLS) policies**, and **real uploaded curriculum seed SQL** parsed directly from [`nine_month_dsa_curriculum_600plus_problems.md`](../nine_month_dsa_curriculum_600plus_problems.md).

## Automated Upload Script

You can run the bundled Python uploader from the repository root (it reads `env.local` and executes `001`–`005` in order, using direct PostgreSQL via `psycopg` or Supabase Management API if `SUPABASE_ACCESS_TOKEN` is set):

```bash
python db/upload_sql.py
```

## Files & Execution Order

Run these files in order via the **Supabase Dashboard SQL Editor** or `psql` / Supabase CLI:

1. [`001_schema.sql`](./001_schema.sql) — Creates extensions, helper triggers (`codeorbit_handle_new_user`, `codeorbit_set_updated_at`, `codeorbit_is_admin`), all 35 `codeorbit_*` tables, foreign keys, check constraints, and indexes.
2. [`002_rls_policies.sql`](./002_rls_policies.sql) — Enables Row Level Security on every `codeorbit_*` table, creates owner-isolation and admin-write policies, and provisions the `codeorbit-avatars` Storage bucket.
3. [`003_seed_roadmap_topics_resources.sql`](./003_seed_roadmap_topics_resources.sql) — Inserts the initial roadmap (*DSA + Competitive Programming — 9 Months*), Version 1, 9 Months, all **144** syllabus topics, all **153** unique verified learning resources, and the default `{1,3,7,14,30}` spaced revision rule.
4. [`004_seed_problems.sql`](./004_seed_problems.sql) — Inserts all **720** unique verified practice problems (625 LeetCode, 70 CSES, 19 Codeforces, 6 AtCoder) and topic mappings.
5. [`005_seed_days_and_tasks.sql`](./005_seed_days_and_tasks.sql) — Inserts all **270** roadmap days (225 study, 36 spaced revision, 9 monthly assessments), **225** day-topic links, **810** day-resource assignments, **828** day-problem links (720 new + 108 spaced-revision references), and canonical **1,638** daily task items.

---

## Verification Queries

After executing all 5 scripts, run the following query in Supabase SQL Editor to confirm exact seeded counts:

```sql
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
    (SELECT COUNT(*) FROM public.codeorbit_daily_tasks) AS daily_tasks;
```

Expected counts:
- `roadmaps`: `1`
- `versions`: `1`
- `months`: `9`
- `topics`: `144`
- `unique_resources`: `153`
- `unique_problems`: `720`
- `days`: `270`
- `day_topic_links`: `225`
- `day_resource_links`: `810`
- `day_problem_links`: `828` (`720` new + `108` revision references)
- `daily_tasks`: `1638` (`810` resource tasks + `720` solve problem tasks + `108` revision problem tasks)

---

## Supabase 8-Digit Email OTP Setup Reminder

Per [`docs/shared/auth-otp.md`](../docs/shared/auth-otp.md):
1. In **Supabase Dashboard -> Authentication -> Providers -> Email**, set **Email OTP Length** to **`8`**.
2. Update Email Templates to display `{{ .Token }}` instead of relying on magic links.
3. Grant initial admin access to your admin account by inserting their `auth.users.id` into `public.codeorbit_admin_roles`:
   ```sql
   INSERT INTO public.codeorbit_admin_roles (user_id, role)
   VALUES ('<your-auth-user-uuid>', 'super_admin');
   ```
