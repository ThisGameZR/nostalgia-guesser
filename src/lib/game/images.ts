import { publicEnv } from "@/lib/env";

/**
 * Ingested items store a storage object key; community submissions may store a
 * full URL instead, so both shapes have to resolve.
 */
export function itemImageUrl(imagePath: string): string {
  if (/^https?:\/\//i.test(imagePath)) return imagePath;
  return `${publicEnv.supabaseUrl}/storage/v1/object/public/items/${imagePath}`;
}
