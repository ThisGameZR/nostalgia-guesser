// The SKU catalogue itself: the frontend only needs to know which SKU ids
// exist to build checkout buttons. Price-id resolution, tier mapping, and
// purchase-kind mapping are now the Go API's concern (see api/internal/billing).
export const SKUS = ["pro_monthly", "pro_yearly", "streak_repair", "theme_pack"] as const;
export type Sku = (typeof SKUS)[number];

export function isSku(value: unknown): value is Sku {
  return typeof value === "string" && (SKUS as readonly string[]).includes(value);
}
