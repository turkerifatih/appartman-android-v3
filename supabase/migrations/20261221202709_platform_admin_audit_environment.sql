create or replace function public.is_system_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.platform_role = 'system_admin'
  );
$$;

grant execute on function public.is_system_admin() to authenticated;

alter table public.profiles
  add column if not exists account_environment text not null default 'production'
  check (account_environment in ('production','test'));

alter table public.buildings
  add column if not exists environment text not null default 'production'
  check (environment in ('production','test'));

create or replace function public.protect_platform_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and old.platform_role is distinct from new.platform_role then
    raise exception 'Sistem rolünü kullanıcı kendisi değiştiremez.';
  end if;

  if (select auth.uid()) is not null
     and old.account_environment is distinct from new.account_environment
     and not public.is_system_admin() then
    raise exception 'Ortam sınıflandırmasını yalnızca sistem yöneticisi değiştirebilir.';
  end if;

  return new;
end;
$$;

create or replace function public.set_building_environment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_environment text;
begin
  if new.created_by is not null then
    select p.account_environment into v_environment
    from public.profiles p where p.id = new.created_by;
    if v_environment in ('production','test') then
      new.environment := v_environment;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists set_building_environment_before_insert on public.buildings;
create trigger set_building_environment_before_insert
before insert on public.buildings
for each row execute function public.set_building_environment();

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_platform_role text not null default 'user',
  actor_building_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  building_id uuid references public.buildings(id) on delete set null,
  environment text not null default 'production' check (environment in ('production','test')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_at_idx on public.audit_logs(created_at desc);
create index if not exists audit_logs_actor_idx on public.audit_logs(actor_user_id,created_at desc);
create index if not exists audit_logs_building_idx on public.audit_logs(building_id,created_at desc);
create index if not exists audit_logs_environment_idx on public.audit_logs(environment,created_at desc);

alter table public.audit_logs enable row level security;
revoke all on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;

drop policy if exists audit_logs_read_authorized on public.audit_logs;
create policy audit_logs_read_authorized on public.audit_logs
for select to authenticated
using (
  public.is_system_admin()
  or actor_user_id = (select auth.uid())
  or (building_id is not null and public.has_building_role(building_id, array['owner','admin']))
);

create or replace function public.capture_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else '{}'::jsonb end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else '{}'::jsonb end;
  v_row jsonb;
  v_actor uuid;
  v_building uuid;
  v_environment text := 'production';
  v_platform_role text := 'system';
  v_building_role text;
  v_entity_id text;
  v_changed text[];
begin
  v_row := case when tg_op = 'DELETE' then v_old else v_new end;

  v_actor := (select auth.uid());
  if v_actor is null and tg_table_name = 'sync_logs' then
    v_actor := nullif(v_row->>'user_id','')::uuid;
  end if;

  if tg_table_name = 'buildings' then
    v_building := nullif(v_row->>'id','')::uuid;
    v_environment := coalesce(v_row->>'environment','production');
    v_entity_id := v_row->>'id';
  elsif tg_table_name in ('building_members','app_states','sync_logs') then
    v_building := nullif(v_row->>'building_id','')::uuid;
    v_entity_id := coalesce(v_row->>'id',v_row->>'user_id');
    select b.environment into v_environment from public.buildings b where b.id=v_building;
    v_environment := coalesce(v_environment,'production');
  elsif tg_table_name = 'profiles' then
    v_entity_id := v_row->>'id';
    v_environment := coalesce(v_row->>'account_environment','production');
  end if;

  if v_actor is not null then
    select p.platform_role into v_platform_role from public.profiles p where p.id=v_actor;
    v_platform_role := coalesce(v_platform_role,'user');
    if v_building is not null then
      select m.role into v_building_role from public.building_members m
      where m.building_id=v_building and m.user_id=v_actor;
    end if;
  end if;

  if tg_op = 'INSERT' then
    select array_agg(k) into v_changed from jsonb_object_keys(v_new) as x(k)
      where k not in ('created_at','updated_at','data','details');
  elsif tg_op = 'DELETE' then
    select array_agg(k) into v_changed from jsonb_object_keys(v_old) as x(k)
      where k not in ('created_at','updated_at','data','details');
  else
    select array_agg(n.key) into v_changed
    from jsonb_each(v_new) n
    join jsonb_each(v_old) o on o.key=n.key
    where n.value is distinct from o.value
      and n.key not in ('created_at','updated_at','data','details');
    if tg_table_name='app_states'
       and (v_new->'data') is distinct from (v_old->'data') then
      v_changed := array_append(coalesce(v_changed,'{}'::text[]),'data_changed');
    end if;
  end if;

  insert into public.audit_logs(
    actor_user_id,actor_platform_role,actor_building_role,action,
    entity_type,entity_id,building_id,environment,metadata
  ) values (
    v_actor,v_platform_role,v_building_role,lower(tg_op),
    tg_table_name,v_entity_id,v_building,v_environment,
    jsonb_build_object('changed_fields',coalesce(to_jsonb(v_changed),'[]'::jsonb))
  );

  return case when tg_op='DELETE' then old else new end;
end;
$$;

drop trigger if exists audit_profiles_change on public.profiles;
create trigger audit_profiles_change after update on public.profiles
for each row execute function public.capture_audit_log();

drop trigger if exists audit_buildings_change on public.buildings;
create trigger audit_buildings_change after insert or update or delete on public.buildings
for each row execute function public.capture_audit_log();

drop trigger if exists audit_building_members_change on public.building_members;
create trigger audit_building_members_change after insert or update or delete on public.building_members
for each row execute function public.capture_audit_log();

drop trigger if exists audit_app_states_change on public.app_states;
create trigger audit_app_states_change after insert or update or delete on public.app_states
for each row execute function public.capture_audit_log();

drop trigger if exists audit_sync_logs_insert on public.sync_logs;
create trigger audit_sync_logs_insert after insert on public.sync_logs
for each row execute function public.capture_audit_log();
-- The one-time, account-specific provisioning and audit data are intentionally excluded.
