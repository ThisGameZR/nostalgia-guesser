import type { Metadata } from "next";
import Link from "next/link";
import { StreakRepair } from "@/components/account/streak-repair";
import { apiJson } from "@/lib/api/server";
import { getViewer } from "@/lib/auth";

export const metadata: Metadata = { title: "Your stats" };

type PlayerStats = {
  games_played: number;
  total_score: number;
  best_score: number;
  average_score: number;
  bullseyes: number;
  busts: number;
  current_streak: number | null;
  longest_streak: number | null;
  repairable_streak: number | null;
  repair_credits: number;
  accuracy_by_decade: Record<string, { rounds: number; hits: number; avg_score: number }>;
};

export default async function StatsPage() {
  const viewer = await getViewer();
  const stats = await apiJson<PlayerStats>("/stats");

  const decades = Object.entries(stats.accuracy_by_decade ?? {}).sort(
    ([a], [b]) => Number(a) - Number(b),
  );

  return (
    <div className="animate-rise-in space-y-6 pt-8">
      <div>
        <p className="eyebrow">Your record</p>
        <h1 className="heading-gradient mt-2 text-3xl font-bold">Cultural memory, measured</h1>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Current streak" value={stats.current_streak ?? 0} accent />
        <Stat label="Longest streak" value={stats.longest_streak ?? 0} />
        <Stat label="Puzzles played" value={stats.games_played} />
        <Stat label="Average score" value={stats.average_score} />
        <Stat label="Best score" value={stats.best_score} />
        <Stat label="Bullseyes" value={stats.bullseyes} />
        <Stat label="Busts" value={stats.busts} />
        <Stat label="Lifetime points" value={stats.total_score} />
      </div>

      {(stats.repairable_streak ?? 0) > 0 && (
        <div className="card flex flex-col gap-3 border-amber/40 bg-amber/5 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-amber">
              A {stats.repairable_streak} day streak is waiting to be rescued
            </p>
            <p className="mt-1 text-sm text-muted">
              Repairing reattaches it to your current run.
            </p>
          </div>
          <StreakRepair credits={stats.repair_credits} />
        </div>
      )}

      <section className="card p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display font-semibold">Accuracy by decade</h2>
          {!viewer.isPro && (
            <span className="rounded bg-amber/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber">
              Pro
            </span>
          )}
        </div>

        {!viewer.isPro ? (
          <div className="mt-4 text-sm text-muted">
            <p>
              Pro shows which eras you actually know and which ones you keep guessing wide on.
            </p>
            <Link
              href="/pricing"
              className="mt-3 inline-block rounded-xl bg-amber px-4 py-2 text-sm font-semibold text-ink"
            >
              Unlock detailed stats
            </Link>
          </div>
        ) : decades.length === 0 ? (
          <p className="mt-4 text-sm text-muted">Play a few rounds and this fills in.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {decades.map(([decade, value]) => {
              const rate = value.rounds === 0 ? 0 : Math.round((value.hits / value.rounds) * 100);
              return (
                <li key={decade} className="flex items-center gap-3 text-sm">
                  <span className="tabular w-14 shrink-0 text-muted">{decade}s</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-raised">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand to-cyan"
                      style={{ width: `${rate}%` }}
                    />
                  </div>
                  <span className="tabular w-24 shrink-0 text-right text-xs text-muted">
                    {rate}% of {value.rounds}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, accent = false }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className={`card card-hover p-4 ${accent ? "glow-amber" : ""}`}>
      <p
        className={`tabular text-2xl font-semibold ${accent ? "animate-glow-pulse text-amber" : ""}`}
      >
        {value.toLocaleString()}
      </p>
      <p className="mt-0.5 text-xs text-muted">{label}</p>
    </div>
  );
}
