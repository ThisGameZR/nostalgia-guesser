"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ConfidenceSlider } from "@/components/game/confidence-slider";
import { RoundStage } from "@/components/game/round-stage";
import { Button } from "@/components/ui/button";
import { API_URL } from "@/lib/api/config";
import { joinDuel, refreshDuel, submitDuelGuess } from "@/lib/game/client";
import type { DuelState } from "@/lib/game/types";

const POLL_MS = 1500;

export function DuelBoard({ userId }: { userId: string }) {
  const [duel, setDuel] = useState<DuelState | null>(null);
  const [range, setRange] = useState<[number, number]>([1995, 2005]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    joinDuel()
      .then(setDuel)
      .catch((cause: Error) => setError(cause.message));
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const duelId = duel?.duel_id;
  const live = duel?.status === "waiting" || duel?.status === "active";

  useEffect(() => {
    if (!duelId || !live) return;
    let cancelled = false;

    // Polling is the safety net: it also fires the server-side timeout sweep, so
    // a disconnected opponent cannot freeze the match.
    const tick = async () => {
      try {
        const next = await refreshDuel(duelId);
        if (!cancelled) setDuel(next);
      } catch {
        // A transient failure just means the next tick tries again.
      }
    };

    const interval = setInterval(tick, POLL_MS);

    // Server-Sent Events nudge for lower latency than the poll interval; the
    // API publishes "locked_in" right after either player submits a guess.
    // Polling above remains the actual correctness backstop -- it also fires
    // the server-side timeout sweep, so a disconnected opponent cannot
    // freeze the match, and this SSE connection dropping changes nothing.
    const events = new EventSource(`${API_URL}/duels/${duelId}/events`, { withCredentials: true });
    events.addEventListener("locked_in", () => void tick());

    return () => {
      cancelled = true;
      clearInterval(interval);
      events.close();
    };
  }, [duelId, live]);

  // The server expires queue entries that sat too long. If ours expired while the
  // player was still watching, quietly get back in line.
  const staleQueue = duel?.status === "abandoned" && duel.rounds.length === 0;

  useEffect(() => {
    if (!staleQueue) return;
    const timer = setTimeout(() => {
      joinDuel()
        .then(setDuel)
        .catch((cause: Error) => setError(cause.message));
    }, 500);
    return () => clearTimeout(timer);
  }, [staleQueue]);

  const lockIn = useCallback(async () => {
    if (!duel?.round || busy) return;
    setBusy(true);
    setError(null);

    try {
      const response = await submitDuelGuess(
        duel.duel_id,
        duel.round.round_index,
        range[0],
        range[1],
      );
      setDuel(response.duel);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }, [duel, range, busy]);

  if (error && !duel) {
    return (
      <div className="card mt-8 border-bust/40 p-6 text-sm">
        <p className="font-semibold text-bust">Could not start a duel</p>
        <p className="mt-1 text-muted">{error}</p>
      </div>
    );
  }

  if (!duel) {
    return <div className="mt-8 h-64 animate-pulse rounded-2xl bg-raised" aria-busy />;
  }

  if (duel.status === "waiting" || staleQueue) {
    return (
      <div className="card mt-8 p-8 text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-line border-t-brand" />
        <p className="mt-4 font-medium">Looking for an opponent</p>
        <p className="mt-1 text-sm text-muted">
          You will drop into the match the moment someone else queues up.
        </p>
      </div>
    );
  }

  if (duel.status === "abandoned") {
    return (
      <div className="card mt-8 p-8 text-center">
        <p className="font-medium">That duel was abandoned.</p>
        <Link href="/duel" className="mt-4 inline-block text-sm text-brand underline">
          Queue again
        </Link>
      </div>
    );
  }

  const previous = duel.rounds.filter((round) => round.round_index === duel.current_round - 1);
  const yours = previous.find((round) => round.user_id === userId);
  const theirs = previous.find((round) => round.user_id !== userId);

  if (duel.status === "complete") {
    const won = duel.winner === userId;
    const drawn = duel.winner === null;

    return (
      <div className="card mt-8 p-8 text-center">
        <p className="text-xs uppercase tracking-[0.2em] text-muted">Duel over</p>
        <p
          className={`mt-2 text-4xl font-semibold ${
            drawn ? "text-text" : won ? "text-hit" : "text-bust"
          }`}
        >
          {drawn ? "Dead heat" : won ? "You win" : "You lose"}
        </p>
        <p className="tabular mt-3 text-2xl">
          {duel.your_score.toLocaleString()}
          <span className="mx-3 text-muted">vs</span>
          {duel.opponent_score.toLocaleString()}
        </p>
        <Link href="/duel">
          <Button className="mt-6">Queue another</Button>
        </Link>
      </div>
    );
  }

  const secondsLeft = duel.round_deadline
    ? Math.max(0, Math.ceil((new Date(duel.round_deadline).getTime() - now) / 1000))
    : null;
  const answered = duel.round?.answered ?? false;

  return (
    <div className="mt-6 space-y-5">
      <div className="card flex items-center justify-between gap-4 px-5 py-3">
        <div className="text-center">
          <p className="tabular text-xl font-semibold text-cyan">
            {duel.your_score.toLocaleString()}
          </p>
          <p className="text-[11px] uppercase tracking-wider text-muted">You</p>
        </div>

        <div className="text-center">
          <p className="text-xs text-muted">
            Round {duel.current_round + 1} of {duel.round_count}
          </p>
          {secondsLeft !== null && (
            <p
              className={`tabular text-2xl font-semibold ${
                secondsLeft <= 5 ? "text-bust" : "text-text"
              }`}
            >
              {secondsLeft}s
            </p>
          )}
        </div>

        <div className="text-center">
          <p className="tabular text-xl font-semibold text-brand">
            {duel.opponent_score.toLocaleString()}
          </p>
          <p className="text-[11px] uppercase tracking-wider text-muted">Rival</p>
        </div>
      </div>

      {yours && theirs && (
        <div className="card animate-pop-in p-4 text-sm">
          <p className="text-xs uppercase tracking-wider text-muted">
            Last round &middot; {yours.item_name} was {yours.target_year}
          </p>
          <div className="mt-2 flex justify-between gap-4">
            <span>
              You{" "}
              {yours.timed_out ? (
                <span className="text-bust">ran out of time</span>
              ) : (
                <span className="tabular">
                  {yours.start_year}&ndash;{yours.end_year}
                </span>
              )}{" "}
              <span className="tabular font-semibold">+{yours.score.toLocaleString()}</span>
            </span>
            <span className="text-muted">
              Rival{" "}
              {theirs.timed_out ? (
                <span className="text-bust">ran out of time</span>
              ) : (
                <span className="tabular">
                  {theirs.start_year}&ndash;{theirs.end_year}
                </span>
              )}{" "}
              <span className="tabular font-semibold">+{theirs.score.toLocaleString()}</span>
            </span>
          </div>
        </div>
      )}

      {duel.round && (
        <RoundStage
          key={duel.round.item_id}
          name={duel.round.name}
          blurb={duel.round.blurb}
          imagePath={duel.round.image_path}
          attribution={duel.round.attribution}
          priority
          revealed={answered}
        />
      )}

      {answered ? (
        <div className="card p-6 text-center">
          <p className="font-medium text-cyan">Locked in</p>
          <p className="mt-1 text-sm text-muted">
            Waiting for your rival{secondsLeft !== null ? ` — ${secondsLeft}s left` : ""}.
          </p>
        </div>
      ) : (
        <div className="card space-y-5 p-5">
          <ConfidenceSlider
            startYear={range[0]}
            endYear={range[1]}
            onChange={(start, end) => setRange([start, end])}
            disabled={busy}
          />
          <Button onClick={lockIn} disabled={busy} className="w-full">
            {busy ? "Sending..." : "Lock in"}
          </Button>
          {error && <p className="text-sm text-bust">{error}</p>}
        </div>
      )}
    </div>
  );
}
