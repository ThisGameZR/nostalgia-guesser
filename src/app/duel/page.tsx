import type { Metadata } from "next";
import { DuelBoard } from "@/components/game/duel-board";
import { ProGate } from "@/components/game/pro-gate";
import { getViewer } from "@/lib/auth";

export const metadata: Metadata = { title: "Duel" };

export default async function DuelPage() {
  const viewer = await getViewer();

  if (!viewer.isPro) {
    return (
      <ProGate
        mode="1v1 Duels"
        blurb="Five rounds, thirty seconds each, head to head against another player. Neither of you sees the other's range until the round closes."
      />
    );
  }

  return (
    <div className="animate-rise-in pt-8">
      <p className="eyebrow">Duel</p>
      <h1 className="heading-gradient mt-2 text-3xl font-bold">Head to head</h1>
      <p className="mt-2 max-w-xl text-sm text-muted">
        Thirty seconds a round. Let the clock run out and you score nothing for it.
      </p>

      <DuelBoard userId={viewer.userId!} />
    </div>
  );
}
