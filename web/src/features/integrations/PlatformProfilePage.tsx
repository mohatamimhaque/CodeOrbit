import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { apiRequest } from "../../lib/api-client";
import { OrbitLoader } from "../../components/OrbitLoader";
import { PageSkeleton } from "../../components/PageSkeleton";
import { SubmissionHeatmap } from "../../components/SubmissionHeatmap";

const SUBMISSIONS_PER_PAGE = 10;

function getSubmissionProblemUrl(platform: "leetcode" | "codeforces", s: any): string | undefined {
  if (s.problem_url) return s.problem_url;
  const ext = String(s.external_problem_id || "").trim();
  if (!ext) return undefined;
  if (platform === "leetcode") {
    return `https://leetcode.com/problems/${ext}/`;
  }
  const m = ext.match(/^(\d+)([A-Za-z0-9]+)$/);
  if (m) {
    const cid = Number(m[1]);
    return cid >= 100000
      ? `https://codeforces.com/gym/${m[1]}/problem/${m[2]}`
      : `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`;
  }
  return undefined;
}

function getVisiblePages(current: number, total: number): number[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>([1, total, current, current - 1, current + 1]);
  return Array.from(pages)
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);
}

function isAcceptedVerdict(verdict?: string): boolean {
  const v = String(verdict || "").toLowerCase();
  return v === "ok" || v === "accepted";
}

