-- All records and pg_net requests are rolled back before commit.
begin;
do $$
declare
 u uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 t text:=encode(extensions.gen_random_bytes(32),'hex'); secret text:=encode(extensions.gen_random_bytes(32),'hex');
 f text:='c'||left(replace(gen_random_uuid()::text,'-',''),21);
 n uuid:=gen_random_uuid(); probe uuid:=gen_random_uuid(); a jsonb; d jsonb;
begin
 if has_function_privilege('authenticated','public.fcm_claim(text)','execute')
 or has_function_privilege('anon','public.admin_push_probe(uuid)','execute')
 or has_table_privilege('authenticated','app_private.fcm_device','select') then raise exception 'permissions';end if;
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,is_anonymous)
 values (u,u||'@example.invalid',now(),'{}',false),(g,null,null,'{}',true);
 update public.profiles set platform_role='system_admin' where id=u;
 insert into auth.sessions(id,user_id) values (s,u),(b,g);
 perform set_config('request.jwt.claim.sub',g::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id',b)::text,true);
 perform public.news_subscribe(secret,34000,true);
 begin perform public.news_push_bind('bad',f);raise exception 'wrong key';exception when insufficient_privilege then null;end;
 perform public.news_push_bind(secret,f);
 begin perform public.admin_push_probe(probe);raise exception 'guest probe';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 begin perform public.news_push_bind(secret,f);raise exception 'cross session';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('session_id',s)::text,true);
 perform public.news_subscribe(secret,34000,true);
 perform public.news_push_bind(secret,f);
 perform public.news_push_bind(secret,f);
 if exists(select from app_private.fcm_device where sid=b) then raise exception 'stale device'; end if;
 if public.news_push_detach(s,'bad') then raise exception 'invalid removal'; end if;
 a:=public.admin_push_probe(probe);
 if a->>'state' is distinct from 'queued' then raise exception 'probe %',a;end if;
 perform public.admin_push_probe(probe);
 begin perform public.admin_push_probe(gen_random_uuid());raise exception 'unlimited';exception when raise_exception then if sqlerrm='unlimited' then raise;end if;end;
 insert into app_private.fcm_ticket values(sha256(convert_to(t,'utf8')),now()+interval '1 minute',false);
 a:=public.fcm_claim(t);
 if not (a->'items' @> jsonb_build_array(jsonb_build_object('id',probe,'fid',f,'probe',true))) then raise exception 'probe routing';end if;
 begin perform public.fcm_claim(t);raise exception 'replay';exception when insufficient_privilege then null;end;
 if public.news_probe_received(b,secret,probe) or public.news_probe_received(s,'bad',probe) or not public.news_probe_received(s,secret,probe)
 or public.news_probe_received(s,secret,probe) then raise exception 'receipt';end if;
 perform public.fcm_finish((a->>'lease')::uuid,jsonb_build_array(jsonb_build_object('id',probe,'result','accepted')));
 if public.admin_push_probe()->>'state' is distinct from 'received' then raise exception 'late finish';end if;
 d:=jsonb_build_object('audience','self','title','Test','body','Test','action','none','id',n);
 d:=d||public.admin_news('reach',d);
 perform public.admin_news('send',d);
 perform public.admin_news('send',d);
 perform public.admin_news('send',d||jsonb_build_object('id',gen_random_uuid(),'due',now()+interval '1 hour'));
 if (select count(*) from app_private.fcm_ready where sid=s)<>1 then raise exception 'schedule';end if;
 insert into app_private.fcm_ticket values(sha256(convert_to(t,'utf8')),now()+interval '1 minute',false);
 a:=public.fcm_claim(t);
 perform public.fcm_finish((a->>'lease')::uuid,(select jsonb_agg(jsonb_build_object('id',j.id,'result','retry')) from app_private.fcm_delivery j where sid=s and news_id=n));
 if exists(select from app_private.fcm_ready where sid=s) then raise exception 'backoff';end if;
 update app_private.fcm_delivery set next_try=now() where sid=s and news_id=n;
 if not exists(select from app_private.fcm_ready where sid=s) then raise exception 'retry';end if;
 perform public.news_poll(s,secret,jsonb_build_object(n,true));
 if exists(select from app_private.fcm_ready where sid=s) then raise exception 'dedup';end if;
 perform public.news_subscribe(secret,34000,false);
 if exists(select from app_private.fcm_device where sid=s) then raise exception 'disabled';end if;
 perform public.news_subscribe(secret,34000,true);perform public.news_push_bind(secret,f);
 if not public.news_push_detach(s,secret) then raise exception 'detach';end if;
 perform public.news_push_bind(secret,f);delete from auth.sessions where id=s;
 if exists(select from app_private.fcm_device where sid=s) then raise exception 'logout';end if;
end $$;
rollback;
