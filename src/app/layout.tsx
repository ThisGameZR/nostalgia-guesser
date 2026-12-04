import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Fraunces } from "next/font/google";
import Link from "next/link";
import { Analytics } from "@/components/analytics";
import { SiteHeader } from "@/components/site-header";
import { getViewer } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.appUrl),
  title: {
    default: "NostalgiaGuessr: pin the year, take the risk",
    template: "%s · NostalgiaGuessr",
  },
  description:
    "A daily trivia game about cultural memory. Slide a year range around each nostalgic item: the narrower your guess, the bigger the score, but miss and you bust.",
  openGraph: {
    type: "website",
    siteName: "NostalgiaGuessr",
    images: [{ url: "/og/daily", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", images: ["/og/daily"] },
};

export const viewport: Viewport = {
  themeColor: "#15110d",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const viewer = await getViewer();

  return (
    <html
      lang="en"
      data-theme={viewer.profile?.theme ?? "default"}
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only z-50 rounded bg-paper px-3 py-2 text-sm font-semibold text-paper-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        >
          Skip to the game
        </a>
        <Analytics />
        <SiteHeader />
        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 sm:px-6">{children}</main>
        <footer className="relative border-t border-line px-4 py-8 text-center text-xs text-muted">
          <nav className="flex flex-wrap justify-center gap-x-5 gap-y-1.5">
            <Link href="/leaderboard" className="transition hover:text-text hover:underline">
              Leaderboard
            </Link>
            <Link href="/pricing" className="transition hover:text-text hover:underline">
              Pro
            </Link>
            <Link href="/submit" className="transition hover:text-text hover:underline">
              Suggest an item
            </Link>
            <Link href="/privacy" className="transition hover:text-text hover:underline">
              Privacy
            </Link>
            <Link href="/terms" className="transition hover:text-text hover:underline">
              Terms
            </Link>
          </nav>
          <p className="mt-3">Item photography is used under the licence noted on each round.</p>
        </footer>
      </body>
    </html>
  );
}
