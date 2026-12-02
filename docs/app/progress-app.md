# CodeOrbit — Android Application Implementation Progress

**Status:** Documentation Complete — Ready for Android Studio Implementation  
**Stack:** Native Java + XML + Material 3 + Room + WorkManager + Retrofit + OkHttp + EncryptedSharedPreferences

---

## Milestone Checklist

### Phase 1: Android Project Setup & Midnight Aurora Theme
- [ ] Initialize Android Gradle project (Java 17, minSdk 26, targetSdk 35)
- [ ] Configure Material 3 Dark (`values-night`) and Light (`values`) Midnight Aurora themes
- [ ] Configure `EncryptedSharedPreferences`, OkHttp `AuthInterceptor`, `TokenAuthenticator`, and Retrofit
- [ ] Build 5-tab Bottom Navigation (`Home`, `Roadmap`, `Problems`, `Revision`, `Profile`)
- [ ] Implement Android 12+ `SplashScreen` + `SplashActivity` (`activity_splash.xml`) with session/onboarding routing
- [ ] Build reusable `OrbitProgressView` branded loading icon (`AnimatedVectorDrawable`) for Splash, Auth, Bootstrap, and Sync states

### Phase 2: 8-Digit Numeric Email OTP & Onboarding
- [ ] Build Email login screen + single accessible 8-digit numeric OTP cell input (numeric keyboard + paste)
- [ ] Implement 60s resend cooldown, invalid/expired/offline error states, and Change Email action
- [ ] Implement post-login onboarding gate via `GET /api/v1/users/me/onboarding`
- [ ] Build 9-step resumable Onboarding wizard (`ViewPager2` + `Asia/Dhaka` default timezone)
- [ ] Verify real 8-digit OTP delivery and Web <-> Android cross-platform onboarding parity

### Phase 3: Offline-First Room Database & Sync Engine
- [ ] Define all Room `@Entity` and `@Dao` classes (`local_roadmaps`, `local_problems`, `local_problem_notes`, `local_revisions`, `local_sync_queue`, etc.)
- [ ] Implement curriculum bootstrap loader saving 270 days, 144 topics, 153 resources, and 720 problems locally
- [ ] Implement `SyncWorker` (`WorkManager` + `NetworkType.CONNECTED`) and `POST /api/v1/sync/batch`
- [ ] Implement `ConflictResolver` UI dialog for conflicting note edits

### Phase 4: Core Learning, Problems & Revision Screens
- [ ] Build Home dashboard (Today's day, completion %, streaks, due revisions, study timer widget)
- [ ] Build Roadmap explorer (9 months, 270 days, pause/resume, missed-task recovery)
- [ ] Build Problems search/filter list, Problem Detail, independent Resource completion, and Markdown Note editor
- [ ] Build Spaced Revision queue (`Due Today`, `Overdue`, `Upcoming`, `Completed`)
- [ ] Build Profile editor, LeetCode & Codeforces stats cards, and Account Deletion confirmation flow

### Phase 5: Android-Exclusive Contest Discovery & Reminders
- [ ] Implement `ContestDiscoveryWorker` (daily `WorkManager` with network constraint + manual refresh)
- [ ] Implement local notification when newly discovered LeetCode/Codeforces contests appear
- [ ] Build `ContestsFragment` (Upcoming, Registered, History tabs, `Asia/Dhaka` timezone formatting)
- [ ] Implement Custom Tabs `Register` deep-link + manual "Mark Registered" confirmation
- [ ] Implement local notification reminders (`1 day`, `1 hour`, `15 min`, `Custom`) with edit/cancel support

### Phase 6: Offline & Cross-Platform QA
- [ ] Test airplane-mode task completion, note editing, and automatic sync on reconnect
- [ ] Test Web -> Android and Android -> Web progress & profile synchronization
- [ ] Test scheduled contest reminder firing reliably while app is backgrounded
