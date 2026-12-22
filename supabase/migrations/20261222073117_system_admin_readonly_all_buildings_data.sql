-- Correct validation and provide system-admin SELECT-only visibility.
create or replace function public.prepare_building_address_package()
returns trigger language plpgsql set search_path = '' as $$
declare v_road text;
begin
  new.name := btrim(coalesce(new.name,''));
  new.city := btrim(coalesce(new.city,''));
  new.district := btrim(coalesce(new.district,''));
  new.neighborhood := btrim(coalesce(new.neighborhood,''));
  new.avenue := nullif(btrim(coalesce(new.avenue,'')),'');
  new.street := nullif(btrim(coalesce(new.street,'')),'');
  new.building_no := btrim(coalesce(new.building_no,''));
  new.address_detail := nullif(btrim(coalesce(new.address_detail,'')),'');
  if new.name = '' or new.city = '' or new.district = '' or new.neighborhood = '' or new.building_no = '' then
    raise exception 'Yapı adı, il, ilçe, mahalle ve bina numarası zorunludur.';
  end if;
  if (new.avenue is null and new.street is null) or (new.avenue is not null and new.street is not null) then
    raise exception 'Bulvar veya Cadde/Sokak alanlarından yalnızca biri doldurulmalıdır.';
  end if;
  if new.building_type is null or new.building_type not in ('Apartman','Site') then
    raise exception 'Yapı türü geçersiz.';
  end if;
  if new.building_type = 'Site' and coalesce(new.block_count,0) < 1 then
    raise exception 'Site için geçerli blok sayısı zorunludur.';
  end if;
  if new.building_type = 'Apartman' then new.block_count := null; end if;
  v_road := case when new.avenue is not null then new.avenue else new.street end;
  new.address := concat_ws(', ',new.neighborhood || ' Mah.',v_road,'No: ' || new.building_no,new.district,new.city,new.address_detail);
  new.address_key := lower(regexp_replace(btrim(new.address), '\\s+', ' ', 'g'));
  new.address_package := jsonb_build_object('city',new.city,'district',new.district,'neighborhood',new.neighborhood,
    'avenue',new.avenue,'street',new.street,'building_no',new.building_no,'address_detail',new.address_detail,
    'building_type',new.building_type,'block_count',new.block_count);
  return new;
end;
$$;

drop policy if exists building_members_read_system_admin on public.building_members;
create policy building_members_read_system_admin on public.building_members for select to authenticated using (public.is_system_admin());
drop policy if exists app_states_read_system_admin on public.app_states;
create policy app_states_read_system_admin on public.app_states for select to authenticated using (public.is_system_admin());
drop policy if exists sync_logs_read_system_admin on public.sync_logs;
create policy sync_logs_read_system_admin on public.sync_logs for select to authenticated using (public.is_system_admin());
drop policy if exists appartman_documents_read_system_admin on storage.objects;
create policy appartman_documents_read_system_admin on storage.objects for select to authenticated using (bucket_id='appartman-documents' and public.is_system_admin());
drop policy if exists building_documents_read_system_admin on storage.objects;
create policy building_documents_read_system_admin on storage.objects for select to authenticated using (bucket_id='building-documents' and public.is_system_admin());