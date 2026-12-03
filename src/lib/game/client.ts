import { apiFetch } from "@/lib/api/client";
import type { GameMode } from "./constants";
import type { DuelState, GuessResponse, SessionState } from "./types";

/**
 * Players can start the daily without an account. The guest session is a
 * real user row created by the Go API, so streaks and scores survive an
 * upgrade to email later. A 401 means either "no session cookie yet" (brand
 * new visitor -- create a guest session) or "the 1hr access token expired"
 * (existing session -- refresh it). Refresh is tried first so an expired
 * *real* account never gets silently downgraded to a fresh guest.
 */
async function withGuestSession<T>(call: () => Promise<Response>): Promise<T> {
  let response = await call();

  if (response.status === 401) {
    const refreshed = await apiFetch("/auth/refresh", { method: "POST" });
    if (!refreshed.ok) {
      const guest = await apiFetch("/auth/guest", { method: "POST" });
      if (!guest.ok) throw new Error("Could not start a session.");
    }
    response = await call();
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((payload as { error?: string }).error ?? "Request failed.");
  }
  return payload as T;
}

export async function startSession(
  mode: GameMode,
  options: { localDate?: string; era?: string | null } = {},
): Promise<SessionState> {
  return withGuestSession<SessionState>(() =>
    apiFetch("/sessions", {
      method: "POST",
      body: JSON.stringify({ mode, local_date: options.localDate ?? null, era: options.era ?? null }),
    }),
  );
}

export async function submitGuess(
  sessionId: string,
  roundIndex: number,
  startYear: number,
  endYear: number,
): Promise<GuessResponse> {
  return withGuestSession<GuessResponse>(() =>
    apiFetch(`/sessions/${sessionId}/guesses`, {
      method: "POST",
      body: JSON.stringify({ round_index: roundIndex, start_year: startYear, end_year: endYear }),
    }),
  );
}

/** Rewarded-ad hint: narrows the answer to a decade and costs 25% of the round. */
export async function requestHint(
  sessionId: string,
  roundIndex: number,
): Promise<{ from: number; to: number }> {
  return withGuestSession<{ from: number; to: number }>(() =>
    apiFetch(`/sessions/${sessionId}/hints`, {
      method: "POST",
      body: JSON.stringify({ round_index: roundIndex }),
    }),
  );
}

export async function joinDuel(): Promise<DuelState> {
  return withGuestSession<DuelState>(() => apiFetch("/duels/join", { method: "POST" }));
}

export async function refreshDuel(duelId: string): Promise<DuelState> {
  return withGuestSession<DuelState>(() =>
    apiFetch(`/duels/${duelId}/timeout-check`, { method: "POST" }),
  );
}

export async function submitDuelGuess(
  duelId: string,
  roundIndex: number,
  startYear: number,
  endYear: number,
) {
  return withGuestSession<{ target_year: number; score: number; bust: boolean; duel: DuelState }>(() =>
    apiFetch(`/duels/${duelId}/guesses`, {
      method: "POST",
      body: JSON.stringify({ round_index: roundIndex, start_year: startYear, end_year: endYear }),
    }),
  );
}
