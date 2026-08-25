-- Hotfix for reset databases that were created before the explicit API grants
-- were added to the launch schema. Safe to run more than once.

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

drop trigger if exists profiles_set_id_from_auth on public.profiles;
create trigger profiles_set_id_from_auth
before insert on public.profiles
for each row execute function public.set_profile_id_from_auth();

drop trigger if exists user_preferences_set_user_id_from_auth on public.user_preferences;
create trigger user_preferences_set_user_id_from_auth
before insert on public.user_preferences
for each row execute function public.set_user_id_from_auth();

drop trigger if exists user_shells_set_user_id_from_auth on public.user_shells;
create trigger user_shells_set_user_id_from_auth
before insert on public.user_shells
for each row execute function public.set_user_id_from_auth();

drop trigger if exists plans_set_owner_from_auth on public.plans;
create trigger plans_set_owner_from_auth
before insert on public.plans
for each row execute function public.set_plan_owner_from_auth();

drop policy if exists "users can create owned plans" on public.plans;
create policy "users can create owned plans" on public.plans
for insert to authenticated
with check ((select auth.uid()) = owner_id);
