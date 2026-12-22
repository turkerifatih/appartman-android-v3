-- System admins may read app state for every building; they still cannot save it.
create or replace function public.load_building_state(p_building_id uuid)
returns table(app_version text,schema_version integer,revision bigint,data jsonb,updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısınız.'; end if;
  if not public.is_building_member(p_building_id) and not public.is_system_admin() then
    raise exception 'Bu yapının verilerine erişim yetkiniz yok.';
  end if;
  return query
  select s.app_version,s.schema_version,s.revision,s.data,s.updated_at
  from public.app_states s where s.building_id=p_building_id;
end;
$$;
revoke all on function public.load_building_state(uuid) from public,anon;
grant execute on function public.load_building_state(uuid) to authenticated;