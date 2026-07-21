create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  bio text not null default '',
  preferences jsonb not null default '{}'::jsonb,
  selected_shell text not null default 'conveyor' check (selected_shell in ('cannon', 'conveyor', 'alien')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.planner_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('schedule', 'template')),
  name text not null,
  planner_config jsonb not null,
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_unlocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  unlock_key text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, unlock_key)
);

alter table public.profiles enable row level security;
alter table public.planner_documents enable row level security;
alter table public.user_unlocks enable row level security;

create policy "profiles are private" on public.profiles for all to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "documents are private" on public.planner_documents for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "unlocks are private" on public.user_unlocks for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Safe for projects that already ran the initial version of this migration.
alter table public.profiles alter column selected_shell set default 'conveyor';
