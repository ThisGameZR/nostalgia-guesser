/**
 * These values are mirrored by the SQL in supabase/migrations. The database is
 * authoritative; anything changed here must be changed there too.
 */
export const MIN_YEAR = 1970;
export const MAX_YEAR = 2025;

export const ROUNDS_PER_DAILY = 5;
export const MAX_ROUND_SCORE = 5000;
export const MAX_DAILY_SCORE = MAX_ROUND_SCORE * ROUNDS_PER_DAILY;

/**
 * Controls how fast a wider range bleeds points. A 1-year range scores the full
 * MAX_ROUND_SCORE, a 3-year range about 4,200, a 21-year range about 880.
 */
export const SCORE_DECAY = 11.5;

/** Survival mode tightens the allowed range after every surviving round. */
export const SURVIVAL_START_WIDTH = 20;
export const SURVIVAL_WIDTH_STEP = 2;
export const SURVIVAL_MIN_WIDTH = 1;

/** Puzzle #1 is the day the daily series starts. */
export const PUZZLE_EPOCH = "2026-01-01";

export const GAME_MODES = ["daily", "arcade", "survival", "duel"] as const;

export const CATEGORIES = [
  "tech",
  "games",
  "film",
  "tv",
  "music",
  "web",
  "toys",
  "food",
  "misc",
] as const;
export type GameMode = (typeof GAME_MODES)[number];

export const ERAS = [
  { id: "70s", label: "The 70s", startYear: 1970, endYear: 1979 },
  { id: "80s", label: "The 80s", startYear: 1980, endYear: 1989 },
  { id: "90s", label: "The 90s", startYear: 1990, endYear: 1999 },
  { id: "2000s", label: "The 2000s", startYear: 2000, endYear: 2009 },
  { id: "2010s", label: "The 2010s", startYear: 2010, endYear: 2019 },
  { id: "2020s", label: "The 2020s", startYear: 2020, endYear: MAX_YEAR },
] as const;

export type EraId = (typeof ERAS)[number]["id"];
