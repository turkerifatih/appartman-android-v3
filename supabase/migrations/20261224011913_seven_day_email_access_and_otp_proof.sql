-- Auto-confirm lets GoTrue issue the initial password session. Only a fresh
-- email OTP session can record proof of possession for the application.
create schema if not exists app_private;
revoke all on schema app_private from public,anon,authenticated;
create table app_private.email_access (
 user_id uuid primary key references auth.users on delete cascade,
 email text not null,
 started_at timestamptz not null default now(),
 verified_at timestamptz
);
revoke all on app_private.email_access from public,anon,authenticated;
alter table app_private.email_access enable row level security;
create function app_private.track_account_email() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(new.is_anonymous,false) and nullif(trim(new.email),'') is not null then
  insert into app_private.email_access as a(user_id,email) values(new.id,lower(new.email))
  on conflict(user_id) do update set email=excluded.email,verified_at=null
   where a.email<>excluded.email;
 end if;
 return new;
end $$;
revoke all on function app_private.track_account_email() from public,anon,authenticated;
create trigger ap_track_email after insert or update of email,is_anonymous on auth.users
for each row execute function app_private.track_account_email();

-- Preserve the established administrator, without treating automatic Auth confirmation
-- as evidence for any other account.
insert into app_private.email_access(user_id,email,started_at,verified_at)
select u.id,lower(u.email),coalesce(u.created_at,now()),
 case when p.platform_role='system_admin' and u.email_confirmed_at is not null then now() end
from auth.users u left join public.profiles p on u.id=p.id
where not coalesce(u.is_anonymous,false) and nullif(trim(u.email),'') is not null;

create function public.account_email_status() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('user_id',u.id,'guest',coalesce(u.is_anonymous,false),
  'verified',a.verified_at is not null,'server_ms',floor(extract(epoch from now())*1000),
  'deadline_ms',floor(extract(epoch from (a.started_at+interval '168 hours'))*1000),
  'allowed',coalesce(u.is_anonymous,false) or a.verified_at is not null or coalesce(now()<a.started_at+interval '168 hours',false))
 from auth.users u left join app_private.email_access a on a.user_id=u.id and a.email=lower(u.email)
 where u.id=auth.uid() and u.deleted_at is null
$$;
create function public.confirm_account_email() returns jsonb
language plpgsql security definer set search_path='' as $$
declare claims jsonb:=auth.jwt();
begin
 update app_private.email_access a set verified_at=coalesce(a.verified_at,now())
 from auth.users u where u.id=auth.uid() and u.id=a.user_id and not u.is_anonymous
 and nullif(u.phone,'') is null and u.email_confirmed_at is not null and a.email=lower(u.email)
 and a.email=lower(claims->>'email') and exists(
  select from jsonb_array_elements(claims->'amr') proof
   where proof->>'method'='otp' and (proof->>'timestamp')::bigint between
    greatest(floor(extract(epoch from a.started_at)),extract(epoch from now())-600) and extract(epoch from now())+5);
 if not found then raise exception 'Güncel bir e-posta kodu gerekli.' using errcode='42501'; end if;
 return public.account_email_status();
end $$;
create function public.account_access_allowed() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((public.account_email_status()->>'allowed')::boolean,false)
$$;
revoke all on function public.account_email_status(),public.confirm_account_email(),public.account_access_allowed() from public,anon;
grant execute on function public.account_email_status(),public.confirm_account_email(),public.account_access_allowed() to authenticated;

do $policy$
declare t text;
begin
 foreach t in array array['app_states','audit_logs','building_device_links','building_members','buildings','sync_logs'] loop
  execute format('create policy email_time_limit on public.%I as restrictive for all to authenticated using ((select public.account_access_allowed())) with check ((select public.account_access_allowed()))',t);
 end loop;
end $policy$;
create policy appartman_email_time_limit on storage.objects as restrictive for all to authenticated
 using(bucket_id not in ('building-documents','appartman-documents') or (select public.account_access_allowed()))
 with check(bucket_id not in ('building-documents','appartman-documents') or (select public.account_access_allowed()));

-- Keep existing signatures, grants, locks and revision logic intact. RLS alone
-- does not cover SECURITY DEFINER calls.
do $guard$
declare f record; definition text; updated text; guard text; n int:=0;
begin
 for f in select oid,proname from pg_proc where pronamespace='public'::regnamespace
  and proname in ('archive_building_v1','link_local_building_v1','load_building_state','save_building_state',
  'register_building_v5','register_building_v6','manage_building_transfer','redeem_building_transfer')
 loop
  definition:=pg_get_functiondef(f.oid);
  guard:=case when f.proname in ('manage_building_transfer','redeem_building_transfer')
   then 'coalesce((public.account_email_status()->>''verified'')::boolean,false)'
   else 'public.account_access_allowed()' end;
  updated:=regexp_replace(definition,'\mbegin\M', 'begin
  if not '||guard||' then raise exception ''E-posta adresinizi doğrulayın.'' using errcode=''42501'';end if;
  ','i');
  if updated=definition then raise exception 'Unexpected RPC definition %',f.proname;end if;
  execute updated;
  n:=n+1;
 end loop;
 if n<>8 then raise exception 'Unexpected RPC count';end if;
end $guard$;
notify pgrst,'reload schema';
