"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { startCheckout } from "@/lib/stripe/checkout";
import type { Sku } from "@/lib/stripe/plans";

export function UpgradeButtons() {
  const [busy, setBusy] = useState<Sku | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function go(sku: Sku) {
    setBusy(sku);
    setError(null);
    try {
      await startCheckout({ sku });
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <Button
        variant="amber"
        className="w-full"
        disabled={busy !== null}
        onClick={() => go("pro_yearly")}
      >
        {busy === "pro_yearly" ? "Opening checkout..." : "Go Pro yearly — $29.99"}
      </Button>
      <Button
        variant="secondary"
        className="w-full"
        disabled={busy !== null}
        onClick={() => go("pro_monthly")}
      >
        {busy === "pro_monthly" ? "Opening checkout..." : "Monthly — $3.99"}
      </Button>
      {error && <p className="text-sm text-bust">{error}</p>}
    </div>
  );
}
