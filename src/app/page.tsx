import type { Metadata } from "next";
import { GameBoard } from "@/components/game/game-board";
import { apiJson } from "@/lib/api/server";
import { getViewer } from "@/lib/auth";
import { puzzleNumberFor, toDateKey } from "@/lib/game/dates";

export async function generateMetadata(): Promise<Metadata> {
  // Crawlers have no local date, so the unfurl card uses the server's date.
  const puzzleNumber = puzzleNumberFor(toDateKey(new Date()));
  const image = { url: `/og/${puzzleNumber}`, width: 1200, height: 630 };

  return {
    title: `NostalgiaGuessr #${puzzleNumber}`,
    openGraph: { images: [image] },
    twitter: { images: [image.url] },
  };
}

export default async function DailyPage() {
  const viewer = await getViewer();
  let streak: number | null = null;

  if (viewer.userId) {
    const data = await apiJson<{ current_streak: number }>("/streaks/me").catch(() => null);
    streak = data?.current_streak ?? null;
  }

  return (
    <div className="pt-8">
      <div className="animate-rise-in flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Daily Rush</p>
          <h1 className="heading-gradient mt-2 text-4xl font-bold sm:text-5xl">
            Five items. Five windows of time.
          </h1>
          <p className="mt-3 max-w-xl text-sm text-muted">
            Drag both ends of the slider to the years you think it landed between. Narrow your
            window for more points, but if the answer falls outside it you score nothing.
          </p>
        </div>

        {streak !== null && streak > 0 && (
          <div className="card glow-amber animate-scale-in px-4 py-2 text-center">
            <p className="tabular animate-glow-pulse text-2xl font-semibold text-amber">
              {streak}&#128293;
            </p>
            <p className="text-[11px] uppercase tracking-wider text-muted">day streak</p>
          </div>
        )}
      </div>

      <GameBoard mode="daily" isPro={viewer.isPro} streak={streak} />
    </div>
  );
}
