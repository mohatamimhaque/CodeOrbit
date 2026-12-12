import React, { Suspense, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { useAuth, useTheme } from "./providers";
import { apiRequest } from "../lib/api-client";
import { UserProfile } from "../types/domain";
import { PageSkeleton } from "../components/PageSkeleton";

const NAV_GROUPS = [
  {
    section: "Workspace",
    items: [
      { to: "/dashboard", icon: "space_dashboard", label: "Dashboard" },
      { to: "/roadmap", icon: "route", label: "Study Roadmap" },
      { to: "/tasks", icon: "checklist", label: "Daily Tasks" },
    ],
  },
  {
    section: "Problem Solving",
    items: [
      { to: "/problems", icon: "code_blocks", label: "Problem Bank" },
      { to: "/revision", icon: "history_edu", label: "Revision Queue" },
      { to: "/study-sessions", icon: "timer", label: "Focus Timer" },
      { to: "/analytics", icon: "monitoring", label: "Analytics" },
    ],
  },
  {
    section: "Online Judges",
    items: [
      { to: "/integrations/leetcode", icon: "terminal", label: "LeetCode" },
      { to: "/integrations/codeforces", icon: "leaderboard", label: "Codeforces" },
    ],
  },
  {
    section: "Account",
    items: [
      { to: "/settings", icon: "settings", label: "Settings" },
    ],
  },
];

export const AppShell: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState("");
  const { signOut, user } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const profileQuery = useQuery({
    queryKey: ["me", "profile"],
    queryFn: () => apiRequest<{ profile: UserProfile }>("/users/me/profile"),
  });

  const profile = profileQuery.data?.profile;

  return (
    <div className="flex min-h-screen bg-transparent text-text-main">
      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-sm lg:hidden"
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`orbit-sidebar fixed inset-y-0 left-0 z-40 flex flex-col bg-canvas/70 transition-all duration-200 lg:relative lg:inset-auto ${
          collapsed ? "w-[74px]" : "w-64"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        {/* Collapse / Expand Edge Pill (Desktop) */}
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:flex absolute -right-3 top-5 z-50 h-6 w-6 items-center justify-center rounded-full bg-canvas text-text-muted shadow-md ring-1 ring-white/10 transition hover:bg-primary hover:text-white"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <span className="material-symbols-outlined text-[16px]">
            {collapsed ? "chevron_right" : "chevron_left"}
          </span>
        </button>

        {/* Brand Header */}
        <div className={`flex h-16 shrink-0 items-center ${collapsed ? "justify-center px-2" : "justify-between px-4"}`}>
          <Link
            to="/dashboard"
            className={`flex items-center overflow-hidden ${collapsed ? "justify-center" : "gap-2.5"}`}
            title="StackFlow"
          >
            <img
              src="/codeorbit-logo.png"
              alt="StackFlow"
              className="h-9 w-9 shrink-0 rounded-xl object-cover"
            />
            {!collapsed && (
              <div className="truncate">
                <div className="text-base font-bold tracking-tight">StackFlow</div>
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_8px_rgba(45,212,191,0.8)]" />
                  <span>DSA &amp; CP Practice</span>
                </div>
              </div>
            )}
          </Link>
        </div>

        <nav className={`flex-1 overflow-y-auto py-3 ${collapsed ? "space-y-3 px-2" : "space-y-4 px-3"}`}>
          {NAV_GROUPS.map((group, gIdx) => (
            <div key={group.section} className="space-y-1">
              {!collapsed ? (
                <div className="px-3 pb-1 font-mono text-[10px] font-semibold uppercase tracking-widest text-text-muted/70">
                  {group.section}
                </div>
              ) : (
                gIdx > 0 && <div className="mx-auto my-2 h-px w-6 bg-border/50" />
              )}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={collapsed ? item.label : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `group flex items-center rounded-xl transition-all duration-150 ${
                      collapsed ? "mx-auto h-10 w-10 justify-center px-0" : "justify-between px-3 py-2 text-sm font-medium"
                    } ${
                      isActive
                        ? "bg-gradient-to-r from-primary/20 via-primary/10 to-transparent text-primary shadow-[0_4px_16px_rgba(139,92,246,0.12)]"
                        : "text-text-muted hover:bg-surface-elevated/70 hover:text-text-main"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className={`flex min-w-0 items-center ${collapsed ? "justify-center" : "gap-3"}`}>
                        <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!collapsed && isActive && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary shadow-[0_0_10px_rgba(139,92,246,0.9)]" />
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}

          {profile?.is_admin && (
            <NavLink
              to="/admin"
              title={collapsed ? "Admin Content" : undefined}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `mt-3 flex items-center rounded-xl text-sm font-medium transition-colors ${
                  collapsed ? "mx-auto h-10 w-10 justify-center px-0" : "gap-3 px-3 py-2.5"
                } ${
                  isActive
                    ? "bg-primary/20 text-primary"
                    : "bg-primary/5 text-primary/80 hover:bg-primary/15"
                }`
              }
            >
              <span className="material-symbols-outlined text-[20px]">admin_panel_settings</span>
              {!collapsed && <span className="truncate">Admin Content</span>}
            </NavLink>
          )}
        </nav>

        <div className={collapsed ? "p-2" : "p-3"}>
          <button
            onClick={signOut}
            title={collapsed ? "Sign Out" : undefined}
            className={`flex items-center rounded-xl text-sm font-medium text-text-muted transition hover:bg-red-500/10 hover:text-red-400 ${
              collapsed ? "mx-auto h-10 w-10 justify-center px-0" : "w-full gap-3 px-3 py-2.5"
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">logout</span>
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="orbit-navbar sticky top-0 z-30 flex h-16 items-center justify-between gap-4 bg-canvas/65 px-5 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              onClick={() => setMobileOpen((o) => !o)}
              className="rounded-xl p-2 text-text-muted transition hover:bg-surface-elevated/60 hover:text-text-main lg:hidden"
              aria-label="Open menu"
            >
              <span className="material-symbols-outlined">menu</span>
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const term = quickSearch.trim();
                navigate(term ? `/problems?q=${encodeURIComponent(term)}` : "/problems");
              }}
              className="relative hidden w-full max-w-sm items-center sm:flex"
            >
              <span className="material-symbols-outlined pointer-events-none absolute left-3 text-[17px] text-text-muted">
                search
              </span>
              <input
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Search 720+ coding problems..."
                className="w-full rounded-xl border border-border bg-surface-elevated/45 py-2 pl-9 pr-3.5 text-xs text-text-main placeholder:text-text-muted outline-none transition focus:border-primary/50 focus:bg-surface-elevated/70 focus:ring-2 focus:ring-primary/30"
              />
            </form>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/problems"
              className="hidden items-center gap-1.5 rounded-xl bg-primary/15 px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/25 md:inline-flex"
            >
              <span className="material-symbols-outlined text-[16px]">code</span>
              <span>Practice</span>
            </Link>
            <button
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 rounded-xl bg-surface-elevated/45 px-3 py-1.5 text-xs font-medium text-text-main transition hover:bg-surface-elevated/80"
              aria-label="Toggle color theme"
            >
              <span className="material-symbols-outlined text-[18px]">
                {theme === "dark" ? "light_mode" : "dark_mode"}
              </span>
              <span className="hidden sm:inline">{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
            <Link
              to="/settings"
              className="flex items-center gap-2 rounded-xl bg-surface-elevated/45 px-3 py-1.5 transition hover:bg-surface-elevated/80"
              title="Profile & Settings"
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-primary/30 to-accent/30 text-xs font-bold text-primary">
                {(profile?.full_name || user?.email || "U")[0].toUpperCase()}
              </div>
              <span className="max-w-[140px] truncate text-xs font-medium text-text-main">
                {profile?.username ? `@${profile.username}` : user?.email}
              </span>
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className={`mx-auto w-full ${location.pathname.startsWith("/problems/") ? "max-w-[1440px]" : "max-w-6xl"}`}
          >
            <Suspense fallback={<PageSkeleton variant="list" />}>
              <Outlet />
            </Suspense>
          </motion.div>
        </main>
      </div>
    </div>
  );
};
