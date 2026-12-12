import React, { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "../../lib/supabase";
import { OrbitLoader } from "../../components/OrbitLoader";

const emailSchema = z.string().trim().email("Enter a valid email address");
const otpSchema = z.string().regex(/^\d{8}$/, "Enter the exact 8-digit verification code");

export const LoginPage: React.FC = () => {
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0].message);
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: parsed.data,
        options: { shouldCreateUser: true },
      });
      if (error) {
        const isRateLimit =
          error.status === 429 ||
          /rate[_ ]?limit|over_email_send_rate_limit|too many requests|for security purposes/i.test(error.message || "");
        if (isRateLimit) {
          setCooldown(60);
          setErrorMsg(
            "Too many verification code requests. Please wait at least 60 seconds before requesting another code."
          );
        } else {
          setErrorMsg(error.message);
        }
      } else {
        setStep("otp");
        setCooldown(60);
        setInfoMsg(`An 8-digit verification code was sent to ${parsed.data}`);
      }
    } catch {
      setErrorMsg("Network error while requesting verification code.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsed = otpSchema.safeParse(otp);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0].message);
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: parsed.data,
        type: "email",
      });
      if (error) {
        const isRateLimit =
          error.status === 429 ||
          /rate[_ ]?limit|too many requests/i.test(error.message || "");
        setErrorMsg(
          isRateLimit
            ? "Too many verification attempts. Please wait a minute and request a new code."
            : error.message || "Invalid or expired 8-digit OTP code."
        );
      }
    } catch {
      setErrorMsg("Network error while verifying OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleOtpInputChange = (val: string) => {
    const digitsOnly = val.replace(/\D/g, "").slice(0, 8);
    setOtp(digitsOnly);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent p-4 sm:p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface/85 p-7 sm:p-8 backdrop-blur-xl">
        <div className="mb-6 flex items-center gap-3.5">
          <img
            src="/codeorbit-logo.png"
            alt="CodeOrbit"
            className="h-11 w-11 shrink-0 rounded-xl object-cover shadow-[0_0_24px_rgba(139,92,246,0.25)]"
          />
          <div>
            <h1 className="text-xl font-bold tracking-tight">CodeOrbit</h1>
            <p className="mt-0.5 text-xs text-text-muted">DSA &amp; Competitive Programming Workspace</p>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="mb-4 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-accent">
            {infoMsg}
          </div>
        )}

        {step === "email" ? (
          <form onSubmit={handleSendOtp} className="space-y-4">
            <div>
              <label htmlFor="email-input" className="mb-1.5 block text-sm font-medium text-text-main">
                Email Address
              </label>
              <input
                id="email-input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
                className="w-full rounded-xl border border-border bg-canvas px-4 py-3 text-sm text-text-main outline-none focus:border-primary"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
            >
              {loading ? <OrbitLoader size="sm" /> : <span className="material-symbols-outlined text-[18px]">mail</span>}
              <span>{loading ? "Sending 8-Digit Code..." : "Continue with Email OTP"}</span>
            </button>

            <p className="text-center text-xs text-text-muted">
              Sign in passwordlessly with an 8-digit verification code.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {["LeetCode", "Codeforces", "CSES", "AtCoder"].map((j) => (
                <span key={j} className="rounded-lg bg-surface-elevated/70 px-2.5 py-1 font-mono text-[11px] text-text-muted">
                  {j}
                </span>
              ))}
            </div>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-5">
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span>
                Code sent to <strong className="text-text-main">{email}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setOtp("");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="font-medium text-primary transition hover:text-accent"
              >
                Change email
              </button>
            </div>

            {/* Single accessible 8-digit input styled as 8 discrete cells */}
            <div>
              <label htmlFor="otp-8-digit" className="mb-2 block text-sm font-medium">
                8-Digit Verification Code
              </label>
              <div className="relative">
                <input
                  id="otp-8-digit"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  value={otp}
                  onChange={(e) => handleOtpInputChange(e.target.value)}
                  aria-label="8-digit verification code"
                  className="peer absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
                  autoFocus
                />
                <div className="grid grid-cols-8 gap-1.5">
                  {Array.from({ length: 8 }).map((_, idx) => {
                    const ch = otp[idx] || "";
                    const isActive = otp.length === idx || (otp.length === 8 && idx === 7);
                    return (
                      <div
                        key={idx}
                        className={`flex h-12 items-center justify-center rounded-xl border bg-canvas font-mono text-lg font-bold transition ${
                          isActive
                            ? "border-primary ring-2 ring-primary/30"
                            : ch
                            ? "border-accent/60 text-text-main"
                            : "border-border text-text-muted"
                        }`}
                      >
                        {ch}
                      </div>
                    );
                  })}
                </div>
              </div>
              <p className="mt-2 text-xs text-text-muted">
                Tip: You can paste the entire 8-digit code directly from your email.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading || otp.length !== 8}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
            >
              {loading ? <OrbitLoader size="sm" /> : <span className="material-symbols-outlined text-[18px]">verified</span>}
              <span>{loading ? "Verifying Code..." : "Verify and Sign In"}</span>
            </button>

            <div className="flex items-center justify-between text-xs">
              <span className="text-text-muted">Didn&apos;t receive the email?</span>
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={() => handleSendOtp()}
                className="font-semibold text-accent disabled:text-text-muted"
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend 8-Digit Code"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
