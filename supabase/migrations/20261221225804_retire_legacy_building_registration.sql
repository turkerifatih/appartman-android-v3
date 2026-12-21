-- Retire legacy building-registration RPCs. Current app uses register_building_v4 only.
revoke all on function public.register_building(text,text,text,text,text,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.register_building_v2(text,text,text,smallint,bigint,bigint,text,text,text,text,integer,text) from public, anon, authenticated;
