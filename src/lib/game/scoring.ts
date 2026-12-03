import { MAX_ROUND_SCORE, MAX_YEAR, MIN_YEAR, SCORE_DECAY } from "./constants";

export type GuessOutcome = {
  score: number;
  bust: boolean;
  bullseye: boolean;
  width: number;
};

export function rangeWidth(startYear: number, endYear: number): number {
  return endYear - startYear + 1;
}

/**
 * Preview-only. `submit_guess` in Postgres runs the same formula and its result
 * is the one that gets persisted.
 */
export function scoreForWidth(width: number): number {
  return Math.round(MAX_ROUND_SCORE * Math.exp(-(width - 1) / SCORE_DECAY));
}

export function scoreGuess(
  startYear: number,
  endYear: number,
  targetYear: number,
): GuessOutcome {
  const width = rangeWidth(startYear, endYear);
  const hit = targetYear >= startYear && targetYear <= endYear;

  if (!hit) {
    return { score: 0, bust: true, bullseye: false, width };
  }

  return {
    score: scoreForWidth(width),
    bust: false,
    bullseye: width === 1,
    width,
  };
}

export type RangeValidation = { ok: true } | { ok: false; reason: string };

export function validateRange(
  startYear: number,
  endYear: number,
  maxWidth: number = MAX_YEAR - MIN_YEAR + 1,
): RangeValidation {
  if (!Number.isInteger(startYear) || !Number.isInteger(endYear)) {
    return { ok: false, reason: "Years must be whole numbers." };
  }
  if (startYear > endYear) {
    return { ok: false, reason: "Start year must not be after the end year." };
  }
  if (startYear < MIN_YEAR || endYear > MAX_YEAR) {
    return { ok: false, reason: `Pick years between ${MIN_YEAR} and ${MAX_YEAR}.` };
  }
  if (rangeWidth(startYear, endYear) > maxWidth) {
    return { ok: false, reason: `Your range can be at most ${maxWidth} years wide.` };
  }
  return { ok: true };
}
