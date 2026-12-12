import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import { apiRequest } from "../../lib/api-client";
import { OrbitLoader } from "../../components/OrbitLoader";
import { PageSkeleton } from "../../components/PageSkeleton";
import { CustomSelect } from "../../components/CustomSelect";
import { ProblemStatus } from "../../types/domain";
import {
  clearJudgeCredentials,
  getJudgeCredentials,
  getJudgeLoginUrl,
  JudgeDeviceCredentials,
  setJudgeCredentials,
} from "../../lib/judge-cookies";
import {
  checkAtCoderVerdictViaExtension,
  checkCodeforcesVerdictViaExtension,
  checkCsesVerdictViaExtension,
  checkJudgeLoginViaExtension,
  fetchCodeforcesStatementViaExtension,
  openAndFillSubmitViaExtension,
  pingJudgeExtension,
  runAtCoderViaExtension,
  runCodeforcesViaExtension,
  runLeetCodeViaExtension,
  submitAtCoderViaExtension,
  submitCodeforcesViaExtension,
  submitCsesViaExtension,
  submitLeetCodeViaExtension,
} from "../../lib/judge-extension";
import { getLanguagesForPlatform } from "../../lib/judge-languages";
import { formatCodeByLanguage, getEditorIndentConfig } from "../../lib/editor-indent";
import { sanitizeHtml } from "../../lib/sanitize-html";
import { CodeEditor } from "../../components/CodeEditor";

type EditorLanguage = string;

interface TestCaseItem {
  id: string;
  name: string;
  input: string;
  expected_output: string;
}

interface RunResultItem {
  name: string;
  input: string;
  expected_output: string;
  actual_output: string;
  stderr: string;
  status: string;
  runtime_ms: number;
}

interface RunResponse {
  compiled: boolean;
  compile_error?: string | null;
  passed?: number;
  total?: number;
  all_passed?: boolean;
  results: RunResultItem[];
}

const LANGUAGES: { key: EditorLanguage; label: string }[] = [
  { key: "python", label: "Python 3" },
  { key: "cpp", label: "C++ 17" },
  { key: "javascript", label: "JavaScript" },
  { key: "c", label: "C" },
];

const NOTE_CATEGORIES = [
  { value: "key_observation", label: "Key Observation" },
  { value: "algorithmic_approach", label: "Algorithmic Approach" },
  { value: "mistakes", label: "Mistakes" },
  { value: "edge_cases", label: "Edge Cases" },
  { value: "complexity_analysis", label: "Complexity Analysis" },
  { value: "alternative_solution", label: "Alternative Solution" },
  { value: "revision_notes", label: "Revision Notes" },
];

function draftKey(problemId: string, lang: EditorLanguage): string {
  return `codeorbit_draft_${problemId}_${lang}`;
}

