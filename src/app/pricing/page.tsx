import type { Metadata } from "next";
import Link from "next/link";
import { UpgradeButtons } from "@/components/account/upgrade-buttons";
import { getViewer } from "@/lib/auth";

export const metadata: Metadata = { title: "Pro" };

const FREE = [
  "One daily puzzle, five rounds",
  "Every decade from 1970 to today",
  "Daily leaderboard and streaks",
  "Rewarded hints, with ads",
];

const PRO = [
  "Unlimited Arcade play",
  "Survival mode, where the window keeps shrinking",
  "Era packs: pick the decade you want to be tested on",
  "Real-time 1v1 duels",
  "Detailed stats and decade analytics",
  "No ads anywhere, plus a Pro badge on the leaderboard",
];

export default async function PricingPage({ searchParams }: PageProps<"/pricing">) {
  const params = await searchParams;
  const cancelled = params.checkout === "cancelled";
  const viewer = await getViewer();
  const needsAccount = viewer.userId === null || viewer.isAnonymous;

  return (
    <div className="pt-10">
      <div className="animate-rise-in text-center">
        <p className="eyebrow justify-center">Pro</p>
        <h1 className="heading-gradient mt-3 text-4xl font-bold sm:text-5xl">
          Play as much as you remember
        </h1>
        <p className="mx-auto mt-3 max-w-lg text-sm text-muted">
          The daily puzzle stays free forever. Pro is for when five rounds is not enough.
        </p>
      </div>

      {cancelled && (
        <p className="mx-auto mt-6 max-w-md rounded-xl border border-line bg-raised px-4 py-3 text-center text-sm text-muted">
          Checkout cancelled. Nothing was charged.
        </p>
      )}

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <section className="card card-hover animate-rise-in p-6">
          <h2 className="font-display text-xl font-semibold">Free</h2>
          <p className="tabular mt-1 text-3xl font-semibold">$0</p>
          <ul className="mt-5 space-y-2 text-sm text-muted">
            {FREE.map((line) => (
              <li key={line} className="flex gap-2">
                <span className="text-hit">&#10003;</span>
                {line}
              </li>
            ))}
          </ul>
          <Link
            href="/"
            className="mt-6 block rounded-xl border border-line py-2.5 text-center text-sm font-semibold transition hover:border-brand hover:shadow-[0_0_16px_-6px_var(--color-brand)]"
          >
            Play today&apos;s puzzle
          </Link>
        </section>

        <section
          className="card glow-amber animate-rise-in relative overflow-hidden border-amber/40 p-6"
          style={{ animationDelay: "100ms" }}
        >
          <div
            className="animate-glow-pulse pointer-events-none absolute -top-24 right-0 h-64 w-64 rounded-full"
            style={{ background: "radial-gradient(circle, var(--color-amber)33, transparent 70%)" }}
            aria-hidden
          />
          <div className="relative flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-amber">Pro</h2>
            <span className="rounded bg-amber/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber shadow-[0_0_12px_-4px_var(--color-amber)]">
              Best value yearly
            </span>
          </div>
          <p className="tabular relative mt-1 text-3xl font-semibold">
            $3.99
            <span className="text-base font-normal text-muted"> / month</span>
          </p>
          <p className="relative text-sm text-muted">
            or $29.99 a year, which works out at $2.50 a month
          </p>

          <ul className="relative mt-5 space-y-2 text-sm text-muted">
            {PRO.map((line) => (
              <li key={line} className="flex gap-2">
                <span className="text-amber">&#10003;</span>
                {line}
              </li>
            ))}
          </ul>

          <div className="relative mt-6">
            {viewer.isPro ? (
              <p className="rounded-xl border border-hit/40 bg-hit/10 px-4 py-2.5 text-center text-sm text-hit">
                You are already on Pro.
              </p>
            ) : needsAccount ? (
              <Link
                href="/login?next=%2Fpricing"
                className="btn-shine relative block overflow-hidden rounded-xl bg-gradient-to-r from-amber to-amber/80 py-2.5 text-center text-sm font-semibold text-ink shadow-[0_8px_24px_-10px_var(--color-amber)] transition-transform hover:-translate-y-0.5"
              >
                Create an account to subscribe
              </Link>
            ) : (
              <UpgradeButtons />
            )}
          </div>
        </section>
      </div>

      <p className="mx-auto mt-8 max-w-lg text-center text-xs text-muted">
        Cancel any time from your account. Pro stays active until the end of the period you have
        already paid for.
      </p>
    </div>
  );
}
