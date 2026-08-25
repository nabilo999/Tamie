-- Tamie launch database schema.
-- Use this on a reset or fresh Supabase project before wiring the frontend to
-- the normalized planner, community, calendar, and future Stripe billing tables.

create extension if not exists pgcrypto;
create extension if not exists citext;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'tamie_plan_kind') then
    create type public.tamie_plan_kind as enum ('weekly', 'itinerary', 'template', 'single_event');
  end if;

  if not exists (select 1 from pg_type where typname = 'tamie_visibility') then
    create type public.tamie_visibility as enum ('private', 'unlisted', 'public');
  end if;

  if not exists (select 1 from pg_type where typname = 'tamie_member_role') then
    create type public.tamie_member_role as enum ('viewer', 'editor', 'admin');
  end if;

  if not exists (select 1 from pg_type where typname = 'tamie_community_status') then
    create type public.tamie_community_status as enum ('draft', 'published', 'hidden', 'removed');
  end if;

  if not exists (select 1 from pg_type where typname = 'tamie_calendar_provider') then
    create type public.tamie_calendar_provider as enum ('google', 'outlook');
  end if;

  if not exists (select 1 from pg_type where typname = 'tamie_billing_interval') then
    create type public.tamie_billing_interval as enum ('day', 'week', 'month', 'year');
  end if;
end $$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.set_plan_owner_from_auth()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null then
    raise exception 'A signed-in user is required to create a plan.';
  end if;

  new.owner_id = auth.uid();
  return new;
end;
$$;

create or replace function public.set_profile_id_from_auth()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null then
    raise exception 'A signed-in user is required to create a profile.';
  end if;

  new.id = auth.uid();
  return new;
end;
$$;

create or replace function public.set_user_id_from_auth()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null then
    raise exception 'A signed-in user is required to create this record.';
  end if;

  new.user_id = auth.uid();
  return new;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  bio text not null default '',
  preferences jsonb not null default '{}'::jsonb,
  selected_shell text not null default 'conveyor',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists username citext,
  add column if not exists avatar_url text,
  add column if not exists timezone text not null default 'UTC',
  add column if not exists locale text not null default 'en-US',
  add column if not exists onboarding_completed_at timestamptz,
  add column if not exists last_seen_at timestamptz,
  add column if not exists marketing_opt_in boolean not null default false,
  add column if not exists deleted_at timestamptz;

alter table public.profiles
  drop constraint if exists profiles_selected_shell_check;

alter table public.profiles
  add constraint profiles_selected_shell_check
  check (selected_shell in ('cannon', 'conveyor', 'conveyor-belt', 'alien'));

create unique index if not exists profiles_username_key
  on public.profiles (lower(username::text))
  where username is not null and deleted_at is null;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists profiles_set_id_from_auth on public.profiles;
create trigger profiles_set_id_from_auth
before insert on public.profiles
for each row execute function public.set_profile_id_from_auth();

create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  show_time_on_block boolean not null default true,
  allow_overlap boolean not null default false,
  default_start_hour smallint not null default 8 check (default_start_hour between 0 and 23),
  default_end_hour smallint not null default 22 check (default_end_hour between 1 and 24),
  default_snap_interval_minutes smallint not null default 15 check (default_snap_interval_minutes in (5, 10, 15, 30, 60)),
  default_plan_timezone text not null default 'UTC',
  notification_settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (default_end_hour > default_start_hour)
);

drop trigger if exists user_preferences_set_updated_at on public.user_preferences;
create trigger user_preferences_set_updated_at
before update on public.user_preferences
for each row execute function public.set_updated_at();

drop trigger if exists user_preferences_set_user_id_from_auth on public.user_preferences;
create trigger user_preferences_set_user_id_from_auth
before insert on public.user_preferences
for each row execute function public.set_user_id_from_auth();

