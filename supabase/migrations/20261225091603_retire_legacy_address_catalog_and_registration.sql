-- APPartman: retire the obsolete, disabled address catalog.
-- Preserve all currently used tables, account, building, and document data.
begin;
do $guard$
begin
 if exists(select from public.buildings where province_id is not null or district_id is not null or neighborhood_id is not null) then raise exception 'An existing building uses legacy address links; abort';end if;
 if (select count(*) from public.profiles where platform_role='system_admin')<>1 then raise exception 'Unexpected system admin inventory';end if;
 if exists(select from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('register_building','register_building_v2','register_building_v3','register_building_v4') and
   (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('service_role',p.oid,'execute'))) then raise exception 'A legacy RPC is still executable; abort';end if;
 if not exists(select from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='register_building_v6' and has_function_privilege('authenticated',p.oid,'execute')) then raise exception 'Current registration function unavailable';end if;
end $guard$;
-- Retired RPCs have no client grants. No CASCADE; unexpected dependencies abort the transaction.
drop function public.register_building(text,text,text,text,text,text,text,text,text,text) restrict;
drop function public.register_building_v2(text,text,text,smallint,bigint,bigint,text,text,text,text,integer,text) restrict;
drop function public.register_building_v3(text,text,text,smallint,bigint,text,bigint,text,text,text,text,text,integer,text) restrict;
drop function public.register_building_v4(text,text,text,text,text,text,text,text,text,integer,text) restrict;
-- Keep the inactive nullable columns on buildings to avoid changing the current response shape.
alter table public.buildings drop constraint buildings_neighborhood_district_fkey, drop constraint buildings_district_province_fkey, drop constraint buildings_province_id_fkey;
drop table public.address_neighborhoods restrict;
drop table public.address_districts restrict;
drop table public.address_provinces restrict;
-- Only orphaned notification delivery rows. Keep system admin device registrations.
delete from app_private.fcm_delivery d where not exists(select from app_private.news n where n.id=d.news_id);
commit;
