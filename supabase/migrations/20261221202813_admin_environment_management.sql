create or replace function public.set_account_environment(p_user_id uuid,p_environment text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_system_admin() then raise exception 'Bu işlem yalnızca sistem yöneticisine açıktır.'; end if;
  if p_environment not in ('production','test') then raise exception 'Ortam değeri production veya test olmalıdır.'; end if;
  update public.profiles set account_environment=p_environment,updated_at=now() where id=p_user_id;
  if not found then raise exception 'Kullanıcı profili bulunamadı.'; end if;
end;
$$;
grant execute on function public.set_account_environment(uuid,text) to authenticated;

create or replace function public.set_building_environment(p_building_id uuid,p_environment text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_system_admin() then raise exception 'Bu işlem yalnızca sistem yöneticisine açıktır.'; end if;
  if p_environment not in ('production','test') then raise exception 'Ortam değeri production veya test olmalıdır.'; end if;
  update public.buildings set environment=p_environment,updated_at=now() where id=p_building_id;
  if not found then raise exception 'Yapı bulunamadı.'; end if;
end;
$$;
grant execute on function public.set_building_environment(uuid,text) to authenticated;
