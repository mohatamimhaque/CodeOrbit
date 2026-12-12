import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api-client";
import { PageSkeleton } from "../../components/PageSkeleton";
import { CustomSelect } from "../../components/CustomSelect";

export const AdminPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [platform, setPlatform] = useState("leetcode");
  const [extId, setExtId] = useState("");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [difficulty, setDifficulty] = useState("Medium");

  const logsQ = useQuery({ queryKey: ["admin", "audit-logs"], queryFn: () => apiRequest<any>("/admin/audit-logs") });

  const addProbMut = useMutation({
    mutationFn: () =>
      apiRequest("/admin/problems", {
        method: "POST",
        body: JSON.stringify({ platform, external_problem_id: extId, title, url, difficulty }),
      }),
    onSuccess: () => {
      setExtId("");
      setTitle("");
      setUrl("");
      queryClient.invalidateQueries({ queryKey: ["admin", "audit-logs"] });
    },
  });

  if (logsQ.isLoading) {
    return <PageSkeleton variant="list" />;
  }

  if (logsQ.isError) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-400">
        <div>{(logsQ.error as Error)?.message || "Could not load admin console."}</div>
        <button
          type="button"
          onClick={() => logsQ.refetch()}
          className="mt-3 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Admin Content</h1>
        <p className="mt-1 text-sm text-text-muted">Manage roadmaps, problems, and audit history.</p>
      </div>

      <section className="space-y-4 rounded-2xl bg-surface p-6">
        <h2 className="text-base font-semibold">Add or Update Problem</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <CustomSelect
            ariaLabel="Problem platform"
            value={platform}
            onChange={setPlatform}
            options={[
              { value: "leetcode", label: "LeetCode" },
              { value: "codeforces", label: "Codeforces" },
              { value: "cses", label: "CSES" },
              { value: "atcoder", label: "AtCoder" },
            ]}
            className="w-full py-2 text-sm"
          />
          <input value={extId} onChange={(e) => setExtId(e.target.value)} placeholder="External ID (e.g. 412)" className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm" />
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Problem title" className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm" />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm" />
          <CustomSelect
            ariaLabel="Problem difficulty"
            value={difficulty}
            onChange={setDifficulty}
            options={[
              { value: "Easy", label: "Easy" },
              { value: "Medium", label: "Medium" },
              { value: "Hard", label: "Hard" },
            ]}
            className="w-full py-2 text-sm"
          />
        </div>
        {addProbMut.isError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
            {(addProbMut.error as Error)?.message || "Failed to save problem."}
          </div>
        )}
        <button
          disabled={!extId || !title || !url || addProbMut.isPending}
          onClick={() => addProbMut.mutate()}
          className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {addProbMut.isPending ? "Saving..." : "Save Problem"}
        </button>
      </section>

      <section className="rounded-2xl bg-surface p-6">
        <h2 className="mb-4 text-base font-semibold">Content Audit Logs</h2>
        <div className="space-y-2.5 text-xs">
          {(logsQ.data?.audit_logs || []).map((l: any) => (
            <div key={l.id} className="flex justify-between rounded-xl bg-canvas px-4 py-3">
              <span className="font-mono">{l.action} ({l.entity_type})</span>
              <span className="text-text-muted">{new Date(l.created_at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
