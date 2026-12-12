import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { processUsernameInput, USERNAME_REGEX, USERNAME_RULE_TEXT } from "../../lib/username";
import { ExperienceLevel, OnboardingResponse } from "../../types/domain";
import { OrbitLoader } from "../../components/OrbitLoader";
import { CustomSelect } from "../../components/CustomSelect";
import { useAuth } from "../../app/providers";

const LEARNING_GOALS = [
  "DSA Fundamentals",
  "Competitive Programming",
  "LeetCode Interview Preparation",
  "FAANG/MAANG Interview Preparation",
  "Internship Preparation",
  "Software Engineering Interview Preparation",
  "General Problem Solving",
];

const PLATFORMS = ["LeetCode", "Codeforces", "CSES", "AtCoder", "CodeChef", "Other"];
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const GOAL_PRESETS = [
  { label: "30 min", mins: 30 },
  { label: "1 hour", mins: 60 },
  { label: "2 hours", mins: 120 },
  { label: "3 hours", mins: 180 },
  { label: "4 hours", mins: 240 },
];

export const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, signOut } = useAuth();

  const onboardingQuery = useQuery({
    queryKey: ["me", "onboarding"],
    queryFn: () => apiRequest<OnboardingResponse>("/users/me/onboarding"),
  });

  const roadmapsQuery = useQuery({
    queryKey: ["roadmaps", "list"],
    queryFn: () => apiRequest<{ roadmaps: any[] }>("/roadmaps"),
  });

  const [step, setStep] = useState(1);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [country, setCountry] = useState("");
  const [bio, setBio] = useState("");
  const [goals, setGoals] = useState<string[]>(["DSA Fundamentals"]);
  const [expLevel, setExpLevel] = useState<ExperienceLevel>("beginner");
  const [platforms, setPlatforms] = useState<string[]>(["LeetCode"]);
  const [dailyMinutes, setDailyMinutes] = useState(180);
  const [selectedRoadmapId, setSelectedRoadmapId] = useState<string>("");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [studyDays, setStudyDays] = useState<string[]>(WEEKDAYS);
  const [timezone, setTimezone] = useState("Asia/Dhaka");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");
  const [usernameViolated, setUsernameViolated] = useState(false);

  useEffect(() => {
    const trimmed = username.trim();
    if (!USERNAME_REGEX.test(trimmed)) {
      setUsernameStatus("idle");
      return;
    }
    setUsernameStatus("checking");
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{ available: boolean }>(
          `/users/me/username-available?username=${encodeURIComponent(trimmed)}`
        );
        setUsernameStatus(res.available ? "available" : "taken");
      } catch {
        setUsernameStatus("idle");
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [username]);

  useEffect(() => {
    const data = onboardingQuery.data;
    if (!data) return;
    if (data.onboarding_completed) {
      navigate("/dashboard", { replace: true });
      return;
    }
    const p = data.profile;
    setStep(data.onboarding_current_step || 1);
    if (p.full_name) setFullName(p.full_name);
    if (p.username) setUsername(p.username);
    if (p.country) setCountry(p.country);
    if (p.bio) setBio(p.bio);
    if (p.learning_goals?.length) setGoals(p.learning_goals);
    if (p.experience_level) setExpLevel(p.experience_level);
    if (p.preferred_platforms?.length) setPlatforms(p.preferred_platforms);
    if (p.daily_study_goal_minutes) setDailyMinutes(p.daily_study_goal_minutes);
    if (p.preferred_study_days?.length) setStudyDays(p.preferred_study_days);
    if (p.timezone) setTimezone(p.timezone);
  }, [onboardingQuery.data, navigate]);

  useEffect(() => {
    const rm = roadmapsQuery.data?.roadmaps?.[0];
    if (rm && !selectedRoadmapId) {
      setSelectedRoadmapId(rm.id);
    }
  }, [roadmapsQuery.data, selectedRoadmapId]);

  if (onboardingQuery.isLoading) {
    return <OrbitLoader fullScreen label="Loading your onboarding progress..." />;
  }

  const toggleItem = (list: string[], item: string, setter: (v: string[]) => void) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const persistStep = async (nextStep: number) => {
    setError(null);
    if (step === 2) {
      if (!fullName.trim()) {
        setError("Please enter your full name.");
        return;
      }
      if (!USERNAME_REGEX.test(username.trim())) {
        setError(USERNAME_RULE_TEXT);
        return;
      }
      if (usernameStatus === "taken") {
        setError("That username is already taken. Please choose a unique username.");
        return;
      }
    }
    setSaving(true);
    try {
      await apiRequest("/users/me/onboarding", {
        method: "PUT",
        body: JSON.stringify({
          current_step: nextStep,
          full_name: fullName.trim() || undefined,
          username: username.trim() || undefined,
          country: country.trim() || undefined,
          bio: bio.trim() || undefined,
          learning_goals: goals,
          experience_level: expLevel,
          preferred_platforms: platforms,
          daily_study_goal_minutes: dailyMinutes,
          preferred_study_days: studyDays,
          timezone,
        }),
      });
      setStep(nextStep);
    } catch (err: any) {
      setError(err.message || "Failed to save onboarding step.");
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async () => {
    setError(null);
    setSaving(true);
    try {
      await apiRequest("/users/me/onboarding/complete", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName.trim(),
          username: username.trim(),
          country: country.trim() || undefined,
          bio: bio.trim() || undefined,
          learning_goals: goals,
          experience_level: expLevel,
          preferred_platforms: platforms,
          daily_study_goal_minutes: dailyMinutes,
          preferred_study_days: studyDays,
          timezone,
          roadmap_id: selectedRoadmapId || undefined,
          start_date: startDate,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      navigate("/dashboard", { replace: true });
    } catch (err: any) {
      setError(err.message || "Could not complete onboarding.");
    } finally {
      setSaving(false);
    }
  };

  const roadmaps = roadmapsQuery.data?.roadmaps || [];

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent p-4 text-text-main sm:p-6">
      <div className="w-full max-w-2xl rounded-2xl bg-surface/85 p-7 backdrop-blur-xl lg:p-8">
        {/* Progress Header */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/codeorbit-logo.png"
              alt="StackFlow"
              className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-[0_0_20px_rgba(139,92,246,0.25)]"
            />
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-primary">
                Step {step} of 9
              </div>
              <h1 className="text-xl font-bold">Welcome to StackFlow</h1>
            </div>
          </div>
          <button onClick={signOut} className="text-xs text-text-muted hover:text-red-400">
            Sign Out
          </button>
        </div>

        <div className="mb-6 h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
          <div
            className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-300"
            style={{ width: `${(step / 9) * 100}%` }}
          />
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold tracking-tight">Your personal DSA and CP study plan</h2>
            <ul className="space-y-3 text-sm text-text-muted">
              <li className="flex items-center gap-2.5"><span className="material-symbols-outlined text-accent text-[18px]">check_circle</span> Follow a structured 270-day study roadmap</li>
              <li className="flex items-center gap-2.5"><span className="material-symbols-outlined text-accent text-[18px]">check_circle</span> Track 720+ coding problems across LeetCode, CSES, Codeforces, and AtCoder</li>
              <li className="flex items-center gap-2.5"><span className="material-symbols-outlined text-accent text-[18px]">check_circle</span> Review solved problems on schedule with private Markdown notes</li>
              <li className="flex items-center gap-2.5"><span className="material-symbols-outlined text-accent text-[18px]">check_circle</span> Sync your progress between Web and Android</li>
            </ul>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Personal Profile</h2>
            <div className="rounded-xl bg-canvas px-4 py-2.5 text-xs text-text-muted">
              <strong className="text-text-main">{user?.email}</strong>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Full Name *</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Mohatamim" className="w-full rounded-xl border border-border bg-canvas px-4 py-2.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Username *</label>
              <input
                value={username}
                onChange={(e) => {
                  const res = processUsernameInput(e.target.value);
                  setUsername(res.value);
                  setUsernameViolated(res.violated);
                }}
                placeholder="mohatamim"
                maxLength={30}
                className="w-full rounded-xl border border-border bg-canvas px-4 py-2.5 font-mono text-sm"
              />
              {usernameViolated ? (
                <p className="mt-1 text-xs text-red-400">{USERNAME_RULE_TEXT}</p>
              ) : (
                <>
                  {usernameStatus === "checking" && (
                    <p className="mt-1 text-xs text-text-muted">Checking username availability...</p>
                  )}
                  {usernameStatus === "available" && (
                    <p className="mt-1 text-xs text-accent">Username is available</p>
                  )}
                  {usernameStatus === "taken" && (
                    <p className="mt-1 text-xs text-red-400">Username is already taken</p>
                  )}
                </>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium">Country (optional)</label>
                <input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Bangladesh" className="w-full rounded-xl border border-border bg-canvas px-4 py-2.5 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Short Bio (optional)</label>
                <input value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Preparing for SWE interviews" className="w-full rounded-xl border border-border bg-canvas px-4 py-2.5 text-sm" />
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Select Your Learning Goals</h2>
            <div className="flex flex-wrap gap-2">
              {LEARNING_GOALS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => toggleItem(goals, g, setGoals)}
                  className={`rounded-xl px-3.5 py-2 text-sm transition ${
                    goals.includes(g) ? "bg-primary/15 text-primary ring-1 ring-primary/40" : "bg-canvas text-text-muted"
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <h2 className="text-lg font-semibold">Current Experience Level</h2>
            {(["beginner", "intermediate", "advanced"] as ExperienceLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setExpLevel(lvl)}
                className={`flex w-full items-center justify-between rounded-xl p-4 text-left capitalize transition ${
                  expLevel === lvl ? "bg-primary/15 ring-1 ring-primary/40" : "bg-canvas"
                }`}
              >
                <span className="font-semibold">{lvl}</span>
                <span className="material-symbols-outlined text-primary">
                  {expLevel === lvl ? "radio_button_checked" : "radio_button_unchecked"}
                </span>
              </button>
            ))}
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Preferred Coding Platforms</h2>
            <p className="text-xs text-text-muted">Just your preferences for now. You can link handles later.</p>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => toggleItem(platforms, p, setPlatforms)}
                  className={`rounded-xl px-4 py-2 text-sm transition ${
                    platforms.includes(p) ? "bg-accent/15 text-accent ring-1 ring-accent/40" : "bg-canvas text-text-muted"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Daily Study Goal</h2>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {GOAL_PRESETS.map((p) => (
                <button
                  key={p.mins}
                  type="button"
                  onClick={() => setDailyMinutes(p.mins)}
                  className={`rounded-xl py-2.5 text-sm font-medium transition ${
                    dailyMinutes === p.mins ? "bg-primary/15 text-primary ring-1 ring-primary/40" : "bg-canvas text-text-muted"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div>
              <label className="mb-1 block text-xs text-text-muted">Custom minutes per day</label>
              <input
                type="number"
                min={15}
                max={720}
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(Number(e.target.value) || 60)}
                className="w-40 rounded-xl border border-border bg-canvas px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
        )}

        {step === 7 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Choose Your Learning Roadmap</h2>
            {roadmaps.length === 0 ? (
              <div className="rounded-xl bg-canvas p-4 text-sm text-text-muted">
                Default roadmap: <strong>DSA &amp; Competitive Programming (9 Months)</strong> with 270 days, 144 topics, and 720 problems.
              </div>
            ) : (
              roadmaps.map((rm) => (
                <div
                  key={rm.id}
                  onClick={() => setSelectedRoadmapId(rm.id)}
                  className={`cursor-pointer rounded-xl p-4 transition ${
                    selectedRoadmapId === rm.id ? "bg-primary/10 ring-1 ring-primary/40" : "bg-canvas"
                  }`}
                >
                  <div className="font-semibold">{String(rm.title || "").replace(/\s*[—–]\s*/g, " - ")}</div>
                  <p className="mt-1 text-xs text-text-muted">
                    Structured 9-month coding track across LeetCode, CSES, Codeforces, and AtCoder.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-3 font-mono text-xs text-accent">
                    <span>{rm.total_days || 270} Days</span>
                    <span>{rm.total_topics || 144} Topics</span>
                    <span>{rm.total_problems || 720} Problems</span>
                    <span>~{rm.daily_hours_target || 3}h/day</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {step === 8 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Schedule Configuration</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium">Start Date</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Timezone</label>
                <CustomSelect
                  ariaLabel="Timezone"
                  value={timezone}
                  onChange={setTimezone}
                  options={[
                    { value: "Asia/Dhaka", label: "Asia/Dhaka (UTC+6)" },
                    { value: "UTC", label: "UTC" },
                    { value: "Asia/Kolkata", label: "Asia/Kolkata (UTC+5:30)" },
                    { value: "America/New_York", label: "America/New_York" },
                    { value: "Europe/London", label: "Europe/London" },
                  ]}
                  className="w-full py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">Preferred Study Days</label>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleItem(studyDays, d, setStudyDays)}
                    className={`rounded-lg px-3 py-1.5 text-xs uppercase transition ${
                      studyDays.includes(d) ? "bg-primary/15 text-primary ring-1 ring-primary/40" : "bg-canvas text-text-muted"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 9 && (
          <div className="space-y-3 text-sm">
            <h2 className="text-lg font-semibold">Review your setup</h2>
            <div className="space-y-2 rounded-xl bg-canvas p-4">
              <div><span className="text-text-muted">Name:</span> <strong>{fullName}</strong> (@{username})</div>
              <div><span className="text-text-muted">Experience:</span> <span className="capitalize">{expLevel}</span></div>
              <div><span className="text-text-muted">Goals:</span> {goals.join(", ")}</div>
              <div><span className="text-text-muted">Daily Target:</span> {dailyMinutes} min/day</div>
              <div><span className="text-text-muted">Start Date &amp; TZ:</span> {startDate} ({timezone})</div>
            </div>
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="mt-8 flex items-center justify-between">
          <button
            type="button"
            disabled={step === 1 || saving}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="rounded-xl bg-canvas px-4 py-2 text-sm font-medium text-text-muted disabled:opacity-40"
          >
            Back
          </button>

          {step < 9 ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => persistStep(step + 1)}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white"
            >
              {saving && <OrbitLoader size="sm" />}
              <span>{step === 1 ? "Get Started" : "Save & Continue"}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleComplete}
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-slate-950"
            >
              {saving && <OrbitLoader size="sm" />}
              <span>Start Learning</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
