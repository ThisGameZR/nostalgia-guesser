import Link from "next/link";

export function ProGate({ mode, blurb }: { mode: string; blurb: string }) {
  return (
    <div className="card glow-amber animate-pop-in relative mt-10 overflow-hidden p-8 text-center">
      <span className="relative inline-flex items-center gap-1 rounded bg-amber/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber">
        Pro only
      </span>
      <h1 className="relative mt-4 text-3xl font-semibold sm:text-4xl sm:text-4xl">{mode}</h1>
      <p className="relative mx-auto mt-2 max-w-md text-sm text-muted">{blurb}</p>
      <div className="relative mt-6 flex justify-center gap-3">
        <Link
          href="/pricing"
          className="relative rounded-md bg-amber px-5 py-2.5 text-sm font-semibold text-ink transition-transform hover:-translate-y-0.5"
        >
          See Pro
        </Link>
        <Link
          href="/"
          className="rounded-md border border-line px-5 py-2.5 text-sm font-semibold transition hover:border-amber/60"
        >
          Play the daily
        </Link>
      </div>
    </div>
  );
}
