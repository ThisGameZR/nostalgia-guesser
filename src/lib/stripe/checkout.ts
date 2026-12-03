import { apiFetch } from "@/lib/api/client";
import type { Sku } from "./plans";

/** Starts a Checkout session and hands the browser over to Stripe. */
export async function startCheckout({ sku }: { sku: Sku }) {
  const response = await apiFetch("/billing/checkout", {
    method: "POST",
    body: JSON.stringify({ sku }),
  });

  const payload = (await response.json()) as { url?: string; error?: string };

  if (!response.ok || !payload.url) {
    throw new Error(payload.error ?? "Could not start checkout.");
  }

  window.location.href = payload.url;
}

export async function openBillingPortal() {
  const response = await apiFetch("/billing/portal", { method: "POST" });
  const payload = (await response.json()) as { url?: string; error?: string };

  if (!response.ok || !payload.url) {
    throw new Error(payload.error ?? "Could not open the billing portal.");
  }

  window.location.href = payload.url;
}
