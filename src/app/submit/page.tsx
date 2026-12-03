import type { Metadata } from "next";
import { SubmissionForm } from "@/components/submissions/submission-form";
import { apiJson } from "@/lib/api/server";

export const metadata: Metadata = { title: "Submit an item" };

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-raised text-muted",
  approved: "bg-hit/15 text-hit",
  rejected: "bg-bust/15 text-bust",
};

type Submission = {
  id: string;
  name: string;
  target_year: number;
  status: string;
  review_notes: string | null;
  created_at: string;
};

export default async function SubmitPage() {
  const mine = await apiJson<Submission[]>("/submissions/mine").catch(() => []);

  return (
    <div className="animate-rise-in space-y-6 pt-8">
      <div>
        <p className="eyebrow">Contribute</p>
        <h1 className="heading-gradient mt-2 text-3xl font-bold">Suggest an item</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          Every item in the game carries a licence and a source. If you can point at both, a
          moderator can push your suggestion into the rotation.
        </p>
      </div>

      <SubmissionForm />

      {mine.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display font-semibold">Your submissions</h2>
          <ul className="space-y-1.5">
            {mine.map((submission) => (
              <li key={submission.id} className="card card-hover flex items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {submission.name}
                  <span className="tabular ml-2 text-muted">{submission.target_year}</span>
                </span>
                {submission.review_notes && (
                  <span className="hidden max-w-xs truncate text-xs text-muted sm:block">
                    {submission.review_notes}
                  </span>
                )}
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    STATUS_STYLES[submission.status] ?? "bg-raised text-muted"
                  }`}
                >
                  {submission.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
