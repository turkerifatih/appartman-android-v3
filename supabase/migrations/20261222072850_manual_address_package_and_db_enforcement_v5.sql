-- APPartman 3.3.1: manual address package, DB-enforced uniqueness and two-building limit.
-- Existing building rows and financial data are preserved.

alter table public.buildings
  add column if not exists address_package jsonb not null default '{}'::jsonb,
  add column if not exists address_key text;

-- Backfill a stable key for existing rows without rewriting their displayed address.
update public.buildings
set address_key = lower(regexp_replace(btrim(coalesce(address,'')), '\s+', ' ', 'g'))
where address_key is null;

create or replace function public.prepare_building_address_package()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_road text;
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
  if new.building_type not in ('Apartman','Site') then
    raise exception 'Yapı türü geçersiz.';
  end if;
  if new.building_type = 'Site' and coalesce(new.block_count,0) < 1 then
    raise exception 'Site için geçerli blok sayısı zorunludur.';
  end if;
  if new.building_type = 'Apartman' then new.block_count := null; end if;

  v_road := case when new.avenue is not null then new.avenue else new.street end;
  new.address := concat_ws(', ',
    new.neighborhood || ' Mah.',
    v_road,
    'No: ' || new.building_no,
    new.district,
    new.city,
    new.address_detail
  );
  new.address_key := lower(regexp_replace(btrim(new.address), '\s+', ' ', 'g'));
  new.address_package := jsonb_build_object(
    'city',new.city,
    'district',new.district,
    'neighborhood',new.neighborhood,
    'avenue',new.avenue,
    'street',new.street,
    'building_no',new.building_no,
    'address_detail',new.address_detail,
    'building_type',new.building_type,
    'block_count',new.block_count
  );
  return new;
end;
$$;

drop trigger if exists trg_prepare_building_address_package on public.buildings;
create trigger trg_prepare_building_address_package
before insert or update of name,city,district,neighborhood,avenue,street,building_no,address_detail,building_type,block_count
on public.buildings
for each row execute function public.prepare_building_address_package();

create unique index if not exists buildings_name_address_key_active_uidx
on public.buildings (lower(btrim(name)), address_key)
where status <> 'deleted';

-- Only the SECURITY DEFINER registration RPC may create buildings.
drop policy if exists building_create_self on public.buildings;
revoke insert on public.buildings from anon, authenticated;

create or replace function public.register_building_v5(
  p_name text,
  p_manager_name text,
  p_manager_phone text,
  p_city text,
  p_district text,
  p_neighborhood text,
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
as $$
declare
  v_user_id uuid;
  v_building_id uuid;
  v_address text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Önce giriş yapmalısınız.'; end if;
  if nullif(btrim(coalesce(p_name,'')),'') is null
     or nullif(btrim(coalesce(p_manager_name,'')),'') is null
     or nullif(btrim(coalesce(p_city,'')),'') is null
     or nullif(btrim(coalesce(p_district,'')),'') is null
     or nullif(btrim(coalesce(p_neighborhood,'')),'') is null
     or nullif(btrim(coalesce(p_building_no,'')),'') is null then
    raise exception 'Yapı adı, yönetici adı ve açık adres alanları zorunludur.';
  end if;
  if (nullif(btrim(coalesce(p_avenue,'')),'') is null and nullif(btrim(coalesce(p_street,'')),'') is null)
     or (nullif(btrim(coalesce(p_avenue,'')),'') is not null and nullif(btrim(coalesce(p_street,'')),'') is not null) then
    raise exception 'Bulvar veya Cadde/Sokak alanlarından yalnızca biri doldurulmalıdır.';
  end if;
  if p_building_type not in ('Apartman','Site') then raise exception 'Yapı türü geçersiz.'; end if;
  if p_building_type = 'Site' and coalesce(p_block_count,0) < 1 then raise exception 'Site için geçerli blok sayısı zorunludur.'; end if;
  if p_building_type = 'Apartman' then p_block_count := null; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 1));
  if (select count(*) from public.building_members where user_id=v_user_id) >= 2
     and not public.is_system_admin() then
    raise exception 'Bir hesap en fazla iki yapıya kayıt olabilir.' using errcode='check_violation';
  end if;

  v_address := concat_ws(', ',
    btrim(p_neighborhood) || ' Mah.',
    coalesce(nullif(btrim(coalesce(p_avenue,'')),''),nullif(btrim(coalesce(p_street,'')),'')),
    'No: ' || btrim(p_building_no),
    btrim(p_district),
    btrim(p_city),
    nullif(btrim(coalesce(p_address_detail,'')),'')
  );
  begin
    insert into public.buildings
      (name,address,created_by,manager_name,manager_phone,manager_email,city,district,neighborhood,avenue,street,building_no,address_detail,building_type,block_count,status)
    values
      (btrim(p_name),v_address,v_user_id,btrim(p_manager_name),nullif(btrim(coalesce(p_manager_phone,'')),''),(select u.email from auth.users u where u.id=v_user_id),btrim(p_city),btrim(p_district),btrim(p_neighborhood),nullif(btrim(coalesce(p_avenue,'')),''),nullif(btrim(coalesce(p_street,'')),''),btrim(p_building_no),nullif(btrim(coalesce(p_address_detail,'')),''),p_building_type,p_block_count,'active')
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
revoke all on function public.register_building_v4(text,text,text,text,text,text,text,text,text,integer,text) from public,anon,authenticated;

-- Keep the account quota fixed at two for ordinary users; system admins bypass it.
update public.profiles set building_limit=2 where building_limit <> 2;
alter table public.profiles drop constraint if exists profiles_building_limit_check;
alter table public.profiles add constraint profiles_building_limit_check check (building_limit = 2);

create or replace function public.enforce_profile_building_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_system_admin() then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 1));
  if (select count(*) from public.building_members m where m.user_id=new.user_id) >= 2 then
    raise exception 'Bir hesap en fazla iki yapıya kayıt olabilir.' using errcode='check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_profile_building_limit() from public,anon,authenticated;

-- System admins can inspect every building, but this policy grants SELECT only.
drop policy if exists building_read_system_admin on public.buildings;
create policy building_read_system_admin on public.buildings
for select to authenticated using (public.is_system_admin());

comment on column public.buildings.address_package is 'Kullanıcının elle girdiği tam adres; yapı UUID ile birlikte Supabase üzerinde saklanır.';
comment on function public.register_building_v5(text,text,text,text,text,text,text,text,text,text,integer,text) is 'Manual address registration with exclusive avenue/street fields, exact duplicate protection, and a two-building account quota.';
