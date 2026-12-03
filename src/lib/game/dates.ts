import { PUZZLE_EPOCH } from "./constants";

const DAY_MS = 86_400_000;

export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** The player's local calendar date, which is what picks their puzzle. */
export function localDateKey(now: Date = new Date()): string {
  return toDateKey(now);
}

function parseDateKey(key: string): number {
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

export function puzzleNumberFor(dateKey: string): number {
  const days = Math.round((parseDateKey(dateKey) - parseDateKey(PUZZLE_EPOCH)) / DAY_MS);
  return days + 1;
}

export function dateKeyForPuzzleNumber(puzzleNumber: number): string {
  return toDateKey(new Date(parseDateKey(PUZZLE_EPOCH) + (puzzleNumber - 1) * DAY_MS));
}

export function isValidDateKey(key: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && !Number.isNaN(parseDateKey(key));
}

/**
 * Real timezones span UTC-12 to UTC+14, so any local date within a day of the
 * UTC date is legitimate. Anything further is a clock-shifted client trying to
 * read tomorrow's puzzle early.
 */
export function isPlausibleLocalDate(key: string, now: Date = new Date()): boolean {
  if (!isValidDateKey(key)) return false;
  const utcToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.abs(parseDateKey(key) - utcToday) <= DAY_MS;
}

/** Milliseconds until the player's local midnight, for the next-puzzle countdown. */
export function msUntilLocalMidnight(now: Date = new Date()): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return midnight.getTime() - now.getTime();
}
