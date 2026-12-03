"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api/client";
import { startCheckout } from "@/lib/stripe/checkout";

export function StreakRepair({ credits }: { credits: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act() {
    setBusy(true);
    setError(null);

    try {
      if (credits > 0) {
        const response = await apiFetch("/streaks/repair", { method: "POST" });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}) as { error?: string });
          throw new Error(body.error ?? "Could not repair the streak.");
        }
        router.refresh();
      } else {
        await startCheckout({ sku: "streak_repair" });
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shrink-0 text-right">
      <Button variant="amber" onClick={act} disabled={busy}>
        {credits > 0 ? `Use a repair (${credits} left)` : "Repair streak — $0.99"}
      </Button>
      {error && <p className="mt-1 text-xs text-bust">{error}</p>}
    </div>
  );
}
