# CodeOrbit — Curriculum Database Schema & Seed Pipeline

**Curriculum Source:** [`nine_month_dsa_curriculum_600plus_problems.md`](../../nine_month_dsa_curriculum_600plus_problems.md)  
**Target:** Supabase PostgreSQL (`db/001_schema.sql`, `db/003_*.sql` – `db/005_*.sql`)  
**Policy:** Administrators do **not** upload `.md` files through the web UI or backend APIs. The curriculum is structured directly in the Supabase database from the verified Markdown source via SQL schema/seed migrations, and ongoing edits are performed by authorized admins via standard database-backed Admin Content CRUD APIs.

---

## 1. Curriculum-to-Database Mapping

| Source Section in `nine_month_dsa_curriculum_600plus_problems.md` | Normalized Database Table(s) | Seeded Count |
|---|---|---|
| Document Title, Subtitle & Overview | `codeorbit_roadmaps` + `codeorbit_roadmap_versions` | `1` roadmap, `1` version (`v1.0.0`) |
| 9-Month Structure (30 days per month) | `codeorbit_roadmap_months` | `9` months |
| `## Complete 144-Topic DSA Syllabus` -> `### Level 0..10` -> `- **[NNN]** Topic (K problems)` | `codeorbit_topics` (`topic_serial`, `level_number`, `level_name`, `target_problem_count`) | `144` topics |
| `## 270-Day Daily Study Schedule` -> `### Day NNN` + `**Topic:**` | `codeorbit_roadmap_days` (`day_type`: `'study' | 'revision' | 'assessment'`) + `codeorbit_day_topics` (`part_label`) | `270` days (`225` study, `36` revision, `9` assessment), `225` day-topic links |
| `**Resources**` -> `- [Title (Publisher)](URL)` | `codeorbit_resources` (deduplicated by `url`) + `codeorbit_day_resources` | `153` unique resources, `810` day-resource links |
| `**Practice Problems**` -> `N. [Problem NNN: Title (Platform ID)](URL) \| Difficulty` | `codeorbit_problems` (`UNIQUE(platform, external_problem_id)`) + `codeorbit_problem_topics` | `720` unique problems (`625` LeetCode, `70` CSES, `19` Codeforces, `6` AtCoder), `657` topic mappings |
| `N. [Revision: Problem NNN - Title (Platform ID)](URL) \| Difficulty` | `codeorbit_day_problems` (`is_revision_reference = TRUE`) referencing existing `codeorbit_problems` | `828` total day-problem links (`720` new + `108` revision references) |
| Daily Study & Problem Tasks | `codeorbit_daily_tasks` (`study_resource`, `solve_problem`, `revision_problem`, `assessment`) | `1,638` canonical tasks |
| Weekly Spaced Revision Default | `codeorbit_revision_rules` (`intervals_days = '{1,3,7,14,30}'`) | `1` global default rule |

---

## 2. Admin Content Management (Post-Seed)

Rather than uploading `.md` files at runtime:
1. Initial and major curriculum loads are applied cleanly via versioned SQL migrations in `db/`.
2. Authorized administrators (`codeorbit_admin_roles`) manage published roadmaps, versions, days, topics, resources, and problems directly via REST CRUD endpoints (`/api/v1/admin/*`).
3. Creating a new `codeorbit_roadmap_versions` row lets admins update the curriculum for new enrollments while preserving existing users' `roadmap_version_id` and progress.
4. Every administrative modification is recorded in `codeorbit_content_audit_logs`.
