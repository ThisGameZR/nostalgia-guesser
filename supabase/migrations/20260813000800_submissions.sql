create type public.submission_status as enum ('pending', 'approved', 'rejected');

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  submitted_by uuid not null references auth.users (id) on delete cascade,
  name text not null,
  blurb text,
  target_year int not null check (target_year between 1970 and 2025),
  image_url text not null,
  source_url text not null,
  category text not null default 'misc',
  license text,
  attribution text,
  notes text,
  status public.submission_status not null default 'pending',
  review_notes text,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index submissions_queue_idx on public.submissions (status, created_at);
create index submissions_author_idx on public.submissions (submitted_by, created_at desc);

alter table public.submissions enable row level security;

create policy "users read their own submissions"
  on public.submissions for select
  using ((select auth.uid()) = submitted_by);

create policy "users create submissions"
  on public.submissions for insert
  with check ((select auth.uid()) = submitted_by and status = 'pending');

create policy "admins read every submission"
  on public.submissions for select
  using (public.is_admin());

create policy "admins review submissions"
  on public.submissions for update
  using (public.is_admin())
  with check (public.is_admin());

revoke all on public.submissions from anon, authenticated;
grant select, insert on public.submissions to authenticated;
grant update on public.submissions to authenticated;

/**
 * Promotes a reviewed submission into the live item library. Admin only, and it
 * copies the licence and attribution across so published items stay traceable.
 */
create or replace function public.approve_submission(
  p_submission_id uuid,
  p_review_notes text default null
)
returns public.items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_submission public.submissions;
  v_item public.items;
begin
  if not public.is_admin(v_uid) then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  select * into v_submission
  from public.submissions
  where id = p_submission_id
  for update;

  if not found then
    raise exception 'Submission not found';
  end if;

  if v_submission.status = 'approved' then
    raise exception 'That submission was already approved';
  end if;

  insert into public.items (
    name, blurb, target_year, image_path, category,
    source_url, license, attribution, status, submitted_by, approved_by
  )
  values (
    v_submission.name, v_submission.blurb, v_submission.target_year,
    v_submission.image_url, v_submission.category, v_submission.source_url,
    v_submission.license, v_submission.attribution, 'published',
    v_submission.submitted_by, v_uid
  )
  returning * into v_item;

  update public.submissions
  set status = 'approved',
      review_notes = coalesce(p_review_notes, review_notes),
      reviewed_by = v_uid,
      reviewed_at = now()
  where id = p_submission_id;

  return v_item;
end;
$$;

create or replace function public.reject_submission(
  p_submission_id uuid,
  p_review_notes text
)
returns public.submissions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_submission public.submissions;
begin
  if not public.is_admin(v_uid) then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  update public.submissions
  set status = 'rejected',
      review_notes = p_review_notes,
      reviewed_by = v_uid,
      reviewed_at = now()
  where id = p_submission_id
  returning * into v_submission;

  if not found then
    raise exception 'Submission not found';
  end if;

  return v_submission;
end;
$$;

grant execute on function public.approve_submission(uuid, text) to authenticated;
grant execute on function public.reject_submission(uuid, text) to authenticated;
