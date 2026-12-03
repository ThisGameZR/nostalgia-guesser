import "server-only";
import { cookies } from "next/headers";
import { API_INTERNAL_URL, ApiError } from "./config";

/**
 * Server-side fetch wrapper for the Go API (Server Components, Server
 * Actions, Route Handlers). Forwards the incoming request's cookies
 * explicitly -- server-to-server fetch does not do this automatically the
 * way a browser does.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const store = await cookies();
  const cookieHeader = store
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");

  const headers = new Headers(init.headers);
  headers.set("Cookie", cookieHeader);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(`${API_INTERNAL_URL}${path}`, { ...init, headers, cache: "no-store" });
}

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}) as { error?: string });
    throw new ApiError(response.status, body.error ?? `Request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}
