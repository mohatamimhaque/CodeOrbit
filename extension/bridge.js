// Bridges window.postMessage between the CodeOrbit web app and the extension service worker.

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.source !== "codeorbit-app") return;

  if (!chrome?.runtime?.id) {
    if (
    data.type === "CODEORBIT_CHECK_JUDGE_LOGIN" ||
    data.type === "CODEORBIT_OPEN_AND_FILL_SUBMIT" ||
    data.type === "CODEORBIT_LEETCODE_RUN" ||
    data.type === "CODEORBIT_LEETCODE_SUBMIT" ||
    data.type === "CODEORBIT_CODEFORCES_RUN" ||
    data.type === "CODEORBIT_CODEFORCES_SUBMIT" ||
    data.type === "CODEORBIT_CODEFORCES_VERDICT" ||
    data.type === "CODEORBIT_CSES_SUBMIT" ||
    data.type === "CODEORBIT_CSES_VERDICT" ||
    data.type === "CODEORBIT_ATCODER_RUN" ||
    data.type === "CODEORBIT_ATCODER_SUBMIT" ||
    data.type === "CODEORBIT_ATCODER_VERDICT" ||
    data.type === "CODEORBIT_FETCH_CF_STATEMENT"
  ) {
      window.postMessage(
        {
          source: "codeorbit-ext",
          requestId: data.requestId,
          type: `${data.type}_RESULT`,
          payload: { ok: false, invalidated: true, error: "Extension reloaded. Refresh the page to reconnect." },
        },
        window.location.origin
      );
    }
    return;
  }

  if (data.type === "CODEORBIT_EXT_PING") {
    window.postMessage(
      {
        source: "codeorbit-ext",
        requestId: data.requestId,
        type: "CODEORBIT_EXT_PONG",
        version: "1.0.0",
      },
      window.location.origin
    );
    return;
  }

  if (
    data.type === "CODEORBIT_CHECK_JUDGE_LOGIN" ||
    data.type === "CODEORBIT_OPEN_AND_FILL_SUBMIT" ||
    data.type === "CODEORBIT_LEETCODE_RUN" ||
    data.type === "CODEORBIT_LEETCODE_SUBMIT" ||
    data.type === "CODEORBIT_CODEFORCES_RUN" ||
    data.type === "CODEORBIT_CODEFORCES_SUBMIT" ||
    data.type === "CODEORBIT_CODEFORCES_VERDICT" ||
    data.type === "CODEORBIT_CSES_SUBMIT" ||
    data.type === "CODEORBIT_CSES_VERDICT" ||
    data.type === "CODEORBIT_ATCODER_RUN" ||
    data.type === "CODEORBIT_ATCODER_SUBMIT" ||
    data.type === "CODEORBIT_ATCODER_VERDICT" ||
    data.type === "CODEORBIT_FETCH_CF_STATEMENT"
  ) {
    try {
      chrome.runtime.sendMessage(data, (response) => {
        const err = chrome.runtime.lastError;
        window.postMessage(
          {
            source: "codeorbit-ext",
            requestId: data.requestId,
            type: `${data.type}_RESULT`,
            payload: err ? { ok: false, error: err.message } : response,
          },
          window.location.origin
        );
      });
    } catch (err) {
      window.postMessage(
        {
          source: "codeorbit-ext",
          requestId: data.requestId,
          type: `${data.type}_RESULT`,
          payload: {
            ok: false,
            invalidated: true,
            error: err?.message || "Extension context invalidated. Refresh the page to reconnect.",
          },
        },
        window.location.origin
      );
    }
  }
});

// Forward push notifications from background service worker to the CodeOrbit app
if (chrome?.runtime?.id && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.source === "codeorbit-ext" && msg?.type === "CODEORBIT_JUDGE_LOGGED_IN") {
      window.postMessage(msg, window.location.origin);
    }
  });
}

// Announce readiness when loaded on CodeOrbit
if (chrome?.runtime?.id) {
  window.postMessage(
    {
      source: "codeorbit-ext",
      type: "CODEORBIT_EXT_READY",
      version: "1.0.0",
    },
    window.location.origin
  );
}