export const PlatformProfilePage: React.FC<{ platform: "leetcode" | "codeforces" }> = ({ platform }) => {
  const queryClient = useQueryClient();
  const [handleInput, setHandleInput] = useState("");
  const [isEditingHandle, setIsEditingHandle] = useState(false);
  const [editHandleValue, setEditHandleValue] = useState("");
  const [selectedYear, setSelectedYear] = useState<number | "current">("current");
  const [subPage, setSubPage] = useState(1);
  const [subQuery, setSubQuery] = useState("");
  const [verdictFilter, setVerdictFilter] = useState<"all" | "accepted" | "other">("all");
  const autoSyncedHandleRef = useRef<string | null>(null);
  const label = platform === "leetcode" ? "LeetCode" : "Codeforces";

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["integrations", platform],
    queryFn: () => apiRequest<any>(`/integrations/${platform}`),
  });

  const prof = data?.profile;
  const hasConnectedProfile = !!(prof?.handle && prof?.last_synced_at);

  const lcYearCalendarQ = useQuery({
    queryKey: ["integrations", "leetcode", "calendar", selectedYear],
    enabled: platform === "leetcode" && hasConnectedProfile && selectedYear !== "current",
    queryFn: () => apiRequest<any>(`/integrations/leetcode/calendar?year=${selectedYear}`),
  });

  const connectMut = useMutation({
    mutationFn: (handleToSave: string) =>
      apiRequest(`/integrations/${platform}/connect`, {
        method: "POST",
        body: JSON.stringify({ handle: handleToSave.trim() }),
      }),
    onSuccess: (res: any) => {
      setSelectedYear("current");
      setSubPage(1);
      setHandleInput("");
      setIsEditingHandle(false);
      if (res?.profile?.handle) {
        autoSyncedHandleRef.current = res.profile.handle;
      }
      queryClient.setQueryData(["integrations", platform], res);
      queryClient.invalidateQueries({ queryKey: ["integrations", platform] });
    },
  });

  const syncMut = useMutation({
    mutationFn: () => apiRequest(`/integrations/${platform}/sync`, { method: "POST" }),
    onSuccess: (res: any) => {
      setSelectedYear("current");
      queryClient.setQueryData(["integrations", platform], res);
    },
  });

  // Auto-sync automatically whenever user opens this platform page with a saved handle
  useEffect(() => {
    if (hasConnectedProfile && prof?.handle && autoSyncedHandleRef.current !== prof.handle) {
      autoSyncedHandleRef.current = prof.handle;
      syncMut.mutate();
    }
  }, [hasConnectedProfile, prof?.handle]); // eslint-disable-line react-hooks/exhaustive-deps

  const allSubmissions: any[] = data?.submissions || [];

  const filteredSubmissions = useMemo(() => {
    const q = subQuery.trim().toLowerCase();
    return allSubmissions.filter((s) => {
      if (verdictFilter === "accepted" && !isAcceptedVerdict(s.verdict)) return false;
      if (verdictFilter === "other" && isAcceptedVerdict(s.verdict)) return false;
      if (q) {
        const title = String(s.problem_title || s.external_problem_id || "").toLowerCase();
        const lang = String(s.language || "").toLowerCase();
        if (!title.includes(q) && !lang.includes(q)) return false;
      }
      return true;
    });
  }, [allSubmissions, verdictFilter, subQuery]);

  const totalSubPages = Math.max(1, Math.ceil(filteredSubmissions.length / SUBMISSIONS_PER_PAGE));
  const safeSubPage = Math.min(subPage, totalSubPages);
  const pagedSubmissions = useMemo(() => {
    const start = (safeSubPage - 1) * SUBMISSIONS_PER_PAGE;
    return filteredSubmissions.slice(start, start + SUBMISSIONS_PER_PAGE);
  }, [filteredSubmissions, safeSubPage]);
  const visibleSubPages = useMemo(
    () => getVisiblePages(safeSubPage, totalSubPages),
    [safeSubPage, totalSubPages]
  );

  if (isLoading) {
    return <PageSkeleton variant="profile" />;
  }

  if (isError) {
    return (
      <div className="rounded-2xl bg-surface p-8 text-center">
        <p className="text-sm font-medium text-text-main">Could not load {label} profile.</p>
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

  const pdata = prof?.profile_data || {};
  const calendarMap: Record<string, number> =
    platform === "leetcode" && selectedYear !== "current" && lcYearCalendarQ.data?.submission_calendar
      ? lcYearCalendarQ.data.submission_calendar
      : pdata.submission_calendar || {};

  const activeYears: number[] = pdata.active_years || [];
  const ratingHistory: any[] = pdata.rating_history || [];
  const tagCounts: [string, number][] = Object.entries(pdata.tag_counts || {});

  const easy = prof?.easy_solved ?? 0;
  const medium = prof?.medium_solved ?? 0;
  const hard = prof?.hard_solved ?? 0;
  const diffTotal = easy + medium + hard;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-main">{label} Profile</h1>
          <p className="mt-1 text-sm text-text-muted">
            Public handle tracking. Updates automatically when you open this page.
          </p>
        </div>

        {hasConnectedProfile && (
          <button
            type="button"
            disabled={syncMut.isPending}
            onClick={() => syncMut.mutate()}
            className="inline-flex items-center gap-2 rounded-xl bg-surface px-4 py-2 text-xs font-semibold text-text-main transition hover:bg-surface-elevated disabled:opacity-60"
          >
            {syncMut.isPending ? (
              <OrbitLoader size="sm" />
            ) : (
              <span className="material-symbols-outlined text-[16px] text-primary">sync</span>
            )}
            <span>{syncMut.isPending ? "Syncing..." : "Sync Now"}</span>
          </button>
        )}
      </div>

      {/* Show Connect input ONLY when user has not connected a handle on this platform yet */}
      {!hasConnectedProfile && (
        <div className="flex min-h-[45vh] items-center justify-center">
          <div className="w-full max-w-xl rounded-2xl bg-surface/85 p-8 text-center">
            <span className="material-symbols-outlined text-4xl text-primary">link</span>
            <h2 className="mt-2 text-lg font-semibold text-text-main">Connect Your {label} Handle</h2>
            <p className="mt-1 text-xs text-text-muted">
              Enter your public {label} username to sync your solved stats, rating history, and activity calendar.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (handleInput.trim() && !connectMut.isPending) connectMut.mutate(handleInput);
              }}
              className="mt-5 flex flex-wrap gap-3"
            >
              <input
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder={`Enter public ${label} username`}
                className="min-w-[220px] flex-1 rounded-xl bg-canvas px-4 py-2.5 text-sm text-text-main placeholder:text-text-muted outline-none focus:ring-2 focus:ring-primary/40"
              />
              <button
                type="submit"
                disabled={!handleInput.trim() || connectMut.isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:opacity-90 disabled:opacity-50"
              >
                {connectMut.isPending && <OrbitLoader size="sm" />}
                <span>Connect &amp; Sync</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {(connectMut.error || syncMut.error) && (
        <div className="rounded-xl bg-red-500/10 p-4 text-sm text-red-400">
          {((connectMut.error || syncMut.error) as Error).message}
        </div>
      )}

      {hasConnectedProfile && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-surface/85 p-5">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>Handle</span>
                <span className="material-symbols-outlined text-[16px] text-primary">person</span>
              </div>
              {!isEditingHandle ? (
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="truncate font-mono text-lg font-bold text-text-main">{prof.handle}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditHandleValue(prof.handle);
                      setIsEditingHandle(true);
                    }}
                    title={`Edit ${label} handle`}
                    aria-label={`Edit ${label} handle`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-surface-elevated text-text-muted transition hover:text-primary"
                  >
                    <span className="material-symbols-outlined text-[15px]">edit</span>
                  </button>
                </div>
              ) : (
                <div className="mt-2 space-y-2">
                  <input
                    value={editHandleValue}
                    onChange={(e) => setEditHandleValue(e.target.value)}
                    placeholder={`New ${label} handle`}
                    className="w-full rounded-lg bg-canvas px-2.5 py-1.5 font-mono text-sm text-text-main outline-none focus:ring-2 focus:ring-primary/50"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!editHandleValue.trim() || connectMut.isPending}
                      onClick={() => connectMut.mutate(editHandleValue)}
                      className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-slate-950 disabled:opacity-50"
                    >
                      {connectMut.isPending && <OrbitLoader size="sm" />}
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      disabled={connectMut.isPending}
                      onClick={() => {
                        setIsEditingHandle(false);
                        connectMut.reset();
                      }}
                      className="rounded-lg bg-canvas px-3 py-1 text-xs text-text-muted hover:text-text-main"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              <div className="mt-2 text-[11px] text-text-muted">
                Last sync: {prof.last_synced_at ? new Date(prof.last_synced_at).toLocaleString() : "Never"}
              </div>
            </div>

            <div className="rounded-2xl bg-surface/85 p-5">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>Rating / Rank</span>
                <span className="material-symbols-outlined text-[16px] text-primary">military_tech</span>
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-primary">
                {prof.rating ?? "-"}
              </div>
              <div className="mt-2 text-xs text-text-muted">
                {prof.rank_title || "Unranked"}
                {prof.max_rating ? ` · Max ${prof.max_rating}` : ""}
              </div>
            </div>

            <div className="rounded-2xl bg-surface/85 p-5">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>Total Unique Solved</span>
                <span className="material-symbols-outlined text-[16px] text-accent">task_alt</span>
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-accent">
                {prof.total_solved ?? 0}
              </div>
              <div className="mt-2 text-xs text-text-muted">Synced from {label}</div>
            </div>

            <div className="rounded-2xl bg-surface/85 p-5">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>{platform === "codeforces" ? "Rating Tiers" : "Difficulty Breakdown"}</span>
                <span className="material-symbols-outlined text-[16px] text-amber-400">bar_chart</span>
              </div>
              {diffTotal > 0 ? (
                <div className="mt-3 space-y-2">
                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                    <div className="bg-accent" style={{ width: `${(easy / diffTotal) * 100}%` }} />
                    <div className="bg-amber-400" style={{ width: `${(medium / diffTotal) * 100}%` }} />
                    <div className="bg-red-400" style={{ width: `${(hard / diffTotal) * 100}%` }} />
                  </div>
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="text-accent">E:{easy}</span>
                    <span className="text-amber-400">M:{medium}</span>
                    <span className="text-red-400">H:{hard}</span>
                  </div>
                </div>
              ) : (
                <div className="mt-2 font-mono text-sm text-text-muted">E:0 · M:0 · H:0</div>
              )}
            </div>
          </div>

          {/* 12-Month Submission Calendar Graph (LeetCode & Codeforces) */}
          <SubmissionHeatmap
            calendar={calendarMap}
            activeYears={activeYears}
            selectedYear={selectedYear}
            onYearChange={setSelectedYear}
            totalActiveDaysOverride={
              platform === "leetcode" && selectedYear !== "current"
                ? lcYearCalendarQ.data?.total_active_days
                : selectedYear === "current"
                ? pdata.total_active_days
                : undefined
            }
            maxStreakOverride={
              platform === "leetcode" && selectedYear !== "current"
                ? lcYearCalendarQ.data?.max_streak
                : selectedYear === "current"
                ? pdata.max_streak
                : undefined
            }
            loading={lcYearCalendarQ.isFetching}
          />

          {/* Rating History Chart */}
          {ratingHistory.length > 0 && (
            <div className="rounded-2xl bg-surface/85 p-6">
              <h2 className="mb-4 text-base font-semibold text-text-main">Contest Rating History</h2>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={ratingHistory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "rgb(var(--text-muted-rgb))" }} />
                    <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "rgb(var(--text-muted-rgb))" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgb(var(--bg-surface-rgb))",
                        color: "rgb(var(--text-main-rgb))",
                        border: "1px solid rgba(var(--border-subtle-rgb) / 0.25)",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Line type="monotone" dataKey="newRating" stroke="#7867F5" strokeWidth={2.5} dot={{ r: 3, fill: "#22C7B8" }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Codeforces Top Tags */}
          {tagCounts.length > 0 && (
            <div className="rounded-2xl bg-surface/85 p-6">
              <h2 className="mb-4 text-base font-semibold text-text-main">Top Solved Tags</h2>
              <div className="flex flex-wrap gap-2">
                {tagCounts.map(([tag, cnt]) => (
                  <span key={tag} className="rounded-xl bg-canvas px-3 py-1.5 text-xs text-text-main">
                    {tag} <strong className="ml-1 font-mono text-accent">{cnt}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Recent Submissions with Search, Filter & Pagination */}
          <div className="rounded-2xl bg-surface/85 p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-text-main">Recent Submissions</h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  {filteredSubmissions.length} submission{filteredSubmissions.length === 1 ? "" : "s"}
                </p>
              </div>

              {allSubmissions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    value={subQuery}
                    onChange={(e) => {
                      setSubQuery(e.target.value);
                      setSubPage(1);
                    }}
                    placeholder="Filter by problem or language..."
                    className="h-8 w-48 rounded-xl bg-canvas px-3 text-xs text-text-main placeholder:text-text-muted outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <select
                    aria-label="Filter submissions by verdict"
                    value={verdictFilter}
                    onChange={(e) => {
                      setVerdictFilter(e.target.value as "all" | "accepted" | "other");
                      setSubPage(1);
                    }}
                    className="h-8 rounded-xl bg-canvas px-3 text-xs font-medium text-text-main outline-none"
                  >
                    <option value="all">All Verdicts</option>
                    <option value="accepted">Accepted Only</option>
                    <option value="other">Non-Accepted</option>
                  </select>
                </div>
              )}
            </div>

            {pagedSubmissions.length === 0 ? (
              <div className="rounded-xl bg-canvas p-8 text-center text-xs text-text-muted">
                {allSubmissions.length === 0
                  ? "No recent submissions synced yet."
                  : "No submissions match your current filter."}
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {pagedSubmissions.map((s: any) => {
                  const problemUrl = getSubmissionProblemUrl(platform, s);
                  const accepted = isAcceptedVerdict(s.verdict);
                  const content = (
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-medium text-text-main group-hover:text-primary">
                          <span className="truncate">{s.problem_title || s.external_problem_id}</span>
                          {problemUrl && (
                            <span className="material-symbols-outlined shrink-0 text-[15px] text-text-muted group-hover:text-primary">
                              open_in_new
                            </span>
                          )}
                        </div>
                        {(s.language || s.submitted_at) && (
                          <div className="mt-0.5 text-[11px] text-text-muted">
                            {[s.language, s.submitted_at ? new Date(s.submitted_at).toLocaleString() : null]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        )}
                      </div>
                      <span
                        className={`ml-3 shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          accepted ? "bg-accent/15 text-accent" : "bg-surface-elevated text-text-muted"
                        }`}
                      >
                        {s.verdict}
                      </span>
                    </>
                  );
                  return problemUrl ? (
                    <a
                      key={s.id || s.external_submission_id}
                      href={problemUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center justify-between rounded-xl px-2 py-2.5 transition"
                    >
                      {content}
                    </a>
                  ) : (
                    <div
                      key={s.id || s.external_submission_id}
                      className="flex items-center justify-between rounded-xl px-2 py-2.5"
                    >
                      {content}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination Bar */}
            {totalSubPages > 1 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 pt-2 text-xs">
                <div className="font-mono text-text-muted tabular-nums">
                  Showing {(safeSubPage - 1) * SUBMISSIONS_PER_PAGE + 1}-
                  {Math.min(safeSubPage * SUBMISSIONS_PER_PAGE, filteredSubmissions.length)} of{" "}
                  {filteredSubmissions.length} submissions
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeSubPage <= 1}
                    onClick={() => setSubPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 font-medium text-text-main disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[15px]">chevron_left</span>
                    <span>Prev</span>
                  </button>

                  {visibleSubPages.map((p, idx) => {
                    const prevP = visibleSubPages[idx - 1];
                    const showEllipsis = prevP && p - prevP > 1;
                    return (
                      <React.Fragment key={p}>
                        {showEllipsis && <span className="px-1.5 text-text-muted">...</span>}
                        <button
                          type="button"
                          onClick={() => setSubPage(p)}
                          className={`h-8 min-w-[32px] rounded-lg px-2.5 font-mono font-semibold ${
                            safeSubPage === p ? "bg-primary text-white" : "text-text-muted"
                          }`}
                        >
                          {p}
                        </button>
                      </React.Fragment>
                    );
                  })}

                  <button
                    type="button"
                    disabled={safeSubPage >= totalSubPages}
                    onClick={() => setSubPage((p) => Math.min(totalSubPages, p + 1))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 font-medium text-text-main disabled:opacity-40"
                  >
                    <span>Next</span>
                    <span className="material-symbols-outlined text-[15px]">chevron_right</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
