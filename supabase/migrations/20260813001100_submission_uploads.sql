/**
 * Community submissions land in the same public bucket as published items, under
 * submissions/<uid>/. Approving one is then a pure metadata change: the image
 * never has to move, so there is no window where a live item points at a file
 * that is gone.
 */
create policy "users upload their own submission images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'items'
    and (storage.foldername(name))[1] = 'submissions'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy "users replace their own submission images"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'items'
    and (storage.foldername(name))[1] = 'submissions'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );
