-- APPartman 3.3.1
-- Store each account's allowed building count in Supabase and enforce it
-- at the membership boundary. System administrators are not constrained
-- by the ordinary account quota.

alter table public.profiles
  add column if not exists building_limit integer not null default 2;

update public.profiles set building_limit = 2 where building_limit is null;

alter table public.profiles
  drop constraint if exists profiles_building_limit_check;

alter table public.profiles
  add constraint profiles_building_limit_check
  check (building_limit between 1 and 2);

create or replace function public.enforce_profile_building_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_role text;
begin
  select p.platform_role, p.building_limit
    into v_role, v_limit
  from public.profiles p
  where p.id = new.user_id;

  if v_role = 'system_admin' then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 1));

  select coalesce(p.building_limit, 2)
    into v_limit
  from public.profiles p
  where p.id = new.user_id;

  if (select count(*) from public.building_members m where m.user_id = new.user_id) >= coalesce(v_limit, 2) then
    raise exception 'Hesabınız en fazla % yapı için yetkilendirilebilir.', coalesce(v_limit, 2)
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_profile_building_limit on public.building_members;
create trigger trg_enforce_profile_building_limit
before insert on public.building_members
for each row execute function public.enforce_profile_building_limit();

revoke all on function public.enforce_profile_building_limit() from public, anon, authenticated;
