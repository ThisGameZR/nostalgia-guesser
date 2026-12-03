/** Blocks absolute and protocol-relative URLs so `next` cannot become an open redirect. */
export function safeNextPath(raw: string | null | undefined, fallback = "/"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return fallback;
  return raw;
}
