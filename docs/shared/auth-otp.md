# CodeOrbit — Passwordless 8-Digit Email OTP & Onboarding Architecture

**Authentication Provider:** Supabase Auth  
**OTP Policy:** **Exactly 8 numeric digits (`00000000`–`99999999`)** — the legacy 6-digit specification is strictly deprecated and prohibited across Web, Android, and Supabase configuration.  
**Password Policy:** Passwordless only. No password sign-up, login, reset, or password columns anywhere in CodeOrbit.

---

## 1. Supabase Auth Configuration Checklist

1. **Dashboard -> Authentication -> Providers -> Email:**
   - Enable **Email** provider.
   - Disable password-based sign-in flows in client apps (never call `signUp({ password })` or `signInWithPassword`).
   - Set **Email OTP Length** to **`8`**.
   - Set **Email OTP Expiration** (recommended: `600` seconds / 10 minutes).
2. **Dashboard -> Authentication -> Email Templates (Magic Link & Confirm Signup):**
   - Replace magic-link `{{ .ConfirmationURL }}` calls with numeric token display using `{{ .Token }}`:
   ```html
   <h2>Your CodeOrbit Verification Code</h2>
   <p>Enter this 8-digit verification code in CodeOrbit:</p>
   <div style="font-size: 32px; font-weight: 700; letter-spacing: 6px; font-family: monospace;">
     {{ .Token }}
   </div>
   <p>This code expires in 10 minutes. If you did not request this, ignore this email.</p>
   ```
3. **Verification Requirement:** An actual test email containing an **8-digit numeric code** must be received and verified end-to-end on both Web and Android before signing off authentication.

---

## 2. End-to-End Login & Registration Flow

```mermaid
sequenceDiagram
    participant U as User (Web / Android)
    participant SA as Supabase Auth
    participant DB as Supabase PostgreSQL
    participant API as FastAPI Backend

    U->>SA: signInWithOtp(email)
    SA-->>U: Sends 8-digit numeric email OTP
    U->>SA: verifyOtp(email, token_8_digits, type="email")
    SA-->>DB: (New user) Trigger creates codeorbit_profiles (onboarding_completed=false)
    SA-->>U: Returns access_token (JWT) + refresh_token
    U->>API: GET /api/v1/users/me/onboarding (Bearer JWT)
    API->>DB: Read codeorbit_profiles & draft preferences
    API-->>U: { onboarding_completed, current_step, profile }
    alt onboarding_completed == false
        U->>U: Route to Onboarding Wizard (resume at current_step)
        U->>API: PUT /api/v1/users/me/onboarding (step saves)
        U->>API: POST /api/v1/users/me/onboarding/complete
        API->>DB: Atomic save profile + enrollment + schedule + onboarding_completed=true
        U->>U: Route to Main Dashboard
    else onboarding_completed == true
        U->>U: Route directly to Main Dashboard
    end
```

---

## 3. Cross-Platform Onboarding & Returning User Rules

1. **Database-Persisted State:** `onboarding_completed`, `onboarding_completed_at`, `onboarding_current_step`, and `profile_setup_completed` live in `codeorbit_profiles` in Supabase—never solely in `localStorage`, `SharedPreferences`, or session cookies.
2. **Cross-Platform Parity:** Completing onboarding on Web immediately allows returning-user dashboard login on Android (and vice versa).
3. **Incomplete Onboarding Recovery:** Each onboarding step calls `PUT /api/v1/users/me/onboarding` to persist partial data and `onboarding_current_step` (`1..9`). Closing and reopening the app resumes cleanly without creating duplicate `codeorbit_roadmap_enrollments`.
4. **Atomic Completion Gate:** `onboarding_completed` is set to `true` ONLY inside `POST /api/v1/users/me/onboarding/complete` after required profile fields, username uniqueness, preferences, and optional roadmap enrollment + daily schedule generation succeed.
5. **Profile Editing vs. Onboarding:** Authenticated users can edit all profile fields anytime via Settings/Profile without re-triggering onboarding or resetting roadmap progress.
6. **Email Change & Account Deletion:**
   - Email changes use Supabase Auth's verified `updateUser({ email })` confirmation flow—never a direct `UPDATE codeorbit_profiles`.
   - Account deletion requires explicit confirmation, deletes user-owned rows (`ON DELETE CASCADE`) and removes the `auth.users` record via Supabase Admin API while preserving shared `codeorbit_roadmaps`, `codeorbit_topics`, `codeorbit_resources`, and `codeorbit_problems`.

---

## 4. OTP Security & Rate Limiting

- **Client Cooldown:** Minimum 60-second resend countdown timer in UI.
- **Abuse Protection:** Respect Supabase Auth OTP rate limits (`429 Too Many Requests`); display generic non-enumerating messages when appropriate.
- **No OTP Logging:** Backend and client logs must redact/never log OTP values or bearer tokens.
- **Android Token Storage:** Store Supabase access/refresh tokens in `EncryptedSharedPreferences` backed by Android Keystore.
