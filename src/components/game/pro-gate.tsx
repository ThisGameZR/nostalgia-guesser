import Link from "next/link";

export function ProGate({ mode, blurb }: { mode: string; blurb: string }) {
  return (
    <div className="card glow-amber animate-pop-in relative mt-10 overflow-hidden p-8 text-center">
      <div
        className="animate-glow-pulse pointer-events-none absolute -top-20 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full"
        style={{ background: "radial-gradient(circle, var(--color-amber)33, transparent 70%)" }}
        aria-hidden
      />
      <span className="relative inline-flex items-center gap-1 rounded-full bg-amber/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber shadow-[0_0_16px_-4px_var(--color-amber)]">
        &#128274; Pro
      </span>
      <h1 className="heading-gradient relative mt-4 text-3xl font-bold sm:text-4xl">{mode}</h1>
      <p className="relative mx-auto mt-2 max-w-md text-sm text-muted">{blurb}</p>
      <div className="relative mt-6 flex justify-center gap-3">
        <Link
          href="/pricing"
          className="btn-shine relative overflow-hidden rounded-xl bg-gradient-to-r from-amber to-amber/80 px-5 py-2.5 text-sm font-semibold text-ink shadow-[0_8px_24px_-10px_var(--color-amber)] transition-transform hover:-translate-y-0.5"
        >
          See Pro
        </Link>
        <Link
          href="/"
          className="rounded-xl border border-line px-5 py-2.5 text-sm font-semibold transition hover:border-brand hover:shadow-[0_0_16px_-6px_var(--color-brand)]"
        >
          Play the daily
        </Link>
      </div>
    </div>
  );
}
