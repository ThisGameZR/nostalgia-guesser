import { config as loadEnv } from "dotenv";
import sharp from "sharp";

loadEnv({ path: ".env.local", quiet: true });

import { CATALOGUE, type CatalogueEntry } from "./catalogue";
import { createServiceClient } from "../src/lib/supabase/service";

const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
const USER_AGENT =
  "NostalgiaGuessr/0.1 (content ingestion; https://github.com/nostalgia-guessr) node-fetch";

/** Commons hosts a little non-free material under exemption; none of it may ship. */
const BLOCKED_LICENCE = /fair use|non-?free|copyright|all rights reserved/i;

/** Commons search happily returns scanned books and datasheets for a photo query. */
const ALLOWED_MIME = /^image\/(jpeg|png|webp|gif|svg\+xml)$/;

/**
 * Words that carry no identifying weight, so a file matching only these has not
 * really matched at all.
 */
const STOPWORDS = new Set([
  "the", "and", "for", "with", "original", "first", "classic", "launch", "line",
  "toy", "soda", "game", "video", "console", "phone", "logo", "series", "edition",
]);

/** Anything below this is sent to the review queue instead of straight to players. */
const CONFIDENCE_FLOOR = 0.5;

type CommonsCandidate = {
  title: string;
  thumbUrl: string;
  descriptionUrl: string;
  width: number;
  license: string;
  attribution: string;
};

function stripHtml(value: string | undefined): string {
  if (!value) return "";
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function keywords(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

/**
 * Commons full-text search ranks by page text, so the top hit for "Napster" can be
 * a book about design. Comparing the file title against the item name catches
 * that before a nonsense image reaches a puzzle.
 */
function relevance(name: string, candidate: CommonsCandidate): number {
  const wanted = keywords(name);
  if (wanted.length === 0) return 0;

  const title = candidate.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "");
  const haystack = ` ${keywords(title).join(" ")} `;

  // Single-token names (Reddit, ICQ) must appear as their own word — a partial
  // hit inside a longer token is too noisy.
  if (wanted.length === 1) {
    return haystack.includes(` ${wanted[0]} `) ? 1 : 0;
  }

  const hits = wanted.filter((word) => haystack.includes(` ${word} `)).length;
  return hits / wanted.length;
}

async function searchCommons(query: string): Promise<CommonsCandidate[]> {
  const url = new URL(COMMONS_API);
  url.search = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: query,
    gsrnamespace: "6",
    gsrlimit: "8",
    prop: "imageinfo",
    iiprop: "url|extmetadata|size|mime",
    iiurlwidth: "1200",
  }).toString();

  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) {
    throw new Error(`Commons search failed with ${response.status}`);
  }

  const payload = (await response.json()) as {
    query?: { pages?: Array<Record<string, unknown>> };
  };

  const pages = payload.query?.pages ?? [];
  const candidates: CommonsCandidate[] = [];

  for (const page of pages) {
    const info = (page.imageinfo as Array<Record<string, unknown>> | undefined)?.[0];
    if (!info) continue;

    const meta = (info.extmetadata ?? {}) as Record<string, { value?: string }>;
    const license = stripHtml(meta.LicenseShortName?.value) || stripHtml(meta.UsageTerms?.value);
    const attribution =
      stripHtml(meta.Artist?.value) || stripHtml(meta.Credit?.value) || "Wikimedia Commons";

    const thumbUrl = (info.thumburl as string | undefined) ?? (info.url as string | undefined);
    const width = (info.thumbwidth as number | undefined) ?? (info.width as number | undefined) ?? 0;
    const mime = String(info.mime ?? "");

    if (!thumbUrl || !license || BLOCKED_LICENCE.test(license)) continue;
    if (!ALLOWED_MIME.test(mime)) continue;

    candidates.push({
      title: String(page.title ?? ""),
      thumbUrl,
      descriptionUrl: (info.descriptionurl as string | undefined) ?? "",
      width,
      license,
      attribution,
    });
  }

  return candidates.filter((c) => c.width >= 400);
}

