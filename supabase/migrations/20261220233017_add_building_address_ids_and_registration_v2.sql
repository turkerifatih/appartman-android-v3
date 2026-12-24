alter table public.buildings
  add column if not exists avenue text,
  add column if not exists building_type text,
  add column if not exists block_count integer;

alter table public.buildings
  drop constraint if exists buildings_block_count_check;
alter table public.buildings
  add constraint buildings_block_count_check
  check (block_count is null or block_count > 0);

create or replace function public.register_building_v2(
  p_name text,
  p_manager_name text,
  p_manager_phone text,
  p_province_id smallint,
  p_district_id bigint,
  p_neighborhood_id bigint,
  p_avenue text,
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
as $function$
declare
  v_user_id uuid;
  v_building_id uuid;
  v_city text;
  v_district text;
  v_neighborhood text;
  v_address text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Önce giriş yapmalısınız.';
  end if;

  if nullif(trim(coalesce(p_name, '')), '') is null
     or nullif(trim(coalesce(p_manager_name, '')), '') is null
     or p_province_id is null
     or p_district_id is null
     or p_neighborhood_id is null
     or nullif(trim(coalesce(p_building_no, '')), '') is null
     or (nullif(trim(coalesce(p_avenue, '')), '') is null
         and nullif(trim(coalesce(p_street, '')), '') is null) then
    raise exception 'Yapı adı, yönetici adı, il, ilçe, mahalle, bina/site adı ve cadde veya sokaktan en az biri zorunludur.';
  end if;

  if p_building_type not in ('Apartman','Site') then
    raise exception 'Yapı türü geçersiz.';
  end if;
  if p_building_type = 'Site' and (p_block_count is null or p_block_count < 1) then
    raise exception 'Site için blok sayısı zorunludur.';
  end if;
  if p_building_type = 'Apartman' then
    p_block_count := null;
  end if;

  select p.name, d.name, n.name
    into v_city, v_district, v_neighborhood
  from public.address_provinces p
  join public.address_districts d on d.province_id = p.id and d.id = p_district_id
  join public.address_neighborhoods n on n.district_id = d.id and n.id = p_neighborhood_id
  where p.id = p_province_id;

  if v_city is null then
    raise exception 'İl, ilçe ve mahalle seçimleri birbiriyle uyumlu değil.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 1));

  if (select count(*) from public.building_members where user_id = v_user_id) >= 2 then
    raise exception 'Bir hesap en fazla iki yapıya kayıt olabilir.';
  end if;

  v_address := concat_ws(' ',
    v_neighborhood || ' Mah.',
    nullif(trim(coalesce(p_avenue, '')), '') || case when nullif(trim(coalesce(p_avenue, '')), '') is not null then ' Cd.' end,
    nullif(trim(coalesce(p_street, '')), '') || case when nullif(trim(coalesce(p_street, '')), '') is not null then ' Sk.' end,
    'No:', trim(p_building_no),
    v_district, v_city
  );

  insert into public.buildings (
    name, address, created_by,
    manager_name, manager_phone, manager_email,
    city, district, neighborhood, avenue, street,
    building_no, address_detail, building_type, block_count,
    province_id, district_id, neighborhood_id, status
  )
  values (
    trim(p_name), v_address, v_user_id,
    trim(p_manager_name), nullif(trim(coalesce(p_manager_phone, '')), ''),
    (select u.email from auth.users u where u.id = v_user_id),
    v_city, v_district, v_neighborhood,
    nullif(trim(coalesce(p_avenue, '')), ''),
    nullif(trim(coalesce(p_street, '')), ''),
    trim(p_building_no), nullif(trim(coalesce(p_address_detail, '')), ''),
    p_building_type, p_block_count,
    p_province_id, p_district_id, p_neighborhood_id, 'active'
  )
  returning id into v_building_id;

  if not exists (
    select 1 from public.building_members
    where building_id = v_building_id and user_id = v_user_id and role = 'owner'
  ) then
    raise exception 'Yapı sahibi üyeliği oluşturulamadı.';
  end if;

  return v_building_id;
end;
$function$;

revoke all on function public.register_building_v2(text,text,text,smallint,bigint,bigint,text,text,text,text,integer,text) from public, anon;
grant execute on function public.register_building_v2(text,text,text,smallint,bigint,bigint,text,text,text,text,integer,text) to authenticated;
