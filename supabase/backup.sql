create table public.bunnylab_backups (
  user_id uuid primary key references auth.users(id) on delete cascade,
  snapshot jsonb not null check (
    jsonb_typeof(snapshot) = 'object'
    and (snapshot->>'version') is not distinct from '1'
    and octet_length(snapshot::text) <= 4194304
  ),
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);

alter table public.bunnylab_backups enable row level security;
revoke all on public.bunnylab_backups from anon, authenticated;
grant select, insert, update on public.bunnylab_backups to authenticated;

create policy "Read own backup"
  on public.bunnylab_backups for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Create own backup"
  on public.bunnylab_backups for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Update own backup"
  on public.bunnylab_backups for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
