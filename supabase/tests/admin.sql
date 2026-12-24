begin;
do $$
declare admin_id uuid;
begin
 select p.id into strict admin_id from public.profiles p join auth.users u on u.id=p.id
  where p.platform_role='system_admin' and u.email_confirmed_at is not null
  and (u.banned_until is null or u.banned_until<now());
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform set_config('app.expected_count',(select count(*)::text from public.buildings where status='active'),true);
end $$;
set local role authenticated;
do $$
begin
 if not public.is_system_admin() or
 (select count(*) from public.buildings where status='active')<>current_setting('app.expected_count')::int
 or has_table_privilege('authenticated','public.building_members','INSERT')
 or has_table_privilege('authenticated','public.building_transfers','SELECT')
 or has_function_privilege('anon','public.redeem_building_transfer(text)','execute') then
  raise exception 'Role or policy failure';
 end if;
 perform count(*) from public.buildings b cross join lateral public.load_building_state(b.id) s where b.status='active';
end $$;
select 'system_admin RLS, read RPC and client privileges passed' test;
rollback;
