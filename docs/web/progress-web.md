# CodeOrbit — Web Application Implementation Progress

**Status:** Documentation Complete — Ready for Frontend Implementation  
**Stack:** React.js + TypeScript + Vite + Tailwind CSS + shadcn/ui + TanStack Query + Supabase JS

---

## Milestone Checklist

### Phase 1: Project Scaffold & Design System
- [ ] Initialize Vite + React + TypeScript project in `web/`
- [ ] Configure Tailwind CSS + shadcn/ui + Midnight Aurora Dark/Light CSS tokens
- [ ] Load `Inter`, `JetBrains Mono`, and Google Material Symbols
- [ ] Build `AppShell` (10-item collapsible sidebar, top bar, theme switcher, active study session pill) and branded `OrbitLoader` loading icon component

### Phase 2: Passwordless 8-Digit OTP Auth & Onboarding
- [ ] Implement `/login` email submission + single accessible 8-digit numeric OTP cell input (no 6-digit support)
- [ ] Implement paste handling, 60s resend cooldown, expired/invalid/network error UI
- [ ] Implement post-login routing guard querying `GET /api/v1/users/me/onboarding`
- [ ] Build 9-step resumable Onboarding Wizard (`/onboarding`) with step persistence & atomic completion
- [ ] Verify real 8-digit OTP email delivery and login -> onboarding -> dashboard flow

### Phase 3: Core Learning Dashboard & Roadmap
- [ ] Build Main Dashboard (`/dashboard`) with Today's Day, completion ring, streak badges, due revisions, and recent activity
- [ ] Build Roadmap Explorer (`/roadmap`) with 9-Month / 270-Day / 144-Topic navigation & enrollment controls
- [ ] Implement Missed-Task Recovery Schedule drawer
- [ ] Implement Daily Tasks (`/tasks`) with independent completion states for learning resources vs. problems

### Phase 4: Problem Catalogue, Notes & Spaced Revision
- [ ] Build Problem Catalogue (`/problems`) with search, multi-filter bar, pagination, and bookmark toggles
- [ ] Build Problem Detail (`/problems/:id`) with status tracker, attempt history, and categorized Markdown note editor
- [ ] Build Spaced Revision Queue (`/revision`) with Due Today, Overdue, Upcoming, Completed tabs & retention charts

### Phase 5: Analytics, External Profiles & Settings
- [ ] Build Analytics Dashboard (`/analytics`) with GitHub-style activity heatmap, multi-factor Topic Mastery, and Weekly/Monthly reports
- [ ] Build LeetCode Profile (`/integrations/leetcode`) and Codeforces Profile (`/integrations/codeforces`) views
- [ ] Build Study Sessions (`/study-sessions`) stopwatch with pause/resume time isolation
- [ ] Build Profile & Settings (`/settings`) including verified email change and account deletion modal
- [ ] Enable selective Supabase Realtime subscriptions for instant Android-to-Web sync

### Phase 6: Admin Panel & Content Management
- [ ] Build `/admin` Roadmaps & Versions management console
- [ ] Build Day, Topic, Resource, and Problem CRUD editors (no `.md` upload)
- [ ] Build Content Audit Log viewer (`codeorbit_content_audit_logs`)

### Phase 7: Verification & QA
- [ ] Verify Web has zero contest notification/reminder UI or workers
- [ ] Verify cross-platform onboarding & profile sync with Android
- [ ] Verify Lighthouse Accessibility >= 95 and production build deployment to Vercel
