create or replace function public.enforce_profile_building_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_role text;
begin
  select p.platform_role into v_role from public.profiles p where p.id = new.user_id;
  if v_role = 'system_admin' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 1));
  if (select count(*) from public.building_members m where m.user_id=new.user_id) >= 2 then
    raise exception 'Bir hesap en fazla iki yapıya kayıt olabilir.' using errcode='check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_profile_building_limit() from public,anon,authenticated;