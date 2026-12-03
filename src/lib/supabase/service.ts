import { createClient } from "@supabase/supabase-js";

// Used only by the Node scripts under scripts/ (content ingestion, puzzle
// pre-generation, admin-email sync) -- not by the Next.js app itself, which
// talks to the Go API exclusively. These scripts write to items/
// daily_puzzles/profiles directly via PostgREST with the service-role key,
// which bypasses RLS regardless of which system owns end-user auth.
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL.");
  if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
