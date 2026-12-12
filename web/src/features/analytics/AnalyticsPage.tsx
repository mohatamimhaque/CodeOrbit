import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { PageSkeleton } from "../../components/PageSkeleton";
import { SubmissionHeatmap } from "../../components/SubmissionHeatmap";
import { CustomSelect } from "../../components/CustomSelect";

type TopicFilter = "all" | "in_progress" | "mastered" | "unstarted";
type TopicSort = "order" | "highest" | "lowest";

const TOPICS_PER_PAGE = 12;

function getVisiblePages(current: number, total: number): number[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>([1, total, current, current - 1, current + 1]);
  return Array.from(pages)
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);
}

export const AnalyticsPage: React.FC = () => {
  const currentYear = new Date().getUTCFullYear();
  const [heatmapYear, setHeatmapYear] = useState<number | "current">("current");
  const [topicFilter, setTopicFilter] = useState<TopicFilter>("all");
  const [topicSort, setTopicSort] = useState<TopicSort>("order");
  const [topicQuery, setTopicQuery] = useState("");
  const [topicPage, setTopicPage] = useState(1);

  const queryYear = heatmapYear === "current" ? currentYear : heatmapYear;

  const overviewQ = useQuery({
    queryKey: ["analytics", "overview"],
    queryFn: () => apiRequest<any>("/analytics/overview"),
  });
  const heatmapQ = useQuery({
    queryKey: ["analytics", "heatmap", queryYear],
    queryFn: () => apiRequest<any>(`/analytics/heatmap?year=${queryYear}`),
  });
  const masteryQ = useQuery({
    queryKey: ["analytics", "mastery"],
    queryFn: () => apiRequest<any>("/analytics/topic-mastery"),
  });
  const reportQ = useQuery({
    queryKey: ["analytics", "weekly"],
    queryFn: () => apiRequest<any>("/analytics/reports?period=weekly"),
  });

  const calendarMap = useMemo(() => {
    const m: Record<string, number> = {};
    for (const d of heatmapQ.data?.days || []) {
      m[d.date] = d.count;
    }
    return m;
  }, [heatmapQ.data]);

  const allTopics: any[] = masteryQ.data?.topics || [];

  const filteredTopics = useMemo(() => {
    const q = topicQuery.trim().toLowerCase();
    let list = allTopics.filter((t) => {
      if (q && !String(t.topic_name || "").toLowerCase().includes(q)) return false;
      const score = Number(t.mastery_score || 0);
      if (topicFilter === "mastered") return score >= 80;
      if (topicFilter === "in_progress") return score > 0 && score < 80;
      if (topicFilter === "unstarted") return score === 0;
      return true;
    });

    if (topicSort === "highest") {
      list = [...list].sort((a, b) => (b.mastery_score || 0) - (a.mastery_score || 0));
    } else if (topicSort === "lowest") {
      list = [...list].sort((a, b) => (a.mastery_score || 0) - (b.mastery_score || 0));
    }
    return list;
  }, [allTopics, topicFilter, topicSort, topicQuery]);

  const totalTopicPages = Math.max(1, Math.ceil(filteredTopics.length / TOPICS_PER_PAGE));
  const safeTopicPage = Math.min(topicPage, totalTopicPages);
  const pagedTopics = useMemo(() => {
    const start = (safeTopicPage - 1) * TOPICS_PER_PAGE;
    return filteredTopics.slice(start, start + TOPICS_PER_PAGE);
  }, [filteredTopics, safeTopicPage]);
  const visibleTopicPages = useMemo(
    () => getVisiblePages(safeTopicPage, totalTopicPages),
    [safeTopicPage, totalTopicPages]
  );

  if (overviewQ.isLoading) {
    return <PageSkeleton variant="profile" />;
  }

  if (overviewQ.isError) {
    return (
      <div className="rounded-2xl bg-surface p-8 text-center">
        <p className="text-sm font-medium text-text-main">Could not load analytics overview.</p>
        <button
          type="button"
          onClick={() => overviewQ.refetch()}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white"
        >
          <span className="material-symbols-outlined text-[16px]">refresh</span>
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const ov = overviewQ.data;
  const easy = ov?.difficulty_distribution?.Easy ?? 0;
  const medium = ov?.difficulty_distribution?.Medium ?? 0;
  const hard = ov?.difficulty_distribution?.Hard ?? 0;
  const totalSolved = ov?.total_solved ?? 0;
  const diffTotal = easy + medium + hard;

  const weekCurr = reportQ.data?.current?.problems_solved ?? 0;
  const weekPrev = reportQ.data?.previous?.problems_solved ?? 0;
  const weekDelta = weekCurr - weekPrev;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-main">Progress &amp; Topic Mastery</h1>
          <p className="mt-1 text-sm text-text-muted">
            Track problem-solving consistency, difficulty balance, and mastery across roadmap topics.
          </p>
        </div>
        <Link
          to="/problems"
          className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-4 py-2.5 text-xs font-semibold text-text-main transition hover:bg-surface-elevated"
        >
          <span>Practice Problems</span>
          <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-surface p-5">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>Problems Solved</span>
            <span className="material-symbols-outlined text-[18px] text-primary">check_circle</span>
          </div>
          <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-primary">{totalSolved}</div>
          {diffTotal > 0 ? (
            <div className="mt-3 space-y-1.5">
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                <div className="bg-accent" style={{ width: `${(easy / diffTotal) * 100}%` }} />
                <div className="bg-amber-400" style={{ width: `${(medium / diffTotal) * 100}%` }} />
                <div className="bg-red-400" style={{ width: `${(hard / diffTotal) * 100}%` }} />
              </div>
              <div className="flex items-center justify-between font-mono text-[11px] text-text-muted">
                <span className="text-accent">E:{easy}</span>
                <span className="text-amber-400">M:{medium}</span>
                <span className="text-red-400">H:{hard}</span>
              </div>
            </div>
          ) : (
            <div className="mt-2 text-xs text-text-muted">No solved problems yet</div>
          )}
        </div>

        <div className="rounded-2xl bg-surface p-5">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>Focused Study Hours</span>
            <span className="material-symbols-outlined text-[18px] text-accent">timer</span>
          </div>
          <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-accent">
            {ov?.study_hours ?? 0}h
          </div>
          <div className="mt-2 text-xs text-text-muted">Logged in Study Timer</div>
        </div>

        <div className="rounded-2xl bg-surface p-5">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>Current / Longest Streak</span>
            <span className="material-symbols-outlined text-[18px] text-amber-400">local_fire_department</span>
          </div>
          <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-text-main">
            {ov?.streaks?.current_streak ?? 0}{" "}
            <span className="text-lg font-normal text-text-muted">/ {ov?.streaks?.longest_streak ?? 0}d</span>
          </div>
          <div className="mt-2 text-xs text-text-muted">Consecutive active days</div>
        </div>

        <div className="rounded-2xl bg-surface p-5">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>Weekly Solved</span>
            <span className="material-symbols-outlined text-[18px] text-accent">trending_up</span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-accent">{weekCurr}</span>
            {weekDelta !== 0 && (
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                  weekDelta > 0 ? "bg-accent/15 text-accent" : "bg-red-500/15 text-red-400"
                }`}
              >
                {weekDelta > 0 ? `+${weekDelta}` : weekDelta}
              </span>
            )}
          </div>
          <div className="mt-2 text-xs text-text-muted">
            {reportQ.isError ? (
              <span className="text-red-400">Weekly report unavailable</span>
            ) : (
              `Previous week: ${weekPrev}`
            )}
          </div>
        </div>
      </div>

      {/* Activity Heatmap */}
      {heatmapQ.isError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
          Could not load activity heatmap for {queryYear}.
        </div>
      )}
      <SubmissionHeatmap
        title="Activity Heatmap"
        unitLabel="learning points"
        calendar={calendarMap}
        activeYears={[currentYear, currentYear - 1]}
        selectedYear={heatmapYear}
        onYearChange={setHeatmapYear}
        loading={heatmapQ.isFetching}
      />

      {/* Topic Mastery */}
      <section className="rounded-2xl bg-surface p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-text-main">Topic Mastery</h2>
            <p className="mt-0.5 text-xs text-text-muted">
              Showing {filteredTopics.length} of {allTopics.length} topics
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={topicQuery}
              onChange={(e) => {
                setTopicQuery(e.target.value);
                setTopicPage(1);
              }}
              placeholder="Filter topics..."
              className="h-9 w-44 rounded-xl bg-canvas px-3 text-xs text-text-main placeholder:text-text-muted outline-none focus:ring-2 focus:ring-primary/40"
            />

            <CustomSelect
              ariaLabel="Filter by mastery status"
              value={topicFilter}
              onChange={(val) => {
                setTopicFilter(val as TopicFilter);
                setTopicPage(1);
              }}
              options={[
                { value: "all", label: "All Topics" },
                { value: "in_progress", label: "In Progress" },
                { value: "mastered", label: "Mastered (80%+)" },
                { value: "unstarted", label: "Not Started" },
              ]}
              className="h-9"
            />

            <CustomSelect
              ariaLabel="Sort topics"
              value={topicSort}
              onChange={(val) => {
                setTopicSort(val as TopicSort);
                setTopicPage(1);
              }}
              options={[
                { value: "order", label: "Roadmap Order" },
                { value: "highest", label: "Highest Mastery" },
                { value: "lowest", label: "Lowest Mastery" },
              ]}
              className="h-9"
            />
          </div>
        </div>

        {masteryQ.isLoading ? (
          <div className="grid gap-3.5 md:grid-cols-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-canvas" />
            ))}
          </div>
        ) : masteryQ.isError ? (
          <div className="rounded-xl bg-canvas p-8 text-center text-xs text-red-400">
            Could not load topic mastery data.
            <button
              type="button"
              onClick={() => masteryQ.refetch()}
              className="ml-3 rounded-lg bg-primary px-3 py-1 font-semibold text-white"
            >
              Retry
            </button>
          </div>
        ) : filteredTopics.length === 0 ? (
          <div className="rounded-xl bg-canvas p-8 text-center text-xs text-text-muted">
            No topics match the current filter.
          </div>
        ) : (
          <>
            <div className="grid gap-3.5 md:grid-cols-2">
              {pagedTopics.map((t: any) => {
                const score = Number(t.mastery_score || 0);
                return (
                  <div key={t.topic_id} className="rounded-xl bg-canvas p-4">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-text-main">{t.topic_name}</span>
                      <span
                        className={`shrink-0 font-mono font-bold tabular-nums ${
                          score >= 80 ? "text-accent" : score > 0 ? "text-primary" : "text-text-muted"
                        }`}
                      >
                        {score}%
                      </span>
                    </div>
                    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-elevated">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-300"
                        style={{ width: `${score}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-text-muted">
                      <span>
                        Solved {t.solved_problems} / {t.total_problems}
                      </span>
                      {score >= 80 && <span className="text-accent">Mastered</span>}
                    </div>
                  </div>
                );
              })}
            </div>

            {totalTopicPages > 1 && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 pt-2 text-xs">
                <div className="font-mono text-text-muted tabular-nums">
                  Showing {(safeTopicPage - 1) * TOPICS_PER_PAGE + 1}-
                  {Math.min(safeTopicPage * TOPICS_PER_PAGE, filteredTopics.length)} of{" "}
                  {filteredTopics.length} topics
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeTopicPage <= 1}
                    onClick={() => setTopicPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 font-medium text-text-main disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[15px]">chevron_left</span>
                    <span>Prev</span>
                  </button>

                  {visibleTopicPages.map((p, idx) => {
                    const prevP = visibleTopicPages[idx - 1];
                    const showEllipsis = prevP && p - prevP > 1;
                    return (
                      <React.Fragment key={p}>
                        {showEllipsis && <span className="px-1.5 text-text-muted">...</span>}
                        <button
                          type="button"
                          onClick={() => setTopicPage(p)}
                          className={`h-8 min-w-[32px] rounded-lg px-2.5 font-mono font-semibold ${
                            safeTopicPage === p ? "bg-primary text-white" : "text-text-muted"
                          }`}
                        >
                          {p}
                        </button>
                      </React.Fragment>
                    );
                  })}

                  <button
                    type="button"
                    disabled={safeTopicPage >= totalTopicPages}
                    onClick={() => setTopicPage((p) => Math.min(totalTopicPages, p + 1))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 font-medium text-text-main disabled:opacity-40"
                  >
                    <span>Next</span>
                    <span className="material-symbols-outlined text-[15px]">chevron_right</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
