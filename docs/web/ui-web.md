# CodeOrbit — Web Application UI/UX & Design System (`Midnight Aurora`)

**Brand:** CodeOrbit — *Build Skills. Solve Problems. Reach Your Orbit.*  
**Theme:** Midnight Aurora (Dark primary + clean Light mode)  
**Typography:** `Inter` (UI) + `JetBrains Mono` (problem IDs, Big-O, ratings, timestamps, OTP digits)  
**Icons:** Google Material Symbols Outlined

---

## 1. Color Tokens

### Dark Mode (Default — Midnight Aurora)
| Token | Hex | Usage |
|---|---|---|
| `--bg-canvas` | `#0B1020` | Main viewport background |
| `--bg-surface` | `#151D32` | Cards, sidebar, modals |
| `--bg-surface-elevated` | `#1C2642` | Hover states, popovers, dropdowns |
| `--border-subtle` | `#263354` | Card borders, table dividers |
| `--primary` | `#7867F5` | Primary CTA, active nav indicator, focus rings |
| `--accent` | `#22C7B8` | Streaks, completed progress, mastery highlights |
| `--text-main` | `#E8EDF8` | Primary headings & body copy |
| `--text-muted` | `#94A3B8` | Metadata, secondary labels |
| `--diff-easy` | `#22C55E` | Easy difficulty badge |
| `--diff-medium` | `#F59E0B` | Medium difficulty badge |
| `--diff-hard` | `#EF4444` | Hard difficulty badge |

### Light Mode
| Token | Hex | Usage |
|---|---|---|
| `--bg-canvas` | `#F6F8FC` | Main viewport background |
| `--bg-surface` | `#FFFFFF` | Cards, sidebar, modals |
| `--border-subtle` | `#E2E8F0` | Card borders |
| `--primary` | `#6250E8` | High-contrast indigo CTA |
| `--accent` | `#0D9488` | Teal accent |
| `--text-main` | `#0F172A` | Primary text |

---

## 2. Web Navigation Architecture

Fixed collapsible Left Sidebar (260px expanded / 72px collapsed) + Sticky Top Command Bar:

1. **Dashboard** (`/dashboard`)
2. **My Roadmap** (`/roadmap`)
3. **Daily Tasks** (`/tasks`)
4. **Problems** (`/problems`)
5. **Revision** (`/revision`)
6. **Analytics** (`/analytics`)
7. **LeetCode Profile** (`/integrations/leetcode`)
8. **Codeforces Profile** (`/integrations/codeforces`)
9. **Study Sessions** (`/study-sessions`)
10. **Settings** (`/settings`)
11. *(Admin Role Only)* **Admin Content & Audit** (`/admin`)

> **Important:** No Contest Notifications or Contest Reminders tab/menu exists in Web navigation.

---

## 3. Key Screen Specifications

### 3.1 8-Digit Email OTP Verification Screen (`/login`)
- Displays destination email prominently with **"Change email"** link.
- **Single accessible `<input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={8}>`** visually rendered as **8 discrete `JetBrains Mono` digit cells** (never 8 disconnected inputs, per Prompt 2 §6.4).
- Supports full 8-digit paste, keyboard backspace, loading spinner on submit, inline expired/invalid/network error banners, and **Resend Code** button with live `60s` countdown timer.

### 3.2 9-Step Onboarding Wizard (`/onboarding`)
- Top horizontal step progress bar (`Step X of 9`) with Framer Motion transitions.
- **Steps:**
  1. *Welcome to CodeOrbit* (value props + **Get Started**)
  2. *Personal Profile* (Full Name, Username with live availability check, optional Avatar upload, Country, Bio; read-only email from Supabase Auth)
  3. *Learning Goals* (multi-select pill cards)
  4. *Experience Level* (Beginner / Intermediate / Advanced cards)
  5. *Preferred Platforms* (multi-select platform chips)
  6. *Daily Study Goal* (30m / 1h / 2h / 3h / 4h / Custom)
  7. *Roadmap Selection* (Pre-highlights *DSA + Competitive Programming — 9 Months* with 270 days, 144 topics, 720 problems summary)
  8. *Schedule Configuration* (Start date picker, preferred study days checkboxes, daily target, timezone selector defaulting to `Asia/Dhaka`)
  9. *Summary & Confirmation* (Review card + **Launch My Orbit** button)

### 3.3 Main Dashboard (`/dashboard`)
- **Hero Strip:** Current Roadmap & Day (`Day 042 / 270`), Daily Completion ring (`%`), Current & Longest Streak badges, Active Study Timer quick-start button.
- **Split Workspace:**
  - *Left Column:* Today's Topics + **Learning Resources** checklist (independent completion + bookmark/save-for-later) + **Assigned Problems** list (platform badge, difficulty pill, one-click status selector).
  - *Right Column:* **Revisions Due Today** card, **Upcoming Milestones**, and **Recent Activity** feed.
- **Missed Tasks Banner:** If prior days have unfinished work, shows a non-destructive **"Suggest Recovery Schedule"** drawer rather than dumping all backlog onto today.

### 3.4 Problem Detail & Notes Workspace (`/problems/:id`)
- Two-pane layout:
  - *Left:* Problem metadata (`LC #412`, `CSES 2181`, `CF 61E`, `AtCoder`), difficulty, topic tags, external link, status selector, time spent, attempt log, and revision history.
  - *Right:* Tabbed/categorized Markdown note editor (`Key Observation`, `Algorithmic Approach`, `Mistakes`, `Edge Cases`, `Complexity Analysis`, `Alternative Solution`, `Revision Notes`) with live Markdown preview and auto-save status indicator.

### 3.5 Admin Content Management (`/admin`)
- Tabbed management console for **Roadmaps & Versions**, **Days**, **Topics (144)**, **Resources**, **Problems (720+)**, and **Audit Logs** (`codeorbit_content_audit_logs`).
- Supports creating a new `codeorbit_roadmap_versions` snapshot without altering existing users' progress (no `.md` file upload UI).

### 3.6 Branded Loading Icon & States (`OrbitLoader`)
- **Custom Orbital Loading Icon:** Animated Midnight Aurora SVG (`#7867F5` primary ring + `#22C7B8` orbiting dot, with `prefers-reduced-motion` static/pulse fallback) used consistently across:
  - Full-page Auth & Onboarding guard hydration screen (`Checking session...`).
  - Lazy-loaded route `<Suspense>` boundaries.
  - Inline button spinners (OTP request/verify, profile save, LeetCode/Codeforces sync).
  - Table/card skeleton placeholders paired with a subtle top progress indicator during filter/pagination fetches.
