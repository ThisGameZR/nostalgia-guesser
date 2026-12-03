-- Recent Supabase images stopped granting DML in the public schema by default,
-- so the service role needs it spelled out. This is the key used by the Stripe
-- webhook, the puzzle cron and the ingestion script; it bypasses RLS by design
-- and must never reach the browser.
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant execute on functions to service_role;
