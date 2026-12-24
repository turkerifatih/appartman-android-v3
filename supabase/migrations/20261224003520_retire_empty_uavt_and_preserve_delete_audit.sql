-- The manual address flow does not use the retired, empty UAVT catalog.
-- Never drop nonempty tables or follow dependent objects with CASCADE.
lock table public.address_streets_uavt,public.address_neighborhoods_uavt,public.address_districts_uavt in access exclusive mode;
do $$
begin
 if exists(select from public.address_streets_uavt) or exists(select from public.address_neighborhoods_uavt)
 or exists(select from public.address_districts_uavt) then raise exception 'UAVT kataloğu boş değil.';end if;
end $$;
drop table public.address_streets_uavt restrict;
drop table public.address_neighborhoods_uavt restrict;
drop table public.address_districts_uavt restrict;

alter table public.app_states alter column app_version set default '3.4.0';
CREATE OR REPLACE FUNCTION public.capture_audit_log()RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Preserve audit events after physical deletion without referencing a deleted FK.
  if tg_op='DELETE' and not exists(select from public.buildings where id=v_building) then
    v_building:=null;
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
$function$
;
