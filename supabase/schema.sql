-- IronLog Gym Workout Tracker — Supabase Schema, RLS, Indexes & Low-Token LLM View
-- Run in Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. Splits
create table if not exists public.splits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 2. Split Exercises
create table if not exists public.split_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  split_id uuid not null references public.splits (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  target_sets int not null default 3 check (target_sets > 0),
  target_rep_range text not null default '8-12',
  target_rest_sec int not null default 120 check (target_rest_sec >= 0),
  backups text[] not null default '{}',
  notes text not null default '',
  is_active boolean not null default true
);

-- 3. Workout Sessions
create table if not exists public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  split_id uuid references public.splits (id) on delete set null,
  split_name text not null,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  total_duration_sec int not null default 0 check (total_duration_sec >= 0),
  total_rest_drift_sec int not null default 0 check (total_rest_drift_sec >= 0),
  session_note text not null default '',
  synced_at timestamptz not null default now()
);

-- 4. Workout Sets
create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null references public.workout_sessions (id) on delete cascade,
  exercise_name text not null,
  set_number int not null check (set_number > 0),
  weight_kg numeric not null default 0 check (weight_kg >= 0),
  reps int not null default 0 check (reps >= 0),
  rir numeric,
  target_rest_sec int not null default 120 check (target_rest_sec >= 0),
  actual_rest_sec int check (actual_rest_sec is null or actual_rest_sec >= 0),
  swapped_for text,
  swap_reason text,
  note text,
  completed_at timestamptz not null
);

-- Updated_at trigger for splits
create or replace function public.set_splits_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_splits_updated_at on public.splits;
create trigger trg_splits_updated_at
  before update on public.splits
  for each row
  execute function public.set_splits_updated_at();

-- Indexes
create index if not exists idx_splits_user_sort
  on public.splits (user_id, sort_order);

create index if not exists idx_split_exercises_split_sort
  on public.split_exercises (split_id, sort_order);

create index if not exists idx_split_exercises_user
  on public.split_exercises (user_id);

create index if not exists idx_workout_sessions_user_started
  on public.workout_sessions (user_id, started_at desc);

create index if not exists idx_workout_sets_session_ex_set
  on public.workout_sets (session_id, exercise_name, set_number);

create index if not exists idx_workout_sets_user_ex_completed
  on public.workout_sets (user_id, exercise_name, completed_at desc);

-- Row Level Security (RLS)
alter table public.splits enable row level security;
alter table public.split_exercises enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.workout_sets enable row level security;

-- Splits RLS policies
drop policy if exists "splits_select_own" on public.splits;
create policy "splits_select_own" on public.splits
  for select using (auth.uid() = user_id);

drop policy if exists "splits_insert_own" on public.splits;
create policy "splits_insert_own" on public.splits
  for insert with check (auth.uid() = user_id);

drop policy if exists "splits_update_own" on public.splits;
create policy "splits_update_own" on public.splits
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "splits_delete_own" on public.splits;
create policy "splits_delete_own" on public.splits
  for delete using (auth.uid() = user_id);

-- Split Exercises RLS policies
drop policy if exists "split_exercises_select_own" on public.split_exercises;
create policy "split_exercises_select_own" on public.split_exercises
  for select using (auth.uid() = user_id);

drop policy if exists "split_exercises_insert_own" on public.split_exercises;
create policy "split_exercises_insert_own" on public.split_exercises
  for insert with check (auth.uid() = user_id);

drop policy if exists "split_exercises_update_own" on public.split_exercises;
create policy "split_exercises_update_own" on public.split_exercises
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "split_exercises_delete_own" on public.split_exercises;
create policy "split_exercises_delete_own" on public.split_exercises
  for delete using (auth.uid() = user_id);

-- Workout Sessions RLS policies
drop policy if exists "workout_sessions_select_own" on public.workout_sessions;
create policy "workout_sessions_select_own" on public.workout_sessions
  for select using (auth.uid() = user_id);

drop policy if exists "workout_sessions_insert_own" on public.workout_sessions;
create policy "workout_sessions_insert_own" on public.workout_sessions
  for insert with check (auth.uid() = user_id);

drop policy if exists "workout_sessions_update_own" on public.workout_sessions;
create policy "workout_sessions_update_own" on public.workout_sessions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "workout_sessions_delete_own" on public.workout_sessions;
create policy "workout_sessions_delete_own" on public.workout_sessions
  for delete using (auth.uid() = user_id);

-- Workout Sets RLS policies
drop policy if exists "workout_sets_select_own" on public.workout_sets;
create policy "workout_sets_select_own" on public.workout_sets
  for select using (auth.uid() = user_id);

drop policy if exists "workout_sets_insert_own" on public.workout_sets;
create policy "workout_sets_insert_own" on public.workout_sets
  for insert with check (auth.uid() = user_id);

drop policy if exists "workout_sets_update_own" on public.workout_sets;
create policy "workout_sets_update_own" on public.workout_sets
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "workout_sets_delete_own" on public.workout_sets;
create policy "workout_sets_delete_own" on public.workout_sets
  for delete using (auth.uid() = user_id);

-- 5. Low-Token Postgres View (security_invoker enforces RLS for querying user)
create or replace view public.v_recent_workout_summary
with (security_invoker = true) as
select
  (ws.started_at at time zone 'UTC')::date as date,
  ws.split_name as split,
  wset.exercise_name as exercise,
  string_agg(
    trim(to_char(wset.weight_kg, 'FM999999990.##')) || 'x' || wset.reps::text,
    '|' order by wset.set_number
  ) as sets_compact,
  max(wset.target_rest_sec)::int as target_rest_s,
  round(avg(wset.actual_rest_sec))::int as avg_rest_s,
  coalesce(
    sum(greatest(0, coalesce(wset.actual_rest_sec, 0) - wset.target_rest_sec)),
    0
  )::int as rest_drift_s,
  max(wset.swapped_for) as swapped_for,
  nullif(
    string_agg(distinct nullif(trim(wset.note), ''), '; '),
    ''
  ) as note
from public.workout_sessions ws
join public.workout_sets wset
  on wset.session_id = ws.id
where ws.started_at >= now() - interval '28 days'
group by
  ws.id,
  (ws.started_at at time zone 'UTC')::date,
  ws.split_name,
  wset.exercise_name,
  ws.started_at
order by ws.started_at desc, min(wset.completed_at) asc;
