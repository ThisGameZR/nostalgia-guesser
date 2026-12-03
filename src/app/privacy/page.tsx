import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <article className="prose-legal mx-auto max-w-2xl space-y-6 pt-10 text-sm leading-relaxed text-muted">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-brand">Legal</p>
        <h1 className="mt-2 text-3xl font-semibold text-text">Privacy policy</h1>
        <p className="mt-2 text-xs">Last updated: 23 September 2026</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">What we collect</h2>
        <p>
          When you play as a guest we create an anonymous account so your streak and score can
          survive a browser refresh. If you add an email to sign in, we store that address, your
          display name, username, theme preference, game history, and (if you subscribe) billing
          records linked through Stripe.
        </p>
        <p>
          Community submissions include the image you upload, the source URL, licence details, and
          any notes you leave for moderators.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">How we use it</h2>
        <p>
          We use this data to run the game, keep leaderboards honest, process payments, moderate
          submissions, and improve the product. We do not sell personal data.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">Processors</h2>
        <p>
          The game runs on our own servers; the database and image storage are hosted by Supabase.
          Payments run on Stripe. If you enable analytics via Plausible, that service receives
          privacy-friendly page views without cookies.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">Retention and control</h2>
        <p>
          You can update your profile from the account page. To delete your account and associated
          game data, email the address on the{" "}
          <Link href="/terms" className="text-brand underline underline-offset-2">
            terms
          </Link>{" "}
          page and we will remove it within a reasonable time, except where we must keep records for
          accounting or abuse prevention.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">Children</h2>
        <p>
          NostalgiaGuessr is not directed at children under 13. If you believe we have collected
          data from a child, contact us and we will delete it.
        </p>
      </section>
    </article>
  );
}