create table if not exists public.shells (
  key text primary key,
  display_name text not null,
  description text not null default '',
  asset_path text,
  is_default boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.shells (key, display_name, description, is_default, sort_order)
values
  ('conveyor', 'Overhead conveyor', 'Default Tamie block dispenser.', true, 10),
  ('conveyor-belt', 'Conveyor belt', 'Always-available conveyor belt dispenser.', true, 20),
  ('alien', 'Alien saucer', 'Unlockable alien saucer dispenser.', false, 30)
on conflict (key) do update set
  display_name = excluded.display_name,
  description = excluded.description,
  is_default = excluded.is_default,
  sort_order = excluded.sort_order,
  updated_at = now();

create table if not exists public.user_shells (
  user_id uuid not null references public.profiles(id) on delete cascade,
  shell_key text not null references public.shells(key) on delete restrict,
  unlocked_at timestamptz not null default now(),
  source text not null default 'system',
  metadata jsonb not null default '{}'::jsonb,
  primary key (user_id, shell_key)
);

drop trigger if exists user_shells_set_user_id_from_auth on public.user_shells;
create trigger user_shells_set_user_id_from_auth
before insert on public.user_shells
for each row execute function public.set_user_id_from_auth();

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  source_plan_id uuid references public.plans(id) on delete set null,
  kind public.tamie_plan_kind not null,
  visibility public.tamie_visibility not null default 'private',
  title text not null,
  description text not null default '',
  start_date date,
  end_date date,
  timezone text not null default 'UTC',
  start_hour smallint not null default 8 check (start_hour between 0 and 23),
  end_hour smallint not null default 22 check (end_hour between 1 and 24),
  snap_interval_minutes smallint not null default 15 check (snap_interval_minutes in (5, 10, 15, 30, 60)),
  allow_overlap boolean not null default false,
  show_time_on_block boolean not null default true,
  accent_color text,
  cover_image_url text,
  metadata jsonb not null default '{}'::jsonb,
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (end_hour > start_hour),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create index if not exists plans_owner_updated_idx on public.plans (owner_id, updated_at desc) where deleted_at is null;
create index if not exists plans_kind_idx on public.plans (kind);
create index if not exists plans_public_idx on public.plans (visibility, published_at desc) where deleted_at is null and archived_at is null;

drop trigger if exists plans_set_updated_at on public.plans;
create trigger plans_set_updated_at
before update on public.plans
for each row execute function public.set_updated_at();

drop trigger if exists plans_set_owner_from_auth on public.plans;
create trigger plans_set_owner_from_auth
before insert on public.plans
for each row execute function public.set_plan_owner_from_auth();

create table if not exists public.plan_members (
  plan_id uuid not null references public.plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.tamie_member_role not null default 'viewer',
  invited_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);

create index if not exists plan_members_user_idx on public.plan_members (user_id, role);

drop trigger if exists plan_members_set_updated_at on public.plan_members;
create trigger plan_members_set_updated_at
before update on public.plan_members
for each row execute function public.set_updated_at();

create table if not exists public.plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete cascade,
  day_index integer not null check (day_index >= 0),
  label text not null,
  calendar_date date,
  starts_at time,
  ends_at time,
  sort_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, day_index)
);

create index if not exists plan_days_plan_sort_idx on public.plan_days (plan_id, sort_order, day_index);

drop trigger if exists plan_days_set_updated_at on public.plan_days;
create trigger plan_days_set_updated_at
before update on public.plan_days
for each row execute function public.set_updated_at();

create table if not exists public.plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete cascade,
  day_id uuid references public.plan_days(id) on delete set null,
  client_key text,
  activity_name text not null,
  notes text not null default '',
  color text not null default '#ff8a70',
  day_index integer not null default 0 check (day_index >= 0),
  start_minute integer not null check (start_minute >= 0 and start_minute < 1440),
  duration_minutes integer not null check (duration_minutes > 0 and duration_minutes <= 1440),
  is_all_day boolean not null default false,
  location_name text,
  location_url text,
  url text,
  position jsonb not null default '{}'::jsonb,
  recurrence_rule text,
  sort_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (start_minute + duration_minutes <= 1440)
);

create index if not exists plan_items_plan_time_idx on public.plan_items (plan_id, day_index, start_minute) where deleted_at is null;
create index if not exists plan_items_day_idx on public.plan_items (day_id) where deleted_at is null;
create unique index if not exists plan_items_client_key_unique
  on public.plan_items (plan_id, client_key)
  where client_key is not null and deleted_at is null;

drop trigger if exists plan_items_set_updated_at on public.plan_items;
create trigger plan_items_set_updated_at
before update on public.plan_items
for each row execute function public.set_updated_at();

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid references public.plans(id) on delete set null,
  title text not null,
  slug text not null,
  excerpt text not null default '',
  body text not null default '',
  status public.tamie_community_status not null default 'draft',
  tags text[] not null default '{}'::text[],
  author_display_name_snapshot text not null default '',
  cover_image_url text,
  likes_count integer not null default 0 check (likes_count >= 0),
  saves_count integer not null default 0 check (saves_count >= 0),
  comments_count integer not null default 0 check (comments_count >= 0),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (slug)
);

