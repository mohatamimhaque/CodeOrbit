import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { formatDayTitle } from "../../lib/format";
import { sanitizeHtml } from "../../lib/sanitize-html";
import { PageSkeleton } from "../../components/PageSkeleton";
import { SubmissionHeatmap } from "../../components/SubmissionHeatmap";
import { CustomSelect } from "../../components/CustomSelect";
import { ProblemStatus, TaskStatus } from "../../types/domain";

type SectionTab = "all" | "theory" | "resources" | "problems";

function resourceIcon(type?: string): string {
  if (!type) return "link";
  if (type.includes("youtube")) return "play_circle";
  if (type.includes("course")) return "school";
  if (type.includes("doc") || type.includes("article")) return "article";
  return "language";
}

export const DashboardPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [heatmapYear, setHeatmapYear] = useState<number | "current">("current");
  const [activeTab, setActiveTab] = useState<SectionTab>("all");
  const [actionError, setActionError] = useState<string | null>(null);

  const dashKey = ["dashboard", "today"] as const;

  const { data, isLoading, error } = useQuery({
    queryKey: dashKey,
    queryFn: () => apiRequest<any>("/dashboard/today"),
  });

  const patchDashCache = (updater: (old: any) => any) => {
    queryClient.setQueryData(dashKey, (old: any) => {
      if (!old) return old;
      const next = updater(old);
      const tasks = next.tasks || [];
      const doneCnt = tasks.filter((t: any) => t.user_status === "completed").length;
      const pct = tasks.length ? Math.round((doneCnt / tasks.length) * 1000) / 10 : 0;
      return { ...next, daily_completion_pct: pct };
    });
  };

  const invalidateDashboard = () => {
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
  };

  const taskMutation = useMutation({
    mutationFn: ({ taskId, enrollmentId, status }: { taskId: string; enrollmentId: string; status: TaskStatus }) =>
      apiRequest(`/tasks/${taskId}/progress`, {
        method: "PATCH",
        body: JSON.stringify({ enrollment_id: enrollmentId, status }),
      }),
    onMutate: async ({ taskId, status }) => {
      await queryClient.cancelQueries({ queryKey: dashKey });
      const prev = queryClient.getQueryData(dashKey);
      patchDashCache((old) => {
        const target = (old.tasks || []).find((t: any) => t.id === taskId);
        return {
          ...old,
          tasks: (old.tasks || []).map((t: any) =>
            t.id === taskId ? { ...t, user_status: status } : t
          ),
          resources:
            target?.resource_id
              ? (old.resources || []).map((r: any) =>
                  r.id === target.resource_id
                    ? { ...r, user_status: status === "completed" ? "completed" : "not_started" }
                    : r
                )
              : old.resources,
          problems:
            target?.problem_id
              ? (old.problems || []).map((p: any) =>
                  p.id === target.problem_id
                    ? { ...p, user_status: status === "completed" ? "solved" : "not_started" }
                    : p
                )
              : old.problems,
        };
      });
      return { prev };
    },
    onError: (err: Error, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(dashKey, ctx.prev);
      setActionError(err.message || "Could not save change. Please try again.");
    },
    onSettled: invalidateDashboard,
  });

  const resourceMutation = useMutation({
    mutationFn: ({ resourceId, status, is_bookmarked }: { resourceId: string; status?: string; is_bookmarked?: boolean }) =>
      apiRequest(`/resources/${resourceId}/progress`, {
        method: "PATCH",
        body: JSON.stringify({ status, is_bookmarked }),
      }),
    onMutate: async ({ resourceId, status, is_bookmarked }) => {
      await queryClient.cancelQueries({ queryKey: dashKey });
      const prev = queryClient.getQueryData(dashKey);
      patchDashCache((old) => ({
        ...old,
        resources: (old.resources || []).map((r: any) =>
          r.id === resourceId
            ? {
                ...r,
                user_status: status ?? r.user_status,
                is_bookmarked: is_bookmarked ?? r.is_bookmarked,
              }
            : r
        ),
        tasks: status
          ? (old.tasks || []).map((t: any) =>
              t.resource_id === resourceId
                ? { ...t, user_status: status === "completed" ? "completed" : "not_started" }
                : t
            )
          : old.tasks,
      }));
      return { prev };
    },
    onError: (err: Error, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(dashKey, ctx.prev);
      setActionError(err.message || "Could not save change. Please try again.");
    },
    onSettled: invalidateDashboard,
  });

  const problemMutation = useMutation({
    mutationFn: ({ problemId, status }: { problemId: string; status: ProblemStatus }) =>
      apiRequest(`/problems/${problemId}/progress`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onMutate: async ({ problemId, status }) => {
      await queryClient.cancelQueries({ queryKey: dashKey });
      const prev = queryClient.getQueryData(dashKey);
      patchDashCache((old) => ({
        ...old,
        problems: (old.problems || []).map((p: any) =>
          p.id === problemId ? { ...p, user_status: status } : p
        ),
        tasks: (old.tasks || []).map((t: any) =>
          t.problem_id === problemId
            ? {
                ...t,
                user_status: status === "solved" ? "completed" : status === "attempted" ? "in_progress" : "not_started",
              }
            : t
        ),
      }));
      return { prev };
    },
    onError: (err: Error, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(dashKey, ctx.prev);
      setActionError(err.message || "Could not save change. Please try again.");
    },
    onSettled: () => {
      invalidateDashboard();
      queryClient.invalidateQueries({ queryKey: ["revisions"] });
    },
  });

  const bookmarkMutation = useMutation({
    mutationFn: (problemId: string) =>
      apiRequest(`/problems/${problemId}/bookmark`, { method: "POST", body: JSON.stringify({}) }),
    onMutate: async (problemId) => {
      await queryClient.cancelQueries({ queryKey: dashKey });
      const prev = queryClient.getQueryData(dashKey);
      patchDashCache((old) => ({
        ...old,
        problems: (old.problems || []).map((p: any) =>
          p.id === problemId ? { ...p, is_bookmarked: !p.is_bookmarked } : p
        ),
      }));
      return { prev };
    },
    onError: (err: Error, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(dashKey, ctx.prev);
      setActionError(err.message || "Could not save change. Please try again.");
    },
    onSettled: () => {
      invalidateDashboard();
      queryClient.invalidateQueries({ queryKey: ["problems"] });
    },
  });

  if (isLoading) {
    return <PageSkeleton variant="dashboard" />;
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-400">
        {(error as Error).message}
      </div>
    );
  }

  const enrollment = data?.enrollment;
  const day = data?.current_day;

  if (!enrollment) {
    return (
      <div className="rounded-2xl bg-surface/85 p-8 text-center">
        <h2 className="text-xl font-bold">No Active Roadmap Enrollment</h2>
        <p className="mt-2 text-sm text-text-muted">Enroll in the 9-Month DSA &amp; CP roadmap to begin your daily schedule.</p>
        <Link to="/roadmap" className="mt-4 inline-flex rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white">
          Explore Roadmaps
        </Link>
      </div>
    );
  }

  const theoryArticles = data.theory_articles || [];
  const topics = data.topics || [];
  const resources = data.resources || [];
  const problems = data.problems || [];
  const tasks = data.tasks || [];
  const dueRevisions = data.revisions_due_today || [];

  const doneResources = resources.filter((r: any) => r.user_status === "completed").length;
  const solvedProblems = problems.filter((p: any) => p.user_status === "solved").length;
  const doneTasks = tasks.filter((t: any) => t.user_status === "completed").length;

  const showTheory = (activeTab === "all" || activeTab === "theory") && theoryArticles.length > 0;
  const showResources = activeTab === "all" || activeTab === "resources";
  const showProblems = activeTab === "all" || activeTab === "problems";

  return (
    <div className="space-y-6">
      {actionError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} aria-label="Dismiss error" className="opacity-80 hover:opacity-100">
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}
      {/* Top Today's Hero Summary */}
      <div className="grid gap-4 lg:grid-cols-4">
        <div className="flex flex-col justify-between rounded-2xl bg-gradient-to-r from-surface/95 via-surface/90 to-primary/10 p-6 lg:col-span-2">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <span className="rounded-lg bg-primary/15 px-2.5 py-1 font-semibold text-primary">
                  TODAY · DAY {String(enrollment.current_day_number).padStart(3, "0")} / {enrollment.total_days || 270}
                </span>
                {day?.day_type && (
                  <span className="rounded-lg bg-surface-elevated px-2.5 py-1 text-[11px] uppercase text-text-muted">
                    {day.day_type.replace("_", " ")}
                  </span>
                )}
              </div>
              <Link
                to={`/roadmap/days/${enrollment.current_day_number}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent transition hover:text-primary"
              >
                <span>Day View</span>
                <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
              </Link>
            </div>

            <h1 className="mt-3 text-xl font-bold tracking-tight sm:text-2xl">
              {formatDayTitle(day?.title || enrollment.roadmap_title)}
            </h1>
          </div>

          {topics.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {topics.map((t: any) => (
                <span key={t.id} className="rounded-lg bg-canvas px-2.5 py-1 text-xs text-text-muted">
                  {t.name} {t.part_label ? `(${t.part_label})` : ""}
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-text-muted">
              {String(enrollment.roadmap_title || "").replace(/\s*[—–]\s*/g, " - ")}
            </p>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-2xl bg-surface/85 p-5">
          <div>
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span>Today&apos;s Progress</span>
              <span className="font-mono text-[11px] tabular-nums">Overall {data.overall_completion_pct}%</span>
            </div>
            <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-accent">{data.daily_completion_pct}%</div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-elevated">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-300"
                style={{ width: `${data.daily_completion_pct}%` }}
              />
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5 text-center font-mono text-[11px]">
            <div className="rounded-lg bg-canvas/85 py-1">
              <div className="font-bold tabular-nums text-text-main">{doneResources}/{resources.length}</div>
              <div className="text-[10px] text-text-muted">Guides</div>
            </div>
            <div className="rounded-lg bg-canvas/85 py-1">
              <div className="font-bold tabular-nums text-accent">{solvedProblems}/{problems.length}</div>
              <div className="text-[10px] text-text-muted">Solved</div>
            </div>
            <div className="rounded-lg bg-canvas/85 py-1">
              <div className="font-bold tabular-nums text-primary">{doneTasks}/{tasks.length}</div>
              <div className="text-[10px] text-text-muted">Tasks</div>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl bg-surface/85 p-5">
          <div>
            <div className="text-xs text-text-muted">Study Streak</div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-bold tabular-nums text-primary">{data.streaks?.current_streak ?? 0}</span>
              <span className="text-xs text-text-muted">days</span>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between rounded-xl bg-canvas/85 px-3 py-2 text-xs text-text-muted">
            <span>All-time longest</span>
            <strong className="font-mono tabular-nums text-text-main">{data.streaks?.longest_streak ?? 0}d</strong>
          </div>
        </div>
      </div>

      {/* Daily Progress Heatmap */}
      <SubmissionHeatmap
        title="Daily Learning Progress"
        unitLabel="learning points"
        calendar={data.activity_calendar || {}}
        activeYears={data.active_years || []}
        selectedYear={heatmapYear}
        onYearChange={setHeatmapYear}
        maxStreakOverride={heatmapYear === "current" ? data.streaks?.longest_streak : undefined}
      />

      {/* Today's Segmented Section Tabs (matching /roadmap/days/* UX) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl bg-surface/80 p-1.5">
          {[
            { key: "all", label: "All Sections", icon: "dashboard" },
            ...(theoryArticles.length > 0
              ? [{ key: "theory", label: "Theory", icon: "menu_book" }]
              : []),
            { key: "resources", label: `Resources (${resources.length})`, icon: "library_books" },
            { key: "problems", label: `Problems (${problems.length})`, icon: "code_blocks" },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as SectionTab)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition ${
                activeTab === tab.key
                  ? "bg-primary text-white shadow-sm"
                  : "text-text-muted hover:bg-surface-elevated/60 hover:text-text-main"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <Link
          to="/problems"
          className="text-xs font-medium text-primary transition hover:text-accent"
        >
          Browse All 720 Problems
        </Link>
      </div>

      {/* Today's Study Workspace (matching /roadmap/days/* layout) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Today's Theoretical HTML Study Guide */}
          {showTheory && (
            <section className="space-y-5">
              {theoryArticles.map((art: any) => (
                <article key={art.id} className="rounded-2xl bg-surface/85 p-6 sm:p-7">
                  <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-accent">
                        <span className="material-symbols-outlined text-[14px]">menu_book</span>
                        <span>Today&apos;s Theoretical Study Guide</span>
                      </span>
                      <h2 className="mt-1 text-xl font-bold tracking-tight">{art.title}</h2>
                      {art.summary && (
                        <p className="mt-1 text-xs text-text-muted">{art.summary}</p>
                      )}
                    </div>
                    {art.estimated_minutes && (
                      <span className="rounded-lg bg-surface-elevated px-3 py-1.5 font-mono text-xs text-text-muted">
                        ~{art.estimated_minutes} min read
                      </span>
                    )}
                  </div>
                  <div
                    className="co-th-root"
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(art.content_html) }}
                  />
                </article>
              ))}
            </section>
          )}

          {/* Today's Learning Resources */}
          {showResources && (
            <section className="rounded-2xl bg-surface/85 p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-tight">Today&apos;s Learning Resources ({resources.length})</h2>
                <span className="font-mono text-xs tabular-nums text-text-muted">
                  {doneResources} / {resources.length} completed
                </span>
              </div>

              {resources.length === 0 ? (
                <p className="text-xs text-text-muted">No external study resources assigned for today.</p>
              ) : (
                <div className="space-y-3">
                  {resources.map((res: any) => {
                    const done = res.user_status === "completed";
                    return (
                      <div
                        key={res.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas/85 px-4 py-3.5 transition hover:bg-surface-elevated/60"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              done ? "bg-accent/15 text-accent" : "bg-primary/15 text-primary"
                            }`}
                          >
                            <span className="material-symbols-outlined text-[19px]">
                              {done ? "task_alt" : resourceIcon(res.resource_type)}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <a
                              href={res.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex max-w-full items-center gap-1.5 text-sm font-semibold text-primary transition hover:text-accent"
                            >
                              <span className="truncate">{res.title}</span>
                              <span className="material-symbols-outlined shrink-0 text-[15px]">open_in_new</span>
                            </a>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-text-muted">
                              <span className="rounded bg-surface-elevated px-2 py-0.5 font-mono text-[10px] uppercase">
                                {(res.resource_type || "resource").replace("_", " ")}
                              </span>
                              {res.publisher_or_channel && <span className="truncate">{res.publisher_or_channel}</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            onClick={() => resourceMutation.mutate({ resourceId: res.id, is_bookmarked: !res.is_bookmarked })}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-surface-elevated/70 text-text-muted transition hover:text-accent"
                            aria-label="Bookmark resource"
                          >
                            <span className="material-symbols-outlined text-[18px]">
                              {res.is_bookmarked ? "bookmark" : "bookmark_border"}
                            </span>
                          </button>
                          <button
                            onClick={() =>
                              resourceMutation.mutate({
                                resourceId: res.id,
                                status: done ? "not_started" : "completed",
                              })
                            }
                            className={`h-8 rounded-lg px-3.5 text-xs font-semibold transition ${
                              done ? "bg-accent/20 text-accent" : "bg-surface-elevated text-text-muted hover:text-text-main"
                            }`}
                          >
                            {done ? "Completed" : "Mark Done"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Today's Practice Problems */}
          {showProblems && (
            <section className="rounded-2xl bg-surface/85 p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-tight">Today&apos;s Practice Problems ({problems.length})</h2>
                <span className="rounded-md bg-accent/15 px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-accent">
                  {solvedProblems}/{problems.length} AC
                </span>
              </div>

              {problems.length === 0 ? (
                <p className="text-xs text-text-muted">No practice problems scheduled for today.</p>
              ) : (
                <div className="space-y-3">
                  {problems.map((p: any) => (
                    <div
                      key={`${p.id}-${p.is_revision_reference}`}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-canvas/85 px-4 py-3.5 transition hover:bg-surface-elevated/60"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span
                          className={`material-symbols-outlined shrink-0 text-[20px] ${
                            p.user_status === "solved"
                              ? "text-accent"
                              : p.user_status === "attempted"
                                ? "text-amber-400"
                                : "text-text-muted/45"
                          }`}
                        >
                          {p.user_status === "solved"
                            ? "check_circle"
                            : p.user_status === "attempted"
                              ? "pending"
                              : "radio_button_unchecked"}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs tabular-nums text-text-muted">
                              #{String(p.problem_serial || "").padStart(3, "0")}
                            </span>
                            <Link
                              to={`/problems/${p.id}`}
                              className="truncate text-sm font-semibold text-text-main transition hover:text-primary"
                            >
                              {p.title}
                            </Link>
                            {p.is_revision_reference && (
                              <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                REVISION
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 flex items-center gap-2 text-xs">
                            <span className="rounded bg-surface-elevated px-2 py-0.5 font-mono text-[11px] uppercase text-text-muted">
                              {p.platform} {p.external_problem_id}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                                p.difficulty === "Easy"
                                  ? "bg-green-500/15 text-green-400"
                                  : p.difficulty === "Medium"
                                    ? "bg-amber-500/15 text-amber-400"
                                    : "bg-red-500/15 text-red-400"
                              }`}
                            >
                              {p.difficulty}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Link
                          to={`/problems/${p.id}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary/15 px-3 text-xs font-semibold text-primary transition hover:bg-primary/25"
                        >
                          <span className="material-symbols-outlined text-[15px]">code</span>
                          <span>Solve</span>
                        </Link>
                        <button
                          onClick={() => bookmarkMutation.mutate(p.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-surface-elevated/70 text-text-muted transition hover:text-accent"
                          aria-label="Bookmark problem"
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            {p.is_bookmarked ? "bookmark" : "bookmark_border"}
                          </span>
                        </button>
                        <CustomSelect
                          ariaLabel={`Status for ${p.title}`}
                          value={p.user_status}
                          onChange={(val) => problemMutation.mutate({ problemId: p.id, status: val as ProblemStatus })}
                          options={[
                            { value: "not_started", label: "Not Started" },
                            { value: "attempted", label: "Attempted" },
                            { value: "solved", label: "Solved" },
                            { value: "needs_revision", label: "Needs Revision" },
                          ]}
                          className={`h-8 px-2.5 text-xs font-semibold ${
                            p.user_status === "solved"
                              ? "border-accent/35 bg-accent/15 text-accent"
                              : p.user_status === "attempted"
                                ? "border-amber-500/35 bg-amber-500/15 text-amber-400"
                                : p.user_status === "needs_revision"
                                  ? "border-primary/35 bg-primary/15 text-primary"
                                  : "bg-surface text-text-main"
                          }`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right Sticky Companion Column */}
        <aside className="space-y-5 lg:col-span-4 lg:sticky lg:top-24 lg:self-start">
          {/* Today's Checklist */}
          <section className="rounded-2xl bg-surface/85 p-6">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight">Today&apos;s Checklist</h2>
              <span className="rounded-md bg-canvas px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-accent">
                {doneTasks}/{tasks.length}
              </span>
            </div>
            <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-300"
                style={{ width: `${tasks.length ? (doneTasks / tasks.length) * 100 : 0}%` }}
              />
            </div>

            <div className="space-y-2.5">
              {tasks.map((t: any) => {
                const done = t.user_status === "completed";
                return (
                  <button
                    key={t.id}
                    onClick={() =>
                      taskMutation.mutate({
                        taskId: t.id,
                        enrollmentId: enrollment.id,
                        status: done ? "not_started" : "completed",
                      })
                    }
                    className="flex w-full items-start gap-2.5 rounded-xl bg-canvas/85 px-3.5 py-2.5 text-left text-xs transition hover:bg-surface-elevated"
                  >
                    <span className={`material-symbols-outlined mt-0.5 text-[17px] ${done ? "text-accent" : "text-text-muted"}`}>
                      {done ? "check_box" : "check_box_outline_blank"}
                    </span>
                    <span className={done ? "line-through text-text-muted" : "text-text-main"}>{t.title}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Revisions Due Today */}
          <section className="rounded-2xl bg-surface/85 p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold tracking-tight">Revisions Due Today</h2>
              <Link to="/revision" className="text-xs font-medium text-primary transition hover:text-accent">
                Queue
              </Link>
            </div>
            {dueRevisions.length === 0 ? (
              <p className="text-xs text-text-muted">No revisions due today. Mark problems as solved to schedule review reminders.</p>
            ) : (
              <div className="space-y-2.5">
                {dueRevisions.map((r: any) => (
                  <Link
                    key={r.id}
                    to={`/problems/${r.problem_id}`}
                    className="block rounded-xl bg-canvas/85 px-3.5 py-2.5 text-xs transition hover:bg-surface-elevated"
                  >
                    <div className="font-semibold text-text-main">{r.problem_title}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-text-muted">
                      Interval {r.interval_days}d | Due {r.due_date}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Quick Study Shortcuts */}
          <section className="rounded-2xl bg-surface/85 p-5">
            <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-muted">Quick Tools</div>
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                to="/study-sessions"
                className="flex items-center gap-2 rounded-xl bg-canvas px-3 py-2.5 text-xs font-medium text-text-main transition hover:bg-surface-elevated hover:text-primary"
              >
                <span className="material-symbols-outlined text-[16px] text-primary">timer</span>
                <span>Focus Timer</span>
              </Link>
              <Link
                to={`/roadmap/days/${enrollment.current_day_number}`}
                className="flex items-center gap-2 rounded-xl bg-canvas px-3 py-2.5 text-xs font-medium text-text-main transition hover:bg-surface-elevated hover:text-accent"
              >
                <span className="material-symbols-outlined text-[16px] text-accent">calendar_today</span>
                <span>Day {enrollment.current_day_number} Page</span>
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};