function getLeetCodeSlug(problem?: { url?: string | null; external_problem_id?: string | null }): string {
  const url = String(problem?.url || "");
  const m = url.match(/leetcode\.com\/problems\/([^/?#]+)/i);
  if (m?.[1]) return m[1].toLowerCase();
  return String(problem?.external_problem_id || "").trim().toLowerCase();
}

export const ProblemDetailPage: React.FC = () => {
  const { problemId } = useParams<{ problemId: string }>();
  const queryClient = useQueryClient();

  const [leftTab, setLeftTab] = useState<"statement" | "notes" | "history">("statement");
  const [consoleTab, setConsoleTab] = useState<"cases" | "results">("cases");
  const [language, setLanguage] = useState<EditorLanguage>("cpp20");
  const [codeByLang, setCodeByLang] = useState<Record<string, string>>({});
  const [testCases, setTestCases] = useState<TestCaseItem[]>([
    { id: "sample-1", name: "Case 1", input: "", expected_output: "" },
  ]);
  const [selectedCaseIdx, setSelectedCaseIdx] = useState(0);
  const [selectedResultIdx, setSelectedResultIdx] = useState(0);
  const [runData, setRunData] = useState<RunResponse | null>(null);
  const [submitBanner, setSubmitBanner] = useState<{ ok: boolean; text: string; needsLogin?: boolean } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showHints, setShowHints] = useState(false);

  // Notes state
  const [category, setCategory] = useState("key_observation");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");

  // Device-cookie same-browser judge login state + browser extension bridge
  const [judgeCreds, setJudgeCreds] = useState<JudgeDeviceCredentials | null>(null);
  const [syncingJudgeSession, setSyncingJudgeSession] = useState(false);
  const [extInstalled, setExtInstalled] = useState(false);
  const [checkingJudgeLogin, setCheckingJudgeLogin] = useState(false);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1, selected: 0 });
  const [editorFontSize, setEditorFontSize] = useState(13);
  const [wordWrap, setWordWrap] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isEditorFullscreen, setIsEditorFullscreen] = useState(false);
  const [elapsedSecs, setElapsedSecs] = useState(0);
  const [timerRunning, setTimerRunning] = useState(true);

  useEffect(() => {
    setElapsedSecs(0);
    setTimerRunning(true);
  }, [problemId]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setElapsedSecs((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (!isEditorFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsEditorFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isEditorFullscreen]);

  const gutterRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const mountedRef = useRef(true);
  const pollGenRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    pollGenRef.current += 1;
    return () => {
      mountedRef.current = false;
      pollGenRef.current += 1;
    };
  }, [problemId]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["problems", problemId, "detail"],
    enabled: !!problemId,
    queryFn: () => apiRequest<any>(`/problems/${problemId}`),
  });

  const statementQ = useQuery({
    queryKey: ["problems", problemId, "statement"],
    enabled: !!problemId,
    queryFn: () => apiRequest<any>(`/problems/${problemId}/statement`),
    staleTime: 1000 * 60 * 30,
  });

  const p = data?.problem;
  const prog = data?.progress;
  const stmt = statementQ.data;
  const platformName = p?.platform || "judge";

  // Automatically load Codeforces problem statement & samples via extension when backend is restricted
  useEffect(() => {
    if (!problemId || !extInstalled || p?.platform !== "codeforces") return;
    if (!stmt || stmt.source_status !== "restricted") return;

    let active = true;
    fetchCodeforcesStatementViaExtension({
      url: p.url,
      externalProblemId: p.external_problem_id,
    }).then((extStmt) => {
      if (!active || !extStmt?.ok || !extStmt.statement_html) return;
      const mergedConstraints = Array.from(
        new Set([...(stmt.constraints || []), ...(extStmt.constraints || [])])
      );
      queryClient.setQueryData(["problems", problemId, "statement"], {
        ...stmt,
        source_status: "ok",
        statement_html: extStmt.statement_html,
        samples: extStmt.samples?.length ? extStmt.samples : stmt.samples,
        constraints: mergedConstraints,
      });
    });

    return () => {
      active = false;
    };
  }, [problemId, extInstalled, p?.platform, p?.url, p?.external_problem_id, stmt, queryClient]);
  const languageOptions = useMemo(() => getLanguagesForPlatform(p?.platform), [p?.platform]);
  const selectedLangObj = useMemo(
    () => languageOptions.find((l) => l.value === language) || languageOptions[0],
    [languageOptions, language]
  );

  useEffect(() => {
    if (!languageOptions.some((l) => l.value === language) && languageOptions[0]) {
      setLanguage(languageOptions[0].value);
    }
  }, [languageOptions, language]);

  // Detect CodeOrbit Judge Bridge browser extension and verify real login state
  useEffect(() => {
    let active = true;
    const detect = async () => {
      const ok = await pingJudgeExtension();
      if (active) setExtInstalled(ok);
    };
    detect();

    const onReady = (event: MessageEvent) => {
      if (event.source === window && event.data?.source === "codeorbit-ext" && event.data?.type === "CODEORBIT_EXT_READY") {
        setExtInstalled(true);
      }
    };
    window.addEventListener("message", onReady);
    return () => {
      active = false;
      window.removeEventListener("message", onReady);
    };
  }, []);

  // Sync device cookies / real extension session on mount, focus, tab return, and judge login push
  const prevLoggedInRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (!p?.platform) return;
    let active = true;

    const refreshJudgeStatus = async () => {
      const hasExt = extInstalled || (await pingJudgeExtension());
      if (!active) return;
      if (hasExt && !extInstalled) {
        setExtInstalled(true);
      }

      if (!hasExt) {
        const local = getJudgeCredentials(p.platform);
        setJudgeCreds(local);
        prevLoggedInRef.current = Boolean(local?.browserSessionMarked || local?.handle);
        return;
      }

      const res = await checkJudgeLoginViaExtension(p.platform);
      if (!active) return;
      const nowLoggedIn = Boolean(res?.loggedIn);
      const wasLoggedOut = prevLoggedInRef.current === false;
      prevLoggedInRef.current = nowLoggedIn;

      if (nowLoggedIn) {
        const saved = setJudgeCredentials(p.platform, {
          handle: res?.handle || "",
          browserSessionMarked: true,
        });
        setJudgeCreds(saved);
        setSubmitBanner((prev) => (prev?.needsLogin ? null : prev));
        if (wasLoggedOut) {
          queryClient.invalidateQueries({ queryKey: ["problems", problemId, "statement"] });
        }
      } else {
        clearJudgeCredentials(p.platform);
        setJudgeCreds(null);
      }
    };

    void refreshJudgeStatus();

    const onFocus = () => {
      void refreshJudgeStatus();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshJudgeStatus();
      }
    };
    const onExtMessage = (event: MessageEvent) => {
      if (
        event.source === window &&
        event.data?.source === "codeorbit-ext" &&
        event.data?.type === "CODEORBIT_JUDGE_LOGGED_IN" &&
        String(event.data?.platform || "").toLowerCase() === String(p.platform).toLowerCase()
      ) {
        if (prevLoggedInRef.current !== true) {
          const saved = setJudgeCredentials(p.platform, {
            handle: event.data?.handle || "",
            browserSessionMarked: true,
          });
          prevLoggedInRef.current = true;
          setJudgeCreds(saved);
          setSubmitBanner((prev) => (prev?.needsLogin ? null : prev));
          queryClient.invalidateQueries({ queryKey: ["problems", problemId, "statement"] });
        } else {
          void refreshJudgeStatus();
        }
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("message", onExtMessage);

    // Poll every 2.5s while logged out so login in another tab/window auto-reloads immediately
    const pollId = window.setInterval(() => {
      if (prevLoggedInRef.current === false) {
        void refreshJudgeStatus();
      }
    }, 2500);

    return () => {
      active = false;
      window.clearInterval(pollId);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("message", onExtMessage);
    };
  }, [p?.platform, extInstalled, problemId, queryClient]);

  const handleOneClickJudgeLogin = async () => {
    if (!p?.platform) return;
    setSyncingJudgeSession(true);

    if (extInstalled) {
      const res = await checkJudgeLoginViaExtension(p.platform);
      if (res?.loggedIn) {
        const saved = setJudgeCredentials(p.platform, {
          handle: res.handle || "",
          browserSessionMarked: true,
        });
        setJudgeCreds(saved);
        setSubmitBanner({
          ok: true,
          text: `Verified ${p.platform.toUpperCase()} login${res.handle ? ` (@${res.handle})` : ""}.`,
        });
        setSyncingJudgeSession(false);
        return;
      }
    }

    const loginUrl = getJudgeLoginUrl(p.platform);
    if (loginUrl) {
      window.open(loginUrl, "_blank", "noopener,noreferrer");
    }

    setSubmitBanner({
      ok: false,
      text: extInstalled
        ? `Opened ${p.platform.toUpperCase()} login tab. Sign in there, then click Test & Submit again.`
        : `Opened ${p.platform.toUpperCase()} login tab. Load the CodeOrbit Judge Bridge extension in Chrome/Edge to verify login automatically.`,
    });
    setSyncingJudgeSession(false);
  };

  // Populate starter snippets and sample test cases once statement arrives
  useEffect(() => {
    if (!problemId || !stmt) return;
    if (Array.isArray(stmt.samples) && stmt.samples.length > 0) {
      setTestCases(
        stmt.samples.map((s: any, i: number) => ({
          id: s.id || `sample-${i + 1}`,
          name: s.name || `Case ${i + 1}`,
          input: s.input ?? "",
          expected_output: s.expected_output ?? "",
        }))
      );
      setSelectedCaseIdx(0);
    }

    const snippets = stmt.snippets || {};
    const loaded: Record<string, string> = {};
    for (const l of languageOptions) {
      const localDraft = localStorage.getItem(draftKey(problemId, l.value));
      const snippetVal = l.localRunner ? snippets[l.localRunner] : "";
      loaded[l.value] = localDraft !== null ? localDraft : snippetVal || l.starterCode;
    }
    setCodeByLang(loaded);
  }, [problemId, stmt, languageOptions]);

  const currentCode =
    codeByLang[selectedLangObj.value] ??
    (selectedLangObj.localRunner ? stmt?.snippets?.[selectedLangObj.localRunner] : undefined) ??
    selectedLangObj.starterCode;
  const lineCount = useMemo(() => Math.max(1, currentCode.split("\n").length), [currentCode]);

  const updateCode = (next: string) => {
    setCodeByLang((prev) => ({ ...prev, [selectedLangObj.value]: next }));
    if (problemId) {
      localStorage.setItem(draftKey(problemId, selectedLangObj.value), next);
    }
  };

  const resetStarter = () => {
    const starter =
      (selectedLangObj.localRunner ? stmt?.snippets?.[selectedLangObj.localRunner] : undefined) ||
      selectedLangObj.starterCode;
    updateCode(starter);
  };

  const indentConfig = useMemo(() => getEditorIndentConfig(selectedLangObj.value), [selectedLangObj.value]);

  const statusMut = useMutation({
    mutationFn: (status: ProblemStatus) =>
      apiRequest(`/problems/${problemId}/progress`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["problems"] });
      queryClient.invalidateQueries({ queryKey: ["revisions"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
    },
    onError: (e: Error) => {
      setSubmitBanner({
        ok: false,
        text: e.message || "Submission failed. Please try again.",
      });
    },
  });

  const bookmarkMut = useMutation({
    mutationFn: () =>
      apiRequest(`/problems/${problemId}/bookmark`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["problems", problemId] });
      queryClient.invalidateQueries({ queryKey: ["problems"] });
    },
  });

  const runMut = useMutation({
    mutationFn: async () => {
      // LeetCode: always test directly on LeetCode's online judge (requires extension + LeetCode login)
      if (p?.platform === "leetcode") {
        if (!extInstalled) {
          throw new Error(
            "Load the CodeOrbit Judge Bridge extension (extension/ folder) and log in to LeetCode to run tests directly on LeetCode."
          );
        }
        const slug = getLeetCodeSlug(p);
        const lcRes = await runLeetCodeViaExtension({
          slug,
          language: selectedLangObj.value,
          code: currentCode,
          testCases: testCases.map((tc) => ({
            name: tc.name,
            input: tc.input,
            expected_output: tc.expected_output,
          })),
        });
        if (!lcRes || !lcRes.ok) {
          if (lcRes?.needsLogin && lcRes?.loginUrl) {
            window.open(lcRes.loginUrl, "_blank", "noopener,noreferrer");
          }
          throw new Error(lcRes?.error || "LeetCode online run failed. Please make sure you are logged in to LeetCode.");
        }
        return lcRes as RunResponse;
      }

      // Codeforces: require Codeforces login and open Codeforces Custom Invocation directly (no silent local run)
      if (p?.platform === "codeforces") {
        if (!extInstalled) {
          throw new Error(
            "Load the CodeOrbit Judge Bridge extension (extension/ folder) and log in to Codeforces to run tests on Codeforces."
          );
        }
        const cfRun = await runCodeforcesViaExtension({
          externalProblemId: p.external_problem_id || "",
          language: selectedLangObj.value,
          languageLabel: selectedLangObj.label,
          matchTerms: selectedLangObj.matchTerms,
          code: currentCode,
          testCases: testCases.map((tc) => ({
            name: tc.name,
            input: tc.input,
            expected_output: tc.expected_output,
          })),
        });
        if (!cfRun || !cfRun.ok) {
          if (cfRun?.needsLogin && cfRun?.loginUrl) {
            window.open(cfRun.loginUrl, "_blank", "noopener,noreferrer");
          }
          throw new Error(cfRun?.error || "Please log in to Codeforces first.");
        }
        setSubmitBanner({
          ok: true,
          text: cfRun.note || "Opened Codeforces Custom Invocation.",
        });
        return null as unknown as RunResponse;
      }

      // CSES: require CSES login before running tests via online compiler
      if (p?.platform === "cses") {
        if (!extInstalled) {
          throw new Error(
            "Load the CodeOrbit Judge Bridge extension (extension/ folder) and log in to CSES first."
          );
        }
        const csesLogin = await checkJudgeLoginViaExtension("cses");
        if (!csesLogin?.loggedIn) {
          const loginUrl = csesLogin?.loginUrl || "https://cses.fi/login";
          window.open(loginUrl, "_blank", "noopener,noreferrer");
          throw new Error("Please log in to CSES first before running tests.");
        }
      }

      // AtCoder: require AtCoder login and run directly on AtCoder Custom Test
      if (p?.platform === "atcoder") {
        if (!extInstalled) {
          throw new Error(
            "Load the CodeOrbit Judge Bridge extension (extension/ folder) and log in to AtCoder first."
          );
        }
        const acRun = await runAtCoderViaExtension({
          externalProblemId: p.external_problem_id || "",
          url: p.url,
          language: selectedLangObj.value,
          languageLabel: selectedLangObj.label,
          matchTerms: selectedLangObj.matchTerms,
          code: currentCode,
          testCases: testCases.map((tc) => ({
            name: tc.name,
            input: tc.input,
            expected_output: tc.expected_output,
          })),
        });
        if (!acRun || !acRun.ok) {
          if (acRun?.needsLogin && acRun?.loginUrl) {
            window.open(acRun.loginUrl, "_blank", "noopener,noreferrer");
          }
          throw new Error(acRun?.error || "Please log in to AtCoder first.");
        }
        setSubmitBanner({
          ok: true,
          text: acRun.note || "Opened AtCoder Custom Test.",
        });
        return null as unknown as RunResponse;
      }

      return apiRequest<RunResponse>(`/problems/${problemId}/run`, {
        method: "POST",
        body: JSON.stringify({
          language: selectedLangObj.value,
          code: currentCode,
          test_cases: testCases.map((tc) => ({
            name: tc.name,
            input: tc.input,
            expected_output: tc.expected_output,
          })),
        }),
      });
    },
    onSuccess: (res) => {
      if (!res) return;
      setSubmitBanner(null);
      setRunData(res);
      setSelectedResultIdx(0);
      setConsoleTab("results");
    },
    onError: (e: Error) => {
      setSubmitBanner({
        ok: false,
        text: e.message,
        needsLogin:
          (p?.platform === "leetcode" ||
            p?.platform === "codeforces" ||
            p?.platform === "cses" ||
            p?.platform === "atcoder") &&
          !isJudgeLoggedIn,
      });
    },
  });

  const submitSolvedMut = useMutation({
    mutationFn: async () => {
      // Codeforces: require Codeforces login and open Codeforces Custom Invocation directly (no silent local run)
      if (p?.platform === "codeforces") {
        if (!extInstalled) {
          throw new Error(
            "Load the CodeOrbit Judge Bridge extension (extension/ folder) and log in to Codeforces to run tests on Codeforces."
          );
        }
        const cfRun = await runCodeforcesViaExtension({
          externalProblemId: p.external_problem_id || "",
          language: selectedLangObj.value,
          languageLabel: selectedLangObj.label,
          matchTerms: selectedLangObj.matchTerms,
          code: currentCode,
          testCases: testCases.map((tc) => ({
            name: tc.name,
            input: tc.input,
            expected_output: tc.expected_output,
          })),
        });
        if (!cfRun || !cfRun.ok) {
          if (cfRun?.needsLogin && cfRun?.loginUrl) {
            window.open(cfRun.loginUrl, "_blank", "noopener,noreferrer");
          }
          throw new Error(cfRun?.error || "Please log in to Codeforces first.");
        }
        setSubmitBanner({
          ok: true,
          text: cfRun.note || "Opened Codeforces Custom Invocation.",
        });
        return null as unknown as RunResponse;
      }

      // CSES: require CSES login before running tests via online compiler
      if (p?.platform === "cses") {
        if (!extInstalled) {
          throw new Error(
            "Load the CodeOrbit Judge Bridge extension (extension/ folder) and log in to CSES first."
          );
        }
        const csesLogin = await checkJudgeLoginViaExtension("cses");
        if (!csesLogin?.loggedIn) {
          const loginUrl = csesLogin?.loginUrl || "https://cses.fi/login";
          window.open(loginUrl, "_blank", "noopener,noreferrer");
          throw new Error("Please log in to CSES first before running tests.");
        }
      }

      const res = await apiRequest<RunResponse>(`/problems/${problemId}/run`, {
        method: "POST",
        body: JSON.stringify({
          language: selectedLangObj.value,
          code: currentCode,
          test_cases: testCases.map((tc) => ({
            name: tc.name,
            input: tc.input,
            expected_output: tc.expected_output,
          })),
        }),
      });
      setRunData(res);
      setSelectedResultIdx(0);
      setConsoleTab("results");

      const verdict = !res.compiled
        ? "compile_error"
        : res.all_passed
          ? "accepted"
          : "wrong_answer";

      await apiRequest(`/problems/${problemId}/attempts`, {
        method: "POST",
        body: JSON.stringify({
          verdict,
          language: selectedLangObj.label,
          notes: res.all_passed ? "Passed local sample tests" : `Passed ${res.passed || 0}/${res.total || 0}`,
        }),
      });

      if (res.compiled && res.all_passed) {
        await apiRequest(`/problems/${problemId}/progress`, {
          method: "PATCH",
          body: JSON.stringify({ status: "solved" }),
        });
      }
      return res;
    },
    onSuccess: (res) => {
      if (!res) return;
      if (res.compiled && res.all_passed) {
        setSubmitBanner({
          ok: true,
          text: `Accepted (${res.passed}/${res.total} passed). Marked as Solved and spaced revisions scheduled.`,
        });
      } else if (!res.compiled) {
        setSubmitBanner({ ok: false, text: "Build or runtime setup failed. Check Test Results below." });
      } else {
        setSubmitBanner({
          ok: false,
          text: `Passed ${res.passed || 0}/${res.total || 0} cases. Fix failing cases to mark Solved.`,
        });
      }
      queryClient.invalidateQueries({ queryKey: ["problems"] });
      queryClient.invalidateQueries({ queryKey: ["revisions"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
    },
    onError: (e: Error) => {
      setSubmitBanner({
        ok: false,
        text: e.message || "Submission failed. Please try again.",
      });
    },
  });

  const isJudgeLoggedIn = Boolean(judgeCreds?.browserSessionMarked || judgeCreds?.handle);

  const handleTestAndSubmit = async () => {
    if (!p?.platform) return;
    if (!extInstalled) {
      setSubmitBanner({
        ok: false,
        text: `Load the CodeOrbit Judge Bridge extension (extension/ folder) in Chrome/Edge to verify your ${platformName} login and submit directly.`,
        needsLogin: true,
      });
      return;
    }

    setCheckingJudgeLogin(true);
    try {
      const check = await checkJudgeLoginViaExtension(p.platform);
      if (!check?.loggedIn) {
        clearJudgeCredentials(p.platform);
        setJudgeCreds(null);
        const loginUrl = check?.loginUrl || getJudgeLoginUrl(p.platform);
        if (loginUrl) {
          window.open(loginUrl, "_blank", "noopener,noreferrer");
        }
        setSubmitBanner({
          ok: false,
          text: check?.needsBrowserCheck
            ? `Codeforces needs an active browser check. Complete it and sign in on the opened tab, then click Test & Submit again.`
            : `You are not logged in on ${platformName}. Sign in on the opened tab, then click Test & Submit again.`,
          needsLogin: true,
        });
        return;
      }

      const saved = setJudgeCredentials(p.platform, {
        handle: check.handle || "",
        browserSessionMarked: true,
      });
      setJudgeCreds(saved);

      // Dedicated direct online judge submission for LeetCode (no local fallback)
      if (p.platform === "leetcode") {
        const slug = getLeetCodeSlug(p);
        const lcSubmit = await submitLeetCodeViaExtension({
          slug,
          language: selectedLangObj.value,
          code: currentCode,
        });
        if (!lcSubmit || !lcSubmit.ok) {
          if (lcSubmit?.needsLogin && lcSubmit?.loginUrl) {
            window.open(lcSubmit.loginUrl, "_blank", "noopener,noreferrer");
          }
          setSubmitBanner({
            ok: false,
            text: lcSubmit?.error || "LeetCode submission failed. Ensure you are logged in on LeetCode.",
            needsLogin: Boolean(lcSubmit?.needsLogin),
          });
          return;
        }

        const verdict = lcSubmit.accepted
          ? "accepted"
          : !lcSubmit.compiled
            ? "compile_error"
            : "wrong_answer";

        await apiRequest(`/problems/${problemId}/attempts`, {
          method: "POST",
          body: JSON.stringify({
            verdict,
            language: selectedLangObj.label,
            notes: `LeetCode: ${lcSubmit.status_msg} (${lcSubmit.total_correct}/${lcSubmit.total_testcases})`,
          }),
        });

        if (lcSubmit.accepted) {
          await apiRequest(`/problems/${problemId}/progress`, {
            method: "PATCH",
            body: JSON.stringify({ status: "solved" }),
          });
          setSubmitBanner({
            ok: true,
            text: `LeetCode Accepted (${lcSubmit.total_correct}/${lcSubmit.total_testcases}) · ${lcSubmit.runtime || ""} · ${lcSubmit.memory || ""}. Marked as Solved!`,
          });
        } else {
          setRunData({
            compiled: Boolean(lcSubmit.compiled),
            compile_error: lcSubmit.compile_error || lcSubmit.runtime_error || null,
            all_passed: false,
            passed: lcSubmit.total_correct || 0,
            total: lcSubmit.total_testcases || 0,
            results: [
              {
                name: lcSubmit.status_msg || "Failing Test Case",
                input: lcSubmit.last_testcase || "",
                expected_output: lcSubmit.expected_output || "",
                actual_output: lcSubmit.code_output || "",
                stderr: lcSubmit.compile_error || lcSubmit.runtime_error || "",
                status: !lcSubmit.compiled ? "error" : "failed",
                runtime_ms: 0,
              },
            ],
          });
          setSelectedResultIdx(0);
          setConsoleTab("results");
          setSubmitBanner({
            ok: false,
            text: `LeetCode ${lcSubmit.status_msg || "Failed"} (${lcSubmit.total_correct ?? 0}/${lcSubmit.total_testcases ?? 0} passed).`,
          });
        }

        queryClient.invalidateQueries({ queryKey: ["problems"] });
        queryClient.invalidateQueries({ queryKey: ["revisions"] });
        queryClient.invalidateQueries({ queryKey: ["dashboard"] });
        queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
        return;
      }

      // Dedicated Codeforces submission block (separate from LeetCode, no local runner)
      if (p.platform === "codeforces") {
        let cfHandle = check.handle || judgeCreds?.handle || "";
        if (!cfHandle) {
          try {
            const cfInt = await apiRequest<{ handle?: string; profile?: { handle?: string } }>(
              "/integrations/codeforces"
            );
            cfHandle = cfInt?.handle || cfInt?.profile?.handle || "";
          } catch {
            // ignore if not connected in integrations
          }
        }

        let prevSubId: number | undefined;
        if (cfHandle && p.external_problem_id) {
          const prevCheck = await checkCodeforcesVerdictViaExtension({
            handle: cfHandle,
            externalProblemId: p.external_problem_id,
          });
          if (prevCheck?.found && prevCheck.submissionId) {
            prevSubId = prevCheck.submissionId;
          }
        }

        const cfRes = await submitCodeforcesViaExtension({
          externalProblemId: p.external_problem_id || "",
          language: selectedLangObj.value,
          languageLabel: selectedLangObj.label,
          matchTerms: selectedLangObj.matchTerms,
          code: currentCode,
        });
        if (!cfRes || !cfRes.ok) {
          if (cfRes?.needsLogin && cfRes?.loginUrl) {
            window.open(cfRes.loginUrl, "_blank", "noopener,noreferrer");
          }
          setSubmitBanner({
            ok: false,
            text: cfRes?.error || "Codeforces submission setup failed. Ensure you are logged in on Codeforces.",
            needsLogin: Boolean(cfRes?.needsLogin),
          });
          return;
        }

        cfHandle = cfRes.handle || cfHandle;
        setSubmitBanner({
          ok: true,
          text: cfRes.note || "Opened Codeforces submit page.",
        });

        if (cfHandle && p.external_problem_id) {
          const extId = p.external_problem_id;
          const pollGen = ++pollGenRef.current;
          const isStale = () => !mountedRef.current || pollGen !== pollGenRef.current;
          const pollCf = async () => {
            let finished = false;
            let checking = false;

            const checkOnce = async (): Promise<boolean> => {
              if (finished || checking || isStale()) return true;
              checking = true;
              try {
                const v = await checkCodeforcesVerdictViaExtension({
                  handle: cfHandle,
                  externalProblemId: extId,
                });
                if (isStale()) return true;
                const isNewSubmission =
                  Boolean(v?.found) &&
                  (prevSubId === undefined || (v?.submissionId !== undefined && v.submissionId !== prevSubId));

                if (isNewSubmission && v?.verdict === "TESTING") {
                  setSubmitBanner({
                    ok: true,
                    text: "Codeforces is judging your submission...",
                  });
                  return false;
                }

                if (isNewSubmission && v?.verdict && v.verdict !== "TESTING") {
                  finished = true;
                  const isOk = v.verdict === "OK";
                  try {
                    await apiRequest(`/problems/${problemId}/attempts`, {
                      method: "POST",
                      body: JSON.stringify({
                        verdict: isOk ? "accepted" : "wrong_answer",
                        language: selectedLangObj.label,
                        notes: `Codeforces: ${v.verdict} (${v.passedTestCount ?? 0} tests)`,
                      }),
                    });
                    if (isOk) {
                      await apiRequest(`/problems/${problemId}/progress`, {
                        method: "PATCH",
                        body: JSON.stringify({ status: "solved" }),
                      });
                    }
                  } catch {
                    // Verdict still displayed even if backend recording fails
                  }
                  if (!isStale()) {
                    setSubmitBanner({
                      ok: isOk,
                      text: `Codeforces Verdict: ${v.verdict} (${v.passedTestCount ?? 0} tests passed).`,
                    });
                  }
                  queryClient.invalidateQueries({ queryKey: ["problems"] });
                  queryClient.invalidateQueries({ queryKey: ["revisions"] });
                  queryClient.invalidateQueries({ queryKey: ["dashboard"] });
                  queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
                  return true;
                }
              } catch {
                // Ignore transient polling errors
              } finally {
                checking = false;
              }
              return false;
            };

            const onFocus = () => {
              if (!isStale()) void checkOnce();
            };
            window.addEventListener("focus", onFocus);

            try {
              for (let attempt = 0; attempt < 30; attempt++) {
                if (finished || isStale()) break;
                await new Promise((r) => setTimeout(r, 3000));
                if (isStale() || (await checkOnce())) break;
              }
            } finally {
              window.removeEventListener("focus", onFocus);
            }
          };
          void pollCf();
        }
        return;
      }

      // Dedicated CSES submission block (checks login, attaches file, and submits directly on CSES)
      if (p.platform === "cses") {
        const csesRes = await submitCsesViaExtension({
          externalProblemId: p.external_problem_id || "",
          url: p.url,
          language: selectedLangObj.value,
          languageLabel: selectedLangObj.label,
          matchTerms: selectedLangObj.matchTerms,
          code: currentCode,
        });
        if (!csesRes || !csesRes.ok) {
          if (csesRes?.needsLogin && csesRes?.loginUrl) {
            window.open(csesRes.loginUrl, "_blank", "noopener,noreferrer");
          }
          setSubmitBanner({
            ok: false,
            text: csesRes?.error || "CSES submission failed. Ensure you are logged in on CSES.",
            needsLogin: Boolean(csesRes?.needsLogin),
          });
          return;
        }
        setSubmitBanner({
          ok: true,
          text: csesRes.note || "Submitted directly on CSES! Waiting for verdict...",
        });
        if (csesRes.tabId) {
          const pollGen = ++pollGenRef.current;
          const isStale = () => !mountedRef.current || pollGen !== pollGenRef.current;
          for (let attempt = 0; attempt < 20; attempt++) {
            if (isStale()) break;
            await new Promise((r) => setTimeout(r, 2000));
            if (isStale()) break;
            try {
              const v = await checkCsesVerdictViaExtension({
                tabId: csesRes.tabId,
                taskId: p.external_problem_id,
              });
              if (isStale()) break;
              if (v?.done && v.verdict) {
                const isAccepted = Boolean(v.accepted);
                try {
                  await apiRequest(`/problems/${problemId}/attempts`, {
                    method: "POST",
                    body: JSON.stringify({
                      verdict: isAccepted ? "accepted" : v.verdict === "COMPILE ERROR" ? "compile_error" : "wrong_answer",
                      language: selectedLangObj.label,
                      notes: `CSES: ${v.verdict}`,
                    }),
                  });
                  if (isAccepted) {
                    await apiRequest(`/problems/${problemId}/progress`, {
                      method: "PATCH",
                      body: JSON.stringify({ status: "solved" }),
                    });
                  }
                } catch {
                  // Verdict still displayed even if backend recording fails
                }
                if (!isStale()) {
                  setSubmitBanner({
                    ok: isAccepted,
                    text: isAccepted
                      ? `CSES Verdict: ${v.verdict}! Marked as Solved.`
                      : `CSES Verdict: ${v.verdict}.`,
                  });
                }
                queryClient.invalidateQueries({ queryKey: ["problems"] });
                queryClient.invalidateQueries({ queryKey: ["revisions"] });
                queryClient.invalidateQueries({ queryKey: ["dashboard"] });
                queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
                break;
              }
            } catch {
              // Ignore transient polling errors
            }
          }
        }
        return;
      }

      // Dedicated AtCoder submission block (checks login, submits on AtCoder, and polls verdict)
      if (p.platform === "atcoder") {
        const acRes = await submitAtCoderViaExtension({
          externalProblemId: p.external_problem_id || "",
          url: p.url,
          language: selectedLangObj.value,
          languageLabel: selectedLangObj.label,
          matchTerms: selectedLangObj.matchTerms,
          code: currentCode,
        });
        if (!acRes || !acRes.ok) {
          if (acRes?.needsLogin && acRes?.loginUrl) {
            window.open(acRes.loginUrl, "_blank", "noopener,noreferrer");
          }
          setSubmitBanner({
            ok: false,
            text: acRes?.error || "AtCoder submission failed. Ensure you are logged in on AtCoder.",
            needsLogin: Boolean(acRes?.needsLogin),
          });
          return;
        }
        setSubmitBanner({
          ok: true,
          text: acRes.note || "Submitted directly on AtCoder! Waiting for verdict...",
        });
        if (acRes.contestId) {
          const pollGen = ++pollGenRef.current;
          const isStale = () => !mountedRef.current || pollGen !== pollGenRef.current;
          for (let attempt = 0; attempt < 20; attempt++) {
            if (isStale()) break;
            await new Promise((r) => setTimeout(r, 2500));
            if (isStale()) break;
            try {
              const v = await checkAtCoderVerdictViaExtension({ contestId: acRes.contestId });
              if (isStale()) break;
              if (v?.done && v.verdict) {
                const isAccepted = Boolean(v.accepted);
                try {
                  await apiRequest(`/problems/${problemId}/attempts`, {
                    method: "POST",
                    body: JSON.stringify({
                      verdict: isAccepted ? "accepted" : v.verdict === "CE" ? "compile_error" : "wrong_answer",
                      language: selectedLangObj.label,
                      notes: `AtCoder: ${v.verdict}`,
                    }),
                  });
                  if (isAccepted) {
                    await apiRequest(`/problems/${problemId}/progress`, {
                      method: "PATCH",
                      body: JSON.stringify({ status: "solved" }),
                    });
                  }
                } catch {
                  // Verdict still displayed even if backend recording fails
                }
                if (!isStale()) {
                  setSubmitBanner({
                    ok: isAccepted,
                    text: isAccepted
                      ? `AtCoder Verdict: ${v.verdict}! Marked as Solved.`
                      : `AtCoder Verdict: ${v.verdict}.`,
                  });
                }
                queryClient.invalidateQueries({ queryKey: ["problems"] });
                queryClient.invalidateQueries({ queryKey: ["revisions"] });
                queryClient.invalidateQueries({ queryKey: ["dashboard"] });
                queryClient.invalidateQueries({ queryKey: ["roadmaps"] });
                break;
              }
            } catch {
              // Ignore transient polling errors
            }
          }
        }
        return;
      }

      let res: RunResponse | null = null;
      try {
        res = await submitSolvedMut.mutateAsync();
      } catch {
        return;
      }
      const fillRes = await openAndFillSubmitViaExtension({
        platform: p.platform,
        externalProblemId: p.external_problem_id || "",
        url: p.url,
        language: selectedLangObj.value,
        languageLabel: selectedLangObj.label,
        matchTerms: selectedLangObj.matchTerms,
        code: currentCode,
      });
      if (fillRes?.note) {
        setSubmitBanner({
          ok: true,
          text: res
            ? `Local tests: ${res.passed}/${res.total}. ${fillRes.note}`
            : fillRes.note,
        });
      }
    } finally {
      setCheckingJudgeLogin(false);
    }
  };

  const addNoteMut = useMutation({
    mutationFn: () =>
      apiRequest(`/problems/${problemId}/notes`, {
        method: "POST",
        body: JSON.stringify({ category, title: noteTitle || undefined, content_markdown: noteBody }),
      }),
    onSuccess: () => {
      setNoteTitle("");
      setNoteBody("");
      queryClient.invalidateQueries({ queryKey: ["problems", problemId] });
    },
  });

  const delNoteMut = useMutation({
    mutationFn: (noteId: string) => apiRequest(`/problems/notes/${noteId}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["problems", problemId] }),
  });

  if (isLoading) {
    return <PageSkeleton variant="workspace" />;
  }

  if (isError || !p) {
    return (
      <div className="space-y-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-400">
        <div>{(error as Error)?.message || "Problem not found or could not be loaded."}</div>
        <div className="flex flex-wrap items-center gap-3">
          {isError && (
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-4 py-2 text-xs font-semibold text-text-main"
            >
              <span className="material-symbols-outlined text-[15px]">refresh</span>
              <span>Retry</span>
            </button>
          )}
          <Link to="/problems" className="inline-flex rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white">
            Back to Problem Bank
          </Link>
        </div>
      </div>
    );
  }

  const activeCase = testCases[selectedCaseIdx] || testCases[0];
  const activeResult = runData?.results?.[selectedResultIdx] || runData?.results?.[0];

  return (
    <div className="space-y-5">
      {/* Top IDE Workspace Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface/90 px-6 py-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              to="/problems"
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-surface-elevated/80 px-2.5 font-medium text-text-muted transition hover:text-text-main"
            >
              <span className="material-symbols-outlined text-[15px]">arrow_back</span>
              <span>Problem Bank</span>
            </Link>
            <span className="inline-flex h-7 items-center rounded-lg bg-accent/15 px-2.5 font-mono font-semibold text-accent">
              #{String(p?.problem_serial || "").padStart(3, "0")} | {p?.platform?.toUpperCase()} {p?.external_problem_id}
            </span>
            <span
              className={`inline-flex h-7 items-center rounded-lg px-2.5 font-semibold ${
                p?.difficulty === "Easy"
                  ? "bg-green-500/15 text-green-400"
                  : p?.difficulty === "Medium"
                    ? "bg-amber-500/15 text-amber-400"
                    : "bg-red-500/15 text-red-400"
              }`}
            >
              {p?.difficulty}
            </span>
          </div>
          <h1 className="mt-2 truncate text-xl font-bold tracking-tight sm:text-2xl">{p?.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={syncingJudgeSession}
              onClick={handleOneClickJudgeLogin}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition ${
                judgeCreds
                  ? "bg-accent/15 text-accent hover:bg-accent/25"
                  : "bg-surface-elevated/80 text-text-muted hover:text-text-main"
              }`}
              title="Opens judge login in this browser and saves status in device cookies"
            >
              {syncingJudgeSession ? (
                <OrbitLoader size="sm" />
              ) : (
                <span className="material-symbols-outlined text-[16px]">
                  {judgeCreds ? "verified_user" : "login"}
                </span>
              )}
              <span>
                {judgeCreds
                  ? `${platformName} Connected${judgeCreds.handle ? ` (@${judgeCreds.handle})` : ""}`
                  : `Login ${platformName}`}
              </span>
            </button>
            {judgeCreds && (
              <button
                type="button"
                onClick={() => {
                  clearJudgeCredentials(platformName);
                  setJudgeCreds(null);
                }}
                className="inline-flex h-9 w-8 items-center justify-center rounded-xl bg-surface-elevated/80 text-text-muted transition hover:text-red-400"
                title="Clear device cookie"
                aria-label="Clear device cookie"
              >
                <span className="material-symbols-outlined text-[15px]">close</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => bookmarkMut.mutate()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-surface-elevated/80 text-text-muted transition hover:text-accent"
            aria-label="Bookmark problem"
          >
            <span className="material-symbols-outlined text-[19px]">
              {data?.is_bookmarked ? "bookmark" : "bookmark_border"}
            </span>
          </button>

          <CustomSelect
            ariaLabel="Problem status"
            value={prog?.status || "not_started"}
            onChange={(val) => statusMut.mutate(val as ProblemStatus)}
            options={[
              { value: "not_started", label: "Not Started" },
              { value: "attempted", label: "Attempted" },
              { value: "solved", label: "Solved" },
              { value: "needs_revision", label: "Needs Revision" },
            ]}
            className="h-9 font-semibold"
          />

          {p?.url && (
            <a
              href={p.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-surface-elevated px-3.5 text-xs font-semibold text-text-main transition hover:bg-primary/20 hover:text-primary"
            >
              <span>Open on {p.platform}</span>
              <span className="material-symbols-outlined text-[15px]">open_in_new</span>
            </a>
          )}
        </div>
      </div>

      {submitBanner && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs font-semibold ${
            submitBanner.ok ? "bg-accent/15 text-accent" : "bg-amber-500/15 text-amber-300"
          }`}
        >
          <span>{submitBanner.text}</span>
          <div className="flex items-center gap-2">
            {submitBanner.needsLogin && !isJudgeLoggedIn && (
              <button
                type="button"
                disabled={syncingJudgeSession}
                onClick={handleOneClickJudgeLogin}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[15px]">login</span>
                <span>Login to {platformName}</span>
              </button>
            )}
            <button type="button" onClick={() => setSubmitBanner(null)} className="opacity-70 hover:opacity-100">
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Split IDE Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Pane: Problem Statement / Notes / History */}
        <div className="flex flex-col rounded-2xl bg-surface/90 lg:col-span-5 lg:h-[710px]">
          <div className="flex items-center gap-1.5 px-6 pt-5 pb-2">
            {[
              { key: "statement", label: "Description", icon: "description" },
              { key: "notes", label: `Notes (${data?.notes?.length || 0})`, icon: "edit_note" },
              { key: "history", label: `History (${data?.attempts?.length || 0})`, icon: "history" },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setLeftTab(t.key as any)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition ${
                  leftTab === t.key
                    ? "bg-primary/15 text-primary"
                    : "text-text-muted hover:bg-surface-elevated/70 hover:text-text-main"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4">
            {leftTab === "statement" && (
              <div className="space-y-4">
                {/* Topic & Constraint Tags */}
                {(p?.topics?.length > 0 || stmt?.constraints?.length > 0) && (
                  <div className="flex flex-wrap gap-2">
                    {(p?.topics || []).map((t: any) => (
                      <span key={t.id} className="rounded-lg bg-canvas px-2.5 py-1 text-xs text-text-muted">
                        {t.name}
                      </span>
                    ))}
                    {(stmt?.constraints || []).map((c: string, i: number) => (
                      <span key={i} className="rounded-lg bg-primary/10 px-2.5 py-1 font-mono text-[11px] text-primary">
                        {c}
                      </span>
                    ))}
                  </div>
                )}

                {statementQ.isLoading ? (
                  <PageSkeleton variant="statement" />
                ) : (
                  <>
                    {stmt?.source_message && (
                      <div className="rounded-xl bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300">
                        <div>{stmt.source_message}</div>
                      </div>
                    )}

                    {stmt?.statement_html ? (
                      <div
                        className="problem-statement text-sm leading-relaxed text-text-main"
                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(stmt.statement_html) }}
                      />
                    ) : (
                      <p className="text-sm text-text-muted">
                        Write and test your solution in the editor on the right, or open the original problem page using the link above.
                      </p>
                    )}

                    {stmt?.source_status === "restricted" && p?.url && (
                      <div className="pt-1">
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-primary/15 px-4 py-2 text-xs font-semibold text-primary transition hover:bg-primary/25"
                        >
                          <span>Read Statement on {p.platform}</span>
                          <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                        </a>
                      </div>
                    )}

                    {Array.isArray(stmt?.hints) && stmt.hints.length > 0 && (
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => setShowHints((s) => !s)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-surface-elevated/70 px-3 py-1.5 text-xs font-semibold text-text-muted transition hover:text-text-main"
                        >
                          <span className="material-symbols-outlined text-[16px]">lightbulb</span>
                          <span>{showHints ? "Hide Hints" : `Show Hints (${stmt.hints.length})`}</span>
                        </button>
                        {showHints && (
                          <div className="mt-3 space-y-2">
                            {stmt.hints.map((h: string, i: number) => (
                              <div
                                key={i}
                                className="rounded-xl bg-canvas p-3 text-xs text-text-muted"
                                dangerouslySetInnerHTML={{ __html: sanitizeHtml(h) }}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {leftTab === "notes" && (
              <div className="space-y-5">
                <div className="space-y-3 rounded-xl bg-canvas p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-text-muted">Add Note</div>
                  <CustomSelect
                    ariaLabel="Note category"
                    value={category}
                    onChange={setCategory}
                    options={NOTE_CATEGORIES}
                    className="w-full bg-surface"
                  />
                  <input
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Note title (optional)"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs"
                  />
                  <textarea
                    rows={4}
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Key insight, time complexity O(N log N), edge cases..."
                    className="w-full rounded-xl border border-border bg-surface p-3 font-mono text-xs"
                  />
                  <button
                    disabled={!noteBody.trim() || addNoteMut.isPending}
                    onClick={() => addNoteMut.mutate()}
                    className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"
                  >
                    {addNoteMut.isPending && <OrbitLoader size="sm" />}
                    <span>Save Note</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {(data?.notes || []).map((n: any) => (
                    <div key={n.id} className="rounded-xl bg-canvas p-4">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                          {n.category}
                        </span>
                        <button
                          onClick={() => delNoteMut.mutate(n.id)}
                          className="text-xs text-text-muted hover:text-red-400"
                        >
                          Delete
                        </button>
                      </div>
                      {n.title && <h3 className="mb-1 text-sm font-semibold">{n.title}</h3>}
                      <div className="prose prose-sm max-w-none text-xs dark:prose-invert">
                        <ReactMarkdown rehypePlugins={[rehypeSanitize]}>{n.content_markdown}</ReactMarkdown>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {leftTab === "history" && (
              <div className="space-y-5">
                <div>
                  <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Scheduled Revisions ({data?.revisions?.length || 0})
                  </h3>
                  {(data?.revisions || []).length === 0 ? (
                    <p className="text-xs text-text-muted">Mark this problem Solved to schedule spaced reviews.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {(data?.revisions || []).map((r: any) => (
                        <div key={r.id} className="flex items-center justify-between rounded-xl bg-canvas px-3.5 py-2.5">
                          <span>Step {r.interval_step} ({r.interval_days}d)</span>
                          <span className="font-mono text-text-muted">{r.due_date} | {r.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Recent Runs ({data?.attempts?.length || 0})
                  </h3>
                  {(data?.attempts || []).length === 0 ? (
                    <p className="text-xs text-text-muted">No recorded submissions yet.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {(data?.attempts || []).map((a: any) => (
                        <div key={a.id} className="flex items-center justify-between rounded-xl bg-canvas px-3.5 py-2.5">
                          <div>
                            <span className={`font-semibold uppercase ${a.verdict === "accepted" ? "text-accent" : "text-amber-400"}`}>
                              {String(a.verdict || "unknown").replace("_", " ")}
                            </span>
                            {a.language && <span className="ml-2 font-mono text-text-muted">{a.language}</span>}
                          </div>
                          <span className="font-mono text-text-muted">{new Date(a.attempted_at).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Code Editor + Test Console */}
        <div
          className={
            isEditorFullscreen
              ? "fixed inset-0 z-50 flex flex-col gap-4 bg-canvas p-4 sm:p-6"
              : "flex flex-col gap-5 lg:col-span-7 lg:h-[710px]"
          }
        >
          {/* Code Editor Card */}
          <div className="flex min-h-[380px] flex-1 flex-col overflow-hidden rounded-2xl bg-surface/90">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <CustomSelect
                  ariaLabel="Programming language"
                  value={selectedLangObj.value}
                  onChange={setLanguage}
                  options={languageOptions.map((l) => ({ value: l.value, label: l.label }))}
                  className="min-w-[210px] font-mono"
                />
              </div>

              <div className="flex items-center gap-2">
                <CustomSelect
                  ariaLabel="Editor font size"
                  value={editorFontSize}
                  onChange={(v) => setEditorFontSize(Number(v))}
                  options={[
                    { value: 12, label: "12px" },
                    { value: 13, label: "13px" },
                    { value: 14, label: "14px" },
                    { value: 15, label: "15px" },
                  ]}
                  className="h-8 font-mono"
                />
                <button
                  type="button"
                  onClick={() => updateCode(formatCodeByLanguage(currentCode, selectedLangObj.value))}
                  className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated/70 px-2.5 py-1.5 text-xs text-text-muted transition hover:text-text-main"
                  title="Format Code (Shift+Alt+F)"
                >
                  <span className="material-symbols-outlined text-[15px]">auto_fix_high</span>
                  <span>Format</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWordWrap((w) => !w)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs transition ${
                    wordWrap ? "bg-primary/20 text-primary" : "bg-surface-elevated/70 text-text-muted hover:text-text-main"
                  }`}
                  title="Toggle Word Wrap (Alt+Z)"
                >
                  <span className="material-symbols-outlined text-[15px]">wrap_text</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowShortcuts((s) => !s)}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-mono transition ${
                    showShortcuts ? "bg-primary/20 text-primary" : "bg-surface-elevated/70 text-text-muted hover:text-text-main"
                  }`}
                  title="Keyboard Shortcuts"
                >
                  ?
                </button>
                <button
                  type="button"
                  onClick={resetStarter}
                  className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated/70 px-2.5 py-1.5 text-xs text-text-muted transition hover:text-text-main"
                  title="Reset to starter code"
                >
                  <span className="material-symbols-outlined text-[15px]">restart_alt</span>
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(currentCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1500);
                    } catch {
                      setSubmitBanner({
                        ok: false,
                        text: "Could not copy code to clipboard. Please copy manually.",
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated/70 px-2.5 py-1.5 text-xs text-text-muted transition hover:text-text-main"
                >
                  <span className="material-symbols-outlined text-[15px]">content_copy</span>
                  <span>{copiedCode ? "Copied" : "Copy"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditorFullscreen((f) => !f)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    isEditorFullscreen
                      ? "bg-primary text-white"
                      : "bg-surface-elevated/70 text-text-muted hover:text-text-main"
                  }`}
                  title={isEditorFullscreen ? "Exit Full Page (Esc)" : "Full Page Editor"}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    {isEditorFullscreen ? "fullscreen_exit" : "fullscreen"}
                  </span>
                  <span>{isEditorFullscreen ? "Exit Full" : "Full Page"}</span>
                </button>
                <div
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 font-mono text-xs font-semibold tabular-nums ${
                    timerRunning
                      ? "bg-gradient-to-r from-primary/25 via-fuchsia-500/15 to-accent/25 text-accent ring-1 ring-accent/35"
                      : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/35"
                  }`}
                >
                  <span className={`material-symbols-outlined text-[14px] ${timerRunning ? "animate-pulse text-accent" : "text-amber-400"}`}>
                    timer
                  </span>
                  <span>
                    {elapsedSecs >= 3600
                      ? `${String(Math.floor(elapsedSecs / 3600)).padStart(2, "0")}:${String(
                          Math.floor((elapsedSecs % 3600) / 60)
                        ).padStart(2, "0")}:${String(elapsedSecs % 60).padStart(2, "0")}`
                      : `${String(Math.floor(elapsedSecs / 60)).padStart(2, "0")}:${String(
                          elapsedSecs % 60
                        ).padStart(2, "0")}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTimerRunning((r) => !r)}
                    className="ml-0.5 opacity-80 transition hover:opacity-100"
                    title={timerRunning ? "Pause timer" : "Resume timer"}
                    aria-label={timerRunning ? "Pause timer" : "Resume timer"}
                  >
                    <span className="material-symbols-outlined text-[14px]">
                      {timerRunning ? "pause" : "play_arrow"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setElapsedSecs(0);
                      setTimerRunning(true);
                    }}
                    className="opacity-80 transition hover:opacity-100"
                    title="Reset timer"
                    aria-label="Reset timer"
                  >
                    <span className="material-symbols-outlined text-[14px]">replay</span>
                  </button>
                </div>
              </div>
            </div>

            {showShortcuts && (
              <div className="mx-5 mb-2 grid gap-1.5 rounded-xl bg-canvas p-3 font-mono text-[11px] text-text-muted sm:grid-cols-3">
                <span><strong className="text-text-main">Ctrl+Shift+P / F1</strong> Command Palette</span>
                <span><strong className="text-text-main">Ctrl+Enter</strong> Run Tests</span>
                <span><strong className="text-text-main">Ctrl+Shift+Enter</strong> Test &amp; Submit</span>
                <span><strong className="text-text-main">Ctrl+Z / Ctrl+Y</strong> Undo / Redo</span>
                <span><strong className="text-text-main">Ctrl+/</strong> Toggle Comment</span>
                <span><strong className="text-text-main">Ctrl+F / Ctrl+H</strong> Find / Replace</span>
                <span><strong className="text-text-main">Ctrl+G</strong> Go to Line</span>
                <span><strong className="text-text-main">Shift+Alt+F</strong> Format Code</span>
                <span><strong className="text-text-main">Alt+Up / Down</strong> Move Line</span>
                <span><strong className="text-text-main">Alt+Shift+Up/Down</strong> Duplicate Line</span>
                <span><strong className="text-text-main">Ctrl+J / Ctrl+Shift+K</strong> Join / Del Line</span>
                <span><strong className="text-text-main">Alt+Z / Esc</strong> Wrap / Exit Full</span>
              </div>
            )}

            {/* Syntax-Highlighted IDE Code Editor */}
            <CodeEditor
              value={currentCode}
              onChange={updateCode}
              languageKey={selectedLangObj.value}
              fontSize={editorFontSize}
              wordWrap={wordWrap}
              onToggleWordWrap={() => setWordWrap((w) => !w)}
              onCursorChange={setCursorPos}
              onRunTests={() => {
                if (currentCode.trim() && !runMut.isPending && !submitSolvedMut.isPending) {
                  runMut.mutate();
                }
              }}
              onSubmit={() => {
                if (currentCode.trim() && !runMut.isPending && !submitSolvedMut.isPending && !checkingJudgeLogin) {
                  void handleTestAndSubmit();
                }
              }}
            />

            {/* Editor Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <div className="font-mono text-[11px] text-text-muted">
                Ln {cursorPos.line}, Col {cursorPos.col}
                {cursorPos.selected > 0 ? ` (${cursorPos.selected} selected)` : ""} · {lineCount} lines · {indentConfig.label}
              </div>

              <div className="flex items-center gap-2.5">
                {p?.platform !== "cses" && (
                  <button
                    type="button"
                    disabled={!currentCode.trim() || runMut.isPending || submitSolvedMut.isPending}
                    onClick={() => runMut.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-surface-elevated px-4 py-2 text-xs font-semibold text-text-main transition hover:bg-surface-elevated/80 disabled:opacity-50"
                  >
                    {runMut.isPending ? <OrbitLoader size="sm" /> : <span className="material-symbols-outlined text-[16px]">play_arrow</span>}
                    <span>Run Tests</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!currentCode.trim() || runMut.isPending || submitSolvedMut.isPending || checkingJudgeLogin}
                  onClick={handleTestAndSubmit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-slate-950 transition hover:opacity-90 disabled:opacity-50"
                >
                  {submitSolvedMut.isPending || checkingJudgeLogin ? (
                    <OrbitLoader size="sm" />
                  ) : (
                    <span className="material-symbols-outlined text-[16px]">check_circle</span>
                  )}
                  <span>Test &amp; Submit</span>
                </button>
              </div>
            </div>
          </div>

          {/* Test Console Card */}
          <div className="max-h-[245px] overflow-y-auto rounded-2xl bg-surface/90 p-4 sm:px-5 sm:py-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConsoleTab("cases")}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    consoleTab === "cases"
                      ? "bg-primary/15 text-primary"
                      : "text-text-muted hover:text-text-main"
                  }`}
                >
                  Test Cases ({testCases.length})
                </button>
                <button
                  type="button"
                  onClick={() => setConsoleTab("results")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    consoleTab === "results"
                      ? "bg-primary/15 text-primary"
                      : "text-text-muted hover:text-text-main"
                  }`}
                >
                  <span>Test Results</span>
                  {runData && runData.compiled && (
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                        runData.all_passed ? "bg-accent/20 text-accent" : "bg-red-500/20 text-red-400"
                      }`}
                    >
                      {runData.passed}/{runData.total}
                    </span>
                  )}
                </button>
              </div>

              {consoleTab === "cases" && testCases.length < 15 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextIdx = testCases.length;
                    setTestCases((prev) => [
                      ...prev,
                      { id: `custom-${Date.now()}`, name: `Custom ${nextIdx + 1}`, input: "", expected_output: "" },
                    ]);
                    setSelectedCaseIdx(nextIdx);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated/80 px-2.5 py-1 text-xs font-medium text-text-muted transition hover:text-text-main"
                >
                  <span className="material-symbols-outlined text-[15px]">add</span>
                  <span>Add Case</span>
                </button>
              )}
            </div>

            {consoleTab === "cases" && activeCase && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {testCases.map((tc, idx) => (
                    <button
                      key={tc.id}
                      type="button"
                      onClick={() => setSelectedCaseIdx(idx)}
                      className={`rounded-lg px-3 py-1 font-mono text-xs transition ${
                        selectedCaseIdx === idx
                          ? "bg-primary text-white"
                          : "bg-canvas text-text-muted hover:text-text-main"
                      }`}
                    >
                      {tc.name}
                    </button>
                  ))}
                  {testCases.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTestCases((prev) => prev.filter((_, i) => i !== selectedCaseIdx));
                        setSelectedCaseIdx(0);
                      }}
                      className="ml-auto text-xs text-text-muted hover:text-red-400"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-text-muted">Input (stdin)</label>
                    <textarea
                      rows={3}
                      value={activeCase.input}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTestCases((prev) =>
                          prev.map((c, i) => (i === selectedCaseIdx ? { ...c, input: val } : c))
                        );
                      }}
                      placeholder="Paste or type stdin here..."
                      className="w-full rounded-lg border border-border bg-canvas p-2.5 font-mono text-xs leading-relaxed text-text-main outline-none focus:border-primary/50"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-text-muted">Expected Output (stdout)</label>
                    <textarea
                      rows={3}
                      value={activeCase.expected_output}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTestCases((prev) =>
                          prev.map((c, i) => (i === selectedCaseIdx ? { ...c, expected_output: val } : c))
                        );
                      }}
                      placeholder="Optional expected stdout..."
                      className="w-full rounded-lg border border-border bg-canvas p-2.5 font-mono text-xs leading-relaxed text-text-main outline-none focus:border-primary/50"
                    />
                  </div>
                </div>
              </div>
            )}

            {consoleTab === "results" && (
              <div>
                {!runData ? (
                  <p className="py-4 text-center text-xs text-text-muted">
                    Click Run Tests above to execute your code against sample and custom test cases.
                  </p>
                ) : !runData.compiled ? (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 font-mono text-xs text-red-400 whitespace-pre-wrap">
                    {runData.compile_error || "Compilation or runtime setup failed."}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {(runData.results || []).map((r, idx) => {
                        const st = String(r.status || "").toLowerCase();
                        const ok = st === "accepted" || st === "ran" || st === "passed";
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setSelectedResultIdx(idx)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 font-mono text-xs transition ${
                              selectedResultIdx === idx ? "ring-1 ring-primary" : ""
                            } ${ok ? "bg-accent/15 text-accent" : "bg-red-500/15 text-red-400"}`}
                          >
                            <span>{r.name}</span>
                            <span>({r.status})</span>
                          </button>
                        );
                      })}
                    </div>

                    {activeResult && (
                      <div className="space-y-2.5 rounded-xl bg-canvas p-4 font-mono text-xs">
                        <div className="flex items-center justify-between">
                          <span
                            className={
                              ["accepted", "ran", "passed"].includes(String(activeResult.status || "").toLowerCase())
                                ? "font-bold text-accent"
                                : "font-bold text-red-400"
                            }
                          >
                            {activeResult.status}
                          </span>
                          <span className="text-text-muted">{activeResult.runtime_ms} ms</span>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <div className="mb-1 text-[10px] uppercase text-text-muted">Input</div>
                            <pre className="max-h-28 overflow-auto rounded-lg bg-surface p-2 text-text-main whitespace-pre-wrap">{activeResult.input || "(empty)"}</pre>
                          </div>
                          <div>
                            <div className="mb-1 text-[10px] uppercase text-text-muted">Expected</div>
                            <pre className="max-h-28 overflow-auto rounded-lg bg-surface p-2 text-text-main whitespace-pre-wrap">{activeResult.expected_output || "(none)"}</pre>
                          </div>
                          <div>
                            <div className="mb-1 text-[10px] uppercase text-text-muted">Your Output</div>
                            <pre className="max-h-28 overflow-auto rounded-lg bg-surface p-2 text-text-main whitespace-pre-wrap">{activeResult.actual_output || "(empty)"}</pre>
                          </div>
                        </div>
                        {activeResult.stderr && (
                          <div>
                            <div className="mb-1 text-[10px] uppercase text-red-400">Stderr</div>
                            <pre className="max-h-28 overflow-auto rounded-lg bg-red-500/10 p-2 text-red-300 whitespace-pre-wrap">{activeResult.stderr}</pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
