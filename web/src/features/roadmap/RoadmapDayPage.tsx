import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { formatDayTitle } from "../../lib/format";
import { sanitizeHtml } from "../../lib/sanitize-html";
import { OrbitLoader } from "../../components/OrbitLoader";
import { PageSkeleton } from "../../components/PageSkeleton";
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

export const RoadmapDayPage: React.FC = () => {
  const { dayNumber } = useParams<{ dayNumber: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const dayNum = Math.max(1, Number(dayNumber) || 1);
  const [activeTab, setActiveTab] = useState<SectionTab>("all");

  const { data, isLoading, error } = useQuery({
    queryKey: ["roadmaps", "day-detail", dayNum],
    queryFn: () => apiRequest<any>(`/roadmaps/days/${dayNum}`),
  });

  const dayKey = ["roadmaps", "day-detail", dayNum] as const;

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["revisions"] });
  };

  const patchDayCache = (updater: (day: any) => any) => {
    queryClient.setQueryData(dayKey, (old: any) => {
      if (!old?.day) return old;
      const nextDay = updater(old.day);
      const tasks = nextDay.tasks || [];
      const doneCnt = tasks.filter((t: any) => t.user_status === "completed").length;
      const pct = tasks.length ? Math.round((doneCnt / tasks.length) * 1000) / 10 : 0;
      return { ...old, day: { ...nextDay, daily_completion_pct: pct } };
    });
  };

  const setCurrentDayMut = useMutation({
    mutationFn: ({ eid, day }: { eid: string; day: number }) =>
      apiRequest(`/enrollments/${eid}`, { method: "PATCH", body: JSON.stringify({ current_day_number: day }) }),
    onMutate: async ({ day }) => {
      await queryClient.cancelQueries({ queryKey: dayKey });
      const prev = queryClient.getQueryData(dayKey);
      queryClient.setQueryData(dayKey, (old: any) =>
        old?.enrollment ? { ...old, enrollment: { ...old.enrollment, current_day_number: day } } : old
      );
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(dayKey, ctx.prev);
    },
    onSettled: invalidateAll,
  });

  const resourceMut = useMutation({
    mutationFn: ({ resourceId, status, is_bookmarked }: { resourceId: string; status?: string; is_bookmarked?: boolean }) =>
      apiRequest(`/resources/${resourceId}/progress`, {
        method: "PATCH",
        body: JSON.stringify({ status, is_bookmarked }),
      }),
    onMutate: async ({ resourceId, status, is_bookmarked }) => {
      await queryClient.cancelQueries({ queryKey: dayKey });
      const prev = queryClient.getQueryData(dayKey);
      patchDayCache((day) => ({
        ...day,
        resources: (day.resources || []).map((r: any) =>
          r.id === resourceId
            ? {
                ...r,
                user_status: status ?? r.user_status,
                is_bookmarked: is_bookmarked ?? r.is_bookmarked,
              }
            : r
        ),
        tasks: status
          ? (day.tasks || []).map((t: any) =>
              t.resource_id === resourceId
                ? { ...t, user_status: status === "completed" ? "completed" : "not_started" }
                : t
            )
          : day.tasks,
      }));
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(dayKey, ctx.prev);
    },
    onSettled: invalidateAll,
  });

  const problemMut = useMutation({
    mutationFn: ({ problemId, status }: { problemId: string; status: ProblemStatus }) =>
      apiRequest(`/problems/${problemId}/progress`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onMutate: async ({ problemId, status }) => {
      await queryClient.cancelQueries({ queryKey: dayKey });
      const prev = queryClient.getQueryData(dayKey);
      patchDayCache((day) => ({
        ...day,
        problems: (day.problems || []).map((p: any) =>
          p.id === problemId ? { ...p, user_status: status } : p
        ),
        tasks: (day.tasks || []).map((t: any) =>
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
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(dayKey, ctx.prev);
    },
    onSettled: invalidateAll,
  });

  const bookmarkMut = useMutation({
    mutationFn: (problemId: string) =>
      apiRequest(`/problems/${problemId}/bookmark`, { method: "POST", body: JSON.stringify({}) }),
    onMutate: async (problemId) => {
      await queryClient.cancelQueries({ queryKey: dayKey });
      const prev = queryClient.getQueryData(dayKey);
      patchDayCache((day) => ({
        ...day,
        problems: (day.problems || []).map((p: any) =>
          p.id === problemId ? { ...p, is_bookmarked: !p.is_bookmarked } : p
        ),
      }));
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(dayKey, ctx.prev);
    },
    onSettled: invalidateAll,
  });

  const taskMut = useMutation({
    mutationFn: ({ taskId, enrollmentId, status }: { taskId: string; enrollmentId: string; status: TaskStatus }) =>
      apiRequest(`/tasks/${taskId}/progress`, {
        method: "PATCH",
        body: JSON.stringify({ enrollment_id: enrollmentId, status }),
      }),
    onMutate: async ({ taskId, status }) => {
      await queryClient.cancelQueries({ queryKey: dayKey });
      const prev = queryClient.getQueryData(dayKey);
      patchDayCache((day) => {
        const target = (day.tasks || []).find((t: any) => t.id === taskId);
        return {
          ...day,
          tasks: (day.tasks || []).map((t: any) =>
            t.id === taskId ? { ...t, user_status: status } : t
          ),
          resources:
            target?.resource_id
              ? (day.resources || []).map((r: any) =>
                  r.id === target.resource_id
                    ? { ...r, user_status: status === "completed" ? "completed" : "not_started" }
                    : r
                )
              : day.resources,
          problems:
            target?.problem_id
              ? (day.problems || []).map((p: any) =>
                  p.id === target.problem_id
                    ? { ...p, user_status: status === "completed" ? "solved" : "not_started" }
                    : p
                )
              : day.problems,
        };
      });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(dayKey, ctx.prev);
    },
    onSettled: invalidateAll,
  });

  if (isLoading) {
    return <PageSkeleton variant="day" />;
  }

  if (error || !data?.day) {
    return (
      <div className="space-y-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-400">
        <div>{(error as Error)?.message || "Roadmap day not found."}</div>
        <Link to="/roadmap" className="inline-flex rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white">
          Back to Study Roadmap
        </Link>
      </div>
    );
  }

  const day = data.day;
  const enrollment = data.enrollment;
  const totalDays = data.total_days || 270;
  const isCurrent = enrollment?.current_day_number === day.day_number;

  const theoryArticles = day.theory_articles || [];
  const resources = day.resources || [];
  const problems = day.problems || [];
  const tasks = day.tasks || [];

  const doneResources = resources.filter((r: any) => r.user_status === "completed").length;
  const solvedProblems = problems.filter((p: any) => p.user_status === "solved").length;
  const doneTasks = tasks.filter((t: any) => t.user_status === "completed").length;

  const showTheory = (activeTab === "all" || activeTab === "theory") && theoryArticles.length > 0;
  const showResources = activeTab === "all" || activeTab === "resources";
  const showProblems = activeTab === "all" || activeTab === "problems";

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Day Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <Link
            to="/roadmap"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-surface/85 px-3.5 font-medium text-text-main transition hover:text-primary"
          >
            <span className="material-symbols-outlined text-[17px]">arrow_back</span>
            <span>Roadmap</span>
          </Link>
          <span className="text-text-muted/40">/</span>
          {day.month_title && (
            <>
              <span className="hidden sm:inline">{day.month_title}</span>
              <span className="hidden text-text-muted/40 sm:inline">/</span>
            </>
          )}
          <span className="font-mono font-semibold text-accent">
            Day {String(day.day_number).padStart(3, "0")}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            disabled={dayNum <= 1}
            onClick={() => navigate(`/roadmap/days/${dayNum - 1}`)}
            className="inline-flex h-9 items-center gap-1 rounded-xl bg-surface/85 px-3.5 text-xs font-medium text-text-main transition hover:bg-surface-elevated disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-[16px]">chevron_left</span>
            <span>Day {Math.max(1, dayNum - 1)}</span>
          </button>
          <CustomSelect
            ariaLabel="Jump to roadmap day"
            value={dayNum}
            onChange={(val) => navigate(`/roadmap/days/${Number(val)}`)}
            options={Array.from({ length: totalDays }, (_, i) => i + 1).map((n) => ({
              value: n,
              label: `Day ${String(n).padStart(3, "0")} / ${totalDays}`,
            }))}
            className="h-9 bg-surface/85 font-mono tabular-nums"
          />
          <button
            disabled={dayNum >= totalDays}
            onClick={() => navigate(`/roadmap/days/${dayNum + 1}`)}
            className="inline-flex h-9 items-center gap-1 rounded-xl bg-surface/85 px-3.5 text-xs font-medium text-text-main transition hover:bg-surface-elevated disabled:opacity-40"
          >
            <span>Day {Math.min(totalDays, dayNum + 1)}</span>
            <span className="material-symbols-outlined text-[16px]">chevron_right</span>
          </button>
        </div>
      </div>

      {/* Day Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-surface/95 via-surface/90 to-primary/10 p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded-lg bg-primary/15 px-2.5 py-1 font-semibold text-primary">
                DAY {String(day.day_number).padStart(3, "0")}
              </span>
              <span className="rounded-lg bg-surface-elevated px-2.5 py-1 uppercase text-text-muted">
                {String(day.day_type || "study").replace("_", " ")}
              </span>
              {day.scheduled_date && (
                <span className="rounded-lg bg-accent/15 px-2.5 py-1 font-semibold text-accent">
                  {day.scheduled_date}
                </span>
              )}
            </div>

            <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">{formatDayTitle(day.title)}</h1>

            {(day.topics || []).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {(day.topics || []).map((t: any) => (
                  <span key={t.id} className="rounded-lg bg-canvas px-3 py-1 text-xs font-medium text-text-muted">
                    [{String(t.topic_serial).padStart(3, "0")}] {t.name} {t.part_label ? `(${t.part_label})` : ""}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-col gap-3 rounded-xl bg-canvas/75 p-4 lg:w-64">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-muted">Day Progress</span>
              <span className="font-mono text-sm font-bold tabular-nums text-accent">{day.daily_completion_pct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-300"
                style={{ width: `${day.daily_completion_pct}%` }}
              />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono text-[11px]">
              <div className="rounded-lg bg-surface/80 py-1.5">
                <div className="font-bold text-text-main tabular-nums">{doneResources}/{resources.length}</div>
                <div className="text-[10px] text-text-muted">Guides</div>
              </div>
              <div className="rounded-lg bg-surface/80 py-1.5">
                <div className="font-bold text-accent tabular-nums">{solvedProblems}/{problems.length}</div>
                <div className="text-[10px] text-text-muted">Solved</div>
              </div>
              <div className="rounded-lg bg-surface/80 py-1.5">
                <div className="font-bold text-primary tabular-nums">{doneTasks}/{tasks.length}</div>
                <div className="text-[10px] text-text-muted">Tasks</div>
              </div>
            </div>

            {enrollment && (
              isCurrent ? (
                <div className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-accent/15 px-3 text-xs font-semibold text-accent">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                  <span>Active Current Day</span>
                </div>
              ) : (
                <button
                  disabled={setCurrentDayMut.isPending}
                  onClick={() => setCurrentDayMut.mutate({ eid: enrollment.id, day: day.day_number })}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
                >
                  {setCurrentDayMut.isPending && <OrbitLoader size="sm" />}
                  <span>Set as Current Day</span>
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Segmented Section Tabs */}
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

      {/* Main Two-Column Content */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Database-Driven Theoretical HTML Study Guide */}
          {showTheory && (
            <section className="space-y-5">
              {theoryArticles.map((art: any) => (
                <article key={art.id} className="rounded-2xl bg-surface/85 p-6 sm:p-7">
                  <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-accent">
                        <span className="material-symbols-outlined text-[14px]">menu_book</span>
                        <span>Theoretical Study Guide</span>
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

          {/* Learning Resources */}
          {showResources && (
            <section className="rounded-2xl bg-surface/85 p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-tight">Learning Resources ({resources.length})</h2>
                <span className="font-mono text-xs text-text-muted tabular-nums">
                  {doneResources} / {resources.length} completed
                </span>
              </div>

              {resources.length === 0 ? (
                <p className="text-xs text-text-muted">No third-party resources linked for this day.</p>
              ) : (
                <div className="space-y-3">
                  {resources.map((res: any) => {
                    const done = res.user_status === "completed";
                    return (
                      <div key={res.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas/85 px-4 py-3.5 transition hover:bg-surface-elevated/60">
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
                            onClick={() => resourceMut.mutate({ resourceId: res.id, is_bookmarked: !res.is_bookmarked })}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-surface-elevated/70 text-text-muted transition hover:text-accent"
                            aria-label="Bookmark resource"
                          >
                            <span className="material-symbols-outlined text-[18px]">
                              {res.is_bookmarked ? "bookmark" : "bookmark_border"}
                            </span>
                          </button>
                          <button
                            onClick={() =>
                              resourceMut.mutate({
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

          {/* Practice Problems */}
          {showProblems && (
            <section className="rounded-2xl bg-surface/85 p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-tight">Practice Problems ({problems.length})</h2>
                <span className="rounded-md bg-accent/15 px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-accent">
                  {solvedProblems}/{problems.length} AC
                </span>
              </div>

              {problems.length === 0 ? (
                <p className="text-xs text-text-muted">No practice problems scheduled for this day.</p>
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
                          onClick={() => bookmarkMut.mutate(p.id)}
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
                          onChange={(val) => problemMut.mutate({ problemId: p.id, status: val as ProblemStatus })}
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
          {/* Bottom Day Navigation Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface/85 px-5 py-4">
            <button
              disabled={dayNum <= 1}
              onClick={() => navigate(`/roadmap/days/${dayNum - 1}`)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-canvas px-3.5 text-xs font-medium text-text-main transition hover:bg-surface-elevated disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              <span>Previous: Day {Math.max(1, dayNum - 1)}</span>
            </button>
            <Link
              to="/roadmap"
              className="text-xs font-medium text-text-muted transition hover:text-primary"
            >
              All Days Overview
            </Link>
            <button
              disabled={dayNum >= totalDays}
              onClick={() => navigate(`/roadmap/days/${dayNum + 1}`)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-white transition hover:opacity-95 disabled:opacity-40"
            >
              <span>Next: Day {Math.min(totalDays, dayNum + 1)}</span>
              <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
            </button>
          </div>
        </div>

        {/* Right Sticky Companion Column */}
        <aside className="space-y-5 lg:col-span-4 lg:sticky lg:top-24 lg:self-start">
          <section className="rounded-2xl bg-surface/85 p-6">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight">Day {day.day_number} Checklist</h2>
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

            {!enrollment && (
              <p className="mb-3 rounded-xl bg-canvas px-3.5 py-2.5 text-xs text-text-muted">
                Enroll in this roadmap to save daily checklist progress.
              </p>
            )}

            <div className="space-y-2.5">
              {tasks.map((t: any) => {
                const done = t.user_status === "completed";
                return (
                  <button
                    key={t.id}
                    disabled={!enrollment}
                    onClick={() =>
                      enrollment &&
                      taskMut.mutate({
                        taskId: t.id,
                        enrollmentId: enrollment.id,
                        status: done ? "not_started" : "completed",
                      })
                    }
                    className="flex w-full items-start gap-2.5 rounded-xl bg-canvas/85 px-3.5 py-2.5 text-left text-xs transition hover:bg-surface-elevated disabled:opacity-60"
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
                to="/revision"
                className="flex items-center gap-2 rounded-xl bg-canvas px-3 py-2.5 text-xs font-medium text-text-main transition hover:bg-surface-elevated hover:text-accent"
              >
                <span className="material-symbols-outlined text-[16px] text-accent">history_edu</span>
                <span>Revisions</span>
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};
