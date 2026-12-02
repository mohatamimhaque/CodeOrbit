export interface JudgeDeviceCredentials {
  handle: string;
  browserSessionMarked: boolean;
  updatedAt: string;
}

const COOKIE_PREFIX = "codeorbit_judge_";

const JUDGE_LOGIN_URLS: Record<string, string> = {
  leetcode: "https://leetcode.com/accounts/login/",
  codeforces: "https://codeforces.com/enter",
  cses: "https://cses.fi/login",
  atcoder: "https://atcoder.jp/login",
};

export function getJudgeLoginUrl(platform: string): string | null {
  return JUDGE_LOGIN_URLS[platform.toLowerCase()] || null;
}

function cookieKey(platform: string): string {
  return `${COOKIE_PREFIX}${platform.toLowerCase().replace(/[^a-z0-9_]/g, "")}`;
}

export function getJudgeCredentials(platform: string): JudgeDeviceCredentials | null {
  const key = `${cookieKey(platform)}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(key)) {
      const raw = trimmed.slice(key.length);
      try {
        const parsed = JSON.parse(decodeURIComponent(raw));
        if (parsed && (parsed.handle || parsed.browserSessionMarked)) {
          return parsed as JudgeDeviceCredentials;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function setJudgeCredentials(
  platform: string,
  creds: Omit<JudgeDeviceCredentials, "updatedAt">
): JudgeDeviceCredentials {
  const payload: JudgeDeviceCredentials = {
    handle: creds.handle.trim(),
    browserSessionMarked: Boolean(creds.browserSessionMarked),
    updatedAt: new Date().toISOString(),
  };
  const encoded = encodeURIComponent(JSON.stringify(payload));
  const maxAge = 60 * 60 * 24 * 30;
  document.cookie = `${cookieKey(platform)}=${encoded}; path=/; max-age=${maxAge}; SameSite=Lax`;
  return payload;
}

export function clearJudgeCredentials(platform: string): void {
  document.cookie = `${cookieKey(platform)}=; path=/; max-age=0; SameSite=Lax`;
}
