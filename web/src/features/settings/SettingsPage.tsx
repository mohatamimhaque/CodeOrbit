import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { processUsernameInput, USERNAME_REGEX, USERNAME_RULE_TEXT } from "../../lib/username";
import { supabase } from "../../lib/supabase";
import { useAuth, useTheme } from "../../app/providers";
import { OrbitLoader } from "../../components/OrbitLoader";
import { PageSkeleton } from "../../components/PageSkeleton";
import { CustomSelect } from "../../components/CustomSelect";

const TIMEZONES = [
  "Asia/Dhaka",
  "UTC",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
];

function formatGoalHours(mins: number): string {
  const m = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m/day`;
  return r > 0 ? `${h}h ${r}m/day` : `${h}h/day`;
}

export const SettingsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user, signOut } = useAuth();
  const { theme, setTheme } = useTheme();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["me", "profile"],
    queryFn: () => apiRequest<any>("/users/me/profile"),
  });

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [country, setCountry] = useState("");
  const [bio, setBio] = useState("");
  const [dailyMins, setDailyMins] = useState(180);
  const [timezone, setTimezone] = useState("Asia/Dhaka");
  const [newEmail, setNewEmail] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [emailPending, setEmailPending] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [usernameViolated, setUsernameViolated] = useState(false);

  useEffect(() => {
    const p = data?.profile;
    if (!p) return;
    setFullName(p.full_name || "");
    setUsername(p.username || "");
    setCountry(p.country || "");
    setBio(p.bio || "");
    setDailyMins(p.daily_study_goal_minutes || 180);
    setTimezone(p.timezone || "Asia/Dhaka");
  }, [data]);

  const timezoneOptions = useMemo(() => {
    if (!timezone || TIMEZONES.includes(timezone)) return TIMEZONES;
    return [timezone, ...TIMEZONES];
  }, [timezone]);

  const saveMut = useMutation({
    mutationFn: () =>
      apiRequest("/users/me/profile", {
        method: "PUT",
        body: JSON.stringify({
          full_name: fullName.trim(),
          username: username.trim(),
          country: country.trim(),
          bio: bio.trim(),
          daily_study_goal_minutes: Math.max(15, Math.min(720, Number(dailyMins) || 60)),
          timezone,
          theme,
        }),
      }),
    onSuccess: () => {
      setMsg("Profile and preferences saved.");
      setErr(null);
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e: Error) => {
      setErr(e.message);
      setMsg(null);
    },
  });

  const handleEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = newEmail.trim();
    if (!target || emailPending) return;
    setErr(null);
    setMsg(null);
    setEmailPending(true);
    try {
      const { error } = await supabase.auth.updateUser({ email: target });
      if (error) setErr(error.message);
      else {
        setMsg("Verification email sent to confirm your new email address.");
        setNewEmail("");
      }
    } finally {
      setEmailPending(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirm !== "DELETE MY ACCOUNT" || deletePending) return;
    setErr(null);
    setDeletePending(true);
    try {
      await apiRequest("/users/me/account", {
        method: "DELETE",
        body: JSON.stringify({ confirmation_text: deleteConfirm }),
      });
      await signOut();
    } catch (e: any) {
      setErr(e.message);
      setDeletePending(false);
    }
  };

  if (isLoading) {
    return <PageSkeleton variant="list" />;
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl bg-surface p-8 text-center">
        <p className="text-sm font-medium text-text-main">Could not load your profile settings.</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white"
        >
          <span className="material-symbols-outlined text-[16px]">refresh</span>
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const initial = (fullName || username || user?.email || "C").charAt(0).toUpperCase();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 font-mono text-lg font-bold text-primary">
            {initial}
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-text-main">Profile &amp; Settings</h1>
            <p className="mt-0.5 text-xs text-text-muted">
              {username ? `@${username}` : ""}
              {username && user?.email ? " · " : ""}
              {user?.email || ""}
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl bg-canvas p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTheme("dark")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              theme === "dark" ? "bg-primary text-white" : "text-text-muted hover:text-text-main"
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">dark_mode</span>
            <span>Dark</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme("light")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              theme === "light" ? "bg-primary text-white" : "text-text-muted hover:text-text-main"
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">light_mode</span>
            <span>Light</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-xl bg-accent/10 p-4 text-sm text-accent">
          <span className="material-symbols-outlined text-[18px]">check_circle</span>
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="flex items-center gap-2 rounded-xl bg-red-500/10 p-4 text-sm text-red-400">
          <span className="material-symbols-outlined text-[18px]">error</span>
          <span>{err}</span>
        </div>
      )}

      {/* Profile Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!USERNAME_REGEX.test(username.trim())) {
            setErr(USERNAME_RULE_TEXT);
            setMsg(null);
            return;
          }
          saveMut.mutate();
        }}
        className="space-y-5 rounded-2xl bg-surface p-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-text-main">Edit Profile</h2>
          <span className="font-mono text-xs text-text-muted">Goal: {formatGoalHours(dailyMins)}</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-muted">Full Name</label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your name"
              className="w-full rounded-xl bg-canvas px-3.5 py-2.5 text-sm text-text-main placeholder:text-text-muted outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-muted">Username</label>
            <input
              value={username}
              onChange={(e) => {
                const res = processUsernameInput(e.target.value);
                setUsername(res.value);
                setUsernameViolated(res.violated);
              }}
              maxLength={30}
              placeholder="mohatamim"
              className="w-full rounded-xl bg-canvas px-3.5 py-2.5 font-mono text-sm text-text-main placeholder:text-text-muted outline-none focus:ring-2 focus:ring-primary/40"
            />
            {usernameViolated && <p className="mt-1 text-xs text-red-400">{USERNAME_RULE_TEXT}</p>}
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-muted">Country</label>
            <input
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Bangladesh"
              className="w-full rounded-xl bg-canvas px-3.5 py-2.5 text-sm text-text-main placeholder:text-text-muted outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-muted">Daily Study Goal (min)</label>
            <input
              type="number"
              min={15}
              max={720}
              step={15}
              value={dailyMins}
              onChange={(e) => setDailyMins(Number(e.target.value) || 60)}
              className="w-full rounded-xl bg-canvas px-3.5 py-2.5 font-mono text-sm text-text-main outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-muted">Timezone</label>
            <CustomSelect
              ariaLabel="Timezone"
              value={timezone}
              onChange={setTimezone}
              options={timezoneOptions.map((tz) => ({ value: tz, label: tz }))}
              className="w-full px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-muted">Theme</label>
            <CustomSelect
              ariaLabel="Theme"
              value={theme}
              onChange={(val) => setTheme(val as "dark" | "light")}
              options={[
                { value: "dark", label: "Midnight Aurora (Dark)" },
                { value: "light", label: "Light" },
              ]}
              className="w-full px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-text-muted">Bio</label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="A short note about your coding goals..."
            className="w-full rounded-xl bg-canvas p-3.5 text-sm text-text-main placeholder:text-text-muted outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>

        <button
          type="submit"
          disabled={saveMut.isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          {saveMut.isPending && <OrbitLoader size="sm" />}
          <span>Save Profile</span>
        </button>
      </form>

      {/* Change Email */}
      <form onSubmit={handleEmailChange} className="space-y-3 rounded-2xl bg-surface p-6">
        <div>
          <h2 className="text-base font-semibold text-text-main">Change Email</h2>
          <p className="mt-0.5 text-xs text-text-muted">
            A verification link will be sent to your new email address via Supabase Auth.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <input
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="new-email@example.com"
            className="min-w-[240px] flex-1 rounded-xl bg-canvas px-3.5 py-2.5 text-sm text-text-main placeholder:text-text-muted outline-none focus:ring-2 focus:ring-primary/40"
          />
          <button
            type="submit"
            disabled={!newEmail.trim() || emailPending}
            className="inline-flex items-center gap-2 rounded-xl bg-primary/15 px-4 py-2.5 text-sm font-semibold text-primary transition hover:bg-primary/25 disabled:opacity-40"
          >
            {emailPending && <OrbitLoader size="sm" />}
            <span>Request Email Change</span>
          </button>
        </div>
      </form>

      {/* Danger Zone */}
      <section className="space-y-3 rounded-2xl bg-red-500/10 p-6">
        <h2 className="text-base font-semibold text-red-400">Delete Account</h2>
        <p className="text-xs text-text-muted">
          Deleting your account permanently removes your profile, progress, notes, bookmarks, and revision history.
          Shared roadmap &amp; problem catalogue records are preserved.
        </p>
        <div className="flex flex-wrap gap-3">
          <input
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder="Type DELETE MY ACCOUNT"
            className="min-w-[240px] flex-1 rounded-xl bg-canvas px-3.5 py-2.5 font-mono text-sm text-text-main placeholder:text-text-muted outline-none focus:ring-2 focus:ring-red-500/40"
          />
          <button
            type="button"
            disabled={deleteConfirm !== "DELETE MY ACCOUNT" || deletePending}
            onClick={handleDeleteAccount}
            className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:opacity-40"
          >
            {deletePending && <OrbitLoader size="sm" />}
            <span>Delete Account</span>
          </button>
        </div>
      </section>
    </div>
  );
};
