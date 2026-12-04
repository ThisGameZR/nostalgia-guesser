import type { Metadata } from "next";
import Link from "next/link";
import { AdSlot } from "@/components/ads/ad-slot";
import { apiJson } from "@/lib/api/server";
import { getViewer } from "@/lib/auth";
import { MAX_DAILY_SCORE } from "@/lib/game/constants";
import { isValidDateKey, puzzleNumberFor, toDateKey } from "@/lib/game/dates";

export const metadata: Metadata = { title: "Leaderboard" };

type Row = {
  rank: number;
  user_id: string;
  username: string | null;
  display_name: string;
  score: number;
  bullseyes: number;
  busts: number;
  is_pro: boolean;
};

function shiftDate(dateKey: string, days: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return toDateKey(new Date(year, month - 1, day + days));
}

export default async function LeaderboardPage({ searchParams }: PageProps<"/leaderboard">) {
  const params = await searchParams;
  const requested = Array.isArray(params.date) ? params.date[0] : params.date;
  const date = requested && isValidDateKey(requested) ? requested : toDateKey(new Date());

  const viewer = await getViewer();

  const [board, own] = await Promise.all([
    apiJson<Row[]>(`/leaderboard?date=${date}&limit=100`),
    viewer.userId
      ? apiJson<Row | null>(`/leaderboard?date=${date}&user_id=${viewer.userId}`).catch(() => null)
      : Promise.resolve(null),
  ]);
  const inTop = own !== null && board.some((row) => row.user_id === own.user_id);

  return (
    <div className="pt-8">
      <div className="animate-rise-in flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold sm:text-4xl">Leaderboard</h1>
          <p className="tabular mt-1 text-sm text-muted">
            Puzzle #{puzzleNumberFor(date)} &middot; {date}
          </p>
        </div>
        <div className="flex gap-2 text-sm">
          <Link
            href={`/leaderboard?date=${shiftDate(date, -1)}`}
            className="rounded-md border border-line px-3 py-2.5 transition hover:border-amber/60"
          >
            Previous day
          </Link>
          <Link
            href={`/leaderboard?date=${shiftDate(date, 1)}`}
            className="rounded-md border border-line px-3 py-2.5 transition hover:border-amber/60"
          >
            Next day
          </Link>
        </div>
      </div>

      {board.length === 0 ? (
        <div className="card mt-6 p-8 text-center">
          <p className="font-display text-xl">The board is empty.</p>
          <p className="mt-1 text-sm text-muted">Nobody has filed a result for this puzzle yet. Yours could be the first.</p>
          <Link
            href="/"
            className="btn-solid relative mt-4 inline-block rounded-md px-4 py-2.5 text-sm font-semibold"
          >
            Play today&apos;s puzzle
          </Link>
        </div>
      ) : (
        <ol className="mt-6 space-y-1.5">
          {board.map((row, index) => (
            <LeaderboardRow
              key={row.user_id}
              row={row}
              highlight={row.user_id === viewer.userId}
              delay={Math.min(index, 8) * 40}
            />
          ))}
        </ol>
      )}

      {own && !inTop && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs uppercase tracking-wider text-muted">Your placing</p>
          <LeaderboardRow row={own} highlight delay={0} />
        </div>
      )}

      {!viewer.isPro && <AdSlot placement="leaderboard" className="mt-6" />}
    </div>
  );
}

const RANK_STYLES: Record<number, string> = {
  1: "border-amber/70 bg-amber/5",
  2: "border-text/30",
  3: "border-brand/50",
};

function LeaderboardRow({
  row,
  highlight,
  delay,
}: {
  row: Row;
  highlight: boolean;
  delay: number;
}) {
  const rankStyle = RANK_STYLES[row.rank];

  return (
    <li
      className={`card card-hover animate-rise-in flex items-center gap-4 px-4 py-3 ${
        highlight ? "border-brand/70 bg-brand/10" : (rankStyle ?? "")
      }`}
      style={{ animationDelay: `${delay}ms` }}
    >
      <span
        className={`w-10 shrink-0 font-display text-2xl italic ${row.rank === 1 ? "text-amber" : "text-muted"}`}
      >
        {row.rank}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {row.display_name}
          {row.is_pro && (
            <span className="ml-2 rounded bg-amber/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber">
              Pro
            </span>
          )}
        </p>
        <p className="text-xs text-muted">
          {row.bullseyes} bullseye{row.bullseyes === 1 ? "" : "s"} &middot; {row.busts} bust
          {row.busts === 1 ? "" : "s"}
        </p>
      </div>
      <div className="text-right">
        <p className="tabular font-semibold text-amber">{row.score.toLocaleString()}</p>
        <p className="text-[11px] text-muted">of {MAX_DAILY_SCORE.toLocaleString()}</p>
      </div>
    </li>
  );
}
