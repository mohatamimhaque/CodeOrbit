const PLATFORMS = [
  { key: "leetcode", label: "LeetCode" },
  { key: "codeforces", label: "Codeforces" },
  { key: "cses", label: "CSES" },
  { key: "atcoder", label: "AtCoder" },
];

const list = document.getElementById("list");

for (const p of PLATFORMS) {
  const row = document.createElement("div");
  row.className = "row";
  row.innerHTML = `<span>${p.label}</span><span class="badge off">Checking...</span>`;
  list.appendChild(row);

  chrome.runtime.sendMessage({ type: "CODEORBIT_CHECK_JUDGE_LOGIN", platform: p.key }, (res) => {
    const badge = row.querySelector(".badge");
    if (!badge) return;
    if (res?.loggedIn) {
      badge.className = "badge ok";
      badge.textContent = res.handle ? `@${res.handle}` : "Logged in";
    } else if (res?.needsBrowserCheck) {
      badge.className = "badge off";
      badge.textContent = "Open tab";
    } else {
      badge.className = "badge off";
      badge.textContent = "Not logged in";
    }
  });
}
