begin;
do $$
declare u uuid:=gen_random_uuid();g uuid:=gen_random_uuid();s uuid:=gen_random_uuid();n uuid:=gen_random_uuid();
 data jsonb; test_key text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
 if has_function_privilege('anon','public.admin_news(text,jsonb)','EXECUTE') or
 has_function_privilege('anon','public.my_news(uuid,boolean)','EXECUTE') or
 has_table_privilege('authenticated','app_private.news','INSERT') or
 not has_function_privilege('anon','public.news_poll(uuid,text,jsonb)','EXECUTE') then raise exception 'ACL';end if;
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,is_anonymous)
 values(u,u||'@example.invalid',now(),'{}',false),(g,null,null,'{}',true);
 insert into auth.sessions(id,user_id) values(s,g);
 update public.profiles set platform_role='system_admin' where id=u;
 perform set_config('request.jwt.claim.sub',g::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id',s)::text,true);
 perform public.news_subscribe(test_key,34000,true);
 begin perform public.admin_news('history');raise exception 'guest allowed';exception when insufficient_privilege then null;end;
 begin perform public.news_poll(s,'bad');raise exception 'bad secret';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 data:=jsonb_build_object('id',n,'audience','user','target',g,'title','Bakım','body','Deneme','action','guide');
 begin perform public.admin_news('send',data);raise exception 'no snapshot';exception when raise_exception then if sqlerrm='no snapshot' then raise;end if; end;
 data:=data||public.admin_news('reach',data);
 if data->>'count'<>'1' or data->>'devices'<>'1' then raise exception 'reach';end if;
 perform public.admin_news('send',data);perform public.admin_news('send',data);
 if public.my_news() <> '[]'::jsonb then raise exception 'leak';end if;
 data:=data||jsonb_build_object('id',gen_random_uuid(),'due',now()+interval '1 hour');
 perform public.admin_news('send',data);
 if jsonb_array_length(public.news_poll(s,test_key))<>1 then raise exception 'schedule';end if;
 perform public.admin_news('cancel',data);
 perform public.news_poll(s,test_key,jsonb_build_object(n,true));
 if public.news_poll(s,test_key)<>'[]'::jsonb then raise exception 'ack';end if;
 perform set_config('request.jwt.claim.sub',g::text,true);
 if jsonb_array_length(public.my_news(n,true))<>1 then raise exception 'recipient';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if not exists(select from jsonb_array_elements(public.admin_news('history')) a where a->>'id'=n::text and a->>'opened'='1' and a->>'posted'='1') then raise exception 'history';end if;
 delete from auth.sessions where id=s;
 begin perform public.news_poll(s,test_key);raise exception 'signed out';exception when insufficient_privilege then null;end;
end $$;
rollback;