# CodeOrbit Documentation Hub

**Product:** CodeOrbit — *Build Skills. Solve Problems. Reach Your Orbit.*  
**Category:** Multi-User DSA Learning, Competitive Programming & Progress Tracking Platform  
**Platforms:** Web Application (React + TypeScript) & Native Android Application (Java + XML)  
**Backend & Database:** FastAPI + Supabase (PostgreSQL, Auth, Storage, Realtime)

---

## Documentation Structure

CodeOrbit documentation is organized into **separate Web Application, Android Application, and Shared Backend/Database tracks** so each engineering team has clear, unambiguous specifications.

### 1. Web Application Documentation (`docs/web/`)
| Document | Purpose |
|---|---|
| [prd-web.md](./web/prd-web.md) | Web Product Requirements (Dashboard, Roadmap, Problems, Notes, Revision, Analytics, Admin Content Management, Onboarding & Profile; excludes Android-only Contest Reminders) |
| [trd-web.md](./web/trd-web.md) | Web Technical Architecture (React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, TanStack Query, React Router, Zod, Supabase JS, Vercel) |
| [ui-web.md](./web/ui-web.md) | Web UI/UX & Midnight Aurora Design System (10-item sidebar, 8-digit OTP cell input, 9-step onboarding wizard, GitHub heatmap, Markdown note editor, light/dark tokens) |
| [schema-web.md](./web/schema-web.md) | Web TypeScript Domain Models, Zod Validation Schemas & TanStack Query Cache Contracts |
| [api-web.md](./web/api-web.md) | Web-to-FastAPI & Web-to-Supabase REST/Auth Endpoint Contracts (including Admin Content CRUD APIs) |
| [progress-web.md](./web/progress-web.md) | Web Implementation Plan, Milestones & Acceptance Checklist |

### 2. Android Application Documentation (`docs/app/`)
| Document | Purpose |
|---|---|
| [prd-app.md](./app/prd-app.md) | Android Product Requirements (Offline-first learning, 8-digit OTP, Onboarding, Profile, Contests Discovery & Local Notification Reminders) |
| [trd-app.md](./app/trd-app.md) | Android Technical Architecture (Native Java, XML, Material 3, Room, WorkManager, Retrofit/OkHttp, EncryptedSharedPreferences, FCM, Sync & Conflict Engine) |
| [ui-app.md](./app/ui-app.md) | Android UI/UX & Material 3 Midnight Aurora Specification (5-tab Bottom Nav, Contest section, 8-digit numeric keyboard OTP, 9-step onboarding, offline banners) |
| [schema-app.md](./app/schema-app.md) | Android Room Local Database Entities, DAOs, Sync Queue & Conflict Resolution Schema |
| [api-app.md](./app/api-app.md) | Android Retrofit Service Contracts, Batch Sync Protocol, Supabase Auth REST & Contest Discovery APIs |
| [progress-app.md](./app/progress-app.md) | Android Implementation Plan, Milestones & Acceptance Checklist |

### 3. Shared Backend, Auth & Database Documentation (`docs/shared/`)
| Document | Purpose |
|---|---|
| [schema.md](./shared/schema.md) | Master Supabase PostgreSQL Schema (`codeorbit_*` tables, ER diagram, RLS policies, triggers, indexes) |
| [trd-backend.md](./shared/trd-backend.md) | FastAPI Backend Technical Requirements (JWT verification, rate limiting, LeetCode/Codeforces integrations, deployment) |
| [curriculum-seed.md](./shared/curriculum-seed.md) | Curriculum Database Schema & SQL Seed Mapping from `nine_month_dsa_curriculum_600plus_problems.md` (no runtime MD upload) |
| [auth-otp.md](./shared/auth-otp.md) | Passwordless 8-Digit Numeric Email OTP & Cross-Platform Onboarding State Specification |
| [progress-backend.md](./shared/progress-backend.md) | Backend & Database Implementation Plan & Acceptance Checklist |

---

## Database SQL Artifacts (`db/`)

Supabase-compatible PostgreSQL schema, RLS policies, and seed data parsed directly from [`nine_month_dsa_curriculum_600plus_problems.md`](../nine_month_dsa_curriculum_600plus_problems.md):

- [`db/001_schema.sql`](../db/001_schema.sql) — All 35 `codeorbit_*` tables, constraints, indexes, and triggers
- [`db/002_rls_policies.sql`](../db/002_rls_policies.sql) — Row Level Security policies and Storage bucket policies
- [`db/003_seed_roadmap_topics_resources.sql`](../db/003_seed_roadmap_topics_resources.sql) — Roadmap, Version 1, 9 Months, 144 Topics, 153 Resources, Default Revision Rule
- [`db/004_seed_problems.sql`](../db/004_seed_problems.sql) — All 720 Verified Practice Problems & Topic Mappings
- [`db/005_seed_days_and_tasks.sql`](../db/005_seed_days_and_tasks.sql) — All 270 Study/Revision/Assessment Days, Day-Topic/Resource/Problem Links & Task Templates
- [`db/README.md`](../db/README.md) — Supabase execution instructions and verification queries
