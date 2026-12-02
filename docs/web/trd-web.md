# CodeOrbit — Web Application Technical Requirements Document (TRD)

**Frontend Stack:** React.js 18+, TypeScript 5+, Vite  
**UI & Styling:** Tailwind CSS, shadcn/ui, Google Material Symbols, Framer Motion, Recharts  
**State, Routing & Forms:** TanStack Query v5, React Router v6, React Hook Form, Zod  
**Auth & Realtime:** `@supabase/supabase-js` (Supabase Auth 8-digit OTP + selective Realtime)  
**Deployment:** Vercel

---

## 1. Web Architecture & Directory Layout

```text
web/
├── src/
│   ├── app/
│   │   ├── router.tsx              # ProtectedRoute, OnboardingGuard, AdminGuard
│   │   ├── providers.tsx           # QueryClientProvider, AuthProvider, ThemeProvider
│   │   └── layout/                 # AppShell (Sidebar + TopBar + Active Study Timer Pill)
│   ├── lib/
│   │   ├── supabase.ts             # Supabase client (ANON key only; never service-role)
│   │   ├── api-client.ts           # Fetch/Axios wrapper injecting Supabase Bearer JWT
│   │   └── timezone.ts             # Intl.DateTimeFormat helpers defaulting to Asia/Dhaka
│   ├── features/
│   │   ├── auth/                   # Email entry, 8-digit OTP cell input, cooldown timer
│   │   ├── onboarding/             # 9-step resumable wizard
│   │   ├── dashboard/              # Today's overview, streaks, milestones
│   │   ├── roadmap/                # Month/Day tree, enrollment, recovery schedule modal
│   │   ├── daily-tasks/            # Task states & independent resource completion
│   │   ├── problems/               # Catalogue filters, detail page, Markdown notes, bookmarks
│   │   ├── revisions/              # Queue tabs (Due, Overdue, Upcoming, Completed) & metrics
│   │   ├── analytics/              # GitHub heatmap, Topic Mastery radar/bars, weekly/monthly
│   │   ├── integrations/           # LeetCode & Codeforces dashboards
│   │   ├── study-sessions/         # Persistent timer widget & session history
│   │   ├── settings/               # Profile editor, theme, email change, account deletion
│   │   └── admin/                  # Admin content CRUD (roadmaps, days, topics, resources, problems) & audit logs
│   └── components/                 # Shared UI primitives (shadcn/ui, OrbitLoader loading icon, etc.)
├── index.html                      # Google Fonts: Inter, JetBrains Mono, Material Symbols
└── vite.config.ts
```

---

## 2. Authentication & Session Flow (`@supabase/supabase-js`)

1. **Request OTP:** `supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })`.
2. **Verify 8-Digit OTP:** `supabase.auth.verifyOtp({ email, token, type: 'email' })` where `token` is validated by Zod: `/^\d{8}$/`.
3. **Session Persistence:** Supabase JS persists session tokens and auto-refreshes JWTs. `onAuthStateChange` invalidates TanStack Query cache on `SIGNED_OUT`.
4. **Routing Guards:**
   - `Unauthenticated` -> `/login`
   - `Authenticated && !profile.onboarding_completed` -> `/onboarding` (blocks `/dashboard`, allows `/onboarding` and logout)
   - `Authenticated && profile.onboarding_completed` -> `/dashboard` (redirects away from `/login` and `/onboarding`)
   - `AdminGuard` -> Verifies `is_admin` from `/api/v1/users/me/profile` before rendering `/admin/*`.

---

## 3. Data Fetching, Caching & Realtime

- **TanStack Query v5:**
  - Shared curriculum (`roadmaps`, `topics`, `problems` catalogue) cached with `staleTime: 1000 * 60 * 30` (30 min).
  - User progress (`dashboard`, `tasks`, `revisions`, `problem-progress`) uses optimistic UI updates with automatic rollback on API error and query invalidation on mutation settle.
- **Selective Supabase Realtime:** Subscribe to `codeorbit_problem_progress`, `codeorbit_task_progress`, and `codeorbit_profiles` filtered by `user_id=eq.${user.id}` so updates made from Android reflect automatically in open Web tabs without manual page reload.

---

## 4. Form Validation & Security Rules

1. **React Hook Form + Zod:** Strict validation for 8-digit OTP, username (`3–30` alphanumeric/underscore), URLs, and Admin CRUD forms.
2. **XSS Protection:** Markdown problem notes rendered with `react-markdown` + `rehype-sanitize` (never `dangerouslySetInnerHTML` on unsanitized input).
3. **Environment Variables:** Only `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_API_BASE_URL` exposed in Vite bundle. Zero secrets in frontend code.

---

## 5. Performance & Accessibility Targets

- Route-based `React.lazy` code splitting (especially for Recharts analytics and `/admin/*`), using the branded `OrbitLoader` loading icon inside `<Suspense>` fallbacks and Auth/Onboarding route hydration gates.
- Keyboard navigation (`Tab`, `Arrow` keys, `Backspace`, `Paste` in 8-digit OTP input; `Ctrl+K` quick problem search).
- Lighthouse Accessibility >= 95; WCAG AA contrast in both Midnight Aurora Dark and Light modes.
