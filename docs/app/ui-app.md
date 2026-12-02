# CodeOrbit — Android Application UI/UX & Material 3 Design System

**Theme:** Midnight Aurora (Material 3 Dark primary + Light theme)  
**Typography:** Roboto / Material 3 Type Scale + Monospace (`fontFamily="monospace"`) for OTP digits, ratings, problem IDs, and countdown timers  
**Layouts:** XML ConstraintLayout, CoordinatorLayout, MaterialCardView, RecyclerView, BottomSheetDialogFragment

---

## 1. Material 3 Color Resources (`colors.xml` / `themes.xml`)

### Dark Theme (`values-night/colors.xml`)
- `colorBackground`: `#0B1020`
- `colorSurface`: `#151D32`
- `colorSurfaceVariant`: `#1C2642`
- `colorPrimary`: `#7867F5`
- `colorOnPrimary`: `#FFFFFF`
- `colorSecondary` / `colorAccent`: `#22C7B8`
- `colorOnBackground` / `colorOnSurface`: `#E8EDF8`
- `colorOnSurfaceVariant`: `#94A3B8`
- `colorOutline`: `#263354`
- Difficulty Chips: Easy `#22C55E`, Medium `#F59E0B`, Hard `#EF4444`

### Light Theme (`values/colors.xml`)
- `colorBackground`: `#F6F8FC`
- `colorSurface`: `#FFFFFF`
- `colorPrimary`: `#6250E8`
- `colorSecondary`: `#0D9488`
- `colorOnBackground`: `#0F172A`

---

## 2. Android Navigation Architecture

### Bottom Navigation Bar (5 Tabs)
1. **Home** (`HomeFragment`) — Today's roadmap day, daily tasks, active study timer card, streak summary, quick Contest Discovery widget
2. **Roadmap** (`RoadmapFragment`) — 9-Month / 270-Day expandable timeline, 144 topics, day detail sheet, enrollment & missed-task recovery card
3. **Problems** (`ProblemsFragment`) — SearchView + Filter Chips (Platform, Difficulty, Topic, Status, Bookmarked) + `RecyclerView` + `ProblemDetailFragment`
4. **Revision** (`RevisionFragment`) — TabLayout (`Due Today`, `Overdue`, `Upcoming`, `Completed`) + swipe/tap actions
5. **Profile** (`ProfileFragment`) — User profile editor, LeetCode & Codeforces stat cards, Study Sessions history, Settings, Theme toggle, Logout & Delete Account

### Dedicated Contest Discovery Section
- Accessible from Home dashboard **"Upcoming Contests"** card and top toolbar Contest icon -> opens `ContestsFragment`:
  - **Upcoming / Registered / History** tabs
  - **"Last checked: ..."** caption + **Manual Refresh** icon button
  - All start times formatted via `ZoneId.of(userTimezone)` (default `Asia/Dhaka`)
  - **Register** button -> opens official URL via `CustomTabsIntent`, shows confirmation dialog on return: *"Did you complete registration?"* -> **Mark Registered**
  - **Set Reminder** button -> BottomSheet with `1 day before`, `1 hour before`, `15 minutes before`, and `Custom Date/Time` picker

---

## 3. Critical Screen Specifications

### 3.0 Branded Splash Screen (`activity_splash.xml`) & Loading Icon (`OrbitProgressView`)
- **System + Branded Splash:** Uses `Theme.CodeOrbit.Splash` (`windowSplashScreenBackground = #0B1020`, `windowSplashScreenAnimatedIcon = @drawable/ic_codeorbit_orbit`) handing off cleanly to `activity_splash.xml`:
  - Centered CodeOrbit orbital vector logo + wordmark + tagline (*"Build Skills. Solve Problems. Reach Your Orbit."*).
  - Animated `OrbitProgressView` loading icon (`#7867F5` orbital ring + `#22C7B8` orbiting satellite dot, respecting system Animator duration scale) + subtle status caption (*"Preparing your workspace..."*).
- **App-Wide Branded Loading Icon:** Reusable custom XML view / `AnimatedVectorDrawable` (`OrbitProgressView`) + Material 3 `CircularProgressIndicator` used for:
  - Splash session & curriculum hydration check.
  - 8-digit OTP request & verification button/overlay states.
  - Room curriculum initial bootstrap progress.
  - Pull-to-refresh / manual LeetCode, Codeforces, and Contest discovery sync indicators.

### 3.1 8-Digit Numeric OTP Verification (`fragment_verify_otp.xml`)
- Displays destination email + **"Change Email"** button.
- **Single `EditText`** (`android:inputType="number"`, `android:maxLength="8"`, `android:autofillHints="smsOTPCode"`) overlaid or custom-drawn into **8 individual digit cell boxes** for native paste, TalkBack accessibility, and numeric soft keyboard (never 6 digits, never 8 disconnected EditTexts).
- Live 60s **Resend OTP** countdown `TextView`, `CircularProgressIndicator`, and inline error `MaterialCardView` for expired/invalid/offline errors.

### 3.2 9-Step Onboarding Wizard (`activity_onboarding.xml`)
- `LinearProgressIndicator` (`max=9`) + `ViewPager2` (`userInputEnabled=false`) navigating Steps 1–9:
  1. Welcome to CodeOrbit
  2. Personal Profile (Full Name, Username check, optional Photo picker, Country, Bio)
  3. Learning Goals (`ChipGroup` multi-select)
  4. Experience Level (Radio `MaterialCardView`s)
  5. Preferred Platforms (`ChipGroup` multi-select)
  6. Daily Study Goal (Presets + custom duration slider/input)
  7. Roadmap Selection (9-Month DSA summary card)
  8. Schedule Configuration (DatePicker, Weekday Chips, Timezone spinner defaulting to `Asia/Dhaka`)
  9. Summary & **Launch My Orbit** button

### 3.3 Offline & Sync Status Indicators
- Persistent subtle top banner when offline: *"Offline mode — changes saved locally and will sync automatically."*
- Small pending-sync badge on Profile/Home showing count of queued `local_sync_queue` items.
- Explicit conflict dialog when a note edit conflicts with a newer server version.
