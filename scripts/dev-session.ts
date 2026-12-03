/**
 * Mints a signed-in ng_access cookie for local smoke testing, so the Go
 * API's auth-gated routes can be hit with curl without going through the
 * magic-link email flow. Local stack only -- writes straight to Postgres
 * and signs the JWT itself using the same AUTH_JWT_SECRET the API reads.
 *
 *   npx tsx scripts/dev-session.ts pro@local.test --pro --admin
 */
import { config } from "dotenv";
import { SignJWT } from "jose";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

config({ path: ".env.local" });
config({ path: ".env" });

const DATABASE_URL = process.env.DATABASE_URL!;
const AUTH_JWT_SECRET = process.env.AUTH_JWT_SECRET!;

async function main() {
  if (!DATABASE_URL || !AUTH_JWT_SECRET) {
    throw new Error("DATABASE_URL and AUTH_JWT_SECRET must be set (see .env.local).");
  }
  if (!/127\.0\.0\.1|localhost/.test(DATABASE_URL)) {
    throw new Error("Refusing to run against a remote database.");
  }

  const email = process.argv[2] ?? "dev@local.test";
  const wantsPro = process.argv.includes("--pro");
  const wantsAdmin = process.argv.includes("--admin");

  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();

  try {
    let userId: string;
    const existing = await db.query("select id from public.users where email = $1", [email]);

    if (existing.rows.length > 0) {
      userId = existing.rows[0].id;
    } else {
      userId = randomUUID();
      await db.query(
        "insert into public.users (id, email, is_anonymous) values ($1, $2, false)",
        [userId, email],
      );
      const username = `player_${userId.replace(/-/g, "").slice(0, 10)}`;
      await db.query(
        "insert into public.profiles (id, username, display_name, role) values ($1, $2, 'Player', 'player') on conflict (id) do nothing",
        [userId, username],
      );
      await db.query(
        "insert into public.streaks (user_id) values ($1) on conflict (user_id) do nothing",
        [userId],
      );
    }

    if (wantsAdmin) {
      await db.query("update public.profiles set role = 'admin' where id = $1", [userId]);
    }

    if (wantsPro) {
      await db.query(
        `insert into public.subscriptions
           (user_id, stripe_subscription_id, stripe_customer_id, tier, status, current_period_end)
         values ($1, $2, $3, 'pro', 'active', now() + interval '30 days')
         on conflict (stripe_subscription_id) do update set status = 'active', current_period_end = excluded.current_period_end`,
        [userId, `sub_dev_${userId}`, `cus_dev_${userId}`],
      );
    }

    const token = await new SignJWT({ uid: userId, email, anon: false })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(AUTH_JWT_SECRET));

    console.log(`ng_access=${token}`);
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
