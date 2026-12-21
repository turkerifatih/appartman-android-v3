revoke all on function public.is_system_admin() from public,anon;
grant execute on function public.is_system_admin() to authenticated;
revoke all on function public.capture_audit_log() from public,anon,authenticated;
revoke all on function public.set_building_environment() from public,anon,authenticated;
revoke all on function public.set_account_environment(uuid,text) from public,anon;
grant execute on function public.set_account_environment(uuid,text) to authenticated;
revoke all on function public.set_building_environment(uuid,text) from public,anon;
grant execute on function public.set_building_environment(uuid,text) to authenticated;
