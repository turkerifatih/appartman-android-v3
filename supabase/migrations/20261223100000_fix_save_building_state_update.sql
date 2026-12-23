-- Hata: p_expected_revision > 0 iken INSERT ... SELECT satır üretmiyor,
-- ON CONFLICT DO UPDATE hiç çalışmıyor ve her güncelleme "SÜRÜM ÇAKIŞMASI" veriyor.
-- Düzeltme: ilk kayıt (INSERT) ile güncelleme (UPDATE) ayrıldı. Diğer kurallar aynı.
create or replace function public.save_building_state(
  p_building_id uuid, p_expected_revision bigint, p_data jsonb,
  p_app_version text, p_schema_version integer, p_idempotency_key uuid
) returns bigint
language plpgsql security definer set search_path to ''
as $function$
declare
  v_user_id uuid;
  v_new_revision bigint;
  v_existing_revision bigint;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Önce giriş yapmalısınız.';
  end if;

  if p_expected_revision is null or p_expected_revision < 0
     or p_data is null or p_idempotency_key is null
     or nullif(trim(p_app_version), '') is null
     or p_schema_version is null or p_schema_version < 1 then
    raise exception 'Sürüm, veri veya işlem anahtarı geçersiz.';
  end if;

  if not public.has_building_role(p_building_id, array['owner','admin','treasurer']) then
    raise exception 'Bu apartmanda kayıt güncelleme yetkiniz yok.';
  end if;

  -- Aynı apartmana ait eşzamanlı kayıtları sıraya alır.
  perform pg_advisory_xact_lock(hashtextextended(p_building_id::text, 0));

  -- Aynı istek tekrar geldiyse önceki sonucu döndürür.
  select sl.cloud_revision into v_existing_revision
  from public.sync_logs sl
  where sl.building_id = p_building_id and sl.idempotency_key = p_idempotency_key;
  if found then
    return v_existing_revision;
  end if;

  if p_expected_revision = 0 then
    insert into public.app_states
      (building_id, app_version, schema_version, revision, data, updated_by, updated_at)
    values
      (p_building_id, p_app_version, p_schema_version, 1, p_data, v_user_id, now())
    on conflict (building_id) do nothing
    returning revision into v_new_revision;
  else
    update public.app_states as s
    set app_version = p_app_version,
        schema_version = p_schema_version,
        revision = s.revision + 1,
        data = p_data,
        updated_by = v_user_id,
        updated_at = now()
    where s.building_id = p_building_id
      and s.revision = p_expected_revision
      and s.schema_version <= p_schema_version  -- eski şema yeni veriyi ezemesin
    returning s.revision into v_new_revision;
  end if;

  if v_new_revision is null then
    raise exception 'SÜRÜM ÇAKIŞMASI: Bulut verisi başka bir cihazda güncellenmiş veya uygulama sürümü eski. Önce güncel veriyi eşitleyin.';
  end if;

  insert into public.sync_logs
    (building_id, user_id, operation, app_version, local_revision, cloud_revision, details, idempotency_key)
  values
    (p_building_id, v_user_id, 'state_save', p_app_version, v_new_revision, v_new_revision,
     jsonb_build_object('schema_version', p_schema_version), p_idempotency_key);

  update public.buildings
  set app_version = p_app_version, last_sync_at = now()
  where id = p_building_id;

  return v_new_revision;
end;
$function$;
