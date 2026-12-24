create or replace function public.prevent_building_identity_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Apartman kimliği, kayıt sahibi ve kayıt tarihi değiştirilemez.';
  end if;

  if new.environment is distinct from old.environment
     and (select auth.uid()) is not null
     and not public.is_system_admin() then
    raise exception 'Test/gerçek ortam sınıflandırmasını yalnızca sistem yöneticisi değiştirebilir.';
  end if;

  return new;
end;
$$;
-- The one-time, account-specific provisioning and audit data are intentionally excluded.
