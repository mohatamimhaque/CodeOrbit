const LOGIN_URLS = {
  leetcode: "https://leetcode.com/accounts/login/",
  codeforces: "https://codeforces.com/enter",
  cses: "https://cses.fi/login",
  atcoder: "https://atcoder.jp/login",
};

async function checkJudgeLogin(platform) {
  const p = String(platform || "").toLowerCase();
  const loginUrl = LOGIN_URLS[p] || null;

  try {
    if (p === "leetcode") {
      const res = await fetch("https://leetcode.com/graphql", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: "{ userStatus { isSignedIn username } }",
        }),
      });
      if (!res.ok) {
        return { ok: true, loggedIn: false, statusCode: res.status, loginUrl };
      }
      const json = await res.json();
      const userStatus = json?.data?.userStatus;
      return {
        ok: true,
        loggedIn: Boolean(userStatus?.isSignedIn),
        handle: userStatus?.username || null,
        loginUrl,
      };
    }

    if (p === "codeforces") {
      const res = await fetch("https://codeforces.com/", { credentials: "include", cache: "no-store" });
      if (res.status === 403) {
        // Fallback: check inside an already-open codeforces.com tab if present
        const cfTabs = await new Promise((resolve) => {
          chrome.tabs.query({ url: ["https://codeforces.com/*"] }, resolve);
        });
        if (cfTabs?.[0]?.id && chrome.scripting?.executeScript) {
          try {
            const tabRes = await chrome.scripting.executeScript({
              target: { tabId: cfTabs[0].id },
              func: () => {
                const html = document.documentElement?.innerHTML || "";
                const m = html.match(/handle\s*=\s*"([^"]+)"/);
                const hasLogout = html.includes("/logout");
                return { loggedIn: Boolean(hasLogout && m?.[1]), handle: m?.[1] || null };
              },
            });
            const info = tabRes?.[0]?.result;
            if (info) {
              return { ok: true, loggedIn: info.loggedIn, handle: info.handle, loginUrl };
            }
          } catch {
            // Ignore tab script error
          }
        }
        return {
          ok: true,
          loggedIn: false,
          needsBrowserCheck: true,
          loginUrl,
          message: "Codeforces requires a browser check in an open tab first.",
        };
      }
      const html = await res.text();
      const handleMatch = html.match(/handle\s*=\s*"([^"]+)"/);
      const hasLogout = html.includes("/logout");
      return {
        ok: true,
        loggedIn: Boolean(hasLogout && handleMatch?.[1]),
        handle: handleMatch?.[1] || null,
        loginUrl,
      };
    }

    if (p === "cses") {
      const res = await fetch("https://cses.fi/", { credentials: "include", cache: "no-store" });
      if (!res.ok) return { ok: true, loggedIn: false, loginUrl };
      const html = await res.text();
      const hasLogout = html.includes("/logout");
      const userMatch = hasLogout ? html.match(/class="account"[^>]*>([^<]+)</i) : null;
      return {
        ok: true,
        loggedIn: Boolean(hasLogout),
        handle: userMatch?.[1]?.trim() || null,
        loginUrl,
      };
    }

    if (p === "atcoder") {
      const res = await fetch("https://atcoder.jp/home", { credentials: "include", cache: "no-store" });
      if (!res.ok) return { ok: true, loggedIn: false, loginUrl };
      const html = await res.text();
      const userMatch = html.match(/var\s+userScreenName\s*=\s*"([^"]*)"/);
      const handle = userMatch?.[1] || "";
      return {
        ok: true,
        loggedIn: Boolean(handle),
        handle: handle || null,
        loginUrl,
      };
    }

    return { ok: false, loggedIn: false, error: `Unsupported platform: ${platform}`, loginUrl };
  } catch (err) {
    return {
      ok: false,
      loggedIn: false,
      error: err?.message || "Failed to check judge session",
      loginUrl,
    };
  }
}

function getSubmitTargetUrl({ platform, externalProblemId, url }) {
  const p = String(platform || "").toLowerCase();
  const ext = String(externalProblemId || "").trim();

  if (p === "codeforces") {
    const m = ext.match(/^(\d+)([A-Za-z0-9]+)$/);
    if (m) {
      const contestId = m[1];
      return Number(contestId) >= 100000
        ? `https://codeforces.com/gym/${contestId}/submit`
        : `https://codeforces.com/contest/${contestId}/submit`;
    }
    return "https://codeforces.com/problemset/submit";
  }

  if (p === "cses") {
    if (/^\d+$/.test(ext)) {
      return `https://cses.fi/problemset/submit/${ext}/`;
    }
    return url || "https://cses.fi/problemset/";
  }

  if (p === "atcoder") {
    if (url) {
      const m = url.match(/^(https:\/\/atcoder\.jp\/contests\/[^/]+)/);
      if (m) return `${m[1]}/submit`;
    }
    return url || "https://atcoder.jp/";
  }

  return url || "https://leetcode.com/";
}

function waitForTabComplete(tabId, timeoutMs = 20000) {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        chrome.tabs.onUpdated.removeListener(listener);
        resolve(false);
      }
    }, timeoutMs);

    const listener = (updatedId, info) => {
      if (updatedId === tabId && info.status === "complete") {
        if (!done) {
          done = true;
          clearTimeout(timer);
          chrome.tabs.onUpdated.removeListener(listener);
          resolve(true);
        }
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
  });
}

