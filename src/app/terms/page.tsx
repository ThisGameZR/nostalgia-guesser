import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <article className="prose-legal mx-auto max-w-2xl space-y-6 pt-10 text-sm leading-relaxed text-muted">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-brand">Legal</p>
        <h1 className="mt-2 text-3xl font-semibold text-text">Terms of use</h1>
        <p className="mt-2 text-xs">Last updated: 13 August 2026</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">The game</h2>
        <p>
          NostalgiaGuessr is a daily trivia product. The free tier includes one daily puzzle. Pro
          features, including Arcade, Survival, duels, and ad-free play, require an active
          subscription or the purchase described on the pricing page.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">Accounts and fair play</h2>
        <p>
          Scoring is server-authoritative. Automating play, exploiting bugs, or manipulating
          leaderboards may get a score wiped or an account suspended. Guest progress is tied to the
          anonymous session on your device until you link an email.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">Payments</h2>
        <p>
          Subscriptions and one-off purchases are processed by Stripe. Cancel anytime from the
          billing portal; Pro remains active through the period you have already paid for. Streak
          repairs and theme packs are consumable or cosmetic and are not refundable once delivered,
          except where required by law.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">Community submissions</h2>
        <p>
          By submitting an item you confirm you have the right to share the image under the licence
          you declare, that the release year is accurate to the best of your knowledge, and that we
          may publish the item (with attribution) in the game if approved. We may reject or remove
          submissions at our discretion.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">Content licences</h2>
        <p>
          Item photography is used under the licence shown on each round. Third-party trademarks and
          product names appear for identification and commentary; no affiliation is implied.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-text">Disclaimer</h2>
        <p>
          The service is provided as-is. We aim for uptime and accurate years, but we do not
          guarantee uninterrupted access or that every item year is definitive.
        </p>
      </section>

      <p>
        Questions? Reach out via the contact details you publish with the live site, and see the{" "}
        <Link href="/privacy" className="text-brand underline underline-offset-2">
          privacy policy
        </Link>{" "}
        for how data is handled.
      </p>
    </article>
  );
}
