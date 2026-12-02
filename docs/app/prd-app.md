# CodeOrbit — Android Application Product Requirements Document (PRD)

**Platform:** Native Android Application  
**Stack:** Native Java + XML Layouts + Material 3 + Room + WorkManager + Retrofit/OkHttp  
**Backend & Auth:** Shared FastAPI Backend + Supabase Auth (8-digit Email OTP) + Supabase PostgreSQL  
**Document Version:** 1.0

---

## 1. Android Application Scope & Responsibilities

The CodeOrbit Android Application is a full-featured, **offline-first** companion and mobile learning environment sharing the exact same user accounts, roadmaps, problems, notes, and revisions as the Web Application—plus **Android-exclusive Contest Discovery and Local Notification Reminders**.

### Core Capabilities
1. **Branded Launch Splash Screen & Loading Indicators:** Android 12+ `SplashScreen` + Midnight Aurora splash view displaying the CodeOrbit emblem, tagline, and animated orbital loading icon while verifying persisted session & onboarding state (supporting offline cached launch).
2. **Passwordless 8-Digit Numeric Email OTP Auth:** Exclusive 8-digit numeric OTP login/signup via Supabase Auth (numeric keyboard, paste support, no passwords, no 6-digit OTP).
2. **Database-Persisted First-Time Onboarding & Returning Routing:** Checks Supabase `codeorbit_profiles.onboarding_completed` after authentication—never relies solely on `SharedPreferences`. Onboarding completed on Web skips Android onboarding (and vice versa).
3. **Editable Profile & Cross-Device Sync:** Edit name, username, avatar, bio, country, goals, experience level, study target, study days, timezone (`Asia/Dhaka` default), and theme anytime without losing progress.
4. **Offline-First Learning & Progress:** View roadmap, daily tasks, resources, problem metadata, personal notes, bookmarks, and revision queue when offline; queue mutations locally in Room and synchronize reliably when connectivity returns.
5. **Independent Resource & Problem Tracking:** Separate completion states for learning resources vs. practice problems; update problem status, add categorized notes, bookmark problems, and complete spaced revisions.
6. **Profile Statistics & Analytics:** Cached LeetCode & Codeforces stats, streaks, completion metrics, and study sessions.
7. **Android-Only Contest Discovery System:**
   - Daily background check (`WorkManager` with `NetworkType.CONNECTED`) discovering upcoming LeetCode & Codeforces contests.
   - Identifies newly discovered contests vs. local cache and triggers local notification.
   - Manual refresh action + last successful check timestamp.
   - Displays start/end times in user's configured timezone (default `Asia/Dhaka`).
   - **Register Workflow:** Opens official contest registration page in browser/Custom Tabs; upon return, lets user explicitly mark contest as registered (never claims registration automatically).
   - **Participation Reminders:** Configurable local notifications (`1 day before`, `1 hour before`, `15 minutes before`, or `Custom time`); editable and cancelable.
   - **Contest History:** Tracks Upcoming, Registered, Participated, Missed, and Completed contests with personal post-contest notes.

---

## 2. Offline Availability Matrix

| Feature | Available Offline | Notes |
|---|---|---|
| View Enrolled Roadmap & 270 Days | Yes | Cached in Room |
| View & Complete Daily Tasks | Yes | Queued in `sync_queue` |
| View Problem Metadata & Notes | Yes | Cached in Room |
| Create / Edit Notes & Bookmarks | Yes | Versioned conflict tracking |
| Update Problem Status & Complete Revisions | Yes | Queued in `sync_queue` |
| View Cached Contests & Manage Reminders | Yes | Local `AlarmManager` / `WorkManager` |
| Open External LeetCode/YouTube Links | No | Requires browser/internet |
| Refresh LeetCode/Codeforces Live Stats | No | Displays cached data + `last_synced_at` |

---

## 3. Android Acceptance Criteria

- OTP input accepts exactly **8 numeric digits** with numeric IME keyboard; no 6-digit flow exists.
- Turning off Wi-Fi/mobile data still allows viewing roadmap, completing tasks/revisions, and editing notes; re-enabling network flushes `sync_queue` to FastAPI without data loss.
- Conflicting note edits between Web and Android are surfaced cleanly rather than silently overwritten.
- Daily WorkManager contest discovery notifies on newly discovered contests; reminders fire reliably at user-configured offsets.