function injectCodeIntoJudgePage(platform, externalProblemId, languageLabel, matchTerms, code) {
  const p = String(platform || "").toLowerCase();
  const ext = String(externalProblemId || "").trim();

  const tryCopyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(code);
      return true;
    } catch {
      return false;
    }
  };

  const selectMatchingOption = (selectEl) => {
    if (!selectEl || !Array.isArray(matchTerms)) return false;
    const opts = Array.from(selectEl.options || []);
    for (const term of matchTerms) {
      const needle = String(term || "").toLowerCase();
      if (!needle) continue;
      const found = opts.find((o) => String(o.text || "").toLowerCase().includes(needle));
      if (found) {
        selectEl.value = found.value;
        selectEl.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }
    }
    return false;
  };

  if (p === "codeforces") {
    const m = ext.match(/^(\d+)([A-Za-z0-9]+)$/);
    const probSelect = document.querySelector('select[name="submittedProblemIndex"]');
    if (probSelect && m) {
      probSelect.value = m[2].toUpperCase();
      probSelect.dispatchEvent(new Event("change", { bubbles: true }));
    }

    selectMatchingOption(document.querySelector('select[name="programTypeId"]'));

    const toggleCheckbox = document.getElementById("toggleEditorCheckbox");
    if (toggleCheckbox && !toggleCheckbox.checked) {
      toggleCheckbox.click();
    }

    const textarea = document.getElementById("sourceCodeTextarea");
    if (textarea) {
      textarea.value = code;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      textarea.dispatchEvent(new Event("change", { bubbles: true }));
      tryCopyToClipboard();
      const hasCaptcha = Boolean(
        document.querySelector('.g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="captcha"], iframe[src*="turnstile"]')
      );
      let didSubmit = false;
      if (!hasCaptcha) {
        const submitBtn = document.querySelector('#singlePageSubmitButton, input[type="submit"][value="Submit"], button[type="submit"]');
        if (submitBtn) {
          submitBtn.click();
          didSubmit = true;
        }
      }
      return {
        filled: true,
        submitted: didSubmit,
        note: didSubmit
          ? `Submitted (${languageLabel}) directly on Codeforces! Checking verdict...`
          : `Code & language (${languageLabel}) filled in Codeforces submit form. Click Submit to test & judge on Codeforces.`,
      };
    }
  }

  if (p === "cses") {
    selectMatchingOption(document.querySelector('select[name="lang"]'));
  }

  if (p === "atcoder") {
    selectMatchingOption(document.querySelector('select[name="data.LanguageId"]'));
    const editorTextarea = document.querySelector('#editor textarea, textarea[name="sourceCode"]');
    if (editorTextarea) {
      editorTextarea.value = code;
      editorTextarea.dispatchEvent(new Event("input", { bubbles: true }));
      editorTextarea.dispatchEvent(new Event("change", { bubbles: true }));
      tryCopyToClipboard();
      return {
        filled: true,
        note: `Code & language (${languageLabel}) filled in AtCoder submit form. Click Submit to test & judge on AtCoder.`,
      };
    }
  }

  tryCopyToClipboard();
  return {
    filled: false,
    copied: true,
    note: `Opened ${p} (${languageLabel}) and copied your code to clipboard. Paste into the judge editor to run/submit.`,
  };
}

async function openAndFillSubmit(msg) {
  const targetUrl = getSubmitTargetUrl(msg);
  const tab = await new Promise((resolve) => {
    chrome.tabs.create({ url: targetUrl, active: true }, resolve);
  });
  await waitForTabComplete(tab.id);

  try {
    let result = null;
    const args = [
      msg.platform,
      msg.externalProblemId,
      msg.languageLabel || msg.language || "",
      msg.matchTerms || [],
      msg.code,
    ];
    if (chrome.scripting && chrome.scripting.executeScript) {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: injectCodeIntoJudgePage,
        args,
      });
      result = results?.[0]?.result || null;
    } else if (chrome.tabs.executeScript) {
      const codeCall = `(${injectCodeIntoJudgePage.toString()})(${args.map((a) => JSON.stringify(a)).join(", ")});`;
      const results = await new Promise((resolve) => {
        chrome.tabs.executeScript(tab.id, { code: codeCall }, (res) => resolve(res));
      });
      result = results?.[0] || null;
    }
    return {
      ok: true,
      tabId: tab.id,
      url: targetUrl,
      ...(result || {}),
    };
  } catch (err) {
    return {
      ok: true,
      tabId: tab.id,
      url: targetUrl,
      filled: false,
      note: "Opened judge page. If a browser check or login appeared, complete it and paste your code.",
    };
  }
}

async function getLeetCodeCsrfToken() {
  if (!chrome.cookies?.get) return "";
  return new Promise((resolve) => {
    chrome.cookies.get({ url: "https://leetcode.com", name: "csrftoken" }, (cookie) => {
      resolve(cookie?.value || "");
    });
  });
}

async function fetchLeetCodeQuestionMeta(slugOrId, csrfToken) {
  let slug = String(slugOrId || "").trim();
  if (/^\d+$/.test(slug)) {
    const searchRes = await fetch("https://leetcode.com/graphql", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(csrfToken ? { "x-csrftoken": csrfToken } : {}),
      },
      body: JSON.stringify({
        query:
          "query problemsetQuestionList($filters: QuestionListFilterInput) { problemsetQuestionList: questionList(categorySlug: \"\", limit: 20, skip: 0, filters: $filters) { questions: data { frontendQuestionId: questionFrontendId titleSlug } } }",
        variables: { filters: { searchKeywords: slug } },
      }),
    });
    if (searchRes.ok) {
      const searchJson = await searchRes.json();
      const list = searchJson?.data?.problemsetQuestionList?.questions || [];
      const exact = list.find((q) => String(q.frontendQuestionId) === slug);
      if (exact?.titleSlug) slug = exact.titleSlug;
    }
  }

  const res = await fetch("https://leetcode.com/graphql", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(csrfToken ? { "x-csrftoken": csrfToken } : {}),
    },
    body: JSON.stringify({
      query: "query questionData($titleSlug: String!) { question(titleSlug: $titleSlug) { questionId titleSlug sampleTestCase } }",
      variables: { titleSlug: slug },
    }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json?.data?.question || null;
}

async function pollLeetCodeSubmission(checkUrl, csrfToken, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const res = await fetch(checkUrl, {
      credentials: "include",
      headers: csrfToken ? { "x-csrftoken": csrfToken } : {},
    });
    if (!res.ok) {
      return { ok: false, statusCode: res.status, error: `LeetCode check returned HTTP ${res.status}` };
    }
    const data = await res.json();
    if (data?.state === "SUCCESS") {
      return { ok: true, data };
    }
    await new Promise((r) => setTimeout(r, 900));
  }
  return { ok: false, error: "Timed out waiting for LeetCode judge result." };
}

