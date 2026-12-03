import { MAX_DAILY_SCORE } from "./constants";
import { rangeWidth } from "./scoring";
import type { RoundResult } from "./types";

export type ShareVariant = "spoiler-free" | "detailed";

/**
 * Tile colour encodes how much risk the guess took, not just whether it landed,
 * which is what makes a shared grid worth reading.
 */
export function roundEmoji(result: RoundResult): string {
  if (result.bust) return "\u{1F7E5}";
  if (result.bullseye) return "\u{1F3AF}";

  const width = rangeWidth(result.start_year, result.end_year);
  if (width <= 3) return "\u{1F7E9}";
  if (width <= 8) return "\u{1F7E8}";
  return "\u{1F7E6}";
}

type ShareOptions = {
  puzzleNumber: number | null;
  results: RoundResult[];
  totalScore: number;
  variant?: ShareVariant;
  streak?: number | null;
  url?: string;
};

export function buildShareText({
  puzzleNumber,
  results,
  totalScore,
  variant = "spoiler-free",
  streak,
  url,
}: ShareOptions): string {
  const ordered = [...results].sort((a, b) => a.round_index - b.round_index);
  const heading = `\u{1F39A}\u{FE0F} NostalgiaGuessr${puzzleNumber ? ` #${puzzleNumber}` : ""}`;
  const lines: string[] = [heading];

  if (variant === "detailed") {
    for (const result of ordered) {
      const tag = result.bust ? "BUST!" : result.bullseye ? "BULLSEYE!" : `${result.score.toLocaleString()} pts`;
      lines.push(
        `${roundEmoji(result)} ${result.start_year}\u2013${result.end_year} (Target: ${result.target_year}) \u2014 ${tag}`,
      );
    }
  } else {
    // Default grid hides every target year. A share that spoils the puzzle stops
    // the person receiving it from playing, which kills the loop it exists for.
    lines.push(ordered.map(roundEmoji).join(""));

    const bullseyes = ordered.filter((r) => r.bullseye).length;
    const busts = ordered.filter((r) => r.bust).length;
    const summary: string[] = [];
    if (bullseyes > 0) summary.push(`${bullseyes} bullseye${bullseyes === 1 ? "" : "s"}`);
    if (busts > 0) summary.push(`${busts} bust${busts === 1 ? "" : "s"}`);
    if (summary.length > 0) lines.push(`\u{1F3AF} ${summary.join(" \u00B7 ")}`);
  }

  lines.push(`Total Score: ${totalScore.toLocaleString()} / ${MAX_DAILY_SCORE.toLocaleString()}`);

  if (streak && streak > 1) {
    lines.push(`\u{1F525} ${streak} day streak`);
  }
  if (url) {
    lines.push(url);
  }

  return lines.join("\n");
}
