import type { Metadata } from "next";
import Link from "next/link";
import { GameBoard } from "@/components/game/game-board";
import { ProGate } from "@/components/game/pro-gate";
import { getViewer } from "@/lib/auth";
import { ERAS } from "@/lib/game/constants";

export const metadata: Metadata = { title: "Arcade" };

export default async function ArcadePage({ searchParams }: PageProps<"/arcade">) {
  const viewer = await getViewer();

  if (!viewer.isPro) {
    return (
      <ProGate
        mode="Arcade"
        blurb="Ten fresh rounds whenever you want them, with no daily limit. Filter by era to drill the decades you keep getting wrong."
      />
    );
  }

  const params = await searchParams;
  const requested = Array.isArray(params.era) ? params.era[0] : params.era;
  const era = ERAS.find((entry) => entry.id === requested)?.id ?? null;

  return (
    <div className="animate-rise-in pt-8">
      <h1 className="text-3xl font-semibold sm:text-4xl">Ten rounds, any time</h1>

      <nav className="mt-4 flex flex-wrap gap-2" aria-label="Era pack">
        <EraChip href="/arcade" label="All eras" active={era === null} />
        {ERAS.map((entry) => (
          <EraChip
            key={entry.id}
            href={`/arcade?era=${entry.id}`}
            label={entry.label}
            active={era === entry.id}
          />
        ))}
      </nav>

      {/* Remounts on era change so a new session starts with the new pack. */}
      <GameBoard key={era ?? "all"} mode="arcade" era={era} isPro />
    </div>
  );
}

function EraChip({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={`rounded-md border px-3.5 py-1.5 text-sm transition-all duration-200 ${
        active
          ? "border-amber bg-amber/10 text-text"
          : "border-line text-muted hover:border-amber/50 hover:text-text"
      }`}
    >
      {label}
    </Link>
  );
}