function buildLeetCodeRunPayload(data, testCases) {
  const compiled = !data.compile_error && !data.full_compile_error;
  const compileErr = data.full_compile_error || data.compile_error || "";
  const runtimeErr = data.full_runtime_error || data.runtime_error || "";
  const answers = Array.isArray(data.code_answer) ? data.code_answer : [];
  const expected = Array.isArray(data.expected_code_answer) ? data.expected_code_answer : [];
  const validCases = testCases.filter((tc) => String(tc?.input || "").trim() !== "");
  const compareLen = typeof data.compare_result === "string" ? data.compare_result.length : 0;
  // LeetCode appends a trailing empty string to both code_answer and expected_code_answer;
  // compare_result.length (or non-empty input cases) is the exact test case count.
  const count = compareLen > 0 ? compareLen : Math.max(validCases.length || testCases.length, 1);

  const results = Array.from({ length: count }, (_, idx) => {
    const tc = validCases[idx] || testCases[idx] || { name: `Case ${idx + 1}`, input: "", expected_output: "" };
    const actualOut = answers[idx] ?? "";
    const expOut = expected[idx] ?? tc.expected_output ?? "";
    const passed = compiled && !runtimeErr && (data.compare_result ? data.compare_result[idx] === "1" : actualOut === expOut);
    return {
      name: tc.name || `Case ${idx + 1}`,
      input: tc.input || "",
      expected_output: String(expOut),
      actual_output: String(actualOut),
      stderr: idx === 0 ? compileErr || runtimeErr : "",
      status: passed ? "Accepted" : runtimeErr || !compiled ? "Runtime Error" : "Wrong Answer",
      runtime_ms: 0,
    };
  });

  const passedCount = results.filter((r) => r.status === "Accepted").length;
  return {
    ok: true,
    compiled,
    compile_error: compileErr || null,
    all_passed: Boolean(compiled && !runtimeErr && passedCount === results.length && data.status_msg === "Accepted"),
    passed: passedCount,
    total: results.length,
    status_msg: data.status_msg || "",
    runtime: data.status_runtime || "",
    memory: data.status_memory || "",
    results,
  };
}

async function ensureLeetCodeTab(slug) {
  const tabs = await new Promise((resolve) => {
    chrome.tabs.query({ url: ["https://leetcode.com/*"] }, resolve);
  });
  const exact = (tabs || []).find((t) => String(t.url || "").includes(`/problems/${slug}`));
  if (exact?.id) return { tabId: exact.id, created: false };
  const anyLc = (tabs || [])[0];
  if (anyLc?.id) return { tabId: anyLc.id, created: false };
  const createdTab = await new Promise((resolve) => {
    chrome.tabs.create({ url: `https://leetcode.com/problems/${slug}/`, active: false }, resolve);
  });
  await waitForTabComplete(createdTab.id);
  return { tabId: createdTab.id, created: true };
}

async function postLeetCodeInsideTab(slug, endpoint, payload, fallbackCsrf) {
  const { tabId, created } = await ensureLeetCodeTab(slug);
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: async (problemSlug, ep, bodyPayload, csrfFallback) => {
        const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
        const csrf = m ? decodeURIComponent(m[1]) : csrfFallback || "";
        const res = await fetch(`https://leetcode.com/problems/${problemSlug}/${ep}/`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrftoken": csrf,
          },
          body: JSON.stringify(bodyPayload),
        });
        const text = await res.text();
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {
          // non-JSON response
        }
        return { ok: res.ok, status: res.status, json, text: text.slice(0, 200) };
      },
      args: [slug, endpoint, payload, fallbackCsrf],
    });
    return results?.[0]?.result || { ok: false, status: 0, text: "Tab script failed" };
  } finally {
    if (created && tabId) {
      chrome.tabs.remove(tabId, () => void chrome.runtime.lastError);
    }
  }
}

async function runLeetCodeOnline(msg) {
  try {
    const login = await checkJudgeLogin("leetcode");
    if (!login.loggedIn) {
      return { ok: false, needsLogin: true, loginUrl: login.loginUrl, error: "Please log in to LeetCode first." };
    }
    const slug = String(msg.slug || "").trim();
    const csrf = await getLeetCodeCsrfToken();
    const meta = await fetchLeetCodeQuestionMeta(slug, csrf);
    if (!meta?.questionId) {
      return { ok: false, error: `Could not resolve LeetCode question ID for "${slug}".` };
    }
    const resolvedSlug = meta.titleSlug || slug;

    const cases = Array.isArray(msg.testCases)
      ? msg.testCases.filter((tc) => String(tc?.input || "").trim() !== "")
      : [];
    const dataInput =
      cases.map((tc) => tc.input).join("\n") || meta.sampleTestCase || "";

    const interpretRes = await postLeetCodeInsideTab(
      resolvedSlug,
      "interpret_solution",
      {
        question_id: String(meta.questionId),
        lang: msg.language,
        typed_code: msg.code,
        data_input: dataInput,
      },
      csrf
    );

    if (interpretRes.status === 401 || interpretRes.status === 403) {
      return {
        ok: false,
        needsLogin: true,
        needsBrowserCheck: interpretRes.status === 403,
        loginUrl: `https://leetcode.com/problems/${resolvedSlug}/`,
        error: "LeetCode session requires verification or login in an open LeetCode tab.",
      };
    }
    if (!interpretRes.ok) {
      return {
        ok: false,
        error: `LeetCode run failed (HTTP ${interpretRes.status}): ${interpretRes.text || ""}`,
      };
    }

    const interpret_id = interpretRes.json?.interpret_id;
    if (!interpret_id) {
      return { ok: false, error: "LeetCode did not return an interpret_id." };
    }

    const polled = await pollLeetCodeSubmission(
      `https://leetcode.com/submissions/detail/${interpret_id}/check/`,
      csrf
    );
    if (!polled.ok) return polled;
    return buildLeetCodeRunPayload(polled.data, cases);
  } catch (err) {
    return { ok: false, error: err?.message || "LeetCode online run failed." };
  }
}

