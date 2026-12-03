import type { Metadata } from "next";
import Link from "next/link";
import { BillingPanel } from "@/components/account/billing-panel";
import { ProfileForm } from "@/components/account/profile-form";
import { ThemePicker } from "@/components/account/theme-picker";
import { apiJson } from "@/lib/api/server";
import { getViewer } from "@/lib/auth";

type SubscriptionSummary = {
  status: string | null;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
  theme_packs: number;
};

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const params = await searchParams;
  const justSubscribed = params.checkout === "success";

  const viewer = await getViewer();
  const subscription = await apiJson<SubscriptionSummary>("/billing/me");

  return (
    <div className="animate-rise-in space-y-6 pt-8">
      <div>
        <p className="eyebrow">Account</p>
        <h1 className="heading-gradient mt-2 text-3xl font-bold">{viewer.profile?.display_name}</h1>
      </div>

      {justSubscribed && (
        <p className="rounded-xl border border-hit/40 bg-hit/10 px-4 py-3 text-sm text-hit">
          Payment received. If Pro features are still locked, give the webhook a few seconds and
          refresh.
        </p>
      )}

      <ProfileForm
        displayName={viewer.profile?.display_name ?? ""}
        username={viewer.profile?.username ?? ""}
      />

      <BillingPanel
        isPro={viewer.isPro}
        status={subscription?.status ?? null}
        cancelAtPeriodEnd={subscription?.cancel_at_period_end ?? false}
        currentPeriodEnd={subscription?.current_period_end ?? null}
      />

      <ThemePicker
        current={viewer.profile?.theme ?? "default"}
        unlocked={viewer.isPro || subscription.theme_packs > 0}
      />

      <div className="card card-hover flex items-center justify-between gap-4 p-5">
        <div className="text-sm">
          <p className="font-medium">Your stats</p>
          <p className="text-muted">Streaks, accuracy and decade breakdowns.</p>
        </div>
        <Link
          href="/stats"
          className="rounded-xl border border-line px-4 py-2 text-sm font-semibold transition hover:border-brand hover:shadow-[0_0_16px_-6px_var(--color-brand)]"
        >
          View stats
        </Link>
      </div>

      <form action="/auth/signout" method="post">
        <button
          type="submit"
          className="text-sm text-muted underline-offset-4 transition hover:text-bust hover:underline"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
