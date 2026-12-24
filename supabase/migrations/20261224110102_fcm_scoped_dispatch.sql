-- FCM is a wake-up transport. The existing inbox and news_poll remain authoritative.
create table app_private.fcm_device(
 sid uuid primary key references app_private.news_device(sid) on delete cascade,
 fid text unique not null check(fid ~ '^[A-Za-z0-9_-]{22}$'),
 bound_at timestamptz not null default now()
);
create table app_private.fcm_delivery(
 id uuid primary key default gen_random_uuid(),
 sid uuid not null references app_private.fcm_device(sid) on delete cascade,
 news_id uuid references app_private.news(id) on delete cascade, -- null = administrator's device probe
 created_at timestamptz not null default now(),
 attempts int not null default 0, next_try timestamptz not null default now(),
 lease uuid, state text not null default 'queued', unique(sid,news_id)
);
create index fcm_delivery_news on app_private.fcm_delivery(news_id);
create index fcm_delivery_ready on app_private.fcm_delivery(next_try) where state='queued';
create table app_private.fcm_ticket(
 digest bytea primary key, expires timestamptz not null, dry_run boolean not null
);
alter table app_private.fcm_device enable row level security;
alter table app_private.fcm_delivery enable row level security;
alter table app_private.fcm_ticket enable row level security;
revoke all on app_private.fcm_device,app_private.fcm_delivery,app_private.fcm_ticket from public,anon,authenticated;

create view app_private.fcm_live with (security_invoker=true) as
 select b.sid,b.fid,b.bound_at,s.user_id uid
 from app_private.fcm_device b join app_private.news_device d on d.sid=b.sid
 join auth.sessions s on s.id=d.sid join auth.users a on a.id=s.user_id
 left join app_private.email_access e on e.user_id=a.id and e.email=lower(a.email)
 where d.enabled and d.seen>now()-interval '30 days' and (s.not_after is null or s.not_after>now())
 and a.deleted_at is null and (a.banned_until is null or a.banned_until<now())
 and (a.is_anonymous or e.verified_at is not null or now()<e.started_at+interval '168 hours');
revoke all on app_private.fcm_live from public,anon,authenticated;

create function public.news_push_bind(p_secret text,p_fid text) returns boolean
 language plpgsql security definer set search_path='' as $$
declare s uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 if not public.account_access_allowed() or not exists(
  select from auth.sessions a join app_private.news_device d on d.sid=a.id
  where a.id=s and a.user_id=auth.uid() and (a.not_after is null or a.not_after>now())
  and d.enabled and d.secret=sha256(convert_to(p_secret,'utf8')))
  or p_fid is null or p_fid!~'^[A-Za-z0-9_-]{22}$' then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtext('appartman_fcm_bind'));
 delete from app_private.fcm_device where (sid=s and fid<>p_fid) or (fid=p_fid and sid<>s);
 insert into app_private.fcm_device(sid,fid) values (s,p_fid) on conflict(sid) do nothing;
 return true;
end $$;

-- A locally signed-out phone can drop its own binding even if its JWT is no longer available.
create function public.news_push_detach(p_sid uuid,p_secret text) returns boolean
 language sql security definer set search_path='' as $$
 with removed as (delete from app_private.fcm_device b using app_private.news_device d
  where b.sid=d.sid and b.sid=p_sid and d.secret=sha256(convert_to(p_secret,'utf8')) returning b.sid)
 select exists(select from removed)
$$;

create function app_private.fcm_disabled() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from app_private.fcm_device where sid=new.sid;
 return new;
end $$;
create trigger fcm_disabled after update on app_private.news_device for each row
 when (not new.enabled or old.secret<>new.secret) execute function app_private.fcm_disabled();

create view app_private.fcm_ready with (security_invoker=true) as
 select j.id,j.sid,j.news_id,d.fid
 from app_private.fcm_delivery j join app_private.fcm_live d on d.sid=j.sid
 where j.state='queued' and j.attempts<4 and j.next_try<=now() and
 ((j.news_id is null and j.created_at>now()-interval '4 minutes'
    and exists(select from public.profiles p where p.id=d.uid and p.platform_role='system_admin'))
 or exists(select from app_private.news n join app_private.news_recipient r on r.news_id=n.id
  where n.id=j.news_id and r.uid=d.uid and r.opened is null and not n.cancelled
  and n.due between now()-interval '24 hours' and now()
  and not exists(select from app_private.news_receipt x where x.sid=d.sid and x.news_id=n.id)));
revoke all on app_private.fcm_ready from public,anon,authenticated;

-- Only issue a short-lived single-use ticket when there is real work or an explicit dry run.
create function app_private.fcm_dispatch(dry boolean default false) returns bigint
 language plpgsql security definer set search_path='' as $$
declare ticket text; request_id bigint;
begin
 if not dry and not pg_try_advisory_xact_lock(hashtext('appartman_fcm_dispatch')) then return null;end if;
 delete from app_private.fcm_ticket where expires<=now();
 if not dry then
  delete from app_private.fcm_delivery where created_at<now()-interval '30 days';
  delete from app_private.fcm_device b using app_private.news_device d
   where b.sid=d.sid and d.seen<=now()-interval '30 days';
  insert into app_private.fcm_delivery(sid,news_id)
  select d.sid,n.id from app_private.news n join app_private.news_recipient r on r.news_id=n.id
   join app_private.fcm_live d on d.uid=r.uid
  where not n.cancelled and r.opened is null and n.due between now()-interval '24 hours' and now()
   and d.bound_at<=n.due
   and not exists(select from app_private.news_receipt x where x.sid=d.sid and x.news_id=n.id)
   and not exists(select from app_private.fcm_delivery j where j.news_id=n.id and j.sid=d.sid)
  order by n.due limit 500 on conflict do nothing;
  if not exists(select from app_private.fcm_ready) or exists(select from app_private.fcm_ticket where not dry_run) then return null;end if;
 end if;
 ticket:=encode(extensions.gen_random_bytes(32),'hex');
 insert into app_private.fcm_ticket values(sha256(convert_to(ticket,'utf8')),now()+interval '55 seconds',dry);
 select net.http_post(url:='https://odsqjtjqodkwfvnwehus.supabase.co/functions/v1/fcm-delivery',
  headers:=jsonb_build_object('Content-Type','application/json','x-dispatch-ticket',ticket),
  body:='{}'::jsonb,timeout_milliseconds:=40000) into request_id;
 return request_id;
