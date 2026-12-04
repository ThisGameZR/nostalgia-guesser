"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AdSlot } from "@/components/ads/ad-slot";
import { ConfidenceSlider } from "@/components/game/confidence-slider";
import { ResultsScreen } from "@/components/game/results-screen";
import { RevealPanel } from "@/components/game/reveal-panel";
import { RoundStage } from "@/components/game/round-stage";
import { Button } from "@/components/ui/button";
import { MAX_YEAR, MIN_YEAR, type GameMode } from "@/lib/game/constants";
import { localDateKey } from "@/lib/game/dates";
import { requestHint, startSession, submitGuess } from "@/lib/game/client";
import type { GuessResponse, SessionState } from "@/lib/game/types";

type Props = {
  mode: GameMode;
  era?: string | null;
  isPro: boolean;
  streak?: number | null;
};

function defaultRange(maxWidth: number | null): [number, number] {
  const width = Math.min(11, maxWidth ?? 11);
  const start = 2000 - Math.floor((width - 1) / 2);
  return [Math.max(MIN_YEAR, start), Math.min(MAX_YEAR, start + width - 1)];
}

export function GameBoard({ mode, era = null, isPro, streak }: Props) {
  const [session, setSession] = useState<SessionState | null>(null);
  const [result, setResult] = useState<GuessResponse | null>(null);
  const [range, setRange] = useState<[number, number]>(() => defaultRange(null));
  const [hint, setHint] = useState<{ from: number; to: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    startSession(mode, { localDate: localDateKey(), era })
      .then((state) => {
        if (!active) return;
        setSession(state);
        setRange(defaultRange(state.max_width));
      })
      .catch((cause: Error) => active && setError(cause.message));

    return () => {
      active = false;
    };
  }, [mode, era]);

  const restart = useCallback(() => {
    setSession(null);
    setResult(null);
    setHint(null);
    setError(null);

    startSession(mode, { localDate: localDateKey(), era })
      .then((state) => {
        setSession(state);
        setRange(defaultRange(state.max_width));
      })
      .catch((cause: Error) => setError(cause.message));
  }, [mode, era]);

  const currentRound = useMemo(
    () => session?.rounds.find((round) => round.round_index === session.current_round) ?? null,
    [session],
  );
  const nextRound = useMemo(
    () =>
      session?.rounds.find((round) => round.round_index === session.current_round + 1) ?? null,
    [session],
  );

  const lockIn = useCallback(async () => {
    if (!session || !currentRound || busy) return;
    setBusy(true);
    setError(null);

    try {
      const response = await submitGuess(
        session.session_id,
        currentRound.round_index,
        range[0],
        range[1],
      );
      setResult(response);
      setSession(response.session);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }, [session, currentRound, range, busy]);

  const takeHint = useCallback(async () => {
    if (!session || !currentRound || busy) return;
    setBusy(true);
    try {
      const decade = await requestHint(session.session_id, currentRound.round_index);
      setHint(decade);
      setRange(([start, end]) => [
        Math.max(start, decade.from),
        Math.min(Math.max(end, decade.from), decade.to),
      ]);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }, [session, currentRound, busy]);

  function continueToNext() {
    setResult(null);
    setHint(null);
    if (session?.max_width != null) {
      setRange(defaultRange(session.max_width));
    }
  }

  if (error && !session) {
    return (
      <div className="card mt-8 border-bust/50 p-6 text-sm" role="alert">
        <p className="font-display text-xl text-bust">The projector will not start.</p>
        <p className="mt-2 text-muted">{error}</p>
        <Button variant="secondary" className="mt-4" onClick={restart}>
          Try again
        </Button>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mt-8 space-y-4" aria-busy aria-label="Loading today's puzzle" role="status">
        <div className="print mx-auto max-w-xl pb-4">
          <div className="aspect-[4/3] w-full animate-pulse bg-[#1a1510]" />
          <div className="mx-auto mt-3 h-6 w-40 animate-pulse rounded bg-paper-ink/15" />
        </div>
        <div className="card h-48 animate-pulse" />
      </div>
    );
  }

  if (session.completed && !result) {
    return (
      <div className="mt-6">
        <ResultsScreen
          session={session}
          streak={streak}
          isPro={isPro}
          onPlayAgain={mode === "daily" ? undefined : restart}
        />
        {!isPro && <AdSlot placement="results" className="mt-6" />}
      </div>
    );
  }

  const isFinalRound = result
    ? result.session.current_round >= result.session.round_count
    : session.current_round + 1 >= session.round_count;

  return (
    <div className="mt-6 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div
          className="flex items-center gap-2"
          role="group"
          aria-label={`Round ${Math.min(session.current_round + 1, session.round_count)} of ${session.round_count}`}
        >
          {Array.from({ length: Math.min(session.round_count, 12) }).map((_, index) => (
            <span
              key={index}
              className={`h-4 w-6 rounded-[2px] border transition-colors duration-300 ${
                index < (result ? result.session.current_round : session.current_round)
                  ? "border-amber bg-amber"
                  : index === session.current_round
                    ? "border-text bg-text/20"
                    : "border-line"
              }`}
            />
          ))}
        </div>
        <p className="tabular text-sm font-medium text-amber">
          {(result?.session ?? session).total_score.toLocaleString()} pts
        </p>
      </div>

      {/* After lock-in the server bumps current_round, so result.item is the round
          we just answered — not session.rounds[current_round], which is next up. */}
      {result ? (
        <RoundStage
          key={result.item.image_path}
          name={result.item.name}
          blurb={result.item.blurb}
          imagePath={result.item.image_path}
          attribution={result.item.attribution}
          sourceUrl={result.item.source_url}
          priority
          revealed
        />
      ) : (
        currentRound && (
          <RoundStage
            key={currentRound.image_path}
            name={currentRound.name}
            blurb={currentRound.blurb}
            imagePath={currentRound.image_path}
            attribution={currentRound.attribution}
            sourceUrl={currentRound.source_url}
            priority
          />
        )
      )}

      {/* Kept mounted but invisible so the next round's image is already decoded
          by the time the player advances. */}
      {nextRound && (
        <div className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0" aria-hidden>
          <RoundStage name="" imagePath={nextRound.image_path} />
        </div>
      )}

      {result ? (
        <RevealPanel
          result={result}
          startYear={range[0]}
          endYear={range[1]}
          isFinalRound={isFinalRound}
          onContinue={continueToNext}
        />
      ) : (
        <div className="card space-y-5 p-5 sm:p-6">
          <ConfidenceSlider
            startYear={range[0]}
            endYear={range[1]}
            onChange={(start, end) => setRange([start, end])}
            maxWidth={session.max_width ?? undefined}
            disabled={busy}
            targetYear={null}
          />

          {hint && (
            <p className="animate-rise-in rounded-xl border border-amber/40 bg-amber/10 px-4 py-2.5 text-sm text-amber shadow-[0_0_20px_-8px_var(--color-cyan)]">
              Hint: this one landed somewhere in {hint.from}&ndash;{hint.to}. Scoring for this
              round is reduced by 25%.
            </p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button onClick={lockIn} disabled={busy} className="flex-1">
              {busy ? "Developing…" : "Lock in this range"}
            </Button>
            {!isPro && !hint && (
              <Button variant="secondary" onClick={takeHint} disabled={busy}>
                Watch an ad for a hint
              </Button>
            )}
          </div>

          {error && (
            <p className="text-sm text-bust" role="alert">
              {error}
            </p>
          )}
        </div>
      )}

      {!isPro && <AdSlot placement="under-board" />}
    </div>
  );
}
