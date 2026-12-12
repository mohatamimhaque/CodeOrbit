import React, { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "./providers";
import { AppShell } from "./AppShell";
import { OrbitLoader } from "../components/OrbitLoader";
import { apiRequest } from "../lib/api-client";
import { OnboardingResponse, UserProfile } from "../types/domain";
import { LoginPage } from "../features/auth/LoginPage";
import { OnboardingPage } from "../features/onboarding/OnboardingPage";
import { trackPageView } from "../lib/analytics";

const DashboardPage = lazy(() => import("../features/dashboard/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const RoadmapPage = lazy(() => import("../features/roadmap/RoadmapPage").then((m) => ({ default: m.RoadmapPage })));
const RoadmapDayPage = lazy(() => import("../features/roadmap/RoadmapDayPage").then((m) => ({ default: m.RoadmapDayPage })));
const DailyTasksPage = lazy(() => import("../features/daily-tasks/DailyTasksPage").then((m) => ({ default: m.DailyTasksPage })));
const ProblemsPage = lazy(() => import("../features/problems/ProblemsPage").then((m) => ({ default: m.ProblemsPage })));
const ProblemDetailPage = lazy(() => import("../features/problems/ProblemDetailPage").then((m) => ({ default: m.ProblemDetailPage })));
const RevisionsPage = lazy(() => import("../features/revisions/RevisionsPage").then((m) => ({ default: m.RevisionsPage })));
const AnalyticsPage = lazy(() => import("../features/analytics/AnalyticsPage").then((m) => ({ default: m.AnalyticsPage })));
const PlatformProfilePage = lazy(() => import("../features/integrations/PlatformProfilePage").then((m) => ({ default: m.PlatformProfilePage })));
const StudySessionsPage = lazy(() => import("../features/study-sessions/StudySessionsPage").then((m) => ({ default: m.StudySessionsPage })));
const SettingsPage = lazy(() => import("../features/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazy(() => import("../features/admin/AdminPage").then((m) => ({ default: m.AdminPage })));

const AuthGate: React.FC = () => {
  const { user, authReady, signOut } = useAuth();
  const onboardingQ = useQuery({
    queryKey: ["me", "onboarding"],
    enabled: !!user,
    queryFn: () => apiRequest<OnboardingResponse>("/users/me/onboarding"),
  });

  if (!authReady || (user && onboardingQ.isLoading)) {
    return <OrbitLoader fullScreen label="Verifying your CodeOrbit session..." />;
  }
  if (!user) return <Navigate to="/login" replace />;
  if (onboardingQ.isError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-text-main">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-7 text-center">
          <span className="material-symbols-outlined text-4xl text-amber-400">cloud_off</span>
          <h1 className="mt-3 text-lg font-bold">Could not verify your account</h1>
          <p className="mt-2 text-xs text-text-muted">
            {(onboardingQ.error as Error)?.message || "Unable to reach the server. Please retry."}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onboardingQ.refetch()}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="rounded-xl bg-surface-elevated px-4 py-2 text-xs font-semibold text-text-muted transition hover:text-text-main"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (onboardingQ.data && !onboardingQ.data.onboarding_completed) {
    return <Navigate to="/onboarding" replace />;
  }
  return <Outlet />;
};

const AdminGate: React.FC = () => {
  const profileQ = useQuery({
    queryKey: ["me", "profile"],
    queryFn: () => apiRequest<{ profile: UserProfile }>("/users/me/profile"),
  });

  if (profileQ.isLoading) {
    return <OrbitLoader fullScreen label="Checking permissions..." />;
  }
  if (profileQ.isError || !profileQ.data?.profile?.is_admin) {
    return <Navigate to="/dashboard" replace />;
  }
  return <AdminPage />;
};

const PublicOrLoginGate: React.FC = () => {
  const { user, authReady } = useAuth();
  if (!authReady) return <OrbitLoader fullScreen label="Checking authentication..." />;
  if (user) return <Navigate to="/dashboard" replace />;
  return <LoginPage />;
};

const OnboardingGate: React.FC = () => {
  const { user, authReady } = useAuth();
  if (!authReady) return <OrbitLoader fullScreen label="Loading..." />;
  if (!user) return <Navigate to="/login" replace />;
  return <OnboardingPage />;
};

export const AppRouter: React.FC = () => (
  <BrowserRouter>
    <GoogleAnalyticsTracker />
    <Suspense fallback={<OrbitLoader fullScreen label="Loading view..." />}>
      <Routes>
        <Route path="/login" element={<PublicOrLoginGate />} />
        <Route path="/onboarding" element={<OnboardingGate />} />
        <Route element={<AuthGate />}>
          <Route element={<AppShell />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/roadmap" element={<RoadmapPage />} />
            <Route path="/roadmap/days/:dayNumber" element={<RoadmapDayPage />} />
            <Route path="/tasks" element={<DailyTasksPage />} />
            <Route path="/problems" element={<ProblemsPage />} />
            <Route path="/problems/:problemId" element={<ProblemDetailPage />} />
            <Route path="/revision" element={<RevisionsPage />} />
            <Route path="/revisions" element={<Navigate to="/revision" replace />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/integrations/leetcode" element={<PlatformProfilePage key="leetcode" platform="leetcode" />} />
            <Route path="/integrations/codeforces" element={<PlatformProfilePage key="codeforces" platform="codeforces" />} />
            <Route path="/study-sessions" element={<StudySessionsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/admin" element={<AdminGate />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  </BrowserRouter>
);

const GoogleAnalyticsTracker: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    trackPageView(pathname);
  }, [pathname]);

  return null;
};
