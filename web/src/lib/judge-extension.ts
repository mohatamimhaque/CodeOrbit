export interface JudgeLoginCheckResult {
  ok: boolean;
  loggedIn: boolean;
  handle?: string | null;
  needsBrowserCheck?: boolean;
  loginUrl?: string | null;
  message?: string;
  error?: string;
}

export interface JudgeOpenFillResult {
  ok: boolean;
  tabId?: number;
  url?: string;
  filled?: boolean;
  copied?: boolean;
  note?: string;
  error?: string;
}

function sendBridgeRequest<T>(type: string, payload: Record<string, unknown> = {}, timeoutMs = 6000): Promise<T | null> {
  return new Promise((resolve) => {
    const requestId = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        window.removeEventListener("message", onMessage);
        resolve(null);
      }
    }, timeoutMs);

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const d = event.data;
      if (!d || d.source !== "codeorbit-ext" || d.requestId !== requestId) return;
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        resolve((d.payload ?? d) as T);
      }
    };

    window.addEventListener("message", onMessage);
    window.postMessage(
      {
        source: "codeorbit-app",
        requestId,
        type,
        ...payload,
      },
      window.location.origin
    );
  });
}

export async function pingJudgeExtension(): Promise<boolean> {
  const res = await sendBridgeRequest<{ type?: string }>("CODEORBIT_EXT_PING", {}, 900);
  return Boolean(res);
}

export async function checkJudgeLoginViaExtension(platform: string): Promise<JudgeLoginCheckResult | null> {
  return sendBridgeRequest<JudgeLoginCheckResult>("CODEORBIT_CHECK_JUDGE_LOGIN", { platform }, 8000);
}

export async function openAndFillSubmitViaExtension(params: {
  platform: string;
  externalProblemId: string;
  url?: string;
  language: string;
  languageLabel?: string;
  matchTerms?: string[];
  code: string;
}): Promise<JudgeOpenFillResult | null> {
  return sendBridgeRequest<JudgeOpenFillResult>("CODEORBIT_OPEN_AND_FILL_SUBMIT", params, 25000);
}

export interface LeetCodeSubmitResult {
  ok: boolean;
  needsLogin?: boolean;
  needsBrowserCheck?: boolean;
  loginUrl?: string;
  error?: string;
  submission_id?: string | number;
  accepted?: boolean;
  compiled?: boolean;
  status_msg?: string;
  total_correct?: number;
  total_testcases?: number;
  runtime?: string;
  runtime_percentile?: number | null;
  memory?: string;
  memory_percentile?: number | null;
  compile_error?: string | null;
  runtime_error?: string | null;
  last_testcase?: string;
  expected_output?: string;
  code_output?: string;
}

export async function runLeetCodeViaExtension(params: {
  slug: string;
  language: string;
  code: string;
  testCases: { name: string; input: string; expected_output: string }[];
}): Promise<any> {
  return sendBridgeRequest<any>("CODEORBIT_LEETCODE_RUN", params, 35000);
}

export async function submitLeetCodeViaExtension(params: {
  slug: string;
  language: string;
  code: string;
}): Promise<LeetCodeSubmitResult | null> {
  return sendBridgeRequest<LeetCodeSubmitResult>("CODEORBIT_LEETCODE_SUBMIT", params, 35000);
}

// === CODEFORCES EXTENSION HELPERS ===
export interface CodeforcesSubmitResult {
  ok: boolean;
  needsLogin?: boolean;
  needsBrowserCheck?: boolean;
  loginUrl?: string;
  handle?: string | null;
  tabId?: number;
  url?: string;
  filled?: boolean;
  note?: string;
  error?: string;
}

export async function runCodeforcesViaExtension(params: {
  externalProblemId: string;
  language: string;
  languageLabel?: string;
  matchTerms?: string[];
  code: string;
  testCases: { name: string; input: string; expected_output: string }[];
}): Promise<CodeforcesSubmitResult | null> {
  return sendBridgeRequest<CodeforcesSubmitResult>("CODEORBIT_CODEFORCES_RUN", params, 25000);
}

export async function submitCodeforcesViaExtension(params: {
  externalProblemId: string;
  language: string;
  languageLabel?: string;
  matchTerms?: string[];
  code: string;
}): Promise<CodeforcesSubmitResult | null> {
  return sendBridgeRequest<CodeforcesSubmitResult>("CODEORBIT_CODEFORCES_SUBMIT", params, 25000);
}

export async function checkCodeforcesVerdictViaExtension(params: {
  handle: string;
  externalProblemId: string;
}): Promise<{
  ok: boolean;
  found?: boolean;
  submissionId?: number;
  verdict?: string;
  passedTestCount?: number;
  error?: string;
} | null> {
  return sendBridgeRequest("CODEORBIT_CODEFORCES_VERDICT", params, 10000);
}

export async function fetchCodeforcesStatementViaExtension(params: {
  url?: string;
  externalProblemId?: string;
}): Promise<{
  ok: boolean;
  statement_html?: string;
  samples?: { id: string; name: string; input: string; expected_output: string }[];
  constraints?: string[];
  error?: string;
} | null> {
  return sendBridgeRequest("CODEORBIT_FETCH_CF_STATEMENT", params, 15000);
}

// === CSES EXTENSION HELPER ===
export async function submitCsesViaExtension(params: {
  externalProblemId: string;
  url?: string;
  language: string;
  languageLabel?: string;
  matchTerms?: string[];
  code: string;
}): Promise<{
  ok: boolean;
  tabId?: number;
  needsLogin?: boolean;
  loginUrl?: string;
  url?: string;
  attached?: boolean;
  submitted?: boolean;
  note?: string;
  error?: string;
} | null> {
  return sendBridgeRequest("CODEORBIT_CSES_SUBMIT", params, 25000);
}

export async function checkCsesVerdictViaExtension(params: {
  tabId?: number;
  taskId?: string;
}): Promise<{
  ok: boolean;
  done?: boolean;
  verdict?: string;
  accepted?: boolean;
  error?: string;
} | null> {
  return sendBridgeRequest("CODEORBIT_CSES_VERDICT", params, 10000);
}

// === ATCODER EXTENSION HELPERS ===
export async function runAtCoderViaExtension(params: {
  externalProblemId: string;
  url?: string;
  language: string;
  languageLabel?: string;
  matchTerms?: string[];
  code: string;
  testCases: { name: string; input: string; expected_output: string }[];
}): Promise<{
  ok: boolean;
  needsLogin?: boolean;
  loginUrl?: string;
  url?: string;
  filled?: boolean;
  ran?: boolean;
  note?: string;
  error?: string;
} | null> {
  return sendBridgeRequest("CODEORBIT_ATCODER_RUN", params, 25000);
}

export async function submitAtCoderViaExtension(params: {
  externalProblemId: string;
  url?: string;
  language: string;
  languageLabel?: string;
  matchTerms?: string[];
  code: string;
}): Promise<{
  ok: boolean;
  tabId?: number;
  contestId?: string;
  taskId?: string;
  needsLogin?: boolean;
  loginUrl?: string;
  url?: string;
  filled?: boolean;
  submitted?: boolean;
  note?: string;
  error?: string;
} | null> {
  return sendBridgeRequest("CODEORBIT_ATCODER_SUBMIT", params, 25000);
}

export async function checkAtCoderVerdictViaExtension(params: {
  contestId?: string;
}): Promise<{
  ok: boolean;
  done?: boolean;
  verdict?: string;
  accepted?: boolean;
  error?: string;
} | null> {
  return sendBridgeRequest("CODEORBIT_ATCODER_VERDICT", params, 10000);
}
