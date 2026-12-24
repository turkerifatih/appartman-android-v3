create or replace function public.check_transfer_snapshot(b uuid,r bigint) returns void
 language plpgsql security definer set search_path='' as $$
declare d jsonb;
begin
 select data into d from public.app_states where building_id=b and revision=r and schema_version=14;
 if d is null or coalesce(d#>>'{cfg,localBuildingUuid}',d#>>'{cfg,cloudBuildingId}') is distinct from b::text
 or coalesce(d#>>'{cfg,cloudBuildingId}',b::text)<>b::text
 or exists(select from jsonb_path_query(d,'strict $.** ? (@.storage == "app-private")'::jsonpath,'{}',true) ref
   where not exists (select from storage.objects where bucket_id='appartman-documents' and name=b::text||'/'||(ref->>'id'))) then
   raise exception 'Veri veya belgeler değişmiş ya da eksik. Önce eşitleyin.';
 end if;
end $$;
revoke all on function public.check_transfer_snapshot(uuid,bigint) from public,anon,authenticated;
