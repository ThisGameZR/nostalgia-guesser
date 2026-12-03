import type { Metadata } from "next";
import Link from "next/link";
import { ReviewCard } from "@/components/admin/review-card";
import { apiJson } from "@/lib/api/server";

export const metadata: Metadata = { title: "Review queue" };

const TABS = ["pending", "approved", "rejected"] as const;
type Tab = (typeof TABS)[number];

type Submission = {
  id: string;
  name: string;
  blurb: string | null;
  target_year: number;
  image_url: string;
  source_url: string;
  category: string;
  license: string | null;
  attribution: string | null;
  notes: string | null;
  status: string;
  review_notes: string | null;
  created_at: string;
};

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const params = await searchParams;
  const requested = Array.isArray(params.status) ? params.status[0] : params.status;
  const status: Tab = TABS.includes(requested as Tab) ? (requested as Tab) : "pending";

  const [submissions, counts] = await Promise.all([
    apiJson<Submission[]>(`/admin/submissions?status=${status}`),
    Promise.all(
      TABS.map(async (tab) => {
        const rows = await apiJson<Submission[]>(`/admin/submissions?status=${tab}`);
        return [tab, rows.length] as const;
      }),
    ),
  ]);

  const countByTab = Object.fromEntries(counts) as Record<Tab, number>;

  return (
    <div className="pt-8">
      <p className="text-xs uppercase tracking-[0.2em] text-brand">Moderation</p>
      <h1 className="mt-1 text-3xl font-semibold">Review queue</h1>
      <p className="mt-2 max-w-xl text-sm text-muted">
        Check the licence on the source page, confirm the year, and make sure the image reads
        clearly at phone size before approving.
      </p>

      <nav className="mt-5 flex flex-wrap gap-2" aria-label="Queue filter">
        <Link
          href="/admin/library"
          className="rounded-full border border-line px-3.5 py-1.5 text-sm text-muted transition hover:border-brand/50"
        >
          Item library
        </Link>
        {TABS.map((tab) => (
          <Link
            key={tab}
            href={`/admin?status=${tab}`}
            className={`rounded-full border px-3.5 py-1.5 text-sm capitalize transition ${
              tab === status
                ? "border-brand bg-brand/10"
                : "border-line text-muted hover:border-brand/50"
            }`}
          >
            {tab}
            <span className="tabular ml-1.5 text-xs text-muted">{countByTab[tab]}</span>
          </Link>
        ))}
      </nav>

      {!submissions || submissions.length === 0 ? (
        <p className="card mt-6 p-8 text-center text-sm text-muted">
          Nothing {status} right now.
        </p>
      ) : (
        <div className="mt-6 space-y-4">
          {submissions.map((submission) => (
            <ReviewCard key={submission.id} submission={submission} />
          ))}
        </div>
      )}
    </div>
  );
}
