"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api/client";
import { CATEGORIES, MAX_YEAR, MIN_YEAR } from "@/lib/game/constants";

const LICENSES = [
  "CC BY-SA 4.0",
  "CC BY 4.0",
  "CC BY-SA 3.0",
  "CC BY 3.0",
  "CC0 / Public domain",
  "Own work, released CC BY-SA 4.0",
];

const MAX_BYTES = 6 * 1024 * 1024;

export function SubmissionForm() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function pickFile(next: File | null) {
    setError(null);
    if (next && next.size > MAX_BYTES) {
      setError("That image is over 6 MB. Please resize it first.");
      return;
    }
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : null);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError("An image is required.");
      return;
    }

    setBusy(true);
    setError(null);

    const form = new FormData(event.currentTarget);

    try {
      const uploadBody = new FormData();
      uploadBody.set("file", file);
      const uploadResponse = await apiFetch("/submissions/upload", {
        method: "POST",
        body: uploadBody,
      });

      if (!uploadResponse.ok) {
        const body = await uploadResponse.json().catch(() => ({}) as { error?: string });
        throw new Error(body.error ?? "Could not upload that image.");
      }
      const { path } = (await uploadResponse.json()) as { path: string };

      const response = await apiFetch("/submissions", {
        method: "POST",
        body: JSON.stringify({
          name: String(form.get("name")),
          blurb: String(form.get("blurb")) || null,
          target_year: Number(form.get("target_year")),
          image_url: path,
          source_url: String(form.get("source_url")),
          category: String(form.get("category")),
          license: String(form.get("license")),
          attribution: String(form.get("attribution")) || null,
          notes: String(form.get("notes")) || null,
        }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}) as { error?: string });
        throw new Error(body.error ?? "Could not submit that item.");
      }

      setDone(true);
      router.refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="card p-8 text-center">
        <p className="font-medium text-hit">Submission received</p>
        <p className="mt-1 text-sm text-muted">
          A moderator checks the licence and the year before it can appear in a puzzle.
        </p>
        <Button variant="secondary" className="mt-5" onClick={() => setDone(false)}>
          Submit another
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="card space-y-5 p-5">
      <label className="block text-sm">
        <span className="mb-1.5 block font-medium">Image</span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          required
          onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
          className="w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-raised file:px-4 file:py-2 file:text-sm file:font-medium file:text-text"
        />
        <span className="mt-1 block text-xs text-muted">
          Freely licensed only. Wikimedia Commons is the safest source.
        </span>
      </label>

      {preview && (
        // A local object URL, so next/image would only get in the way here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt="Preview of the image you selected"
          className="max-h-48 rounded-xl border border-line object-contain"
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Item name" hint="For example: Nintendo Game Boy Color">
          <input name="name" required maxLength={80} className={inputClass} />
        </Field>

        <Field label="Release year" hint={`Between ${MIN_YEAR} and ${MAX_YEAR}`}>
          <input
            name="target_year"
            type="number"
            required
            min={MIN_YEAR}
            max={MAX_YEAR}
            className={inputClass}
          />
        </Field>

        <Field label="Category">
          <select name="category" className={inputClass} defaultValue="tech">
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Licence" hint="Must match the source page">
          <select name="license" className={inputClass} defaultValue={LICENSES[0]}>
            {LICENSES.map((license) => (
              <option key={license} value={license}>
                {license}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="Source URL" hint="Where the image and the year can both be verified">
        <input name="source_url" type="url" required className={inputClass} />
      </Field>

      <Field label="Attribution" hint="Photographer or uploader, as the licence requires">
        <input name="attribution" maxLength={160} className={inputClass} />
      </Field>

      <Field label="Blurb" hint="One line of context shown after the reveal">
        <input name="blurb" maxLength={140} className={inputClass} />
      </Field>

      <Field label="Notes for the reviewer" hint="Optional">
        <textarea name="notes" rows={2} maxLength={300} className={inputClass} />
      </Field>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Uploading..." : "Submit for review"}
        </Button>
        {error && <p className="text-sm text-bust">{error}</p>}
      </div>
    </form>
  );
}

const inputClass =
  "w-full rounded-xl border border-line bg-ink px-4 py-2.5 text-sm outline-none transition focus:border-brand focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-brand)_25%,transparent)]";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}
