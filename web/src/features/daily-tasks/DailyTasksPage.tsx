import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { formatDayTitle } from "../../lib/format";
import { PageSkeleton } from "../../components/PageSkeleton";
import { CustomSelect } from "../../components/CustomSelect";
import { TaskStatus } from "../../types/domain";

type StatusFilter = "all" | "pending" | "completed" | "deferred";

const STATUS_LABELS: Record<TaskStatus, string> = {
  not_started: "Not Started",
  in_progress: "In Progress",
  completed: "Completed",
  skipped: "Skipped",
  saved_for_later: "Saved for Later",
};

const TASK_TYPE_STYLES: Record<string, string> = {
  study: "bg-primary/15 text-primary",
  read_resource: "bg-primary/15 text-primary",
  solve: "bg-accent/15 text-accent",
  solve_problem: "bg-accent/15 text-accent",
  revision: "bg-amber-500/15 text-amber-400",
};

export const DailyTasksPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const dashKey = ["dashboard", "today"] as const;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: dashKey,
    queryFn: () => apiRequest<any>("/dashboard/today"),
  });

  const taskMut = useMutation({
    mutationFn: ({ taskId, enrollmentId, status }: { taskId: string; enrollmentId: string; status: TaskStatus }) =>
      apiRequest(`/tasks/${taskId}/progress`, {
        method: "PATCH",
        body: JSON.stringify({ enrollment_id: enrollmentId, status }),
      }),
    onMutate: async ({ taskId, status }) => {
      await queryClient.cancelQueries({ queryKey: dashKey });
      const prev = queryClient.getQueryData(dashKey);
      queryClient.setQueryData(dashKey, (old: any) => {
        if (!old) return old;
        const target = (old.tasks || []).find((t: any) => t.id === taskId);
        const nextTasks = (old.tasks || []).map((t: any) =>
          t.id === taskId ? { ...t, user_status: status } : t
        );
        const doneCnt = nextTasks.filter((t: any) => t.user_status === "completed").length;
        const pct = nextTasks.length ? Math.round((doneCnt / nextTasks.length) * 1000) / 10 : 0;

        return {
          ...old,
          tasks: nextTasks,
          daily_completion_pct: pct,
          resources: target?.resource_id
            ? (old.resources || []).map((r: any) =>
                r.id === target.resource_id
                  ? {
                      ...r,
                      user_status:
                        status === "completed" ? "completed" : status === "in_progress" ? "in_progress" : "not_started",
                    }
                  : r
              )
            : old.resources,
          problems: target?.problem_id
            ? (old.problems || []).map((p: any) =>
                p.id === target.problem_id
                  ? {
                      ...p,
                      user_status:
                        status === "completed" ? "solved" : status === "in_progress" ? "attempted" : "not_started",
                    }
                  : p
              )
            : old.problems,
        };
      });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(dashKey, ctx.prev);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
    },
  });

  const enrollment = data?.enrollment;
  const currentDay = data?.current_day;
  const dayNumber = enrollment?.current_day_number || currentDay?.day_number || 1;
  const tasks: any[] = data?.tasks || [];
  const resources: any[] = data?.resources || [];
  const dueRevisions: any[] = data?.revisions_due_today || [];

  const resourceById = useMemo(() => {
    const map = new Map<string, any>();
    for (const r of resources) map.set(r.id, r);
    return map;
  }, [resources]);

  const counts = useMemo(() => {
    let completed = 0;
    let pending = 0;
    let deferred = 0;
    for (const t of tasks) {
      if (t.user_status === "completed") completed += 1;
      else if (t.user_status === "skipped" || t.user_status === "saved_for_later") deferred += 1;
      else pending += 1;
    }
    return { all: tasks.length, pending, completed, deferred };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    if (filter === "all") return tasks;
    if (filter === "completed") return tasks.filter((t) => t.user_status === "completed");
    if (filter === "deferred") {
      return tasks.filter((t) => t.user_status === "skipped" || t.user_status === "saved_for_later");
    }
    return tasks.filter((t) => t.user_status === "not_started" || t.user_status === "in_progress");
  }, [tasks, filter]);

  const completionPct = tasks.length ? Math.round((counts.completed / tasks.length) * 100) : 0;

  if (isLoading) {
    return <PageSkeleton variant="list" />;
  }

  if (isError) {
    return (
      <div className="rounded-2xl bg-surface p-8 text-center">
        <p className="text-sm font-medium text-text-main">Could not load today&apos;s tasks.</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90"
        >
          <span className="material-symbols-outlined text-[16px]">refresh</span>
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Daily Progress Summary */}
      <div className="rounded-2xl bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded-md bg-primary/15 px-2 py-0.5 font-semibold text-primary">
                DAY {String(dayNumber).padStart(3, "0")}
              </span>
              {currentDay?.day_type && (
                <span className="rounded-md bg-surface-elevated px-2 py-0.5 uppercase text-text-muted">
                  {String(currentDay.day_type).replace("_", " ")}
                </span>
              )}
              {currentDay?.scheduled_date && (
                <span className="rounded-md bg-accent/15 px-2 py-0.5 font-medium text-accent">
                  {currentDay.scheduled_date}
                </span>
              )}
            </div>
            <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-text-main">
              Daily Study Tasks
            </h1>
            <p className="mt-1 text-sm text-text-muted">
              {currentDay?.title ? formatDayTitle(currentDay.title) : "Today's checklist"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl bg-canvas px-4 py-2.5 text-right">
              <div className="font-mono text-lg font-bold tabular-nums text-text-main">
                {counts.completed}
                <span className="text-sm font-normal text-text-muted">/{tasks.length}</span>
              </div>
              <div className="text-[11px] text-text-muted">{completionPct}% complete</div>
            </div>
            <Link
              to={`/roadmap/days/${dayNumber}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-90"
            >
              <span>Open Day Lesson</span>
              <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
            </Link>
          </div>
        </div>

        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-canvas">
          <div
            className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-300"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </div>

      {/* Filter Tabs */}
      {tasks.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", label: "All", count: counts.all },
                { id: "pending", label: "To Do", count: counts.pending },
                { id: "completed", label: "Completed", count: counts.completed },
                { id: "deferred", label: "Saved / Skipped", count: counts.deferred },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  filter === tab.id
                    ? "bg-primary text-white"
                    : "bg-surface text-text-muted hover:text-text-main"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    filter === tab.id ? "bg-white/20 text-white" : "bg-canvas text-text-muted"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {dueRevisions.length > 0 && (
            <Link
              to="/revisions"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-400 transition hover:bg-amber-500/25"
            >
              <span className="material-symbols-outlined text-[15px]">history</span>
              <span>{dueRevisions.length} revision{dueRevisions.length === 1 ? "" : "s"} due today</span>
            </Link>
          )}
        </div>
      )}

      {/* Task List */}
      {tasks.length === 0 ? (
        <div className="rounded-2xl bg-surface p-10 text-center">
          <span className="material-symbols-outlined text-4xl text-text-muted/60">checklist</span>
          <h2 className="mt-3 text-base font-semibold text-text-main">No tasks scheduled for Day {dayNumber}</h2>
          <p className="mt-1 text-xs text-text-muted">
            Head to your roadmap or day lesson to explore study guides and problems.
          </p>
          <Link
            to={`/roadmap/days/${dayNumber}`}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white"
          >
            <span>Go to Day {dayNumber}</span>
          </Link>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="rounded-2xl bg-surface p-8 text-center">
          <p className="text-sm font-medium text-text-main">No tasks in this filter.</p>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="mt-3 rounded-xl bg-canvas px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-surface-elevated"
          >
            Show all tasks
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((t: any) => {
            const isCompleted = t.user_status === "completed";
            const isInProgress = t.user_status === "in_progress";
            const linkedResource = t.resource_id ? resourceById.get(t.resource_id) : null;
            const typeKey = String(t.task_type || "study").toLowerCase();
            const typeBadgeClass = TASK_TYPE_STYLES[typeKey] || "bg-surface-elevated text-text-muted";

            return (
              <div
                key={t.id}
                className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 transition ${
                  isCompleted ? "bg-surface/65" : "bg-surface hover:bg-surface-elevated/40"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3.5">
                  <button
                    type="button"
                    disabled={!enrollment}
                    aria-label={isCompleted ? `Mark ${t.title} as not started` : `Mark ${t.title} as completed`}
                    onClick={() => {
                      if (!enrollment) return;
                      taskMut.mutate({
                        taskId: t.id,
                        enrollmentId: enrollment.id,
                        status: isCompleted ? "not_started" : "completed",
                      });
                    }}
                    className="mt-0.5 shrink-0 text-text-muted transition hover:text-primary disabled:opacity-40"
                  >
                    <span
                      className={`material-symbols-outlined text-[22px] ${
                        isCompleted
                          ? "text-accent"
                          : isInProgress
                            ? "text-amber-400"
                            : "text-text-muted/60"
                      }`}
                    >
                      {isCompleted ? "check_circle" : isInProgress ? "pending" : "radio_button_unchecked"}
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${typeBadgeClass}`}>
                        {String(t.task_type || "task").replace("_", " ")}
                      </span>
                      {t.estimated_minutes ? (
                        <span className="font-mono text-[11px] text-text-muted">
                          ~{t.estimated_minutes}m
                        </span>
                      ) : null}
                    </div>
                    <div
                      className={`mt-1 text-sm font-semibold ${
                        isCompleted ? "text-text-muted line-through" : "text-text-main"
                      }`}
                    >
                      {t.title}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {t.problem_id ? (
                    <Link
                      to={`/problems/${t.problem_id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary/15 px-3 py-2 text-xs font-semibold text-primary transition hover:bg-primary/25"
                    >
                      <span className="material-symbols-outlined text-[15px]">code</span>
                      <span>Solve Problem</span>
                    </Link>
                  ) : linkedResource?.url ? (
                    <a
                      href={linkedResource.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary/15 px-3 py-2 text-xs font-semibold text-primary transition hover:bg-primary/25"
                    >
                      <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                      <span>Open Resource</span>
                    </a>
                  ) : (typeKey.includes("problem") || typeKey === "solve") && enrollment ? (
                    <Link
                      to={`/roadmap/days/${dayNumber}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary/15 px-3 py-2 text-xs font-semibold text-primary transition hover:bg-primary/25"
                    >
                      <span className="material-symbols-outlined text-[15px]">code</span>
                      <span>Solve Problems</span>
                    </Link>
                  ) : null}

                  {enrollment && (
                    <CustomSelect
                      ariaLabel={`Status for ${t.title}`}
                      value={t.user_status}
                      onChange={(val) =>
                        taskMut.mutate({
                          taskId: t.id,
                          enrollmentId: enrollment.id,
                          status: val as TaskStatus,
                        })
                      }
                      options={(Object.keys(STATUS_LABELS) as TaskStatus[]).map((statusKey) => ({
                        value: statusKey,
                        label: STATUS_LABELS[statusKey],
                      }))}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
