-- Profiles are created by the SECURITY DEFINER auth.users signup trigger only.
revoke insert on public.profiles from anon,authenticated;
