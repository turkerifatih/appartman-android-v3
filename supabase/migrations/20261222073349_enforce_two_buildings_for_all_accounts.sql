-- The two-building account quota applies to system admins as well.
-- System-admin read-only visibility does not grant extra building memberships.
create or replace function public.register_building_v5(
  p_name text,p_manager_name text,p_manager_phone text,p_city text,p_district text,
  p_neighborhood text,p_avenue text,p_street text,p_building_no text,p_building_type text,
  p_block_count integer default null,p_address_detail text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid; v_building_id uuid; v_address text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Önce giriş yapmalısınız.'; end if;
  if nullif(btrim(coalesce(p_name,'')),'') is null or nullif(btrim(coalesce(p_manager_name,'')),'') is null
     or nullif(btrim(coalesce(p_city,'')),'') is null or nullif(btrim(coalesce(p_district,'')),'') is null
     or nullif(btrim(coalesce(p_neighborhood,'')),'') is null or nullif(btrim(coalesce(p_building_no,'')),'') is null then
    raise exception 'Yapı adı, yönetici adı ve açık adres alanları zorunludur.';
  end if;
  if (nullif(btrim(coalesce(p_avenue,'')),'') is null and nullif(btrim(coalesce(p_street,'')),'') is null)
     or (nullif(btrim(coalesce(p_avenue,'')),'') is not null and nullif(btrim(coalesce(p_street,'')),'') is not null) then
    raise exception 'Bulvar veya Cadde/Sokak alanlarından yalnızca biri doldurulmalıdır.';
  end if;
  if p_building_type is null or p_building_type not in ('Apartman','Site') then raise exception 'Yapı türü geçersiz.'; end if;
  if p_building_type = 'Site' and coalesce(p_block_count,0) < 1 then raise exception 'Site için geçerli blok sayısı zorunludur.'; end if;
  if p_building_type = 'Apartman' then p_block_count := null; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 1));
  if (select count(*) from public.building_members where user_id=v_user_id) >= 2 then
    raise exception 'Bir hesap en fazla iki yapıya kayıt olabilir.' using errcode='check_violation';
  end if;
  v_address := concat_ws(', ',btrim(p_neighborhood) || ' Mah.',
    coalesce(nullif(btrim(coalesce(p_avenue,'')),''),nullif(btrim(coalesce(p_street,'')),'')),
    'No: ' || btrim(p_building_no),btrim(p_district),btrim(p_city),nullif(btrim(coalesce(p_address_detail,'')),''));
  begin
    insert into public.buildings
      (name,address,created_by,manager_name,manager_phone,manager_email,city,district,neighborhood,avenue,street,building_no,address_detail,building_type,block_count,status)
    values
      (btrim(p_name),v_address,v_user_id,btrim(p_manager_name),nullif(btrim(coalesce(p_manager_phone,'')),''),(select u.email from auth.users u where u.id=v_user_id),
       btrim(p_city),btrim(p_district),btrim(p_neighborhood),nullif(btrim(coalesce(p_avenue,'')),''),nullif(btrim(coalesce(p_street,'')),''),btrim(p_building_no),
       nullif(btrim(coalesce(p_address_detail,'')),''),p_building_type,p_block_count,'active')
    returning id into v_building_id;
  exception when unique_violation then
    raise exception 'Aynı yapı adı ve açık adresle kayıtlı bir yapı zaten bulunuyor.' using errcode='unique_violation';
  end;
  if not exists (select 1 from public.building_members where building_id=v_building_id and user_id=v_user_id and role='owner') then
    raise exception 'Yapı sahibi üyeliği oluşturulamadı.';
  end if;
  return v_building_id;
end;
$$;
revoke all on function public.register_building_v5(text,text,text,text,text,text,text,text,text,text,integer,text) from public,anon;
grant execute on function public.register_building_v5(text,text,text,text,text,text,text,text,text,text,integer,text) to authenticated;

create or replace function public.enforce_profile_building_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 1));
  if (select count(*) from public.building_members m where m.user_id=new.user_id) >= 2 then
    raise exception 'Bir hesap en fazla iki yapıya kayıt olabilir.' using errcode='check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_profile_building_limit() from public,anon,authenticated;