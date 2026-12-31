-- Per-day snapshots keep historical servings stable if a template changes.
create table if not exists public.diet_logs (
 user_id uuid not null references auth.users(id) on delete cascade,
 day date not null,
 revision uuid not null,
 snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 120000),
 primary key (user_id,day)
);
alter table public.diet_logs enable row level security;
revoke all on public.diet_logs from public, anon, authenticated;
grant select, insert, update on public.diet_logs to authenticated;
drop policy if exists ironlog_diet_owner on public.diet_logs;
create policy ironlog_diet_owner on public.diet_logs for all to authenticated
 using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
