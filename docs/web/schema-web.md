# CodeOrbit — Web Data Models, Zod Schemas & Client State (`schema-web.md`)

**Scope:** TypeScript domain types, Zod validation schemas, and TanStack Query cache structures used exclusively by the Web Application. (Android Room local tables and Contest Reminder entities are excluded.)

---

## 1. Core TypeScript Interfaces & Zod Schemas

### 1.1 Auth & 8-Digit OTP
```ts
import { z } from "zod";

export const otpRequestSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

export const otpVerifySchema = z.object({
  email: z.string().trim().email(),
  token: z
    .string()
    .regex(/^\d{8}$/, "Verification code must be exactly 8 digits"),
});
```

### 1.2 Profile & Onboarding State
```ts
export type ExperienceLevel = "beginner" | "intermediate" | "advanced";

export interface UserProfile {
  id: string;
  email: string; // hydrated from Supabase Auth session
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  country: string | null;
  experience_level: ExperienceLevel | null;
  learning_goals: string[];
  preferred_platforms: string[];
  daily_study_goal_minutes: number;
  preferred_study_days: string[]; // ['mon','tue',...]
  timezone: string; // default 'Asia/Dhaka'
  onboarding_completed: boolean;
  onboarding_completed_at: string | null;
  onboarding_current_step: number; // 1..9
  profile_setup_completed: boolean;
  is_admin: boolean;
}
```

### 1.3 Roadmap, Tasks & Resources
```ts
export type TaskStatus =
  | "not_started"
  | "in_progress"
  | "completed"
  | "skipped"
  | "saved_for_later";

export interface RoadmapDaySummary {
  id: string;
  day_number: number;
  day_type: "study" | "revision" | "assessment";
  title: string;
  month_number: number;
  topics: { id: string; topic_serial: number; name: string; part_label?: string }[];
  resources: DayResourceItem[];
  problems: DayProblemItem[];
}

export interface DayResourceItem {
  id: string;
  title: string;
  resource_type:
    | "youtube_video"
    | "youtube_playlist"
    | "website"
    | "article"
    | "course"
    | "documentation"
    | "other";
  url: string;
  publisher_or_channel: string | null;
  is_completed: boolean;
  is_bookmarked: boolean;
  is_saved_for_later: boolean;
}
```

### 1.4 Problems, Notes & Revisions
```ts
export type ProblemPlatform =
  | "leetcode"
  | "codeforces"
  | "cses"
  | "atcoder"
  | "codechef"
  | "other";

export type ProblemDifficulty = "Easy" | "Medium" | "Hard";
export type ProblemStatus =
  | "not_started"
  | "attempted"
  | "solved"
  | "needs_revision";

export type NoteCategory =
  | "key_observation"
  | "algorithmic_approach"
  | "mistakes"
  | "edge_cases"
  | "complexity_analysis"
  | "alternative_solution"
  | "revision_notes"
  | "general";

export interface ProblemNote {
  id: string;
  problem_id: string;
  category: NoteCategory;
  title: string | null;
  content_markdown: string;
  updated_at: string;
}

export interface RevisionItem {
  id: string;
  problem_id: string;
  problem_serial: number;
  problem_title: string;
  platform: ProblemPlatform;
  difficulty: ProblemDifficulty;
  interval_step: number;
  interval_days: number;
  due_date: string; // YYYY-MM-DD in user timezone
  status: "pending" | "completed" | "skipped" | "rescheduled";
  revision_notes: string | null;
}
```

### 1.5 Admin Content Audit Log Entry
```ts
export interface ContentAuditLog {
  id: string;
  admin_user_id: string;
  action: string;
  entity_type: "roadmap" | "roadmap_version" | "day" | "topic" | "resource" | "problem";
  entity_id: string | null;
  changes: Record<string, unknown>;
  created_at: string;
}
```

---

## 2. TanStack Query Key Conventions

| Query Key | Scope | Invalidation Triggers |
|---|---|---|
| `["me", "onboarding"]` | Current user onboarding status | Step save, onboarding complete, logout |
| `["me", "profile"]` | Profile & settings | Profile update, avatar upload |
| `["dashboard", "today"]` | Active day, streaks, due revisions | Task/resource/problem status update, study session end |
| `["roadmaps", "list"]` | Published roadmaps | Admin roadmap/version update |
| `["roadmaps", roadmapId, "days", page]` | Paginated roadmap days | Admin day/topic/problem update |
| `["problems", filters]` | Filtered problem catalogue | Problem status or bookmark mutation |
| `["problems", problemId, "detail"]` | Problem metadata, notes, attempts | Note save, attempt log, status update |
| `["revisions", tab]` | Revision queue (`due`, `overdue`, `upcoming`, `completed`) | Revision complete/skip/reschedule, problem solved |
| `["analytics", "overview"]` | Heatmap, Topic Mastery, reports | Problem solved, task/revision completed, session end |
| `["integrations", platform]` | LeetCode / Codeforces stats | Manual sync trigger |
| `["admin", "audit-logs"]` | Admin content audit logs | Any admin CRUD mutation |
