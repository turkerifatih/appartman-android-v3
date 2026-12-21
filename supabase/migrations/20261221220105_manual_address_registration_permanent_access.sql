-- APPartman 3.3.1: manual address registration and permanent account access
-- Keep legacy address catalog tables and their FK data intact; the app no longer depends on them.

create unique index if not exists buildings_active_name_address_exact_uidx
  on public.buildings (lower(btrim(name)), lower(btrim(address)))
  where status <> 'deleted';

create or replace function public.register_building_v4(
  p_name text,
  p_manager_name text,
  p_manager_phone text,
  p_city text,
  p_district text,
  p_neighborhood text,
  p_street text,
  p_building_no text,
  p_building_type text,
  p_block_count integer default null,
  p_address_detail text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_building_id uuid;
  v_address text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Önce giriş yapmalısınız.'; end if;
  if nullif(btrim(coalesce(p_name,'')), '') is null
     or nullif(btrim(coalesce(p_manager_name,'')), '') is null
     or nullif(btrim(coalesce(p_city,'')), '') is null
     or nullif(btrim(coalesce(p_district,'')), '') is null
     or nullif(btrim(coalesce(p_neighborhood,'')), '') is null
     or nullif(btrim(coalesce(p_street,'')), '') is null
     or nullif(btrim(coalesce(p_building_no,'')), '') is null then
    raise exception 'Yapı adı, yönetici adı ve açık adres alanları zorunludur.';
  end if;
  if p_building_type is null or p_building_type not in ('Apartman','Site') then raise exception 'Yapı türü geçersiz.'; end if;
  if p_building_type = 'Site' and (p_block_count is null or p_block_count < 1) then raise exception 'Site için geçerli blok sayısı zorunludur.'; end if;
  if p_building_type = 'Apartman' then p_block_count := null; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 1));
  if (select count(*) from public.building_members where user_id = v_user_id) >= 2 and not public.is_system_admin() then
    raise exception 'Bir hesap en fazla iki yapıya kayıt olabilir.';
  end if;
  v_address := concat_ws(', ', btrim(p_neighborhood) || ' Mah.', btrim(p_street), 'No: ' || btrim(p_building_no), btrim(p_district), btrim(p_city), nullif(btrim(coalesce(p_address_detail,'')), ''));
  if exists (select 1 from public.buildings b where b.status <> 'deleted' and lower(btrim(b.name)) = lower(btrim(p_name)) and lower(btrim(coalesce(b.address,''))) = lower(btrim(v_address))) then
    raise exception 'Aynı yapı adı ve açık adresle kayıtlı bir yapı zaten bulunuyor.';
  end if;
  insert into public.buildings (name,address,created_by,manager_name,manager_phone,manager_email,city,district,neighborhood,avenue,street,building_no,address_detail,building_type,block_count,status)
  values (btrim(p_name),v_address,v_user_id,btrim(p_manager_name),nullif(btrim(coalesce(p_manager_phone,'')),''),(select u.email from auth.users u where u.id=v_user_id),btrim(p_city),btrim(p_district),btrim(p_neighborhood),null,btrim(p_street),btrim(p_building_no),nullif(btrim(coalesce(p_address_detail,'')),''),p_building_type,p_block_count,'active')
  returning id into v_building_id;
  if not exists (select 1 from public.building_members where building_id=v_building_id and user_id=v_user_id and role='owner') then raise exception 'Yapı sahibi üyeliği oluşturulamadı.'; end if;
  return v_building_id;
end;
$$;
revoke all on function public.register_building_v4(text,text,text,text,text,text,text,text,text,integer,text) from public, anon;
grant execute on function public.register_building_v4(text,text,text,text,text,text,text,text,text,integer,text) to authenticated;
revoke all on function public.register_building_v3(text,text,text,smallint,bigint,text,bigint,text,text,text,text,text,integer,text) from public, anon, authenticated;
comment on function public.register_building_v4(text,text,text,text,text,text,text,text,text,integer,text) is 'Creates a building using user-entered address text; no address catalog dependency. Enforces exact duplicate check and two-building account quota.';
