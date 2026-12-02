import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { PageSkeleton } from "../../components/PageSkeleton";

function formatDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds || 0));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const remSecs = secs % 60;
  if (mins < 60) return remSecs > 0 ? `${mins}m ${remSecs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

function formatStartedAt(ts?: string): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const StudySessionsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState("");
  const [tick, setTick] = useState(0);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["study-sessions"],
    queryFn: () => apiRequest<any>("/study-sessions"),
  });

  const active = data?.active_session;
  const sessions: any[] = data?.sessions || [];

  useEffect(() => {
    if (active?.status !== "active") return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [active?.status]);

  const actionMut = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: any }) =>
      apiRequest(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }),
    onSuccess: (_res, vars) => {
      if (vars.path.endsWith("/start")) setNotes("");
      queryClient.invalidateQueries({ queryKey: ["study-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });

  const stats = useMemo(() => {
    const completed = sessions.filter((s) => s.status === "completed");
    const totalSecs = sessions.reduce((acc, s) => acc + (s.focused_seconds || 0), 0);
    const avgSecs = completed.length ? Math.round(totalSecs / completed.length) : 0;
    return {
      totalCount: sessions.length,
      totalLabel: formatDuration(totalSecs),
      avgLabel: formatDuration(avgSecs),
    };
  }, [sessions]);

  if (isLoading) {
    return <PageSkeleton variant="list" />;
  }

  if (isError) {
    return (
      <div className="rounded-2xl bg-surface p-8 text-center">
        <p className="text-sm font-medium text-text-main">Could not load study sessions.</p>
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

  let displaySecs = active?.focused_seconds || 0;
  if (active?.status === "active" && active.last_resumed_at) {
    void tick;
    displaySecs += Math.max(0, Math.floor((Date.now() - new Date(active.last_resumed_at).getTime()) / 1000));
  }
  const hrs = String(Math.floor(displaySecs / 3600)).padStart(2, "0");
  const mins = String(Math.floor((displaySecs % 3600) / 60)).padStart(2, "0");
  const secs = String(displaySecs % 60).padStart(2, "0");

  const isRunning = active?.status === "active";
  const isPaused = active?.status === "paused";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-main">Study Timer</h1>
          <p className="mt-1 text-sm text-text-muted">
            Track deep-work intervals. Paused time is automatically excluded.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl bg-surface px-4 py-2.5 text-center">
            <div className="font-mono text-base font-bold tabular-nums text-text-main">{stats.totalCount}</div>
            <div className="text-[11px] text-text-muted">Sessions</div>
          </div>
          <div className="rounded-xl bg-surface px-4 py-2.5 text-center">
            <div className="font-mono text-base font-bold tabular-nums text-accent">{stats.totalLabel}</div>
            <div className="text-[11px] text-text-muted">Total Focus</div>
          </div>
          <div className="rounded-xl bg-surface px-4 py-2.5 text-center">
            <div className="font-mono text-base font-bold tabular-nums text-primary">{stats.avgLabel}</div>
            <div className="text-[11px] text-text-muted">Avg Session</div>
          </div>
        </div>
      </div>

      {/* Hero Timer Card */}
      <div className="rounded-2xl bg-surface p-8 text-center">
        <div className="inline-flex items-center gap-2 rounded-full bg-canvas px-3.5 py-1 font-mono text-[11px] font-semibold">
          <span
            className={`h-2 w-2 rounded-full ${
              isRunning ? "animate-pulse bg-accent" : isPaused ? "bg-amber-400" : "bg-text-muted/50"
            }`}
          />
          <span className={isRunning ? "text-accent" : isPaused ? "text-amber-400" : "text-text-muted"}>
            {isRunning ? "FOCUSING" : isPaused ? "PAUSED" : "READY TO FOCUS"}
          </span>
        </div>

        <div className="mt-4 font-mono text-5xl font-bold tracking-wider tabular-nums text-accent sm:text-6xl">
          {hrs}:{mins}:{secs}
        </div>

        {active?.notes && (
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-canvas px-3 py-1 text-xs font-medium text-text-main">
            <span className="material-symbols-outlined text-[14px] text-primary">edit_note</span>
            <span>{active.notes}</span>
          </div>
        )}

        {actionMut.isError && (
          <p className="mt-3 text-xs font-medium text-red-400">
            Could not update timer state. Please try again.
          </p>
        )}

        {!active ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (actionMut.isPending) return;
              actionMut.mutate({
                path: "/study-sessions/start",
                body: { notes: notes.trim() || undefined },
              });
            }}
            className="mx-auto mt-6 flex max-w-md flex-col gap-3 sm:flex-row"
          >
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What are you focusing on? (optional)"
              className="flex-1 rounded-xl bg-canvas px-4 py-2.5 text-sm text-text-main placeholder:text-text-muted outline-none focus:ring-2 focus:ring-primary/40"
            />
            <button
              type="submit"
              disabled={actionMut.isPending}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]">play_arrow</span>
              <span>Start</span>
            </button>
          </form>
        ) : (
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {isRunning ? (
              <button
                type="button"
                disabled={actionMut.isPending}
                onClick={() => actionMut.mutate({ path: `/study-sessions/${active.id}/pause` })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-5 py-2.5 text-sm font-semibold text-amber-400 transition hover:bg-amber-500/25 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[18px]">pause</span>
                <span>Pause</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={actionMut.isPending}
                onClick={() => actionMut.mutate({ path: `/study-sessions/${active.id}/resume` })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[18px]">play_arrow</span>
                <span>Resume</span>
              </button>
            )}
            <button
              type="button"
              disabled={actionMut.isPending}
              onClick={() => actionMut.mutate({ path: `/study-sessions/${active.id}/end` })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:opacity-90 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]">stop</span>
              <span>End &amp; Save</span>
            </button>
          </div>
        )}
      </div>

      {/* Recent Sessions */}
      <div className="rounded-2xl bg-surface p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-text-main">Recent Sessions</h2>
          <span className="font-mono text-xs text-text-muted">{sessions.length} recorded</span>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-xl bg-canvas p-8 text-center text-xs text-text-muted">
            No study sessions recorded yet. Start your first focused session above.
          </div>
        ) : (
          <div className="space-y-2.5 text-xs">
            {sessions.map((s: any) => {
              const statusClass =
                s.status === "completed"
                  ? "bg-accent/15 text-accent"
                  : s.status === "active"
                    ? "bg-primary/15 text-primary"
                    : "bg-amber-500/15 text-amber-400";

              return (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-text-main">
                        {s.notes || "Focused Study"}
                      </span>
                      <span className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${statusClass}`}>
                        {s.status}
                      </span>
                    </div>
                    {s.started_at && (
                      <div className="mt-0.5 font-mono text-[11px] text-text-muted">
                        {formatStartedAt(s.started_at)}
                      </div>
                    )}
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-text-main">
                    {formatDuration(s.focused_seconds || 0)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
