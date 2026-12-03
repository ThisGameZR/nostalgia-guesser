"use client";

import { useState } from "react";
import { UpgradeButtons } from "@/components/account/upgrade-buttons";
import { Button } from "@/components/ui/button";
import { openBillingPortal } from "@/lib/stripe/checkout";

type Props = {
  isPro: boolean;
  status: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
};

export function BillingPanel({ isPro, status, cancelAtPeriodEnd, currentPeriodEnd }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const renewal = currentPeriodEnd
    ? new Date(currentPeriodEnd).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;

  async function openPortal() {
    setBusy(true);
    setError(null);
    try {
      await openBillingPortal();
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="card space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display font-semibold">Subscription</h2>
        <span
          className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
            isPro ? "bg-amber/15 text-amber" : "bg-raised text-muted"
          }`}
        >
          {isPro ? "Pro" : "Free"}
        </span>
      </div>

      {isPro ? (
        <>
          <p className="text-sm text-muted">
            {cancelAtPeriodEnd
              ? `Cancelled. Pro stays active until ${renewal ?? "the end of the period"}.`
              : renewal
                ? `Renews on ${renewal}.`
                : "Active."}
            {status && status !== "active" && (
              <span className="ml-1 text-amber">Status: {status}.</span>
            )}
          </p>
          <Button variant="secondary" onClick={openPortal} disabled={busy}>
            {busy ? "Opening..." : "Manage billing"}
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">
            Unlock Arcade, Survival, era packs, duels and an ad-free board.
          </p>
          <UpgradeButtons />
        </>
      )}

      {error && <p className="text-sm text-bust">{error}</p>}
    </section>
  );
}