async function submitLeetCodeOnline(msg) {
  try {
    const login = await checkJudgeLogin("leetcode");
    if (!login.loggedIn) {
      return { ok: false, needsLogin: true, loginUrl: login.loginUrl, error: "Please log in to LeetCode first." };
    }
    const slug = String(msg.slug || "").trim();
    const csrf = await getLeetCodeCsrfToken();
    const meta = await fetchLeetCodeQuestionMeta(slug, csrf);
    if (!meta?.questionId) {
      return { ok: false, error: `Could not resolve LeetCode question ID for "${slug}".` };
    }
    const resolvedSlug = meta.titleSlug || slug;

    const submitRes = await postLeetCodeInsideTab(
      resolvedSlug,
      "submit",
      {
        question_id: String(meta.questionId),
        lang: msg.language,
        typed_code: msg.code,
      },
      csrf
    );

    if (submitRes.status === 401 || submitRes.status === 403) {
      return {
        ok: false,
        needsLogin: true,
        needsBrowserCheck: submitRes.status === 403,
        loginUrl: `https://leetcode.com/problems/${resolvedSlug}/`,
        error: "LeetCode session requires verification or login in an open LeetCode tab.",
      };
    }
    if (!submitRes.ok) {
      return {
        ok: false,
        error: `LeetCode submit failed (HTTP ${submitRes.status}): ${submitRes.text || ""}`,
      };
    }

    const submission_id = submitRes.json?.submission_id;
    if (!submission_id) {
      return { ok: false, error: "LeetCode did not return a submission_id." };
    }

    const polled = await pollLeetCodeSubmission(
      `https://leetcode.com/submissions/detail/${submission_id}/check/`,
      csrf
    );
    if (!polled.ok) return polled;
    const d = polled.data;
    const accepted = d.status_msg === "Accepted";
    const compiled = !d.compile_error && !d.full_compile_error;
    return {
      ok: true,
      submission_id,
      accepted,
      compiled,
      status_msg: d.status_msg || "Unknown",
      total_correct: d.total_correct ?? 0,
      total_testcases: d.total_testcases ?? 0,
      runtime: d.status_runtime || "",
      runtime_percentile: d.runtime_percentile ?? null,
      memory: d.status_memory || "",
      memory_percentile: d.memory_percentile ?? null,
      compile_error: d.full_compile_error || d.compile_error || null,
      runtime_error: d.full_runtime_error || d.runtime_error || null,
      last_testcase: d.last_testcase || "",
      expected_output: d.expected_output || "",
      code_output: d.code_output || "",
    };
  } catch (err) {
    return { ok: false, error: err?.message || "LeetCode online submit failed." };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "CODEORBIT_CHECK_JUDGE_LOGIN") {
    checkJudgeLogin(msg.platform).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_OPEN_AND_FILL_SUBMIT") {
    openAndFillSubmit(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_LEETCODE_RUN") {
    runLeetCodeOnline(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_LEETCODE_SUBMIT") {
    submitLeetCodeOnline(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_CODEFORCES_RUN") {
    runCodeforcesOnline(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_CODEFORCES_SUBMIT") {
    submitCodeforcesOnline(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_CODEFORCES_VERDICT") {
    checkCodeforcesVerdict(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_CSES_SUBMIT") {
    submitCsesOnline(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_CSES_VERDICT") {
    checkCsesVerdictOnline(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_ATCODER_RUN") {
    runAtCoderOnline(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_ATCODER_SUBMIT") {
    submitAtCoderOnline(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_ATCODER_VERDICT") {
    checkAtCoderVerdictOnline(msg).then(sendResponse);
    return true;
  }
  if (msg?.type === "CODEORBIT_FETCH_CF_STATEMENT") {
    fetchCodeforcesStatementOnline(msg).then(sendResponse);
    return true;
  }
  return false;
});

// === CODEFORCES SUBMISSION BLOCK (SEPARATE FROM LEETCODE) ===
async function runCodeforcesOnline(msg) {
  try {
    const login = await checkJudgeLogin("codeforces");
    if (!login.loggedIn) {
      return {
        ok: false,
        needsLogin: true,
        needsBrowserCheck: Boolean(login.needsBrowserCheck),
        loginUrl: login.loginUrl || "https://codeforces.com/enter",
        error: login.message || "Please log in to Codeforces first.",
      };
    }

    const customTestUrl = "https://codeforces.com/problemset/customtest";
    const tab = await new Promise((resolve) => {
      chrome.tabs.create({ url: customTestUrl, active: true }, resolve);
    });
    await waitForTabComplete(tab.id);

    const sampleInput =
      Array.isArray(msg.testCases) && msg.testCases.length > 0 ? msg.testCases[0]?.input || "" : "";

    let filled = false;
    let ran = false;
    try {
      const execRes = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (languageLabel, matchTerms, code, stdinText) => {
          const selectEl = document.querySelector('select[name="programTypeId"]');
          if (selectEl && Array.isArray(matchTerms)) {
            const opts = Array.from(selectEl.options || []);
            for (const term of matchTerms) {
              const needle = String(term || "").toLowerCase();
              const found = opts.find((o) => String(o.text || "").toLowerCase().includes(needle));
              if (found) {
                selectEl.value = found.value;
                selectEl.dispatchEvent(new Event("change", { bubbles: true }));
                break;
              }
            }
          }
          const toggleCheckbox = document.getElementById("toggleEditorCheckbox");
          if (toggleCheckbox && !toggleCheckbox.checked) toggleCheckbox.click();
          const codeEl = document.getElementById("sourceCodeTextarea");
          if (codeEl) {
            codeEl.value = code;
            codeEl.dispatchEvent(new Event("input", { bubbles: true }));
            codeEl.dispatchEvent(new Event("change", { bubbles: true }));
          }
          const inputEl = document.querySelector('textarea[name="input"]');
          if (inputEl) {
            inputEl.value = stdinText;
            inputEl.dispatchEvent(new Event("input", { bubbles: true }));
            inputEl.dispatchEvent(new Event("change", { bubbles: true }));
          }
          try {
            navigator.clipboard.writeText(code);
          } catch {}
          const hasCaptcha = Boolean(
            document.querySelector('.g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="captcha"], iframe[src*="turnstile"]')
          );
          let didRun = false;
          if (codeEl && !hasCaptcha) {
            const runBtn = document.querySelector('#submitButton, input[type="submit"][value="Run"], input[type="submit"]');
            if (runBtn) {
              runBtn.click();
              didRun = true;
            }
          }
          return { filled: Boolean(codeEl), ran: didRun, languageLabel };
        },
        args: [msg.languageLabel || msg.language || "", msg.matchTerms || [], msg.code || "", sampleInput],
      });
      filled = Boolean(execRes?.[0]?.result?.filled);
      ran = Boolean(execRes?.[0]?.result?.ran);
    } catch {
      // Tab may require user check
    }

    return {
      ok: true,
      url: customTestUrl,
      filled,
      ran,
      note: ran
        ? `Running on Codeforces Custom Invocation (${msg.languageLabel || msg.language})!`
        : `Opened Codeforces Custom Invocation (${msg.languageLabel || msg.language}) with your code and input pre-filled. Click Run on Codeforces.`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || "Codeforces online run failed." };
  }
}

async function submitCodeforcesOnline(msg) {
  try {
    const login = await checkJudgeLogin("codeforces");
    if (!login.loggedIn) {
      return {
        ok: false,
        needsLogin: true,
        needsBrowserCheck: Boolean(login.needsBrowserCheck),
        loginUrl: login.loginUrl || "https://codeforces.com/enter",
        error: login.message || "Please log in to Codeforces first.",
      };
    }

    const ext = String(msg.externalProblemId || "").trim();
    const m = ext.match(/^(\d+)([A-Za-z0-9]+)$/);
    const submitUrl = m
      ? Number(m[1]) >= 100000
        ? `https://codeforces.com/gym/${m[1]}/submit`
        : `https://codeforces.com/contest/${m[1]}/submit`
      : "https://codeforces.com/problemset/submit";

    const tab = await new Promise((resolve) => {
      chrome.tabs.create({ url: submitUrl, active: true }, resolve);
    });
    await waitForTabComplete(tab.id);

    const args = [
      "codeforces",
      ext,
      msg.languageLabel || msg.language || "",
      msg.matchTerms || [],
      msg.code || "",
    ];
    let result = null;
    try {
      if (chrome.scripting && chrome.scripting.executeScript) {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: injectCodeIntoJudgePage,
          args,
        });
        result = results?.[0]?.result || null;
      }
    } catch {
      // Fallback if page has a browser check
    }

    return {
      ok: true,
      handle: login.handle || null,
      tabId: tab.id,
      url: submitUrl,
      filled: Boolean(result?.filled),
      note:
        result?.note ||
        `Opened Codeforces submit page (${msg.languageLabel || msg.language}). Complete any check and click Submit.`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || "Codeforces submission setup failed." };
  }
}

async function checkCodeforcesVerdict(msg) {
  try {
    const handle = String(msg.handle || "").trim();
    const ext = String(msg.externalProblemId || "").trim();
    const m = ext.match(/^(\d+)([A-Za-z0-9]+)$/);
    if (!handle || !m) {
      return { ok: false, error: "Missing Codeforces handle or problem ID." };
    }
    const contestId = Number(m[1]);
    const index = m[2].toUpperCase();
    const res = await fetch(
      `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=10`
    );
    if (!res.ok) return { ok: false, error: `Codeforces API returned HTTP ${res.status}` };
    const json = await res.json();
    if (json?.status !== "OK") return { ok: false, error: "Codeforces API error." };

    const match = (json.result || []).find(
      (s) => Number(s.problem?.contestId) === contestId && String(s.problem?.index || "").toUpperCase() === index
    );
    if (!match) return { ok: true, found: false };
    return {
      ok: true,
      found: true,
      submissionId: match.id,
      verdict: match.verdict || "TESTING",
      passedTestCount: match.passedTestCount ?? 0,
      timeConsumedMillis: match.timeConsumedMillis ?? 0,
      memoryConsumedBytes: match.memoryConsumedBytes ?? 0,
    };
  } catch (err) {
    return { ok: false, error: err?.message || "Failed to check Codeforces verdict." };
  }
}

function extractBalancedDiv(html, className) {
  const re = new RegExp(`<div\\b[^>]*class="[^"]*\\b${className}\\b[^"]*"[^>]*>`, "i");
  const m = re.exec(html);
  if (!m) return null;
  const start = m.index;
  const divRe = /<(\/?)div\b[^>]*>/gi;
  divRe.lastIndex = start;
  let depth = 0;
  let tag;
  while ((tag = divRe.exec(html)) !== null) {
    if (tag[1] === "/") {
      depth -= 1;
      if (depth <= 0) return html.slice(start, divRe.lastIndex);
    } else {
      depth += 1;
    }
  }
  return html.slice(start);
}

function cleanCfPreText(preHtml) {
  let txt = String(preHtml || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/div>\s*<div[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  txt = txt
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
  return txt
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .join("\n")
    .trim();
}

function parseCfStatementHtmlInExt(html) {
  const block = extractBalancedDiv(html, "problem-statement");
  if (!block) return null;

  const constraints = [];
  const tlBlock = extractBalancedDiv(block, "time-limit");
  if (tlBlock) {
    const tl = tlBlock.replace(/<div[^>]*property-title[^>]*>.*?<\/div>/is, "").replace(/<[^>]+>/g, " ").trim();
    if (tl) constraints.push(`Time: ${tl}`);
  }
  const mlBlock = extractBalancedDiv(block, "memory-limit");
  if (mlBlock) {
    const ml = mlBlock.replace(/<div[^>]*property-title[^>]*>.*?<\/div>/is, "").replace(/<[^>]+>/g, " ").trim();
    if (ml) constraints.push(`Memory: ${ml}`);
  }

  const cleaned = block.replace(/<div[^>]*class="[^"]*input-output-copier[^"]*"[^>]*>.*?<\/div>/gis, "");
  const sampleSection = extractBalancedDiv(cleaned, "sample-tests") || cleaned;
  const inputs = Array.from(
    sampleSection.matchAll(/<div[^>]*class="(?:[^"]*\s)?input(?:\s[^"]*)?"[^>]*>.*?<pre[^>]*>([\s\S]*?)<\/pre>/gi)
  ).map((m) => m[1]);
  const outputs = Array.from(
    sampleSection.matchAll(/<div[^>]*class="(?:[^"]*\s)?output(?:\s[^"]*)?"[^>]*>.*?<pre[^>]*>([\s\S]*?)<\/pre>/gi)
  ).map((m) => m[1]);

  const samples = [];
  for (let i = 0; i < Math.min(inputs.length, outputs.length); i++) {
    samples.push({
      id: `sample-${i + 1}`,
      name: `Case ${i + 1}`,
      input: cleanCfPreText(inputs[i]),
      expected_output: cleanCfPreText(outputs[i]),
    });
  }

  let descHtml = cleaned;
  const headerBlock = extractBalancedDiv(descHtml, "header");
  if (headerBlock) descHtml = descHtml.replace(headerBlock, "");
  descHtml = descHtml
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<div[^>]*class="[^"]*section-title[^"]*"[^>]*>([\s\S]*?)<\/div>/gi, "<h3>$1</h3>")
    .replace(/<div[^>]*class="title"[^>]*>(Input|Output)<\/div>/gi, "<h4>$1</h4>");

  return {
    statement_html: descHtml,
    samples,
    constraints,
  };
}

async function fetchCodeforcesStatementOnline(msg) {
  try {
    const ext = String(msg.externalProblemId || "").trim();
    const m = ext.match(/^(\d+)([A-Za-z0-9]+)$/);
    const url =
      msg.url ||
      (m
        ? Number(m[1]) >= 100000
          ? `https://codeforces.com/gym/${m[1]}/problem/${m[2]}`
          : `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`
        : "");
    if (!url) return { ok: false, error: "Missing Codeforces problem URL." };

    let html = "";
    const res = await fetch(url, { credentials: "include" });
    if (res.ok) {
      html = await res.text();
    } else {
      // If an open codeforces.com tab exists, try same-origin fetch inside that tab
      const cfTabs = await new Promise((resolve) => {
        chrome.tabs.query({ url: ["https://codeforces.com/*"] }, resolve);
      });
      if (cfTabs?.[0]?.id && chrome.scripting?.executeScript) {
        const execRes = await chrome.scripting.executeScript({
          target: { tabId: cfTabs[0].id },
          func: async (targetUrl) => {
            const r = await fetch(targetUrl, { credentials: "include" });
            return { ok: r.ok, status: r.status, text: r.ok ? await r.text() : "" };
          },
          args: [url],
        });
        if (execRes?.[0]?.result?.ok) {
          html = execRes[0].result.text;
        }
      }
    }

    if (!html || !html.includes("problem-statement")) {
      return { ok: false, needsBrowserCheck: true, error: "Open Codeforces in a tab to load statement." };
    }
    const parsed = parseCfStatementHtmlInExt(html);
    if (!parsed) return { ok: false, error: "Could not parse Codeforces statement." };
    return { ok: true, ...parsed };
  } catch (err) {
    return { ok: false, error: err?.message || "Failed to fetch Codeforces statement." };
  }
}

// === CSES SUBMISSION BLOCK (ATTACHES FILE VIA DATATRANSFER) ===
function getCsesFilename(languageKey) {
  const k = String(languageKey || "").toLowerCase();
  if (k.startsWith("cpp")) return "solution.cpp";
  if (k === "c") return "solution.c";
  if (k.includes("py")) return "solution.py";
  if (k === "java") return "Solution.java";
  if (k === "rust") return "solution.rs";
  if (k === "nodejs" || k === "javascript") return "solution.js";
  if (k === "haskell") return "solution.hs";
  if (k === "ruby") return "solution.rb";
  if (k === "scala") return "Solution.scala";
  return "solution.txt";
}

async function submitCsesOnline(msg) {
  try {
    const login = await checkJudgeLogin("cses");
    if (!login.loggedIn) {
      return {
        ok: false,
        needsLogin: true,
        loginUrl: login.loginUrl || "https://cses.fi/login",
        error: "Please log in to CSES first.",
      };
    }

    const ext = String(msg.externalProblemId || "").trim();
    const taskIdMatch = ext.match(/(\d+)/);
    const submitUrl = taskIdMatch
      ? `https://cses.fi/problemset/submit/${taskIdMatch[1]}/`
      : msg.url || "https://cses.fi/problemset/";

    const tab = await new Promise((resolve) => {
      chrome.tabs.create({ url: submitUrl, active: true }, resolve);
    });
    await waitForTabComplete(tab.id);

    const filename = getCsesFilename(msg.language);
    let attached = false;
    let submitted = false;

    try {
      const execRes = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (languageLabel, matchTerms, code, fname) => {
          const selectMatch = (sel) => {
            if (!sel || !Array.isArray(matchTerms)) return;
            const opts = Array.from(sel.options || []);
            for (const term of matchTerms) {
              const needle = String(term || "").toLowerCase();
              const found = opts.find((o) => String(o.text || "").toLowerCase().includes(needle));
              if (found) {
                sel.value = found.value;
                sel.dispatchEvent(new Event("change", { bubbles: true }));
                break;
              }
            }
          };

          selectMatch(document.querySelector('select[name="lang"]'));
          selectMatch(document.querySelector('select[name="option"]'));

          const fileInput = document.querySelector('input[type="file"][name="file"], input[type="file"]');
          let fileAttached = false;
          if (fileInput) {
            const dt = new DataTransfer();
            dt.items.add(new File([code], fname, { type: "text/plain" }));
            fileInput.files = dt.files;
            fileInput.dispatchEvent(new Event("change", { bubbles: true }));
            fileAttached = Boolean(fileInput.files && fileInput.files.length > 0);
          }

          try {
            navigator.clipboard.writeText(code);
          } catch {}

          const hasCaptcha = Boolean(
            document.querySelector('.g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="captcha"], iframe[src*="turnstile"]')
          );
          let didSubmit = false;
          if (fileAttached && !hasCaptcha) {
            const submitBtn = document.querySelector('form input[type="submit"], form button[type="submit"]');
            if (submitBtn) {
              submitBtn.click();
              didSubmit = true;
            }
          }

          return { attached: fileAttached, submitted: didSubmit, languageLabel };
        },
        args: [msg.languageLabel || msg.language || "", msg.matchTerms || [], msg.code || "", filename],
      });
      attached = Boolean(execRes?.[0]?.result?.attached);
      submitted = Boolean(execRes?.[0]?.result?.submitted);
    } catch {
      // Fallback if page prevented script injection
    }

    return {
      ok: true,
      tabId: tab.id,
      url: submitUrl,
      attached,
      submitted,
      note: submitted
        ? `Submitted ${filename} (${msg.languageLabel || msg.language}) on CSES! Waiting for verdict...`
        : attached
          ? `Opened CSES submit page (${msg.languageLabel || msg.language}) and attached ${filename}. Click Submit on CSES.`
          : `Opened CSES submit page (${msg.languageLabel || msg.language}) and copied code to clipboard. Attach/paste and click Submit.`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || "CSES submission setup failed." };
  }
}

async function checkCsesVerdictOnline(msg) {
  try {
    const tabId = msg.tabId;
    if (tabId && chrome.scripting?.executeScript) {
      const execRes = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
          const url = window.location.href;
          if (!url.includes("/problemset/result/")) {
            return { onResultPage: false, url };
          }
          const bodyText = document.body?.innerText || "";
          const verdictMatch = bodyText.match(
            /\b(ACCEPTED|WRONG ANSWER|TIME LIMIT EXCEEDED|MEMORY LIMIT EXCEEDED|OUTPUT LIMIT EXCEEDED|COMPILE ERROR|RUNTIME ERROR)\b/i
          );
          if (verdictMatch) {
            return { onResultPage: true, done: true, verdict: verdictMatch[1].toUpperCase(), url };
          }
          return { onResultPage: true, done: false, verdict: "TESTING", url };
        },
      });
      const r = execRes?.[0]?.result;
      if (r?.done) {
        return {
          ok: true,
          done: true,
          verdict: r.verdict,
          accepted: r.verdict === "ACCEPTED",
        };
      }
      return { ok: true, done: false, verdict: r?.verdict || "PENDING" };
    }
    return { ok: false, done: false, error: "Missing CSES result tab." };
  } catch (err) {
    return { ok: false, done: false, error: err?.message || "Failed to read CSES verdict." };
  }
}

// === ATCODER SUBMISSION & CUSTOM TEST BLOCK ===
async function runAtCoderOnline(msg) {
  try {
    const login = await checkJudgeLogin("atcoder");
    if (!login.loggedIn) {
      return {
        ok: false,
        needsLogin: true,
        loginUrl: login.loginUrl || "https://atcoder.jp/login",
        error: "Please log in to AtCoder first.",
      };
    }

    const { contestId } = parseAtCoderContestAndTask(msg.url, msg.externalProblemId);
    if (!contestId) {
      return { ok: false, error: "Could not determine AtCoder contest ID from problem URL." };
    }

    const customTestUrl = `https://atcoder.jp/contests/${contestId}/custom_test`;
    const tab = await new Promise((resolve) => {
      chrome.tabs.create({ url: customTestUrl, active: true }, resolve);
    });
    await waitForTabComplete(tab.id);

    const sampleInput =
      Array.isArray(msg.testCases) && msg.testCases.length > 0 ? msg.testCases[0]?.input || "" : "";

    let filled = false;
    let ran = false;
    try {
      const execRes = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (matchTerms, code, stdinText) => {
          const langSel = document.querySelector('select[name="data.LanguageId"]');
          if (langSel && Array.isArray(matchTerms)) {
            const opts = Array.from(langSel.options || []);
            for (const term of matchTerms) {
              const needle = String(term || "").toLowerCase();
              if (!needle) continue;
              const found = opts.find((o) => String(o.text || "").toLowerCase().includes(needle));
              if (found) {
                langSel.value = found.value;
                langSel.dispatchEvent(new Event("change", { bubbles: true }));
                break;
              }
            }
          }

          const toggleBtn = document.querySelector(".btn-toggle-editor");
          const plainTextarea = document.querySelector('textarea[name="sourceCode"]');
          if (toggleBtn && plainTextarea && getComputedStyle(plainTextarea).display === "none") {
            toggleBtn.click();
          }

          const codeEl = document.querySelector('textarea[name="sourceCode"]');
          let didFill = false;
          if (codeEl) {
            codeEl.value = code;
            codeEl.dispatchEvent(new Event("input", { bubbles: true }));
            codeEl.dispatchEvent(new Event("change", { bubbles: true }));
            didFill = true;
          }

          const inputEl = document.querySelector('textarea[name="input"], #input');
          if (inputEl) {
            inputEl.value = stdinText;
            inputEl.dispatchEvent(new Event("input", { bubbles: true }));
            inputEl.dispatchEvent(new Event("change", { bubbles: true }));
          }

          const hasCaptcha = Boolean(
            document.querySelector('.g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="captcha"], iframe[src*="turnstile"]')
          );
          let didRun = false;
          if (didFill && !hasCaptcha) {
            const runBtn = document.querySelector('#submit, button[type="submit"].btn-primary');
            if (runBtn) {
              runBtn.click();
              didRun = true;
            }
          }

          return { filled: didFill, ran: didRun };
        },
        args: [msg.matchTerms || [], msg.code || "", sampleInput],
      });
      filled = Boolean(execRes?.[0]?.result?.filled);
      ran = Boolean(execRes?.[0]?.result?.ran);
    } catch {
      // Fallback if script injection fails
    }

    return {
      ok: true,
      url: customTestUrl,
      filled,
      ran,
      note: ran
        ? `Running on AtCoder Custom Test (${msg.languageLabel || msg.language})!`
        : `Opened AtCoder Custom Test (${msg.languageLabel || msg.language}) with code & stdin filled.`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || "AtCoder custom test failed." };
  }
}

