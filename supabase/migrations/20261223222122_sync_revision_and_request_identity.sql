-- Serialize writes and transfers on the same building. Only the RPC can change state.
create or replace function public.save_building_state(
 p_building_id uuid, p_expected_revision bigint, p_data jsonb,
 p_app_version text, p_schema_version integer, p_idempotency_key uuid
) returns bigint language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 old public.app_states%rowtype;
 prev public.sync_logs%rowtype;
 rev bigint;
 fingerprint text;
begin
 if actor is null or p_building_id is null or p_expected_revision is null or p_expected_revision<0
  or p_idempotency_key is null or jsonb_typeof(p_data) is distinct from 'object'
  or nullif(trim(p_app_version),'') is null or p_schema_version is distinct from 14 then
  raise exception 'Geçersiz kayıt veya desteklenmeyen veri şeması.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_building_id::text,0));
 if not public.has_building_role(p_building_id,array['owner','admin','treasurer'])
    or not exists(select 1 from public.buildings where id=p_building_id and status='active') then
  raise exception 'Yapıyı güncelleme yetkiniz yok.' using errcode='42501';
 end if;
 if coalesce(p_data#>>'{cfg,localBuildingUuid}',p_building_id::text)<>p_building_id::text
    or coalesce(p_data#>>'{cfg,cloudBuildingId}',p_building_id::text)<>p_building_id::text then
  raise exception 'Yapı kimliği uyuşmuyor.';
 end if;
 fingerprint:=encode(sha256(convert_to(jsonb_build_array(p_expected_revision,p_schema_version,p_data)::text,'UTF8')),'hex');
 select * into prev from public.sync_logs where building_id=p_building_id and idempotency_key=p_idempotency_key;
 if found then
  if prev.user_id is distinct from actor or prev.details->>'request' is distinct from fingerprint then
   raise exception 'İşlem anahtarı başka bir kayıt için kullanılmış.';
  end if;
  return prev.cloud_revision;
 end if;
 select * into old from public.app_states where building_id=p_building_id for update;
 if coalesce(old.revision,0)<>p_expected_revision or old.schema_version>p_schema_version then
  raise exception 'SÜRÜM ÇAKIŞMASI: Veriler değişti. Yerel kayıtlar korunuyor.';
 end if;
 if old.data=p_data and old.schema_version=p_schema_version then
  rev:=old.revision;
 else
  rev:=p_expected_revision+1;
  insert into public.app_states(building_id,app_version,schema_version,revision,data,updated_by,updated_at)
    values(p_building_id,p_app_version,p_schema_version,rev,p_data,actor,now())
   on conflict(building_id) do update set app_version=excluded.app_version,schema_version=excluded.schema_version,
    revision=excluded.revision,data=excluded.data,updated_by=actor,updated_at=now();
  update public.buildings set app_version=p_app_version,last_sync_at=now() where id=p_building_id;
 end if;
 insert into public.sync_logs(building_id,user_id,operation,app_version,local_revision,cloud_revision,details,idempotency_key)
 values(p_building_id,actor,'state_save',p_app_version,rev,rev,
   jsonb_build_object('schema_version',p_schema_version,'request',fingerprint),p_idempotency_key);
 return rev;
end $$;
revoke all on function public.save_building_state(uuid,bigint,jsonb,text,integer,uuid) from public,anon;
grant execute on function public.save_building_state(uuid,bigint,jsonb,text,integer,uuid) to authenticated;
