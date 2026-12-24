-- Private, account-scoped announcements. Filters are resolved at confirmation.
create table app_private.news (
 id uuid primary key, author uuid references auth.users on delete set null,
 title text not null check (length(title) between 1 and 80),
 body text not null check (length(body) between 1 and 800),
 image text check (length(image)<=100000 and image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'),
 action text not null check (action in ('none','guide','settings','buildings')),
 audience text not null, target text not null, created_at timestamptz not null default now(),
 due timestamptz not null, cancelled boolean not null default false
);
create index news_author_idx on app_private.news(author);
create index news_due_idx on app_private.news(due desc) where not cancelled;
create table app_private.news_recipient (
 news_id uuid references app_private.news on delete cascade,
 uid uuid references auth.users on delete cascade,
 opened timestamptz, primary key(news_id,uid)
);
create index news_recipient_idx on app_private.news_recipient(uid);
create table app_private.news_device (
 sid uuid primary key references auth.sessions on delete cascade,
 secret bytea not null, version integer not null, seen timestamptz not null, enabled boolean not null
);
create table app_private.news_receipt (
 news_id uuid references app_private.news on delete cascade, sid uuid not null,
 posted boolean not null, received timestamptz not null default now(), primary key(news_id,sid)
);
alter table app_private.news enable row level security;
alter table app_private.news_recipient enable row level security;
alter table app_private.news_device enable row level security;
alter table app_private.news_receipt enable row level security;
revoke all on app_private.news,app_private.news_recipient,app_private.news_device,app_private.news_receipt from public,anon,authenticated;

create function app_private.news_targets(a text,t text) returns setof uuid
 language sql stable set search_path='' as $$
 select u.id from auth.users u left join app_private.email_access e on e.user_id=u.id and e.email=lower(u.email)
 where u.deleted_at is null and (u.banned_until is null or u.banned_until<now()) and
 case a
 when 'self' then u.id=auth.uid()
 when 'all' then true
 when 'guest' then u.is_anonymous
 when 'account' then not u.is_anonymous
 when 'pending' then not u.is_anonymous and e.verified_at is null
 when 'user' then u.id::text=t or lower(u.email)=lower(t)
 when 'building' then exists(select from public.building_members m join public.buildings b on b.id=m.building_id where m.user_id=u.id and b.status='active' and m.building_id::text=t)
 when 'inactive' then coalesce(u.last_sign_in_at,u.created_at)<now()-interval '30 days' and not exists(select from auth.sessions s join app_private.news_device d on s.id=d.sid where s.user_id=u.id and d.seen>now()-interval '30 days')
 when 'older' then exists(select from auth.sessions s join app_private.news_device d on s.id=d.sid where s.user_id=u.id and d.version<t::integer)
 else false end
$$;
revoke all on function app_private.news_targets(text,text) from public,anon,authenticated;

create function public.admin_news(p_cmd text,p_data jsonb default '{}') returns jsonb
 language plpgsql security definer set search_path='' as $$
declare
 a text:=p_data->>'audience'; t text:=trim(coalesce(p_data->>'target',''));
 ids uuid[]; n uuid; due_at timestamptz; result jsonb;
begin
 if not public.is_system_admin() or not public.account_access_allowed() then raise insufficient_privilege;end if;
 if p_cmd='history' then
  select coalesce(jsonb_agg(to_jsonb(q) order by q.due desc),'[]') into result from (
   select id,title,body,audience,target,action,due,cancelled,due>now() and not cancelled as planned,
    (select count(*) from app_private.news_recipient where news_id=id) as recipients,
    (select count(*) from app_private.news_recipient where news_id=id and opened is not null) as opened,
    (select count(*) from app_private.news_receipt where news_id=id and posted) as posted,
    (select count(*) from app_private.news_receipt where news_id=id and not posted) as blocked
   from app_private.news order by due desc limit 100
  ) q;
  return result;
 end if;
 if p_cmd='cancel' then
  update app_private.news set cancelled=true where id=(p_data->>'id')::uuid and due>now() and not cancelled;
  if not found then raise exception 'Bu bildirim artık iptal edilemiyor.';end if;
  return 'true';
 end if;
 if p_cmd not in ('reach','send') or p_cmd is null or length(t)>254 or (a='older' and t!~'^[1-9][0-9]{0,7}$') then raise exception 'Hedefi kontrol edin.';end if;
 select array_agg(u order by u) into ids from app_private.news_targets(a,t) u;
 result:=jsonb_build_object('count',coalesce(cardinality(ids),0),'devices',(select count(*) from auth.sessions s join app_private.news_device d on d.sid=s.id where s.user_id=any(ids) and d.enabled),
 'snapshot',encode(sha256(convert_to(coalesce(ids::text,'{}'),'utf8')),'hex'));
 if p_cmd='reach' then return result; end if;
 n:=(p_data->>'id')::uuid;
 perform pg_advisory_xact_lock(hashtext('appartman_news'));
 if exists(select from app_private.news where id=n and author=auth.uid()) then return jsonb_build_object('id',n);end if;
 if ids is null or p_data->>'snapshot' is distinct from result->>'snapshot' then raise exception 'Alıcı listesi değişti veya boş. Önizlemeyi yenileyin.';end if;
 if (select count(*) from app_private.news where created_at>now()-interval '1 minute')>=10 then raise exception 'Bir dakika sonra tekrar deneyin.';end if;
 due_at:=coalesce((p_data->>'due')::timestamptz,now());
 if due_at<now()-interval '1 minute' or due_at>now()+interval '365 days' then raise exception 'Gönderim zamanını kontrol edin.'; end if;
 insert into app_private.news(id,author,title,body,image,action,audience,target,due)
 values(n,auth.uid(),trim(p_data->>'title'),trim(p_data->>'body'),nullif(p_data->>'image',''),p_data->>'action',a,t,due_at);
 insert into app_private.news_recipient(news_id,uid) select n,unnest(ids);
 return jsonb_build_object('id',n);
end $$;
revoke all on function public.admin_news(text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_news(text,jsonb) to authenticated;

create function public.my_news(p_open uuid default null,p_detail boolean default false)
 returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.account_access_allowed() then raise insufficient_privilege;end if;
 if p_open is not null then
  update app_private.news_recipient r set opened=coalesce(opened,now()) from app_private.news n
   where r.news_id=n.id and n.id=p_open and r.uid=auth.uid() and not n.cancelled and n.due<=now();
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(q) order by due desc),'[]') from (
 select n.id,n.title,n.body,n.action,n.due,r.opened,case when p_detail and n.id=p_open then n.image end image
 from app_private.news n join app_private.news_recipient r on r.news_id=n.id
 where r.uid=auth.uid() and not n.cancelled and n.due<=now() order by n.due desc limit 100
 ) q);
