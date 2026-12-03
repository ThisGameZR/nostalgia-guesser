-- The "admins write items" policy already restricts this to moderators; the table
-- grant was missing, so the review portal could read the library but not act on it.
grant insert, update, delete on public.items to authenticated;
