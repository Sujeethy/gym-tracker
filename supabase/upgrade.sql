-- Additive upgrade for existing IronLog projects. Run after schema.sql on new projects.
begin;
create table if not exists public.check_ins (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kg numeric not null check (kg between 1 and 500),
  waist_cm numeric check (waist_cm between 0 and 300),
  protein_g numeric check (protein_g between 0 and 1000),
  calories integer check (calories between 0 and 30000),
  sleep_hours numeric check (sleep_hours between 0 and 24),
  unique(user_id, day),
  check (id = user_id::text || ':' || to_char(day, 'YYYY-MM-DD'))
);
alter table public.check_ins enable row level security;
revoke all on public.check_ins from public, anon, authenticated;
grant select, insert, update on public.check_ins to authenticated;
grant select on public.check_ins to service_role;
drop policy if exists ironlog_check_in_owner on public.check_ins;
create policy ironlog_check_in_owner on public.check_ins for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.active_workout_drafts (
  id uuid primary key references auth.users (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null,
  draft jsonb not null,
  updated_at timestamptz not null default now(),
  check (id = user_id)
);
alter table public.active_workout_drafts enable row level security;
revoke all on public.active_workout_drafts from public, anon, authenticated;
grant select, insert, update, delete on public.active_workout_drafts to authenticated;
drop policy if exists ironlog_active_draft_owner on public.active_workout_drafts;
create policy ironlog_active_draft_owner on public.active_workout_drafts for all to authenticated
  using (user_id = auth.uid() and id = auth.uid())
  with check (user_id = auth.uid() and id = auth.uid());

-- Session-scoped instructions from a trusted SQL writer. Clients can only read their own.
create table if not exists public.workout_coach_updates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.active_workout_drafts(id) on delete cascade,
  session_id uuid not null,
  created_at timestamptz not null default now(),
  expected jsonb,
  plan jsonb not null check (jsonb_typeof(plan) = 'object'),
  check (expected is null or jsonb_typeof(expected) = 'object')
);
create index if not exists workout_coach_inbox on public.workout_coach_updates(user_id, session_id, created_at);
alter table public.workout_coach_updates enable row level security;
revoke all on public.workout_coach_updates from public, anon, authenticated;
grant select on public.workout_coach_updates to authenticated;
drop policy if exists ironlog_read_updates on public.workout_coach_updates;
create policy ironlog_read_updates on public.workout_coach_updates for select to authenticated
  using (user_id = (select auth.uid()));
do $$
begin
  if exists (select from pg_publication where pubname = 'supabase_realtime' and not puballtables)
    and not exists (select from pg_publication_tables where pubname = 'supabase_realtime'
                    and schemaname = 'public' and tablename = 'workout_coach_updates') then
    alter publication supabase_realtime add table public.workout_coach_updates;
  end if;
end $$;

-- Only the server selects the owner. No arbitrary SQL or free-text notes.
create or replace function public.ironlog_review(owner_id uuid, days integer default 28)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'days', days,
    'plan', coalesce((
      select jsonb_agg(jsonb_build_array(s.name,e.name,e.target_sets,e.target_rep_range,e.target_rest_sec)
        order by s.sort_order,e.sort_order)
      from public.splits s join public.split_exercises e on e.split_id=s.id
      where s.user_id=owner_id and e.user_id=owner_id and s.is_active and e.is_active
    ),'[]'),
    'plan_fields','split,exercise,sets,reps,rest_sec',
    'check_ins',coalesce((
      select jsonb_agg(to_jsonb(c)-'id'-'user_id' order by c.day)
      from public.check_ins c where c.user_id=owner_id and c.day between current_date-days+1 and current_date
    ),'[]'),
    'set_fields','exercise,set,kg,reps,rir,target_rest_sec,actual_rest_sec,swapped_for',
    'sessions',coalesce((
      select jsonb_agg(jsonb_build_object(
        'started',s.started_at,'split',s.split_name,'seconds',s.total_duration_sec,
        'drift_sec',s.total_rest_drift_sec,
        'sets',coalesce((select jsonb_agg(jsonb_build_array(w.exercise_name,w.set_number,w.weight_kg,
          w.reps,w.rir,w.target_rest_sec,w.actual_rest_sec,w.swapped_for) order by w.completed_at,w.set_number)
          from public.workout_sets w where w.user_id=owner_id and w.session_id=s.id),'[]')
      ) order by s.started_at)
      from public.workout_sessions s where s.user_id=owner_id
        and s.started_at >= current_date-days+1 and s.started_at <= now()
    ),'[]')
  ) where days between 1 and 90;
$$;
revoke all on function public.ironlog_review(uuid,integer) from public,anon,authenticated;
grant execute on function public.ironlog_review(uuid,integer) to service_role;
commit;
