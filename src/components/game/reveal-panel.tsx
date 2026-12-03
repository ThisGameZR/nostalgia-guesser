"use client";

import { Button } from "@/components/ui/button";
import type { GuessResponse } from "@/lib/game/types";

type Props = {
  result: GuessResponse;
  startYear: number;
  endYear: number;
  isFinalRound: boolean;
  onContinue: () => void;
};

export function RevealPanel({ result, startYear, endYear, isFinalRound, onContinue }: Props) {
  const { bust, bullseye, score, target_year: target } = result;
  const missedBy = target < startYear ? startYear - target : target - endYear;

  const tone = bust
    ? { border: "border-bust/50", bg: "bg-bust/10", text: "text-bust", label: "Bust", icon: "✕", glow: "var(--color-bust)" }
    : bullseye
      ? { border: "border-amber/60", bg: "bg-amber/10", text: "text-amber", label: "Bullseye", icon: "★", glow: "var(--color-amber)" }
      : { border: "border-hit/50", bg: "bg-hit/10", text: "text-hit", label: "Hit", icon: "✓", glow: "var(--color-hit)" };

  return (
    <div
      className={`card animate-pop-in relative overflow-hidden border p-6 ${tone.border} ${tone.bg}`}
      style={{ boxShadow: `0 0 0 1px ${tone.glow}22, 0 20px 60px -30px ${tone.glow}` }}
    >
      <div
        className="animate-flare pointer-events-none absolute -top-10 right-0 h-40 w-40 rounded-full"
        style={{ background: `radial-gradient(circle, ${tone.glow}55, transparent 70%)` }}
        aria-hidden
      />

      <div className="relative flex items-start justify-between gap-4">
        <div>
          <p className={`flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-widest ${tone.text}`}>
            <span
              className="animate-scale-in flex h-7 w-7 items-center justify-center rounded-full text-xs"
              style={{ background: `${tone.glow}22`, boxShadow: `0 0 16px -2px ${tone.glow}` }}
              aria-hidden
            >
              {tone.icon}
            </span>
            {tone.label}
          </p>
          <p className="animate-rise-in mt-2 text-3xl font-semibold">
            The answer is <span className="tabular text-amber">{target}</span>
          </p>
          <p className="animate-rise-in mt-2 text-sm text-muted" style={{ animationDelay: "80ms" }}>
            You picked{" "}
            <span className="tabular text-text">
              {startYear}&ndash;{endYear}
            </span>
            {bust
              ? ` — off by ${missedBy} ${missedBy === 1 ? "year" : "years"}.`
              : bullseye
                ? " — exactly right, on a single year."
                : "."}
          </p>
        </div>

        <div className="animate-scale-in text-right">
          <div className={`tabular text-4xl font-semibold ${tone.text}`}>
            {score.toLocaleString()}
          </div>
          <p className="text-xs text-muted">points</p>
        </div>
      </div>

      <Button onClick={onContinue} className="relative mt-6 w-full">
        {isFinalRound ? "See your results" : "Next round"}
      </Button>
    </div>
  );
}
