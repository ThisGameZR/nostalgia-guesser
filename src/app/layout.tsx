import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Space_Grotesk } from "next/font/google";
import Link from "next/link";
import { Analytics } from "@/components/analytics";
import { SiteHeader } from "@/components/site-header";
import { getViewer } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.appUrl),
  title: {
    default: "NostalgiaGuessr — pin the year, take the risk",
    template: "%s · NostalgiaGuessr",
  },
  description:
    "A daily trivia game about cultural memory. Slide a year range around each nostalgic item: the narrower your guess, the bigger the score, but miss and you bust.",
  openGraph: {
    type: "website",
    siteName: "NostalgiaGuessr",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#0a0912",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const viewer = await getViewer();

  return (
    <html
      lang="en"
      data-theme={viewer.profile?.theme ?? "default"}
      className={`${geistSans.variable} ${geistMono.variable} ${spaceGrotesk.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <div className="aurora-field" aria-hidden>
          <div
            className="aurora-blob h-[42rem] w-[42rem] -translate-x-1/3 -translate-y-1/3 bg-brand/30"
            style={{ top: 0, left: "20%" }}
          />
          <div
            className="aurora-blob h-[36rem] w-[36rem] bg-cyan/20"
            style={{ top: "10%", right: "-10%" }}
          />
          <div
            className="aurora-blob h-[30rem] w-[30rem] bg-brand-2/20"
            style={{ bottom: "-10%", left: "-5%" }}
          />
        </div>

        <Analytics />
        <SiteHeader />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 sm:px-6">{children}</main>
        <footer className="relative border-t border-line/60 px-4 py-8 text-center text-xs text-muted">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/50 to-transparent"
            aria-hidden
          />
          <nav className="flex flex-wrap justify-center gap-x-5 gap-y-1.5">
            <Link href="/leaderboard" className="transition hover:text-brand">
              Leaderboard
            </Link>
            <Link href="/pricing" className="transition hover:text-brand">
              Pro
            </Link>
            <Link href="/submit" className="transition hover:text-brand">
              Suggest an item
            </Link>
            <Link href="/privacy" className="transition hover:text-brand">
              Privacy
            </Link>
            <Link href="/terms" className="transition hover:text-brand">
              Terms
            </Link>
          </nav>
          <p className="mt-3">Item photography is used under the licence noted on each round.</p>
        </footer>
      </body>
    </html>
  );
}