async function toWebp(imageUrl: string): Promise<Buffer> {
  const response = await fetch(imageUrl, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) {
    throw new Error(`Image download failed with ${response.status}`);
  }
  const input = Buffer.from(await response.arrayBuffer());

  return sharp(input)
    .resize(1200, 900, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}

async function ingest(entry: CatalogueEntry, options: { publish: boolean; force: boolean }) {
  const supabase = createServiceClient();
  const slug = slugify(entry.name);

  const { data: existing } = await supabase
    .from("items")
    .select("id")
    .eq("name", entry.name)
    .maybeSingle();

  if (existing && !options.force) {
    return { status: "skipped" as const, reason: "already in the library" };
  }

  /**
   * A failed re-pull used to leave the previous image live, which is how a wrong
   * picture survived a run that was meant to replace it. Anything we cannot
   * re-verify goes back to draft.
   */
  const demote = async () => {
    if (existing) await supabase.from("items").update({ status: "draft" }).eq("id", existing.id);
  };

  const candidates = await searchCommons(entry.query ?? entry.name);
  if (candidates.length === 0) {
    await demote();
    return { status: "failed" as const, reason: "no freely licensed image found" };
  }

  const ranked = candidates
    .map((candidate) => ({ candidate, score: relevance(entry.name, candidate) }))
    .sort((a, b) => b.score - a.score || b.candidate.width - a.candidate.width);

  const { candidate: best, score } = ranked[0];
  const confident = score >= CONFIDENCE_FLOOR;

  const webp = await toWebp(best.thumbUrl);
  const imagePath = `${slug}.webp`;

  const { error: uploadError } = await supabase.storage
    .from("items")
    .upload(imagePath, webp, { contentType: "image/webp", upsert: true });

  if (uploadError) {
    await demote();
    return { status: "failed" as const, reason: `upload failed: ${uploadError.message}` };
  }

  const row = {
    name: entry.name,
    blurb: entry.blurb ?? null,
    target_year: entry.year,
    image_path: imagePath,
    category: entry.category,
    source_url: best.descriptionUrl,
    license: best.license,
    attribution: best.attribution.slice(0, 300),
    // A weak title match still gets stored, but only a human can publish it.
    status: options.publish && confident ? ("published" as const) : ("draft" as const),
  };

  const { error: writeError } = existing
    ? await supabase.from("items").update(row).eq("id", existing.id)
    : await supabase.from("items").insert(row);

  if (writeError) {
    return { status: "failed" as const, reason: `write failed: ${writeError.message}` };
  }

  return {
    status: confident ? ("ok" as const) : ("review" as const),
    reason: `${best.title} (${best.license})`,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const publish = args.includes("--publish");
  const force = args.includes("--force");
  const limitArg = args.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.split("=")[1]) : CATALOGUE.length;
  // Lets a moderator re-pull a single item after archiving a bad image.
  const onlyArg = args.find((a) => a.startsWith("--only="));
  const only = onlyArg ? onlyArg.slice("--only=".length).toLowerCase() : null;

  const entries = CATALOGUE.filter(
    (entry) => !only || entry.name.toLowerCase().includes(only),
  ).slice(0, limit);
  const tally = { ok: 0, review: 0, skipped: 0, failed: 0 };

  console.log(`Ingesting ${entries.length} items from Wikimedia Commons...\n`);

  for (const entry of entries) {
    try {
      const result = await ingest(entry, { publish, force });
      tally[result.status] += 1;
      const mark = { ok: "+", review: "?", skipped: "=", failed: "!" }[result.status];
      console.log(`${mark} ${entry.name} (${entry.year}) — ${result.reason}`);
    } catch (error) {
      tally.failed += 1;
      // Leaving a half-verified item live is worse than pulling it from rotation.
      await createServiceClient()
        .from("items")
        .update({ status: "draft" })
        .eq("name", entry.name);
      console.log(`! ${entry.name} — ${(error as Error).message}`);
    }
    // Wikimedia asks for considerate request rates.
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  console.log(
    `\nDone. ${tally.ok} ingested, ${tally.review} need review, ` +
      `${tally.skipped} skipped, ${tally.failed} failed.`,
  );
  if (!publish) {
    console.log("Items landed as drafts. Publish them from /admin/library.");
  } else if (tally.review > 0) {
    console.log(
      `${tally.review} images did not match their item name well enough to publish. ` +
        "Check them at /admin/library.",
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
