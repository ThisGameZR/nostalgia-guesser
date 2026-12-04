"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api/client";
import { itemImageUrl } from "@/lib/game/images";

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

export function ReviewCard({ submission }: { submission: Submission }) {
  const router = useRouter();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pending = submission.status === "pending";

  async function review(decision: "approve" | "reject") {
    if (decision === "reject" && notes.trim().length < 3) {
      setError("Rejections need a reason the submitter can act on.");
      return;
    }

    setBusy(true);
    setError(null);

    const response = await apiFetch(`/admin/submissions/${submission.id}/${decision}`, {
      method: "POST",
      body: JSON.stringify({ review_notes: notes.trim() || null }),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}) as { error?: string });
      setError(body.error ?? "Could not save that review.");
      setBusy(false);
      return;
    }

    router.refresh();
  }

  return (
    <article className="card overflow-hidden">
      <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
        <div className="relative aspect-square bg-raised">
          <Image
            src={itemImageUrl(submission.image_url)}
            alt={submission.name}
            fill
            sizes="220px"
            className="object-contain"
          />
        </div>

        <div className="space-y-3 p-4 pl-0 max-sm:pl-4">
          <div>
            <h2 className="font-display text-lg font-semibold">
              {submission.name}
              <span className="tabular ml-2 text-brand">{submission.target_year}</span>
            </h2>
            {submission.blurb && <p className="mt-1 text-sm text-muted">{submission.blurb}</p>}
          </div>

          <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
            <Detail label="Category" value={submission.category} />
            <Detail label="Licence" value={submission.license ?? "not stated"} />
            <Detail label="Attribution" value={submission.attribution ?? "none"} />
            <Detail
              label="Source"
              value={
                <a
                  href={submission.source_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-brand underline underline-offset-2"
                >
                  Open source page
                </a>
              }
            />
          </dl>

          {submission.notes && (
            <p className="rounded-md bg-raised px-3 py-2 text-xs text-muted">
              Submitter note: {submission.notes}
            </p>
          )}

          {pending ? (
            <div className="space-y-2">
              <input
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Review notes, required to reject"
                className="w-full rounded-md border border-line bg-ink px-4 py-2 text-sm outline-none transition focus:border-amber"
              />
              <div className="flex gap-2">
                <Button onClick={() => review("approve")} disabled={busy}>
                  {busy ? "Working..." : "Approve and publish"}
                </Button>
                <Button variant="secondary" onClick={() => review("reject")} disabled={busy}>
                  Reject
                </Button>
              </div>
              {error && <p className="text-sm text-bust">{error}</p>}
            </div>
          ) : (
            submission.review_notes && (
              <p className="text-xs text-muted">Review note: {submission.review_notes}</p>
            )
          )}
        </div>
      </div>
    </article>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 truncate">{value}</dd>
    </div>
  );
}