create index if not exists community_posts_feed_idx
  on public.community_posts (published_at desc)
  where status = 'published' and deleted_at is null;
create index if not exists community_posts_author_idx on public.community_posts (author_id, updated_at desc);

drop trigger if exists community_posts_set_updated_at on public.community_posts;
create trigger community_posts_set_updated_at
before update on public.community_posts
for each row execute function public.set_updated_at();

create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  parent_comment_id uuid references public.community_comments(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists community_comments_post_idx on public.community_comments (post_id, created_at) where deleted_at is null;

drop trigger if exists community_comments_set_updated_at on public.community_comments;
create trigger community_comments_set_updated_at
before update on public.community_comments
for each row execute function public.set_updated_at();

create table if not exists public.community_reactions (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction text not null default 'like' check (reaction in ('like')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, reaction)
);

create table if not exists public.community_saves (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  saved_plan_id uuid references public.plans(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.calendar_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider public.tamie_calendar_provider not null,
  provider_user_id text,
  provider_email text,
  scopes text[] not null default '{}'::text[],
  token_reference text,
  expires_at timestamptz,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, provider, provider_user_id)
);

create index if not exists calendar_connections_user_idx on public.calendar_connections (user_id, provider);

drop trigger if exists calendar_connections_set_updated_at on public.calendar_connections;
create trigger calendar_connections_set_updated_at
before update on public.calendar_connections
for each row execute function public.set_updated_at();

create table if not exists public.calendar_exports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid references public.plans(id) on delete set null,
  provider public.tamie_calendar_provider not null,
  provider_calendar_id text,
  provider_event_ids text[] not null default '{}'::text[],
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  error_message text,
  exported_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists calendar_exports_user_idx on public.calendar_exports (user_id, created_at desc);
create index if not exists calendar_exports_plan_idx on public.calendar_exports (plan_id, created_at desc);

create table if not exists public.billing_customers (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  stripe_customer_id text not null unique,
  email text,
  billing_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

drop trigger if exists billing_customers_set_updated_at on public.billing_customers;
create trigger billing_customers_set_updated_at
before update on public.billing_customers
for each row execute function public.set_updated_at();

create table if not exists public.billing_prices (
  stripe_price_id text primary key,
  stripe_product_id text not null,
  lookup_key text unique,
  name text not null,
  description text not null default '',
  currency text not null,
  unit_amount integer not null check (unit_amount >= 0),
  interval public.tamie_billing_interval,
  interval_count integer,
  is_active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists billing_prices_set_updated_at on public.billing_prices;
create trigger billing_prices_set_updated_at
before update on public.billing_prices
for each row execute function public.set_updated_at();

create table if not exists public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  stripe_customer_id text not null,
  stripe_subscription_id text not null unique,
  stripe_price_id text references public.billing_prices(stripe_price_id) on delete set null,
  status text not null,
  current_period_start timestamptz,
  current_period_end timestamptz,
  trial_start timestamptz,
  trial_end timestamptz,
  cancel_at timestamptz,
  canceled_at timestamptz,
  ended_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists billing_subscriptions_user_idx on public.billing_subscriptions (user_id, status);

drop trigger if exists billing_subscriptions_set_updated_at on public.billing_subscriptions;
create trigger billing_subscriptions_set_updated_at
before update on public.billing_subscriptions
for each row execute function public.set_updated_at();

create table if not exists public.billing_invoices (
  stripe_invoice_id text primary key,
  user_id uuid references public.profiles(id) on delete set null,
  stripe_customer_id text not null,
  stripe_subscription_id text,
  status text not null,
  currency text,
  amount_due integer,
  amount_paid integer,
  hosted_invoice_url text,
  invoice_pdf text,
  period_start timestamptz,
  period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists billing_invoices_user_idx on public.billing_invoices (user_id, created_at desc);

drop trigger if exists billing_invoices_set_updated_at on public.billing_invoices;
create trigger billing_invoices_set_updated_at
before update on public.billing_invoices
for each row execute function public.set_updated_at();

create table if not exists public.billing_entitlements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  entitlement_key text not null,
  source text not null default 'subscription',
  active boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, entitlement_key, source)
);

create index if not exists billing_entitlements_active_idx
  on public.billing_entitlements (user_id, entitlement_key)
  where active = true;

drop trigger if exists billing_entitlements_set_updated_at on public.billing_entitlements;
create trigger billing_entitlements_set_updated_at
before update on public.billing_entitlements
for each row execute function public.set_updated_at();

create table if not exists public.stripe_webhook_events (
  stripe_event_id text primary key,
  event_type text not null,
  processed_at timestamptz,
  payload jsonb not null,
  error_message text,
  created_at timestamptz not null default now()
);

create table if not exists public.app_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  event_name text not null,
  plan_id uuid references public.plans(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists app_events_user_created_idx on public.app_events (user_id, created_at desc);
create index if not exists app_events_name_created_idx on public.app_events (event_name, created_at desc);

create or replace function public.can_read_plan(target_plan_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.plans p
    where p.id = target_plan_id
      and p.deleted_at is null
      and (
        p.visibility in ('public', 'unlisted')
        or p.owner_id = auth.uid()
        or exists (
          select 1 from public.plan_members m
          where m.plan_id = p.id
            and m.user_id = auth.uid()
            and m.accepted_at is not null
        )
      )
  );
$$;

create or replace function public.can_edit_plan(target_plan_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.plans p
    where p.id = target_plan_id
      and p.deleted_at is null
      and (
        p.owner_id = auth.uid()
        or exists (
          select 1 from public.plan_members m
          where m.plan_id = p.id
            and m.user_id = auth.uid()
            and m.accepted_at is not null
            and m.role in ('editor', 'admin')
        )
      )
  );
$$;

create or replace function public.is_published_post(target_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.community_posts p
    where p.id = target_post_id
      and p.status = 'published'
      and p.deleted_at is null
  );
$$;

grant usage on schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

grant select, insert, update, delete on table
  public.profiles,
  public.user_preferences,
  public.user_shells,
  public.plans,
  public.plan_members,
  public.plan_days,
  public.plan_items,
  public.community_posts,
  public.community_comments,
  public.community_reactions,
  public.community_saves,
  public.calendar_connections,
  public.calendar_exports,
  public.app_events
to anon, authenticated;

grant select on table
  public.shells,
  public.billing_prices,
  public.billing_customers,
  public.billing_subscriptions,
  public.billing_invoices,
  public.billing_entitlements
to anon, authenticated;

grant select, insert, update, delete on table
  public.billing_customers,
  public.billing_prices,
  public.billing_subscriptions,
  public.billing_invoices,
  public.billing_entitlements,
  public.stripe_webhook_events
to service_role;

alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.shells enable row level security;
alter table public.user_shells enable row level security;
alter table public.plans enable row level security;
alter table public.plan_members enable row level security;
alter table public.plan_days enable row level security;
alter table public.plan_items enable row level security;
alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_reactions enable row level security;
alter table public.community_saves enable row level security;
alter table public.calendar_connections enable row level security;
alter table public.calendar_exports enable row level security;
alter table public.billing_customers enable row level security;
alter table public.billing_prices enable row level security;
alter table public.billing_subscriptions enable row level security;
alter table public.billing_invoices enable row level security;
alter table public.billing_entitlements enable row level security;
alter table public.stripe_webhook_events enable row level security;
alter table public.app_events enable row level security;

drop policy if exists "profiles are private" on public.profiles;
create policy "profiles are private" on public.profiles
for all to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

drop policy if exists "preferences are private" on public.user_preferences;
create policy "preferences are private" on public.user_preferences
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "active shells are readable" on public.shells;
create policy "active shells are readable" on public.shells
for select to public
using (is_active = true);

drop policy if exists "user shells are private" on public.user_shells;
create policy "user shells are private" on public.user_shells
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "plans are readable by owner collaborators and public links" on public.plans;
create policy "plans are readable by owner collaborators and public links" on public.plans
for select to public
using (public.can_read_plan(id));

drop policy if exists "users can create owned plans" on public.plans;
create policy "users can create owned plans" on public.plans
for insert to authenticated
with check ((select auth.uid()) = owner_id);

drop policy if exists "plan editors can update plans" on public.plans;
create policy "plan editors can update plans" on public.plans
for update to authenticated
using (public.can_edit_plan(id))
with check (public.can_edit_plan(id));

drop policy if exists "owners can delete plans" on public.plans;
create policy "owners can delete plans" on public.plans
for delete to authenticated
using ((select auth.uid()) = owner_id);

drop policy if exists "plan members can read memberships" on public.plan_members;
create policy "plan members can read memberships" on public.plan_members
for select to authenticated
using (public.can_read_plan(plan_id));

drop policy if exists "plan owners can manage memberships" on public.plan_members;
create policy "plan owners can manage memberships" on public.plan_members
for all to authenticated
using (exists (select 1 from public.plans p where p.id = plan_id and p.owner_id = (select auth.uid())))
with check (exists (select 1 from public.plans p where p.id = plan_id and p.owner_id = (select auth.uid())));

drop policy if exists "plan days are readable with plan" on public.plan_days;
create policy "plan days are readable with plan" on public.plan_days
for select to public
using (public.can_read_plan(plan_id));

drop policy if exists "plan editors can manage days" on public.plan_days;
create policy "plan editors can manage days" on public.plan_days
for all to authenticated
using (public.can_edit_plan(plan_id))
with check (public.can_edit_plan(plan_id));

drop policy if exists "plan items are readable with plan" on public.plan_items;
create policy "plan items are readable with plan" on public.plan_items
for select to public
using (public.can_read_plan(plan_id));

drop policy if exists "plan editors can manage items" on public.plan_items;
create policy "plan editors can manage items" on public.plan_items
for all to authenticated
using (public.can_edit_plan(plan_id))
with check (public.can_edit_plan(plan_id));

drop policy if exists "published community posts are public" on public.community_posts;
create policy "published community posts are public" on public.community_posts
for select to public
using (status = 'published' and deleted_at is null);

drop policy if exists "authors can manage community posts" on public.community_posts;
create policy "authors can manage community posts" on public.community_posts
for all to authenticated
using ((select auth.uid()) = author_id)
with check ((select auth.uid()) = author_id);

drop policy if exists "published comments are readable" on public.community_comments;
create policy "published comments are readable" on public.community_comments
for select to public
using (deleted_at is null and public.is_published_post(post_id));

drop policy if exists "users can create comments on published posts" on public.community_comments;
create policy "users can create comments on published posts" on public.community_comments
for insert to authenticated
with check ((select auth.uid()) = author_id and public.is_published_post(post_id));

drop policy if exists "authors can update comments" on public.community_comments;
create policy "authors can update comments" on public.community_comments
for update to authenticated
using ((select auth.uid()) = author_id)
with check ((select auth.uid()) = author_id);

drop policy if exists "authors can delete comments" on public.community_comments;
create policy "authors can delete comments" on public.community_comments
for delete to authenticated
using ((select auth.uid()) = author_id);

drop policy if exists "reactions are readable on published posts" on public.community_reactions;
create policy "reactions are readable on published posts" on public.community_reactions
for select to public
using (public.is_published_post(post_id));

drop policy if exists "users manage own reactions" on public.community_reactions;
create policy "users manage own reactions" on public.community_reactions
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id and public.is_published_post(post_id));

drop policy if exists "saves are private" on public.community_saves;
create policy "saves are private" on public.community_saves
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id and public.is_published_post(post_id));

drop policy if exists "calendar connections are private" on public.calendar_connections;
create policy "calendar connections are private" on public.calendar_connections
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "calendar exports are private" on public.calendar_exports;
create policy "calendar exports are private" on public.calendar_exports
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "billing customers are private" on public.billing_customers;
create policy "billing customers are private" on public.billing_customers
for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "billing prices are public" on public.billing_prices;
create policy "billing prices are public" on public.billing_prices
for select to public
using (is_active = true);

drop policy if exists "billing subscriptions are private" on public.billing_subscriptions;
create policy "billing subscriptions are private" on public.billing_subscriptions
for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "billing invoices are private" on public.billing_invoices;
create policy "billing invoices are private" on public.billing_invoices
for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "billing entitlements are private" on public.billing_entitlements;
create policy "billing entitlements are private" on public.billing_entitlements
for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "users can write own app events" on public.app_events;
create policy "users can write own app events" on public.app_events
for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "users can read own app events" on public.app_events;
create policy "users can read own app events" on public.app_events
for select to authenticated
using ((select auth.uid()) = user_id);

-- Stripe webhook tables intentionally have no client-side insert/update policy.
-- Mutations should happen only from a Supabase Edge Function using the service role.
