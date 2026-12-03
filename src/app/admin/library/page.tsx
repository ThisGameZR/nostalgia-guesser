import type { Metadata } from "next";
import Link from "next/link";
import { ItemCard } from "@/components/admin/item-card";
import { apiJson } from "@/lib/api/server";

export const metadata: Metadata = { title: "Item library" };

const TABS = ["draft", "published", "archived"] as const;
type Tab = (typeof TABS)[number];

type Item = {
  id: string;
  name: string;
  target_year: number;
  image_path: string;
  category: string;
  source_url: string | null;
  license: string | null;
  attribution: string | null;
  status: string;
};

type ListItemsResponse = {
  items: Item[];
  counts: Record<string, number>;
};

export default async function LibraryPage({ searchParams }: PageProps<"/admin/library">) {
  const params = await searchParams;
  const requested = Array.isArray(params.status) ? params.status[0] : params.status;
  const status: Tab = TABS.includes(requested as Tab) ? (requested as Tab) : "draft";

  const { items, counts } = await apiJson<ListItemsResponse>(`/admin/items?status=${status}`);

  return (
    <div className="pt-8">
      <p className="text-xs uppercase tracking-[0.2em] text-brand">Moderation</p>
      <h1 className="mt-1 text-3xl font-semibold">Item library</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Ingestion parks anything whose image did not clearly match the item name here. Only
        published items can appear in a puzzle, so a wrong picture costs nothing until it is
        approved.
      </p>

      <nav className="mt-5 flex flex-wrap gap-2" aria-label="Library filter">
        <Link
          href="/admin"
          className="rounded-full border border-line px-3.5 py-1.5 text-sm text-muted transition hover:border-brand/50"
        >
          Submissions
        </Link>
        {TABS.map((tab) => (
          <Link
            key={tab}
            href={`/admin/library?status=${tab}`}
            className={`rounded-full border px-3.5 py-1.5 text-sm capitalize transition ${
              tab === status
                ? "border-brand bg-brand/10"
                : "border-line text-muted hover:border-brand/50"
            }`}
          >
            {tab}
            <span className="tabular ml-1.5 text-xs text-muted">{counts[tab] ?? 0}</span>
          </Link>
        ))}
      </nav>

      {!items || items.length === 0 ? (
        <p className="card mt-6 p-8 text-center text-sm text-muted">Nothing {status}.</p>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <ItemCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