function parseAtCoderContestAndTask(url, externalProblemId) {
  const u = String(url || "");
  const mUrl = u.match(/atcoder\.jp\/contests\/([^/]+)\/tasks\/([^/?#]+)/i);
  if (mUrl) {
    return { contestId: mUrl[1], taskId: mUrl[2] };
  }
  const ext = String(externalProblemId || "").trim();
  const mExt = ext.match(/^([a-z0-9_-]+)_([a-z0-9_]+)$/i);
  if (mExt) {
    return { contestId: mExt[1], taskId: ext };
  }
  return { contestId: "", taskId: ext };
}

async function submitAtCoderOnline(msg) {
  try {
    const login = await checkJudgeLogin("atcoder");
    if (!login.loggedIn) {
      return {
        ok: false,
        needsLogin: true,
        loginUrl: login.loginUrl || "https://atcoder.jp/login",
        error: "Please log in to AtCoder first.",
      };
    }

    const { contestId, taskId } = parseAtCoderContestAndTask(msg.url, msg.externalProblemId);
    if (!contestId) {
      return { ok: false, error: "Could not determine AtCoder contest ID from problem URL." };
    }

    const submitUrl = taskId
      ? `https://atcoder.jp/contests/${contestId}/submit?taskScreenName=${encodeURIComponent(taskId)}`
      : `https://atcoder.jp/contests/${contestId}/submit`;

    const tab = await new Promise((resolve) => {
      chrome.tabs.create({ url: submitUrl, active: true }, resolve);
    });
    await waitForTabComplete(tab.id);

    let filled = false;
    let submitted = false;
    try {
      const execRes = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (taskScreenName, matchTerms, code) => {
          const taskSel = document.querySelector('select[name="data.TaskScreenName"]');
          if (taskSel && taskScreenName) {
            taskSel.value = taskScreenName;
            taskSel.dispatchEvent(new Event("change", { bubbles: true }));
          }

          const langSel = document.querySelector('select[name="data.LanguageId"]');
          if (langSel && Array.isArray(matchTerms)) {
            const opts = Array.from(langSel.options || []);
            for (const term of matchTerms) {
              const needle = String(term || "").toLowerCase();
              if (!needle) continue;
              const found = opts.find((o) => String(o.text || "").toLowerCase().includes(needle));
              if (found) {
                langSel.value = found.value;
                langSel.dispatchEvent(new Event("change", { bubbles: true }));
                break;
              }
            }
          }

          // Toggle plain editor if Ace editor is currently visible
          const toggleBtn = document.querySelector(".btn-toggle-editor");
          const plainTextarea = document.querySelector('textarea[name="sourceCode"]');
          if (toggleBtn && plainTextarea && getComputedStyle(plainTextarea).display === "none") {
            toggleBtn.click();
          }

          const codeEl = document.querySelector('textarea[name="sourceCode"]');
          let didFill = false;
          if (codeEl) {
            codeEl.value = code;
            codeEl.dispatchEvent(new Event("input", { bubbles: true }));
            codeEl.dispatchEvent(new Event("change", { bubbles: true }));
            didFill = true;
          }

          try {
            navigator.clipboard.writeText(code);
          } catch {}

          const hasCaptcha = Boolean(
            document.querySelector('.g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="captcha"], iframe[src*="turnstile"]')
          );
          let didSubmit = false;
          if (didFill && !hasCaptcha) {
            const submitBtn = document.querySelector('#submit, button[type="submit"].btn-primary');
            if (submitBtn) {
              submitBtn.click();
              didSubmit = true;
            }
          }

          return { filled: didFill, submitted: didSubmit };
        },
        args: [taskId, msg.matchTerms || [], msg.code || ""],
      });
      filled = Boolean(execRes?.[0]?.result?.filled);
      submitted = Boolean(execRes?.[0]?.result?.submitted);
    } catch {
      // Fallback if script injection fails
    }

    return {
      ok: true,
      tabId: tab.id,
      contestId,
      taskId,
      handle: login.handle || null,
      url: submitUrl,
      filled,
      submitted,
      note: submitted
        ? `Submitted (${msg.languageLabel || msg.language}) directly on AtCoder! Waiting for verdict...`
        : filled
          ? `Opened AtCoder submit page (${msg.languageLabel || msg.language}) with code filled. Click Submit on AtCoder.`
          : `Opened AtCoder submit page and copied code to clipboard. Paste and click Submit.`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || "AtCoder submission setup failed." };
  }
}

async function checkAtCoderVerdictOnline(msg) {
  try {
    const contestId = String(msg.contestId || "").trim();
    if (!contestId) return { ok: false, done: false, error: "Missing AtCoder contestId." };

    const res = await fetch(`https://atcoder.jp/contests/${contestId}/submissions/me`, {
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, done: false, error: `AtCoder returned HTTP ${res.status}` };
    const html = await res.text();

    // First row in tbody is the latest submission
    const rowMatch = html.match(/<tbody>\s*<tr>([\s\S]*?)<\/tr>/i);
    if (!rowMatch) return { ok: true, done: false, verdict: "WJ" };

    const rowHtml = rowMatch[1];
    const badgeMatch = rowHtml.match(/<span[^>]*class="[^"]*label[^"]*"[^>]*>\s*([A-Z0-9 /]+?)\s*<\/span>/i);
    const verdict = badgeMatch ? badgeMatch[1].trim().toUpperCase() : "WJ";
    const isPending = verdict === "WJ" || verdict.includes("/") || verdict === "WR";

    return {
      ok: true,
      done: !isPending,
      verdict,
      accepted: verdict === "AC",
    };
  } catch (err) {
    return { ok: false, done: false, error: err?.message || "Failed to read AtCoder verdict." };
  }
}

function detectJudgePlatformFromUrl(url) {
  const u = String(url || "").toLowerCase();
  if (u.includes("leetcode.com")) return "leetcode";
  if (u.includes("codeforces.com")) return "codeforces";
  if (u.includes("cses.fi")) return "cses";
  if (u.includes("atcoder.jp")) return "atcoder";
  return null;
}

function notifyCodeOrbitTabsLoggedIn(platform, handle) {
  chrome.tabs.query(
    { url: ["http://localhost:5173/*", "http://127.0.0.1:5173/*"] },
    (tabs) => {
      for (const t of tabs || []) {
        if (t.id) {
          chrome.tabs.sendMessage(
            t.id,
            {
              source: "codeorbit-ext",
              type: "CODEORBIT_JUDGE_LOGGED_IN",
              platform,
              handle: handle || null,
            },
            () => void chrome.runtime.lastError
          );
        }
      }
    }
  );
}

// Notify open CodeOrbit tabs whenever the user finishes logging in on a judge tab
chrome.tabs.onUpdated.addListener(async (_tabId, info, tab) => {
  if (info.status !== "complete" || !tab?.url) return;
  const platform = detectJudgePlatformFromUrl(tab.url);
  if (!platform) return;

  const status = await checkJudgeLogin(platform);
  if (!status?.loggedIn) return;
  notifyCodeOrbitTabsLoggedIn(platform, status.handle);
});

// Also watch session cookies directly (handles SPA logins like LeetCode that don't trigger full tab reload)
if (chrome.cookies?.onChanged) {
  chrome.cookies.onChanged.addListener(async (changeInfo) => {
    if (changeInfo.removed) return;
    const domain = String(changeInfo.cookie?.domain || "").toLowerCase();
    const name = String(changeInfo.cookie?.name || "");
    let platform = null;
    if (domain.includes("leetcode.com") && name === "LEETCODE_SESSION") platform = "leetcode";
    else if (
      domain.includes("codeforces.com") &&
      (name === "X-User" || name === "X-User-Sha1" || name === "JSESSIONID" || name === "39ce7")
    ) {
      platform = "codeforces";
    }
    else if (domain.includes("cses.fi") && name === "PHPSESSID") platform = "cses";
    else if (domain.includes("atcoder.jp") && name === "REVEL_SESSION") platform = "atcoder";
    if (!platform) return;

    const status = await checkJudgeLogin(platform);
    if (status?.loggedIn) {
      notifyCodeOrbitTabsLoggedIn(platform, status.handle);
    }
  });
}
