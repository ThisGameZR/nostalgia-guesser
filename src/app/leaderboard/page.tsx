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
          <p className="eyebrow">Leaderboard</p>
          <h1 className="heading-gradient mt-2 text-3xl font-bold">
            Puzzle #{puzzleNumberFor(date)}
          </h1>
          <p className="mt-1 text-sm text-muted">{date}</p>
        </div>
        <div className="flex gap-2 text-sm">
          <Link
            href={`/leaderboard?date=${shiftDate(date, -1)}`}
            className="rounded-lg border border-line px-3 py-1.5 transition hover:border-brand hover:shadow-[0_0_16px_-6px_var(--color-brand)]"
          >
            Previous day
          </Link>
          <Link
            href={`/leaderboard?date=${shiftDate(date, 1)}`}
            className="rounded-lg border border-line px-3 py-1.5 transition hover:border-brand hover:shadow-[0_0_16px_-6px_var(--color-brand)]"
          >
            Next day
          </Link>
        </div>
      </div>

      {board.length === 0 ? (
        <div className="card mt-6 p-8 text-center">
          <p className="font-medium">Nobody has finished this one yet.</p>
          <p className="mt-1 text-sm text-muted">Be the first name on the board.</p>
          <Link
            href="/"
            className="btn-shine relative mt-4 inline-block overflow-hidden rounded-xl bg-gradient-to-r from-brand to-brand-2 px-4 py-2 text-sm font-semibold text-white shadow-[0_8px_24px_-10px_var(--color-brand)]"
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

const RANK_STYLES: Record<number, { medal: string; ring: string }> = {
  1: { medal: "\u{1F947}", ring: "border-amber/60 shadow-[0_0_24px_-10px_var(--color-amber)]" },
  2: { medal: "\u{1F948}", ring: "border-line shadow-[0_0_18px_-10px_var(--color-text)]" },
  3: { medal: "\u{1F949}", ring: "border-brand/40 shadow-[0_0_18px_-10px_var(--color-brand)]" },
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
        highlight ? "border-brand/60 bg-brand/5" : rankStyle ? rankStyle.ring : ""
      }`}
      style={{ animationDelay: `${delay}ms` }}
    >
      <span className="tabular w-10 shrink-0 text-sm text-muted">
        {rankStyle ? <span className="text-lg">{rankStyle.medal}</span> : `#${row.rank}`}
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
        <p className="tabular font-semibold text-cyan">{row.score.toLocaleString()}</p>
        <p className="text-[11px] text-muted">of {MAX_DAILY_SCORE.toLocaleString()}</p>
      </div>
    </li>
  );
}
