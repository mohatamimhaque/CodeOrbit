# CodeOrbit — Android Application Technical Requirements Document (TRD)

**Language & UI:** Native Java (Java 17 target) + XML Layouts  
**Architecture:** MVVM + Repository Pattern (Single Source of Truth = Room DB)  
**Libraries:** Material Components for Android (Material 3), AndroidX Core SplashScreen (`androidx.core:core-splashscreen`), AndroidX Navigation Component, ViewModel & LiveData, Room, WorkManager, Retrofit 2 + OkHttp 4 + Gson/Moshi, Security Crypto (`EncryptedSharedPreferences`), Firebase Cloud Messaging (FCM)

---

## 1. Android Package Structure

```text
app/src/main/java/com/codeorbit/android/
├── CodeOrbitApplication.java           # Notification channels, WorkManager init
├── core/
│   ├── auth/
│   │   ├── SecureSessionManager.java   # EncryptedSharedPreferences + Android Keystore
│   │   ├── SupabaseAuthApi.java        # GoTrue /auth/v1/otp & /auth/v1/verify (8-digit)
│   │   └── TokenAuthenticator.java     # OkHttp Authenticator for JWT refresh
│   ├── network/
│   │   ├── ApiClient.java              # Retrofit + OkHttpClient + AuthInterceptor
│   │   ├── CodeOrbitApiService.java    # FastAPI /api/v1/* endpoints
│   │   └── NetworkMonitor.java         # ConnectivityManager LiveData
│   ├── sync/
│   │   ├── SyncWorker.java             # WorkManager periodic & one-off queue flusher
│   │   ├── SyncEngine.java             # Batch push + delta pull + field-level merge
│   │   └── ConflictResolver.java       # Explicit note conflict & version handling
│   └── notifications/
│       ├── NotificationHelper.java     # Channels: contests, reminders, revisions
│       ├── ContestReminderReceiver.java# Exact/windowed local reminder trigger
│       └── CodeOrbitMessagingService.java # FCM receiver
├── data/
│   ├── local/
│   │   ├── CodeOrbitDatabase.java      # RoomDatabase
│   │   ├── dao/                        # RoadmapDao, ProblemDao, NoteDao, SyncQueueDao, ContestDao...
│   │   └── entity/                     # @Entity classes mirroring codeorbit_* tables
│   └── repository/                     # AuthRepository, RoadmapRepository, ProblemRepository, ContestRepository...
└── ui/
    ├── splash/                         # SplashActivity (Core SplashScreen + session/onboarding router + OrbitLoader)
    ├── auth/                           # EmailOtpActivity / VerifyOtpFragment (8-digit)
    ├── onboarding/                     # 9-step ViewPager2/NavGraph onboarding flow
    ├── common/                         # Reusable OrbitProgressView (branded loading icon) & offline banner
    ├── home/                           # HomeDashboardFragment + DailyTasks + StudyTimer
    ├── roadmap/                        # RoadmapFragment + DayDetailFragment
    ├── problems/                       # ProblemsFragment + ProblemDetailFragment + NoteEditorDialog
    ├── revision/                       # RevisionQueueFragment
    ├── contests/                       # ContestsFragment + ContestDetailSheet + ReminderDialog
    └── profile/                        # ProfileFragment + Settings + LeetCode/Codeforces Stats
```

---

## 2. Authentication & Secure Credential Storage

1. **8-Digit Supabase Auth Flow:**
   - Request OTP: `POST {SUPABASE_URL}/auth/v1/otp` with `{ "email": "...", "create_user": true }`.
   - Verify 8-digit OTP: `POST {SUPABASE_URL}/auth/v1/verify` with `{ "email": "...", "token": "12345678", "type": "email" }`.
   - Refresh Token: `POST {SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`.
2. **Credential Storage:** `access_token`, `refresh_token`, `user_id`, and `expires_at` are stored in `EncryptedSharedPreferences` (`AES256_GCM` master key in Android Keystore). Never stored in plain `SharedPreferences` or SQLite.
3. **Splash & Onboarding Routing:** `SplashActivity` uses `SplashScreen.installSplashScreen(this)` and transitions to a brief Midnight Aurora branded splash layout with `OrbitProgressView` while checking `SecureSessionManager`:
   - No valid session -> `EmailOtpActivity`
   - Valid session (online or offline cached) -> checks `codeorbit_profiles.onboarding_completed` (`GET /api/v1/users/me/onboarding` when online, Room `local_profiles` when offline) to route to `OnboardingActivity` (at saved `onboarding_current_step`) or `MainActivity`.

---

## 3. Offline-First Sync Engine & Conflict Resolution

### Reliable Sync Queue
1. User action offline (e.g., mark task complete, edit problem note, complete revision) writes immediately to local Room entity with `is_dirty = true` and inserts an operation into `local_sync_queue` (`entity_type`, `entity_id`, `operation`, `payload_json`, `base_sync_version`, `created_at_utc`).
2. `WorkManager` (`OneTimeWorkRequest` with `NetworkType.CONNECTED` + `ExistingWorkPolicy.KEEP` and `PeriodicWorkRequest` every 15 min) triggers `SyncWorker`.
3. `SyncWorker` sends queued mutations in chronological order to `POST /api/v1/sync/batch`.

### Conflict Resolution Rules (PRD §15.4)
- **Task & Problem Status / Revision State:** Field-level merge by latest timestamp when non-conflicting; server returns canonical `sync_version` and `updated_at`.
- **Problem Notes (`codeorbit_problem_notes`):** Never silently drop offline edits! If `base_sync_version < server_sync_version` and both sides edited `content_markdown`, server marks `conflict = true` and returns both versions; Android stores `has_conflict = true` + `conflict_server_copy` in Room and shows a side-by-side **"Keep Mine / Keep Server / Merge Both"** resolution prompt to the user.

---

## 4. Android Contest Discovery & Reminders (`WorkManager`)

1. **Daily Discovery Worker (`ContestDiscoveryWorker`):**
   - Scheduled via `WorkManager.enqueueUniquePeriodicWork("contest_discovery", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequest(24, TimeUnit.HOURS))` with `Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()`.
   - Calls `GET /api/v1/contests/upcoming`, diffs against `ContestDao.getAllContestIds()`, inserts new contests, records `last_contest_check_utc`, and posts a local notification if `newContests.size() > 0`.
2. **Local Participation Reminders:**
   - When user configures a reminder (`1d`, `1h`, `15m`, or custom timestamp), Android persists to `codeorbit_reminders` (Room + synced to backend) and schedules a local `OneTimeWorkRequest` / `AlarmManager` notification for `remind_at_utc`.
   - Editing or canceling a reminder cancels the scheduled work/alarm by unique work tag `reminder_<reminder_id>`.
