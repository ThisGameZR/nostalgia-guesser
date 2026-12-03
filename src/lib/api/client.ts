"use client";

import { API_URL, ApiError } from "./config";

/**
 * Browser-side fetch wrapper for the Go API. `credentials: "include"` sends
 * the ng_access/ng_refresh cookies cross-origin (API_URL is a different
 * origin than the Next.js app in local dev); the API's CORS config allows
 * the app's origin with credentials.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  // FormData needs fetch to generate its own multipart boundary, so leave
  // Content-Type unset in that case.
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(`${API_URL}${path}`, { ...init, headers, credentials: "include" });
}

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}) as { error?: string });
    throw new ApiError(response.status, body.error ?? `Request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}
