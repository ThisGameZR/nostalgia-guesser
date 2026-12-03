"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/api/client";
import { itemImageUrl } from "@/lib/game/images";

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

export function ItemCard({ item }: { item: Item }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setStatus(status: "published" | "draft" | "archived") {
    setBusy(true);
    setError(null);

    const response = await apiFetch(`/admin/items/${item.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}) as { error?: string });
      setError(body.error ?? "Could not update that item.");
      setBusy(false);
      return;
    }

    router.refresh();
  }

  return (
    <article className="card overflow-hidden">
      <div className="relative aspect-4/3 bg-raised">
        <Image
          src={itemImageUrl(item.image_path)}
          alt={item.name}
          fill
          sizes="(min-width: 1024px) 320px, 50vw"
          className="object-contain"
        />
      </div>

      <div className="space-y-2 p-3">
        <div>
          <h2 className="truncate text-sm font-medium" title={item.name}>
            {item.name}
          </h2>
          <p className="text-xs text-muted">
            <span className="tabular">{item.target_year}</span> &middot; {item.category}
          </p>
        </div>

        {item.source_url && (
          <a
            href={item.source_url}
            target="_blank"
            rel="noreferrer noopener"
            className="block truncate text-xs text-brand underline underline-offset-2"
            title={item.source_url}
          >
            {item.source_url.replace(/^https?:\/\/[^/]+\/wiki\//, "")}
          </a>
        )}

        <p className="truncate text-[11px] text-muted" title={item.attribution ?? ""}>
          {item.license ?? "no licence recorded"}
        </p>

        <div className="flex gap-1.5 pt-1">
          {item.status !== "published" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setStatus("published")}
              className="flex-1 rounded-lg bg-hit/15 px-2 py-1.5 text-xs font-semibold text-hit transition hover:bg-hit/25 disabled:opacity-50"
            >
              Publish
            </button>
          )}
          {item.status !== "draft" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setStatus("draft")}
              className="flex-1 rounded-lg bg-raised px-2 py-1.5 text-xs font-semibold transition hover:bg-line disabled:opacity-50"
            >
              Unpublish
            </button>
          )}
          {item.status !== "archived" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setStatus("archived")}
              className="flex-1 rounded-lg bg-bust/15 px-2 py-1.5 text-xs font-semibold text-bust transition hover:bg-bust/25 disabled:opacity-50"
            >
              Archive
            </button>
          )}
        </div>

        {error && <p className="text-xs text-bust">{error}</p>}
      </div>
    </article>
  );
}
