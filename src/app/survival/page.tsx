import type { Metadata } from "next";
import { GameBoard } from "@/components/game/game-board";
import { ProGate } from "@/components/game/pro-gate";
import { getViewer } from "@/lib/auth";
import { SURVIVAL_START_WIDTH, SURVIVAL_WIDTH_STEP } from "@/lib/game/constants";

export const metadata: Metadata = { title: "Survival" };

export default async function SurvivalPage() {
  const viewer = await getViewer();

  if (!viewer.isPro) {
    return (
      <ProGate
        mode="Survival"
        blurb="Bust or bank. Every round you survive tightens the window you are allowed to pick, until one year is all you get."
      />
    );
  }

  return (
    <div className="animate-rise-in pt-8">
      <p className="eyebrow">Survival</p>
      <h1 className="heading-gradient mt-2 text-3xl font-bold">The window keeps closing</h1>
      <p className="mt-2 max-w-xl text-sm text-muted">
        You start with {SURVIVAL_START_WIDTH} years to play with. Every round you land, the
        ceiling drops by {SURVIVAL_WIDTH_STEP}. One miss ends the run.
      </p>

      <GameBoard mode="survival" isPro />
    </div>
  );
}
