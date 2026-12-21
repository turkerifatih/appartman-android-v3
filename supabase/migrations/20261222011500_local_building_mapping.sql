-- APPartman: durable per-device local building identity mapping.
create table if not exists public.building_device_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  building_id uuid not null references public.buildings(id) on delete cascade,
  installation_id uuid not null,
  local_building_no text not null check (local_building_no ~ '^YAPI-[0-9]{4,8}$'),
  created_at timestamptz not null default now(),
  constraint building_device_links_user_install_local_unique unique (user_id, installation_id, local_building_no)
);
create index if not exists building_device_links_building_idx
  on public.building_device_links(building_id);
alter table public.building_device_links enable row level security;
drop policy if exists building_device_links_read_self on public.building_device_links;
create policy building_device_links_read_self on public.building_device_links
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.building_device_links from public, anon, authenticated;
grant select on public.building_device_links to authenticated;

create or replace function public.link_local_building_v1(
  p_building_id uuid,
  p_installation_id uuid,
  p_local_building_no text
) returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid;
  v_link_id uuid;
  v_existing_building uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Önce giriş yapmalısınız.';
  end if;
  if p_building_id is null or p_installation_id is null
     or p_local_building_no !~ '^YAPI-[0-9]{4,8}$' then
    raise exception 'Yerel yapı eşleştirme bilgileri geçersiz.';
  end if;
  if not public.is_building_member(p_building_id) then
    raise exception 'Bu yapı için üyeliğiniz bulunmuyor.';
  end if;

  insert into public.building_device_links(user_id, building_id, installation_id, local_building_no)
  values (v_user_id, p_building_id, p_installation_id, p_local_building_no)
  on conflict (user_id, installation_id, local_building_no) do nothing
  returning id into v_link_id;

  if v_link_id is not null then return v_link_id; end if;

  select id, building_id into v_link_id, v_existing_building
  from public.building_device_links
  where user_id = v_user_id
    and installation_id = p_installation_id
    and local_building_no = p_local_building_no;

  if v_existing_building is distinct from p_building_id then
    raise exception 'Bu yerel Yapı No başka bir bulut yapısıyla eşleştirilmiş.';
  end if;
  return v_link_id;
end;
$function$;

revoke all on function public.link_local_building_v1(uuid, uuid, text) from public, anon;
grant execute on function public.link_local_building_v1(uuid, uuid, text) to authenticated;
