alter table public.user_preferences add column if not exists liked_designs text[] not null default '{}';

-- Apply to the existing launch schema. Each call commits one complete planner edit.
create or replace function public.save_plan_snapshot(
  plan_id_input uuid, request_id uuid, expected_update timestamptz, snapshot jsonb
) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp
as $$
declare
  saved public.plans;
  cfg jsonb := snapshot->'config';
  blocks jsonb := snapshot->'events';
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if nullif(trim(snapshot->>'name'), '') is null
    or jsonb_typeof(cfg->'dayLabels') is distinct from 'array'
    or jsonb_array_length(cfg->'dayLabels') = 0
    or jsonb_typeof(blocks) is distinct from 'array' then
    raise exception 'A plan needs a name, days and a block list.';
  end if;
  if exists (select 1 from jsonb_array_elements(blocks) b where
    nullif(b->>'id', '') is null or (b->>'dayIndex')::int not between 0 and jsonb_array_length(cfg->'dayLabels') - 1
    or (b->>'startMinute')::int < (cfg->>'startHour')::int * 60
    or (b->>'startMinute')::int + (b->>'durationMinutes')::int > (cfg->>'endHour')::int * 60) then
    raise exception 'A block falls outside the plan.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(plan_id_input::text, 0));
  select * into saved from public.plans
    where id = plan_id_input and owner_id = auth.uid() and deleted_at is null for update;
  if found then
    if saved.metadata->>'lastSaveRequest' = request_id::text then return to_jsonb(saved); end if;
    if expected_update is distinct from saved.updated_at then
      raise exception 'This plan changed elsewhere. Reopen it from your library before saving changes.';
    end if;
    update public.plans set title = trim(snapshot->>'name'),
      allow_overlap = (snapshot->>'allowOverlap')::boolean,
      show_time_on_block = (snapshot->>'showTimeOnBlock')::boolean,
      metadata = metadata || jsonb_build_object('lastSaveRequest', request_id)
      where id = plan_id_input;
  else
    if expected_update is not null then raise exception 'This plan is no longer available.'; end if;
    insert into public.plans (id, owner_id, kind, title, timezone, start_hour, end_hour,
      start_date, end_date, allow_overlap, show_time_on_block, metadata)
    values (plan_id_input, auth.uid(), (snapshot->>'kind')::public.tamie_plan_kind,
      trim(snapshot->>'name'), snapshot->>'timezone', (cfg->>'startHour')::int, (cfg->>'endHour')::int,
      (cfg->>'startDate')::date, (cfg->>'endDate')::date,
      (snapshot->>'allowOverlap')::boolean, (snapshot->>'showTimeOnBlock')::boolean,
      jsonb_strip_nulls(jsonb_build_object('plannerTitle', cfg->>'title', 'plannerMode', cfg->>'mode',
        'sourceCommunityDesign', snapshot->>'sourceCommunityDesign', 'lastSaveRequest', request_id)));
  end if;

  insert into public.plan_days (plan_id, day_index, label, sort_order, calendar_date)
    select plan_id_input, i-1, label, i-1, (cfg->>'startDate')::date + (i-1)::int
    from jsonb_array_elements_text(cfg->'dayLabels') with ordinality as days(label, i)
    on conflict (plan_id, day_index) do update set label = excluded.label, sort_order = excluded.sort_order;

  update public.plan_items set client_key = id::text
    where plan_id = plan_id_input and deleted_at is null and client_key is null;
  delete from public.plan_items where plan_id = plan_id_input and deleted_at is null
    and client_key not in (select b->>'id' from jsonb_array_elements(blocks) b);
  insert into public.plan_items (plan_id, day_id, client_key, activity_name, color,
    day_index, start_minute, duration_minutes, sort_order, position)
    select plan_id_input, d.id, b->>'id', b->>'activityName', b->>'color',
      (b->>'dayIndex')::int, (b->>'startMinute')::int, (b->>'durationMinutes')::int, i-1,
      jsonb_build_object('hourIndex', b->'hourIndex')
    from jsonb_array_elements(blocks) with ordinality as items(b, i)
    left join public.plan_days d on d.plan_id = plan_id_input and d.day_index = (b->>'dayIndex')::int
    on conflict (plan_id, client_key) where client_key is not null and deleted_at is null
    do update set day_id = excluded.day_id, activity_name = excluded.activity_name, color = excluded.color,
      day_index = excluded.day_index, start_minute = excluded.start_minute,
      duration_minutes = excluded.duration_minutes, sort_order = excluded.sort_order, position = excluded.position;

  select * into strict saved from public.plans where id = plan_id_input;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.save_plan_snapshot(uuid, uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.save_plan_snapshot(uuid, uuid, timestamptz, jsonb) to authenticated;
