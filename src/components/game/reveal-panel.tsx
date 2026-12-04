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
    ? { text: "text-bust", border: "border-bust/50", label: "Bust" }
    : bullseye
      ? { text: "text-amber", border: "border-amber/60", label: "Bullseye" }
      : { text: "text-hit", border: "border-hit/50", label: "Hit" };

  return (
    <div className={`card animate-pop-in border p-6 ${tone.border}`} role="status">
      <div className="flex items-start justify-between gap-4">
        <div>
          <span className={`stamp animate-stamp ${tone.text}`}>{tone.label}</span>
          <p className="animate-rise-in mt-4 font-display text-3xl font-semibold">
            It was <span className="tabular-nums text-amber">{target}</span>
          </p>
          <p className="animate-rise-in mt-2 text-sm text-muted" style={{ animationDelay: "80ms" }}>
            You picked{" "}
            <span className="tabular text-text">
              {startYear}&ndash;{endYear}
            </span>
            {bust
              ? `, off by ${missedBy} ${missedBy === 1 ? "year" : "years"}.`
              : bullseye
                ? ", exactly right on a single year."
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

      <Button onClick={onContinue} className="mt-6 w-full" autoFocus>
        {isFinalRound ? "See your results" : "Next round"}
      </Button>
    </div>
  );
}
