import Link from "next/link";
import { getViewer } from "@/lib/auth";

export async function SiteHeader() {
  const viewer = await getViewer();
  const signedIn = viewer.userId !== null && !viewer.isAnonymous;

  return (
    <header className="sticky top-0 z-40 border-b border-line/60 bg-ink/70 backdrop-blur-xl">
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-brand to-transparent opacity-70"
        aria-hidden
      />
      <div className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="group flex items-center gap-2 font-display text-lg font-semibold transition hover:opacity-90"
        >
          <span
            aria-hidden
            className="animate-glow-pulse text-brand drop-shadow-[0_0_10px_var(--color-brand)] transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6"
          >
            &#9647;&#9646;&#9647;
          </span>
          <span className="heading-gradient">NostalgiaGuessr</span>
        </Link>

        <nav className="ml-auto flex items-center gap-1 text-sm">
          <HeaderLink href="/leaderboard">Leaderboard</HeaderLink>
          {viewer.isPro ? (
            <>
              <HeaderLink href="/arcade">Arcade</HeaderLink>
              <HeaderLink href="/survival" className="hidden sm:block">
                Survival
              </HeaderLink>
              <HeaderLink href="/duel" className="hidden sm:block">
                Duel
              </HeaderLink>
            </>
          ) : (
            <Link
              href="/pricing"
              className="relative rounded-lg px-3 py-1.5 font-semibold text-amber transition hover:bg-amber/10"
            >
              Go Pro
            </Link>
          )}
          {viewer.isAdmin && <HeaderLink href="/admin">Admin</HeaderLink>}
          {signedIn ? (
            <Link
              href="/account"
              className="rounded-lg border border-line px-3 py-1.5 transition hover:border-brand hover:shadow-[0_0_16px_-4px_var(--color-brand)]"
            >
              {viewer.profile?.display_name ?? "Account"}
            </Link>
          ) : (
            <Link
              href="/login"
              className="rounded-lg border border-line px-3 py-1.5 transition hover:border-brand hover:shadow-[0_0_16px_-4px_var(--color-brand)]"
            >
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

function HeaderLink({
  href,
  className = "",
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`group relative rounded-lg px-3 py-1.5 text-muted transition hover:text-text ${className}`}
    >
      {children}
      <span className="pointer-events-none absolute inset-x-3 -bottom-px h-0.5 origin-center scale-x-0 rounded-full bg-gradient-to-r from-brand to-cyan transition-transform duration-200 group-hover:scale-x-100" />
    </Link>
  );
}
