import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { OrbitLoader } from "../../components/OrbitLoader";
import { PageSkeleton } from "../../components/PageSkeleton";
import { CustomSelect } from "../../components/CustomSelect";

export const ProblemsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const initialQ = searchParams.get("q") || "";
  const [q, setQ] = useState(initialQ);
  const [platform, setPlatform] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(30);

  useEffect(() => {
    setQ(searchParams.get("q") || "");
    setPage(1);
  }, [searchParams]);

  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (q) params.set("q", q);
  if (platform) params.set("platform", platform);
  if (difficulty) params.set("difficulty", difficulty);
  if (statusFilter) params.set("status", statusFilter);
  if (bookmarkedOnly) params.set("bookmarked", "true");

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["problems", { q, platform, difficulty, statusFilter, bookmarkedOnly, page, limit }],
    queryFn: () => apiRequest<any>(`/problems?${params.toString()}`),
  });

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const visiblePages = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
    (p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1
  );

  const goToPage = (nextPage: number) => {
    setPage(Math.min(Math.max(1, nextPage), totalPages));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const bookmarkMut = useMutation({
    mutationFn: (problemId: string) =>
      apiRequest(`/problems/${problemId}/bookmark`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["problems"] }),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Problem Bank</h1>
          <p className="mt-1 text-sm text-text-muted">720 curated coding problems across LeetCode, CSES, Codeforces, and AtCoder</p>
        </div>
        <div className="flex items-center gap-2.5">
          {isFetching && <OrbitLoader size="sm" />}
          <span className="rounded-xl bg-surface/85 px-4 py-2 font-mono text-xs text-text-muted">
            Matching: <strong className="tabular-nums text-text-main">{data?.total ?? 0}</strong>
          </span>
        </div>
      </div>

      {/* Filters + Quick Chips */}
      <div className="space-y-4 rounded-2xl bg-surface/85 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: "All", diff: "", st: "" },
            { label: "Easy", diff: "Easy", st: "" },
            { label: "Medium", diff: "Medium", st: "" },
            { label: "Hard", diff: "Hard", st: "" },
            { label: "Solved", diff: "", st: "solved" },
            { label: "Needs Review", diff: "", st: "needs_revision" },
          ].map((chip) => {
            const active = difficulty === chip.diff && statusFilter === chip.st;
            return (
              <button
                key={chip.label}
                onClick={() => {
                  setDifficulty(chip.diff);
                  setStatusFilter(chip.st);
                  setPage(1);
                }}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  active ? "bg-primary text-white shadow-sm" : "bg-canvas text-text-muted hover:text-text-main"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            placeholder="Search problem title..."
            className="h-10 rounded-xl border border-border bg-canvas px-3.5 text-sm"
          />
          <CustomSelect
            ariaLabel="Filter by platform"
            value={platform}
            onChange={(val) => { setPlatform(val); setPage(1); }}
            options={[
              { value: "", label: "All Platforms" },
              { value: "leetcode", label: "LeetCode" },
              { value: "cses", label: "CSES" },
              { value: "codeforces", label: "Codeforces" },
              { value: "atcoder", label: "AtCoder" },
            ]}
            className="h-10 w-full px-3.5 text-sm"
          />
          <CustomSelect
            ariaLabel="Filter by difficulty"
            value={difficulty}
            onChange={(val) => { setDifficulty(val); setPage(1); }}
            options={[
              { value: "", label: "All Difficulties" },
              { value: "Easy", label: "Easy" },
              { value: "Medium", label: "Medium" },
              { value: "Hard", label: "Hard" },
            ]}
            className="h-10 w-full px-3.5 text-sm"
          />
          <CustomSelect
            ariaLabel="Filter by status"
            value={statusFilter}
            onChange={(val) => { setStatusFilter(val); setPage(1); }}
            options={[
              { value: "", label: "All Statuses" },
              { value: "not_started", label: "Not Started" },
              { value: "attempted", label: "Attempted" },
              { value: "solved", label: "Solved" },
              { value: "needs_revision", label: "Needs Revision" },
            ]}
            className="h-10 w-full px-3.5 text-sm"
          />
          <button
            onClick={() => { setBookmarkedOnly((b) => !b); setPage(1); }}
            className={`h-10 rounded-xl px-3.5 text-sm font-medium transition ${
              bookmarkedOnly ? "bg-accent/15 text-accent ring-1 ring-accent/40" : "bg-canvas text-text-muted hover:text-text-main"
            }`}
          >
            {bookmarkedOnly ? "Bookmarked Only (On)" : "Bookmarked Only"}
          </button>
        </div>
      </div>

      {bookmarkMut.isError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
          {(bookmarkMut.error as Error)?.message || "Could not update bookmark."}
        </div>
      )}

      {isLoading ? (
        <PageSkeleton variant="table" />
      ) : isError ? (
        <div className="rounded-2xl bg-surface/85 p-8 text-center">
          <p className="text-sm font-medium text-text-main">Could not load problems.</p>
          <p className="mt-1 text-xs text-text-muted">{(error as Error)?.message}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white"
          >
            <span className="material-symbols-outlined text-[16px]">refresh</span>
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-surface/85">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-elevated/60 text-[11px] uppercase tracking-wider text-text-muted">
              <tr>
                <th className="w-16 px-5 py-3.5">#</th>
                <th className="min-w-[240px] px-5 py-3.5">Problem</th>
                <th className="w-40 px-5 py-3.5">Judge</th>
                <th className="w-28 px-5 py-3.5">Difficulty</th>
                <th className="w-32 px-5 py-3.5">Verdict</th>
                <th className="w-36 px-5 py-3.5 text-right">Solve &amp; Save</th>
              </tr>
            </thead>
            <tbody>
              {(data?.problems || []).map((p: any) => (
                <tr key={p.id} className="transition-colors hover:bg-surface-elevated/45">
                  <td className="px-5 py-4 font-mono text-xs tabular-nums text-text-muted">{String(p.problem_serial || "").padStart(3, "0")}</td>
                  <td className="px-5 py-4 font-medium">
                    <Link to={`/problems/${p.id}`} className="block transition-colors hover:text-primary">
                      {p.title}
                    </Link>
                  </td>
                  <td className="px-5 py-4 font-mono text-xs uppercase text-text-muted">
                    <span className="inline-flex rounded-md bg-surface-elevated/80 px-2.5 py-1 text-[11px] font-medium">
                      {p.platform} {p.external_problem_id}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-xs font-semibold">
                    <span
                      className={`inline-flex rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                        p.difficulty === "Easy"
                          ? "bg-green-500/15 text-green-400"
                          : p.difficulty === "Medium"
                            ? "bg-amber-500/15 text-amber-400"
                            : "bg-red-500/15 text-red-400"
                      }`}
                    >
                      {p.difficulty}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-xs">
                    <span
                      className={`inline-flex rounded-md px-2.5 py-1 text-[11px] font-semibold capitalize ${
                        p.user_status === "solved"
                          ? "bg-accent/15 text-accent"
                          : p.user_status === "attempted"
                            ? "bg-amber-500/15 text-amber-400"
                            : p.user_status === "needs_revision"
                              ? "bg-primary/15 text-primary"
                              : "bg-surface-elevated text-text-muted"
                      }`}
                    >
                      {!p.user_status || p.user_status === "not_started"
                        ? "Todo"
                        : String(p.user_status).replace("_", " ")}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <Link
                        to={`/problems/${p.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-primary/15 px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/25"
                      >
                        <span className="material-symbols-outlined text-[14px]">code</span>
                        <span>Solve</span>
                      </Link>
                      <button onClick={() => bookmarkMut.mutate(p.id)} className="rounded-lg p-1.5 text-text-muted transition hover:text-accent">
                        <span className="material-symbols-outlined text-[19px]">
                          {p.is_bookmarked ? "bookmark" : "bookmark_border"}
                        </span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Professional Pagination Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-text-muted tabular-nums">
            {total > 0
              ? `Showing ${(page - 1) * limit + 1}-${Math.min(page * limit, total)} of ${total} problems`
              : "0 problems matching"}
          </span>
          <CustomSelect
            ariaLabel="Problems per page"
            value={limit}
            onChange={(val) => {
              setLimit(Number(val));
              setPage(1);
            }}
            options={[
              { value: 20, label: "20 / page" },
              { value: 30, label: "30 / page" },
              { value: 50, label: "50 / page" },
            ]}
            className="h-8 font-mono"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => goToPage(page - 1)}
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
                  onClick={() => goToPage(p)}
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
            onClick={() => goToPage(page + 1)}
            className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 font-medium text-text-main disabled:opacity-40"
          >
            <span>Next</span>
            <span className="material-symbols-outlined text-[15px]">chevron_right</span>
          </button>
        </div>
      </div>
    </div>
  );
};
