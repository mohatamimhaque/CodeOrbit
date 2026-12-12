import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { PageSkeleton } from "../../components/PageSkeleton";

const BUCKETS = [
  { key: "due_today", label: "Due Today", icon: "today" },
  { key: "overdue", label: "Overdue", icon: "warning" },
  { key: "upcoming", label: "Upcoming", icon: "event" },
  { key: "completed", label: "Completed", icon: "check_circle" },
] as const;

type BucketKey = (typeof BUCKETS)[number]["key"];

function difficultyBadge(difficulty?: string): string {
  const d = (difficulty || "").toLowerCase();
  if (d === "easy") return "bg-accent/15 text-accent";
  if (d === "medium") return "bg-amber-500/15 text-amber-400";
  if (d === "hard") return "bg-red-500/15 text-red-400";
  return "bg-surface-elevated text-text-muted";
}

export const RevisionsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [bucket, setBucket] = useState<BucketKey>("due_today");

  const queueQ = useQuery({
    queryKey: ["revisions", bucket],
    queryFn: () => apiRequest<any>(`/revisions?bucket=${bucket}`),
  });

  const analyticsQ = useQuery({
    queryKey: ["revisions", "analytics"],
    queryFn: () => apiRequest<any>("/revisions/analytics"),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/revisions/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onMutate: async ({ id, status }) => {
      const activeBucket = bucket;
      const queueKey = ["revisions", activeBucket] as const;
      const analyticsKey = ["revisions", "analytics"] as const;
      await queryClient.cancelQueries({ queryKey: ["revisions"] });
      const prevQueue = queryClient.getQueryData(queueKey);
      const prevAnalytics = queryClient.getQueryData(analyticsKey);

      queryClient.setQueryData(queueKey, (old: any) => {
        if (!old) return old;
        return {
          ...old,
          revisions: (old.revisions || []).filter((r: any) => r.id !== id),
        };
      });

      queryClient.setQueryData(analyticsKey, (old: any) => {
        if (!old) return old;
        const completed = (old.completed_revisions || 0) + (status === "completed" ? 1 : 0);
        const overdue = Math.max(0, (old.overdue_revisions || 0) - (activeBucket === "overdue" ? 1 : 0));
        const total = old.total_revisions || 0;
        const pct = total ? Math.round((completed / total) * 1000) / 10 : old.completion_percentage;
        return {
          ...old,
          completed_revisions: completed,
          overdue_revisions: overdue,
          completion_percentage: pct,
        };
      });

      return { prevQueue, prevAnalytics, activeBucket };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prevQueue) queryClient.setQueryData(["revisions", ctx.activeBucket], ctx.prevQueue);
      if (ctx?.prevAnalytics) queryClient.setQueryData(["revisions", "analytics"], ctx.prevAnalytics);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["revisions"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const analytics = analyticsQ.data;
  const revisions: any[] = queueQ.data?.revisions || [];

  const bucketCounts: Partial<Record<BucketKey, number>> = {
    overdue: analytics?.overdue_revisions,
    completed: analytics?.completed_revisions,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-md bg-primary/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
              <span className="material-symbols-outlined text-[14px]">history</span>
              <span>SPACED REPETITION</span>
            </div>
            <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-text-main">Revision Queue</h1>
            <p className="mt-1 text-sm text-text-muted">
              Review solved problems at 1, 3, 7, 14, and 30 day intervals to lock in long-term retention.
            </p>
          </div>
          <Link
            to="/problems"
            className="inline-flex items-center gap-1.5 rounded-xl bg-canvas px-4 py-2.5 text-xs font-semibold text-text-main transition hover:bg-surface-elevated"
          >
            <span>Browse Problems</span>
            <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
          </Link>
        </div>

        {analytics && (
          <div className="mt-5 grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-canvas p-4">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>Total Revisions</span>
                <span className="material-symbols-outlined text-[16px] text-text-muted">layers</span>
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-text-main">
                {analytics.total_revisions}
              </div>
            </div>

            <div className="rounded-xl bg-canvas p-4">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>Completed</span>
                <span className="material-symbols-outlined text-[16px] text-accent">task_alt</span>
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-accent">
                {analytics.completed_revisions}
              </div>
            </div>

            <div className="rounded-xl bg-canvas p-4">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>Retention Rate</span>
                <span className="material-symbols-outlined text-[16px] text-primary">trending_up</span>
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-primary">
                {analytics.completion_percentage}%
              </div>
            </div>

            <div className="rounded-xl bg-canvas p-4">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>Overdue</span>
                <span className="material-symbols-outlined text-[16px] text-red-400">schedule</span>
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-red-400">
                {analytics.overdue_revisions}
              </div>
            </div>
          </div>
        )}
        {analyticsQ.isError && (
          <div className="mt-4 rounded-xl bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
            Could not load revision analytics.
          </div>
        )}
      </div>

      {updateMut.isError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
          {(updateMut.error as Error)?.message || "Could not update revision status. Please try again."}
        </div>
      )}

      {/* Bucket Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {BUCKETS.map((b) => {
          const count = bucketCounts[b.key];
          const isActive = bucket === b.key;
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => setBucket(b.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                isActive
                  ? "bg-primary text-white"
                  : "bg-surface text-text-muted hover:text-text-main"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">{b.icon}</span>
              <span>{b.label}</span>
              {typeof count === "number" && (
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    isActive ? "bg-white/20 text-white" : "bg-canvas text-text-muted"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Queue List */}
      {queueQ.isLoading ? (
        <PageSkeleton variant="list" />
      ) : queueQ.isError ? (
        <div className="rounded-2xl bg-surface p-8 text-center">
          <p className="text-sm font-medium text-text-main">Could not load revision queue.</p>
          <button
            type="button"
            onClick={() => queueQ.refetch()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white"
          >
            <span className="material-symbols-outlined text-[16px]">refresh</span>
            <span>Retry</span>
          </button>
        </div>
      ) : revisions.length === 0 ? (
        <div className="rounded-2xl bg-surface p-10 text-center">
          <span className="material-symbols-outlined text-4xl text-accent/70">verified</span>
          <h2 className="mt-3 text-base font-semibold text-text-main">
            {bucket === "due_today"
              ? "All caught up for today"
              : bucket === "overdue"
                ? "No overdue revisions"
                : bucket === "upcoming"
                  ? "No upcoming revisions scheduled"
                  : "No completed revisions yet"}
          </h2>
          <p className="mt-1 text-xs text-text-muted">
            Solved problems automatically enter your spaced-repetition queue.
          </p>
          <Link
            to="/problems"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white"
          >
            <span>Solve Problems</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {revisions.map((r: any) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface p-5 transition hover:bg-surface-elevated/40"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <span className="rounded-md bg-primary/15 px-2 py-0.5 font-semibold text-primary">
                    Step {r.interval_step} · {r.interval_days}d
                  </span>
                  {r.difficulty && (
                    <span className={`rounded-md px-2 py-0.5 font-semibold capitalize ${difficultyBadge(r.difficulty)}`}>
                      {r.difficulty}
                    </span>
                  )}
                  <span className="rounded-md bg-canvas px-2 py-0.5 text-text-muted">
                    Due {r.due_date}
                  </span>
                </div>

                <Link
                  to={`/problems/${r.problem_id}`}
                  className="mt-2 block truncate text-sm font-bold text-text-main transition hover:text-primary"
                >
                  {r.problem_serial ? `#${String(r.problem_serial).padStart(3, "0")} ` : ""}
                  {r.problem_title}
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/problems/${r.problem_id}`}
                  className="inline-flex items-center gap-1 rounded-xl bg-canvas px-3 py-2 text-xs font-semibold text-text-main transition hover:bg-surface-elevated"
                >
                  <span className="material-symbols-outlined text-[15px]">code</span>
                  <span>Review</span>
                </Link>

                {bucket !== "completed" && (
                  <>
                    <button
                      type="button"
                      disabled={updateMut.isPending}
                      onClick={() => updateMut.mutate({ id: r.id, status: "completed" })}
                      className="inline-flex items-center gap-1 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:opacity-90 disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[15px]">check</span>
                      <span>Complete</span>
                    </button>
                    <button
                      type="button"
                      disabled={updateMut.isPending}
                      onClick={() => updateMut.mutate({ id: r.id, status: "skipped" })}
                      className="rounded-xl bg-canvas px-3 py-2 text-xs font-medium text-text-muted transition hover:bg-surface-elevated hover:text-text-main disabled:opacity-50"
                    >
                      Skip
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
