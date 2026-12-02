# CodeOrbit — Web Application Product Requirements Document (PRD)

**Platform:** Web Application (Desktop & Responsive Browser)  
**Frontend Stack:** React.js + TypeScript + Vite  
**Backend & Auth:** FastAPI + Supabase Auth (8-digit Email OTP) + Supabase PostgreSQL  
**Document Version:** 1.0

---

## 1. Web Application Scope & Responsibilities

The CodeOrbit Web Application is the primary learning, analytics, roadmap management, and administrative content management interface.

### Included Capabilities
1. **Passwordless 8-Digit Email OTP Authentication:** Exclusive 8-digit numeric email OTP login/signup via Supabase Auth (no passwords, no 6-digit OTP).
2. **First-Time Onboarding Wizard (9 Steps) & Returning-User Routing:** Database-persisted onboarding detection (`onboarding_completed`), seamless step resumption, and direct dashboard entry for returning users.
3. **Editable User Profile & Settings:** Full profile/preference updates anytime without resetting onboarding or roadmap progress, verified email change, and explicit account deletion.
4. **Main Learning Dashboard:** Today's roadmap day, topics, resources, problems, daily/overall completion %, due revisions, study streak, upcoming milestones, and recent activity.
5. **Database-Native Roadmap Explorer & Enrollment:** Browse published roadmaps (initial: *DSA + Competitive Programming — 9 Months*, 144 topics, 270 days, 720 problems), enroll with custom start date, pause/resume, version isolation, and missed-task recovery schedule suggestions.
6. **Daily Tasks & Independent Resource Completion:** Separate states for watching videos/reading articles (`not_started`, `in_progress`, `completed`, `skipped`, `saved_for_later`) vs. solving problems.
7. **Problem Catalogue, Tracker & Private Markdown Notes:** Search/filter 720+ problems by title, platform, difficulty, topic, status, roadmap day, solved date, bookmarks, revision due date; dedicated problem detail view with categorized Markdown notes (`Key Observation`, `Algorithmic Approach`, `Mistakes`, `Edge Cases`, `Complexity Analysis`, `Alternative Solution`, `Revision Notes`).
8. **Spaced Revision Queue & Analytics:** Due Today, Overdue, Upcoming, Completed tabs; configurable `{1, 3, 7, 14, 30}`-day intervals; retention analytics.
9. **LeetCode & Codeforces Profile Dashboards:** Public handle connection, ratings, rank history, difficulty breakdown, recent submissions, and graceful error/cache states.
10. **Analytics, GitHub-Style Heatmap & Study Sessions:** Multi-factor Topic Mastery, activity heatmap, weekly/monthly comparison reports, and focused study timer (excluding paused time).
11. **Admin Panel & Content Management (Web Exclusive Admin UX):** Restricted to `codeorbit_admin_roles`; manage published roadmaps, versions, days, topics, resources, and problems directly in the database (initial curriculum is seeded via SQL from `nine_month_dsa_curriculum_600plus_problems.md`, with no runtime `.md` file upload) and inspect audit logs.

### Explicitly Excluded from Web
- **Contest Discovery Notifications & Participation Reminders:** Per PRD §3.1, §12.1, and §12.5, contest discovery scheduling and local contest participation reminders are **Android-only features** and must **not** be implemented on Web.

---

## 2. Web User Journeys

### 2.1 Auth & Onboarding Routing
1. User enters email -> receives **8-digit numeric OTP** -> enters code in single accessible 8-cell input.
2. Web calls `GET /api/v1/users/me/onboarding`:
   - `onboarding_completed = false` -> Redirect to `/onboarding` at `onboarding_current_step` (Steps 1–9: Welcome, Personal Profile, Learning Goals, Experience Level, Preferred Platforms, Daily Study Goal, Roadmap Selection, Schedule Configuration, Summary & Complete).
   - `onboarding_completed = true` -> Redirect directly to `/dashboard`.

### 2.2 Daily Study & Problem Workflow
1. Open `/dashboard` -> view Day `N` topics, learning resources, and assigned problems.
2. Start focused Study Session timer from top bar or `/study-sessions`.
3. Open external resource -> mark resource completed independently of problems.
4. Open `/problems/:id` -> solve on LeetCode/Codeforces/CSES/AtCoder -> mark `Solved` (automatically schedules spaced revisions) -> write structured Markdown notes.

### 2.3 Admin Content Management Workflow
1. Admin opens `/admin`.
2. Selects an existing roadmap (e.g., *DSA + Competitive Programming — 9 Months*) or creates a new roadmap version (`codeorbit_roadmap_versions`) so existing user enrollments are unaffected.
3. Edits or adds days, topics, learning resources, or practice problems directly via structured forms (no `.md` file upload required).
4. Publishes changes and reviews audit history in `codeorbit_content_audit_logs`.

---

## 3. Web Acceptance Criteria

- Only 8-digit numeric OTP input exists; paste of 8 digits works seamlessly; resend cooldown enforced.
- Onboarding completed on Web is immediately recognized on Android (and vice versa).
- Editing profile in `/settings` never forces onboarding again or wipes progress.
- No contest notification/reminder UI or scheduler exists in the Web codebase.
- All user-private pages enforce authenticated session + RLS isolation.
