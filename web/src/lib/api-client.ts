import { supabase } from "./supabase";

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string) || "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const resp = await fetch(`${API_BASE}/api/v1${path}`, {
    ...options,
    headers,
  });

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
