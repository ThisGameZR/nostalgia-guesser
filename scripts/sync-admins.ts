/**
 * Syncs ADMIN_EMAILS from the environment into Postgres and re-applies roles.
 *
 *   npm run sync:admins
 *
 * Run once after deploy (and whenever the list changes). New signups also pick
 * up the list automatically once it has been written to the database setting.
 */
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import { createServiceClient } from "../src/lib/supabase/service";

async function main() {
  const emails = process.env.ADMIN_EMAILS ?? "";
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("sync_admin_emails", {
    p_emails: emails,
  });

  if (error) throw error;

  console.log(
    emails.trim()
      ? `Synced admin list (${emails}); touched ${data} profile(s).`
      : `Cleared admin list; touched ${data} profile(s).`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
