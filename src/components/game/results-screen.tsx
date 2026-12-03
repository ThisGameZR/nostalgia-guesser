"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { trackEvent } from "@/components/analytics";
import { Button } from "@/components/ui/button";
import { MAX_DAILY_SCORE } from "@/lib/game/constants";
import { msUntilLocalMidnight } from "@/lib/game/dates";
import { buildShareText, roundEmoji, type ShareVariant } from "@/lib/game/share";
import type { SessionState } from "@/lib/game/types";
import { publicEnv } from "@/lib/env";

type Props = {
  session: SessionState;
  streak?: number | null;
  isPro?: boolean;
  /** Supplied for the endless modes, where a new run can start immediately. */
  onPlayAgain?: () => void;
};

function formatCountdown(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = String(Math.floor(total / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const seconds = String(total % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function NextPuzzleCountdown() {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setRemaining(msUntilLocalMidnight());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  if (remaining === null) return null;
  return <span className="tabular">{formatCountdown(remaining)}</span>;
}

export function ResultsScreen({ session, streak, isPro = false, onPlayAgain }: Props) {
  const [variant, setVariant] = useState<ShareVariant>("spoiler-free");
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    // navigator.share is undefined during SSR; detecting it after mount (rather
    // than a lazy useState initializer) avoids a server/client hydration mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanNativeShare(typeof navigator !== "undefined" && !!navigator.share);
  }, []);

  const results = [...session.results].sort((a, b) => a.round_index - b.round_index);
  const isDaily = session.mode === "daily";
  const maxScore = isDaily ? MAX_DAILY_SCORE : session.round_count * 5000;

  const shareText = buildShareText({
    puzzleNumber: session.puzzle_number,
    results,
    totalScore: session.total_score,
    variant,
    streak,
    url: publicEnv.appUrl,
  });

  async function copyToClipboard() {
    try {
      await navigator.clipboard.writeText(shareText);
      trackEvent("share", { method: "clipboard", mode: session.mode });
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // execCommand fallback for contexts where the Clipboard API is blocked.
      const area = document.createElement("textarea");
      area.value = shareText;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
      trackEvent("share", { method: "clipboard", mode: session.mode });
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  }

  async function shareNative() {
    if (!navigator.share) return;
    try {
      await navigator.share({ text: shareText });
      trackEvent("share", { method: "webshare", mode: session.mode });
    } catch {
      // User dismissed the sheet — not an error.
    }
  }

  return (
    <div className="animate-pop-in space-y-6">
      <div className="card glow-amber relative overflow-hidden p-6 text-center">
        <div
          className="animate-flare pointer-events-none absolute -top-16 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full"
          style={{ background: "radial-gradient(circle, var(--color-amber)44, transparent 70%)" }}
          aria-hidden
        />
        <p className="eyebrow relative justify-center">
          {isDaily ? `Puzzle #${session.puzzle_number}` : `${session.mode} run`}
        </p>
        <p className="tabular heading-gradient relative mt-2 text-6xl font-bold">
          {session.total_score.toLocaleString()}
        </p>
        <p className="relative text-sm text-muted">out of {maxScore.toLocaleString()}</p>

        <div className="relative mt-4 text-2xl tracking-[0.15em]">
          {results.map(roundEmoji).join("")}
        </div>

        {session.busted && (
          <p className="relative mt-3 text-sm text-bust">
            Busted on round {session.current_round} — the window got too tight.
          </p>
        )}
      </div>

      <ol className="space-y-2">
        {results.map((result, index) => (
          <li
            key={result.round_index}
            className="card card-hover animate-rise-in flex items-center gap-4 px-4 py-3 text-sm"
            style={{ animationDelay: `${Math.min(index, 6) * 60}ms` }}
          >
            <span className="text-xl" aria-hidden>
              {roundEmoji(result)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{result.name}</p>
              <p className="tabular text-xs text-muted">
                You said {result.start_year}&ndash;{result.end_year} &middot; answer{" "}
                <span className="text-amber">{result.target_year}</span>
              </p>
            </div>
            <span className="tabular font-semibold text-cyan">{result.score.toLocaleString()}</span>
          </li>
        ))}
      </ol>

      <div className="card space-y-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display font-semibold">Share your result</h3>
          <div className="flex rounded-lg border border-line p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setVariant("spoiler-free");
                setCopied(false);
              }}
              className={`rounded-md px-2.5 py-1 transition ${
                variant === "spoiler-free" ? "bg-raised text-text" : "text-muted"
              }`}
            >
              Spoiler-free
            </button>
            <button
              type="button"
              onClick={() => {
                setVariant("detailed");
                setCopied(false);
              }}
              className={`rounded-md px-2.5 py-1 transition ${
                variant === "detailed" ? "bg-raised text-text" : "text-muted"
              }`}
            >
              Detailed
            </button>
          </div>
        </div>

        <pre className="select-all overflow-x-auto whitespace-pre-wrap rounded-xl border border-line/60 bg-ink/70 p-4 text-sm leading-relaxed">
          {shareText}
        </pre>

        {variant === "detailed" && (
          <p className="text-xs text-amber/80">
            Heads up: this version prints every answer, so it spoils the puzzle for anyone you
            send it to.
          </p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={copyToClipboard} className="flex-1" variant="secondary">
            {copied ? "Copied!" : "Copy to clipboard"}
          </Button>
          {canNativeShare && (
            <Button onClick={shareNative} className="flex-1">
              Share…
            </Button>
          )}
        </div>
      </div>

      <div className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm">
          {isDaily ? (
            <>
              <p className="font-medium">Next puzzle in</p>
              <p className="text-muted">
                <NextPuzzleCountdown />
              </p>
            </>
          ) : (
            <>
              <p className="font-medium">Run finished</p>
              <p className="text-muted">Start another whenever you like.</p>
            </>
          )}
        </div>
        <div className="flex gap-2">
          {onPlayAgain ? (
            <>
              <Link href="/">
                <Button variant="secondary">Daily</Button>
              </Link>
              <Button onClick={onPlayAgain}>Play again</Button>
            </>
          ) : (
            <>
              <Link href="/leaderboard">
                <Button variant="secondary">Leaderboard</Button>
              </Link>
              {isPro ? (
                <Link href="/arcade">
                  <Button>Play Arcade</Button>
                </Link>
              ) : (
                <Link href="/pricing">
                  <Button variant="amber">Keep playing with Pro</Button>
                </Link>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
