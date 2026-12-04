import Link from "next/link";

type Placement = "under-board" | "results" | "leaderboard";

/**
 * Provider-agnostic ad surface. Real networks need an approved account and live
 * traffic, so until one is configured the inventory is used for the Pro upsell
 * rather than left as dead space.
 */
export function AdSlot({
  placement,
  className = "",
}: {
  placement: Placement;
  className?: string;
}) {
  const provider = process.env.NEXT_PUBLIC_AD_PROVIDER ?? "none";

  if (provider !== "none") {
    return (
      <div
        className={`min-h-[90px] ${className}`}
        data-ad-placement={placement}
        aria-label="Advertisement"
        role="complementary"
      />
    );
  }

  return (
    <aside
      className={`card flex items-center justify-between gap-4 px-4 py-3 text-sm ${className}`}
      aria-label="Advertisement"
    >
      <p className="text-muted">
        Ads help keep the daily puzzle free.{" "}
        <span className="text-text">Pro removes them entirely.</span>
      </p>
      <Link
        href="/pricing"
        className="shrink-0 rounded-md border border-amber/50 px-3 py-1.5 text-xs font-semibold text-amber transition hover:bg-amber/10"
      >
        Go Pro
      </Link>
    </aside>
  );
}