end $$;
revoke all on function public.my_news(uuid,boolean) from public,anon,authenticated;
grant execute on function public.my_news(uuid,boolean) to authenticated;

-- Only a random per-session secret is kept by the background job. No refresh token.
create function public.news_subscribe(p_secret text,p_version integer,p_enabled boolean)
 returns uuid language plpgsql security definer set search_path='' as $$
declare s uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 if not public.account_access_allowed() or p_secret is null or p_secret!~'^[0-9a-f]{64}$' or
 not exists(select from auth.sessions where id=s and user_id=auth.uid()) then raise insufficient_privilege;end if;
 insert into app_private.news_device values(s,sha256(convert_to(p_secret,'utf8')),p_version,now(),p_enabled)
 on conflict(sid) do update set secret=excluded.secret,version=excluded.version,seen=now(),enabled=excluded.enabled;
 return s;
end $$;
revoke all on function public.news_subscribe(text,integer,boolean) from public,anon,authenticated;
grant execute on function public.news_subscribe(text,integer,boolean) to authenticated;

create function public.news_poll(p_sid uuid,p_secret text,p_ack jsonb default '{}')
 returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
 select s.user_id into u from auth.sessions s join app_private.news_device d on d.sid=s.id
 join auth.users a on a.id=s.user_id left join app_private.email_access e on e.user_id=a.id and e.email=lower(a.email)
 where s.id=p_sid and d.secret=sha256(convert_to(p_secret,'utf8')) and (s.not_after is null or s.not_after>now())
 and d.seen>now()-interval '30 days' and a.deleted_at is null and (a.banned_until is null or a.banned_until<now())
 and (a.is_anonymous or e.verified_at is not null or now()<e.started_at+interval '168 hours');
 if u is null then raise insufficient_privilege;end if;
 insert into app_private.news_receipt(news_id,sid,posted)
 select n.id,p_sid,v.value::boolean from jsonb_each_text(p_ack) v join app_private.news n on n.id=v.key::uuid
 join app_private.news_recipient r on r.news_id=n.id where r.uid=u and not n.cancelled and n.due<=now()
 on conflict(news_id,sid) do nothing;
 return (select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (
 select n.id,n.title,n.body from app_private.news n join app_private.news_recipient r on r.news_id=n.id
 where r.uid=u and r.opened is null and not n.cancelled and n.due between now()-interval '7 days' and now()
 and not exists(select from app_private.news_receipt x where x.news_id=n.id and x.sid=p_sid)
 order by n.due limit 10) q);
end $$;
revoke all on function public.news_poll(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.news_poll(uuid,text,jsonb) to anon,authenticated;
