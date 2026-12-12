import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { formatDayTitle } from "../../lib/format";
import { PageSkeleton, WaveBlock } from "../../components/PageSkeleton";

const DAYS_PER_PAGE = 10;

export const RoadmapPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedMonth, setSelectedMonth] = useState<number | null>(1);
  const [page, setPage] = useState(1);

  const roadmapsQ = useQuery({
    queryKey: ["roadmaps", "list"],
    queryFn: () => apiRequest<{ roadmaps: any[] }>("/roadmaps"),
  });

  const primaryRoadmap = roadmapsQ.data?.roadmaps?.[0];

  const daysQ = useQuery({
    queryKey: ["roadmaps", primaryRoadmap?.id, "days", selectedMonth, page],
    enabled: !!primaryRoadmap?.id,
    queryFn: () => {
      const qs = new URLSearchParams({
        page: String(page),
        limit: String(DAYS_PER_PAGE),
      });
      if (selectedMonth !== null) {
        qs.set("month", String(selectedMonth));
      }
      return apiRequest<any>(`/roadmaps/${primaryRoadmap.id}/days?${qs.toString()}`);
    },
  });

  const enrollMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/roadmaps/${id}/enroll`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const togglePauseMut = useMutation({
    mutationFn: ({ eid, status }: { eid: string; status: string }) =>
      apiRequest(`/enrollments/${eid}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["roadmaps"] }),
  });

  const setDayMut = useMutation({
    mutationFn: ({ eid, day }: { eid: string; day: number }) =>
      apiRequest(`/enrollments/${eid}`, { method: "PATCH", body: JSON.stringify({ current_day_number: day }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const recoveryQ = useQuery({
    queryKey: ["enrollments", primaryRoadmap?.enrollment_id, "recovery"],
    enabled: !!primaryRoadmap?.enrollment_id,
    queryFn: () => apiRequest<any>(`/enrollments/${primaryRoadmap.enrollment_id}/recovery-plan`),
  });

  if (roadmapsQ.isLoading) {
    return <PageSkeleton variant="roadmap" />;
  }

  if (roadmapsQ.isError) {
    return (
      <div className="rounded-2xl bg-surface p-8 text-center">
        <p className="text-sm font-medium text-text-main">Could not load study roadmaps.</p>
        <p className="mt-1 text-xs text-text-muted">{(roadmapsQ.error as Error)?.message}</p>
        <button
          type="button"
          onClick={() => roadmapsQ.refetch()}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white"
        >
          <span className="material-symbols-outlined text-[16px]">refresh</span>
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const mutationError = (enrollMut.error || togglePauseMut.error || setDayMut.error) as Error | null;

  const enrollment = daysQ.data?.enrollment;
  const days = daysQ.data?.days || [];
  const totalDays = daysQ.data?.total ?? days.length;
  const totalPages = daysQ.data?.total_pages ?? 1;
  const months = daysQ.data?.months || [];
  const activeMonthMeta = months.find((m: any) => m.month_number === selectedMonth);

  const visiblePages = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
    (p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1
  );

  return (
    <div className="space-y-6">
      {mutationError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
          {mutationError.message || "Could not update roadmap settings."}
        </div>
      )}
      {/* Roadmap Hero Banner */}
      {primaryRoadmap && (
        <div className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-gradient-to-r from-surface/95 via-surface/90 to-primary/10 p-6">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-medium text-accent">
              <span>{primaryRoadmap.total_days} Days</span>
              <span className="text-text-muted/40">/</span>
              <span>{primaryRoadmap.total_topics} Topics</span>
              <span className="text-text-muted/40">/</span>
              <span>{primaryRoadmap.total_problems} Problems</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              {String(primaryRoadmap.title || "").replace(/\s*[—–]\s*/g, " - ")}
            </h1>
            <p className="text-sm text-text-muted">
              Daily coding track across LeetCode, CSES, Codeforces, and AtCoder with scheduled problem reviews.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {enrollment?.current_day_number && (
              <Link
                to={`/roadmap/days/${enrollment.current_day_number}`}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-white transition hover:opacity-95"
              >
                <span>Continue Day {String(enrollment.current_day_number).padStart(3, "0")}</span>
                <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
              </Link>
            )}

            {!primaryRoadmap.enrollment_id ? (
              <button
                onClick={() => enrollMut.mutate(primaryRoadmap.id)}
                className="h-10 rounded-xl bg-primary px-5 text-sm font-semibold text-white"
              >
                Enroll Now
              </button>
            ) : (
              <button
                onClick={() =>
                  togglePauseMut.mutate({
                    eid: primaryRoadmap.enrollment_id,
                    status: primaryRoadmap.enrollment_status === "paused" ? "active" : "paused",
                  })
                }
                className="h-10 rounded-xl bg-surface-elevated px-4 text-xs font-semibold text-text-main transition hover:bg-surface-elevated/80"
              >
                {primaryRoadmap.enrollment_status === "paused" ? "Resume Roadmap" : "Pause Roadmap"}
              </button>
            )}
          </div>
        </div>
      )}

      {recoveryQ.data?.missed_count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-500/10 p-5 text-sm">
          <div>
            <strong>{recoveryQ.data.missed_count}</strong> unfinished tasks from earlier days. Try adding up to {recoveryQ.data.max_extra_per_day} tasks per day instead of overloading tomorrow.
          </div>
        </div>
      )}

      {/* Month Filter & Page Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface/85 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedMonth(null);
              setPage(1);
            }}
            className={`h-8 rounded-xl px-3.5 text-xs font-semibold transition ${
              selectedMonth === null
                ? "bg-primary text-white shadow-sm"
                : "bg-canvas text-text-muted hover:text-text-main"
            }`}
          >
            All Days
          </button>
          {Array.from({ length: 9 }).map((_, idx) => {
            const m = idx + 1;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setSelectedMonth(m);
                  setPage(1);
                }}
                className={`h-8 rounded-xl px-3.5 text-xs font-semibold transition ${
                  selectedMonth === m
                    ? "bg-primary text-white shadow-sm"
                    : "bg-canvas text-text-muted hover:text-text-main"
                }`}
              >
                Month {m}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 font-mono text-xs text-text-muted">
          {activeMonthMeta?.title && (
            <span className="hidden text-text-main md:inline">{activeMonthMeta.title}</span>
          )}
          <span className="rounded-lg bg-canvas px-2.5 py-1 tabular-nums">
            Page {page} of {totalPages}
          </span>
        </div>
      </div>

      {/* Day Cards Grid */}
      {daysQ.isLoading ? (
        <div className="grid gap-5 md:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-3 rounded-2xl bg-surface/85 p-5">
              <div className="flex justify-between">
                <WaveBlock className="h-5 w-36" />
                <WaveBlock className="h-5 w-20" />
              </div>
              <WaveBlock className="h-6 w-3/4" />
              <div className="space-y-2 pt-1">
                <WaveBlock className="h-4 w-full" />
                <WaveBlock className="h-4 w-5/6" />
              </div>
            </div>
          ))}
        </div>
      ) : daysQ.isError ? (
        <div className="rounded-2xl bg-surface/85 p-8 text-center">
          <p className="text-sm font-medium text-text-main">Could not load roadmap days.</p>
          <button
            type="button"
            onClick={() => daysQ.refetch()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            <span>Retry</span>
          </button>
        </div>
      ) : days.length === 0 ? (
        <div className="rounded-2xl bg-surface/85 p-10 text-center text-sm text-text-muted">
          No days found for this selection.
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {days.map((d: any) => {
            const isCurrent = enrollment?.current_day_number === d.day_number;
            const probs = d.problems || [];
            const solvedCnt = probs.filter((p: any) => p.user_status === "solved").length;

            return (
              <div
                key={d.id}
                onClick={() => navigate(`/roadmap/days/${d.day_number}`)}
                className={`group flex cursor-pointer flex-col justify-between rounded-2xl p-5 transition hover:-translate-y-0.5 ${
                  isCurrent
                    ? "bg-primary/10 ring-1 ring-primary/45"
                    : "bg-surface/85 hover:bg-surface"
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="rounded-md bg-primary/15 px-2 py-0.5 font-semibold text-primary">
                        DAY {String(d.day_number).padStart(3, "0")}
                      </span>
                      <span className="rounded-md bg-surface-elevated px-2 py-0.5 uppercase text-text-muted">
                        {String(d.day_type || "study").replace("_", " ")}
                      </span>
                      {d.scheduled_date && (
                        <span className="rounded-md bg-accent/15 px-2 py-0.5 font-medium text-accent">
                          {d.scheduled_date}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5">
                      {isCurrent ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-accent/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-accent">
                          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                          <span>Current</span>
                        </span>
                      ) : (
                        enrollment && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDayMut.mutate({ eid: enrollment.id, day: d.day_number });
                            }}
                            className="rounded-md bg-surface-elevated/80 px-2.5 py-1 text-[11px] font-semibold text-accent transition hover:bg-primary/20 hover:text-primary"
                          >
                            Set Current
                          </button>
                        )
                      )}
                      <span className="material-symbols-outlined text-[18px] text-text-muted transition group-hover:translate-x-0.5 group-hover:text-primary">
                        arrow_forward
                      </span>
                    </div>
                  </div>

                  <h3 className="mt-3 text-base font-bold tracking-tight text-text-main group-hover:text-primary">
                    {formatDayTitle(d.title)}
                  </h3>

                  <div className="mt-3 space-y-1.5 text-xs">
                    {probs.map((p: any) => (
                      <Link
                        key={`${d.id}-${p.id}-${p.is_revision_reference}`}
                        to={`/problems/${p.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 transition hover:bg-surface-elevated/40"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className={`material-symbols-outlined shrink-0 text-[15px] ${
                              p.user_status === "solved"
                                ? "text-accent"
                                : p.user_status === "attempted"
                                  ? "text-amber-400"
                                  : "text-text-muted/50"
                            }`}
                          >
                            {p.user_status === "solved"
                              ? "check_circle"
                              : p.user_status === "attempted"
                                ? "pending"
                                : "radio_button_unchecked"}
                          </span>
                          <span className="truncate font-medium text-text-main">{p.title}</span>
                        </span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold capitalize ${
                            p.user_status === "solved"
                              ? "bg-accent/15 text-accent"
                              : p.user_status === "attempted"
                                ? "bg-amber-500/15 text-amber-400"
                                : p.user_status === "needs_revision"
                                  ? "bg-primary/15 text-primary"
                                  : "text-text-muted"
                          }`}
                        >
                          {!p.user_status || p.user_status === "not_started"
                            ? "Todo"
                            : String(p.user_status).replace("_", " ")}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between pt-2 text-[11px] text-text-muted">
                  <span className="font-mono tabular-nums">
                    {probs.length > 0 ? `${solvedCnt}/${probs.length} solved` : `${(d.resources || []).length} study guides`}
                  </span>
                  <span className="font-medium text-primary">Open Day Lesson</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-4 py-2 text-xs">
          <div className="font-mono text-text-muted tabular-nums">
            Showing {(page - 1) * DAYS_PER_PAGE + 1}-{Math.min(page * DAYS_PER_PAGE, totalDays)} of {totalDays} days
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 font-medium text-text-main disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[15px]">chevron_left</span>
              <span>Prev</span>
            </button>

            {visiblePages.map((p, idx) => {
              const prevP = visiblePages[idx - 1];
              const showEllipsis = prevP && p - prevP > 1;
              return (
                <React.Fragment key={p}>
                  {showEllipsis && <span className="px-1.5 text-text-muted">...</span>}
                  <button
                    type="button"
                    onClick={() => setPage(p)}
                    className={`h-8 min-w-[32px] rounded-lg px-2.5 font-mono font-semibold ${
                      page === p
                        ? "bg-primary text-white"
                        : "text-text-muted"
                    }`}
                  >
                    {p}
                  </button>
                </React.Fragment>
              );
            })}

            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 font-medium text-text-main disabled:opacity-40"
            >
              <span>Next</span>
              <span className="material-symbols-outlined text-[15px]">chevron_right</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
