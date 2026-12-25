begin;
-- The local guest mode does not create a cloud identity. Reject anonymous Auth
-- rows at the database boundary even if the dashboard toggle is enabled.
create function app_private.reject_anonymous_auth_user() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 raise exception 'Anonim bulut hesapları kapalıdır.' using errcode='42501';
end $$;
create trigger reject_anonymous_auth_user before insert or update of is_anonymous on auth.users
for each row when (new.is_anonymous is true)
execute function app_private.reject_anonymous_auth_user();
revoke all on function app_private.reject_anonymous_auth_user() from public,anon,authenticated;

commit;
