import { supabase } from "./supabase";

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string) || "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const DEFAULT_TIMEOUT_MS = 30000;

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new ApiError(408, "Request timed out. Please try again.");
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

function buildHeaders(
  optionHeaders: HeadersInit | undefined,
  token: string | undefined
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (optionHeaders) {
    const entries =
      optionHeaders instanceof Headers
        ? Array.from(optionHeaders.entries())
        : Array.isArray(optionHeaders)
          ? optionHeaders
          : Object.entries(optionHeaders);
    for (const [k, v] of entries) {
      if (k.toLowerCase() !== "authorization") {
        headers[k] = v;
      }
    }
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...fetchOpts } = options;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const url = `${API_BASE}/api/v1${path}`;
  let resp = await fetchWithTimeout(
    url,
    { ...fetchOpts, headers: buildHeaders(fetchOpts.headers, token) },
    timeoutMs
  );

  // Single 401 retry after attempting a session token refresh
  if (resp.status === 401 && token) {
    try {
      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      const newToken = !refreshErr ? refreshed.session?.access_token : undefined;
      if (newToken && newToken !== token) {
        resp = await fetchWithTimeout(
          url,
          { ...fetchOpts, headers: buildHeaders(fetchOpts.headers, newToken) },
          timeoutMs
        );
      }
    } catch {
      // Fall through to standard 401 ApiError
    }
  }

  if (!resp.ok) {
    let msg = `Request failed (${resp.status})`;
    try {
      const err = await resp.json();
      msg = err.detail || err.message || msg;
    } catch {
      // ignore json parse error
    }
    throw new ApiError(resp.status, msg);
  }

  if (resp.status === 204) return {} as T;
  return resp.json() as Promise<T>;
}
