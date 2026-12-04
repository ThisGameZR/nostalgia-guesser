import Link from "next/link";
import { getViewer } from "@/lib/auth";

/** A film frame with a notch cut in each corner, drawn once and reused as the mark. */
function FrameMark() {
  return (
    <svg viewBox="0 0 28 22" width="28" height="22" aria-hidden className="text-amber">
      <rect x="1.5" y="1.5" width="25" height="19" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="6" y="6" width="16" height="10" fill="currentColor" opacity="0.9" />
      <path d="M9 14l3-3 2 2 3-4 3 5z" fill="var(--color-ink)" />
    </svg>
  );
}

export async function SiteHeader() {
  const viewer = await getViewer();
  const signedIn = viewer.userId !== null && !viewer.isAnonymous;

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-5xl items-center gap-2 sm:gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="group flex items-center gap-2.5 transition hover:opacity-90">
          <span className="transition-transform duration-300 group-hover:-rotate-3">
            <FrameMark />
          </span>
          <span className="font-display text-lg font-semibold tracking-tight sm:text-xl">
            Nostalgia<span className="italic text-amber">Guessr</span>
          </span>
        </Link>

        <nav className="ml-auto flex items-center gap-0.5 text-sm" aria-label="Main">
          <HeaderLink href="/leaderboard" className="hidden sm:block">
            Leaderboard
          </HeaderLink>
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
              className="whitespace-nowrap rounded-md px-3 py-2 font-semibold text-amber transition hover:bg-amber/10"
            >
              Go Pro
            </Link>
          )}
          {viewer.isAdmin && <HeaderLink href="/admin">Admin</HeaderLink>}
          <Link
            href={signedIn ? "/account" : "/login"}
            className="ml-1 max-w-28 truncate rounded-md border border-line px-3 py-2 transition hover:border-amber/60"
          >
            {signedIn ? (viewer.profile?.display_name ?? "Account") : "Sign in"}
          </Link>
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
      className={`rounded-md px-3 py-2 text-muted transition hover:text-text hover:underline hover:decoration-amber hover:underline-offset-8 ${className}`}
    >
      {children}
    </Link>
  );
}