end $$;

create function public.fcm_claim(p_ticket text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare dry boolean; batch jsonb; tag uuid:=gen_random_uuid();
begin
 delete from app_private.fcm_ticket where digest=sha256(convert_to(p_ticket,'utf8')) and expires>now() returning dry_run into dry;
 if not found then raise insufficient_privilege;end if;
 if dry then return '{"dry":true}'::jsonb;end if;
 with picked as (
  select j.id,r.fid from app_private.fcm_delivery j join app_private.fcm_ready r on r.id=j.id
  order by j.news_id is not null,j.created_at limit 20 for update of j skip locked
 ), claimed as (
 update app_private.fcm_delivery j set attempts=attempts+1,lease=tag,
   next_try=now()+interval '1 minute'*power(2,j.attempts)
 from picked p where j.id=p.id
 returning j.id,p.fid,j.news_id is null as probe)
 select coalesce(jsonb_agg(to_jsonb(c)),'[]') into batch from claimed c;
 return jsonb_build_object('lease',tag,'items',batch);
end $$;

create function public.fcm_finish(p_lease uuid,p_results jsonb) returns boolean
 language plpgsql security definer set search_path='' as $$
begin
 update app_private.fcm_delivery j
 set state=case when r.result='retry' and j.attempts<4 then 'queued' when r.result='retry' then 'failed' else r.result end,
 lease=null
 from jsonb_to_recordset(p_results) as r(id uuid,result text)
 where j.id=r.id and j.lease=p_lease and j.state='queued'
 and r.result in ('accepted','unregistered','failed','retry','configuration');
 delete from app_private.fcm_device d where exists(select from app_private.fcm_delivery j
  where j.sid=d.sid and j.state='unregistered');
 return true;
end $$;

create function public.admin_push_probe(p_request uuid default null) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare s uuid:=(auth.jwt()->>'session_id')::uuid; j app_private.fcm_delivery; ready boolean;
begin
 if not public.is_system_admin() or not public.account_access_allowed() or not exists(
 select from auth.sessions where id=s and user_id=auth.uid() and (not_after is null or not_after>now())) then raise insufficient_privilege;end if;
 select exists(select from app_private.fcm_live where sid=s and uid=auth.uid()) into ready;
 if p_request is not null then
  if not ready then raise exception 'Bu cihazın bildirim kaydı hazır değil.';end if;
  perform pg_advisory_xact_lock(hashtext('probe:'||s::text));
  if not exists(select from app_private.fcm_delivery where id=p_request and sid=s and news_id is null) then
   if exists(select from app_private.fcm_delivery where sid=s and news_id is null and created_at>now()-interval '30 seconds')
    then raise exception 'Yeni deneme için 30 saniye bekleyin.';end if;
   insert into app_private.fcm_delivery(id,sid) values(p_request,s);
   perform app_private.fcm_dispatch();
  end if;
 end if;
 select * into j from app_private.fcm_delivery where sid=s and news_id is null order by created_at desc limit 1;
 return jsonb_build_object('ready',ready,'state',case when j.state='queued' and j.created_at<now()-interval '4 minutes'
   then 'failed' else j.state end,'time',j.created_at);
end $$;

create function public.news_probe_received(p_sid uuid,p_secret text,p_probe uuid) returns boolean
 language sql security definer set search_path='' as $$
 with confirmed as (
  update app_private.fcm_delivery j set state='received',lease=null
  from app_private.fcm_live l join app_private.news_device d on d.sid=l.sid join public.profiles p on p.id=l.uid
  where j.id=p_probe and j.sid=p_sid and l.sid=j.sid and j.news_id is null and j.attempts>0
   and j.state in ('accepted','queued') and j.created_at>now()-interval '5 minutes'
   and d.secret=sha256(convert_to(p_secret,'utf8')) and p.platform_role='system_admin'
  returning j.id)
 select exists(select from confirmed)
$$;

create function app_private.fcm_on_send() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform app_private.fcm_dispatch();
 return null;
exception when others then
 -- Cron retries after commit. FCM outages must not break inbox delivery.
 raise warning 'FCM wake deferred (%)',sqlstate;
 return null;
end $$;
create trigger fcm_send after insert on app_private.news_recipient for each statement execute function app_private.fcm_on_send();

revoke all on function public.news_push_bind(text,text),public.news_push_detach(uuid,text),public.news_probe_received(uuid,text,uuid),
 public.admin_push_probe(uuid),public.fcm_claim(text),public.fcm_finish(uuid,jsonb),
 app_private.fcm_disabled(),app_private.fcm_dispatch(boolean),app_private.fcm_on_send() from public,anon,authenticated;
grant execute on function public.news_push_bind(text,text),public.admin_push_probe(uuid) to authenticated;
grant execute on function public.news_push_detach(uuid,text),public.news_probe_received(uuid,text,uuid) to anon,authenticated;
grant execute on function public.fcm_claim(text),public.fcm_finish(uuid,jsonb) to service_role;
select cron.schedule('appartman-fcm-due','* * * * *','select app_private.fcm_dispatch()');
