begin;
do $test$
declare u uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); k uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,raw_user_meta_data) values(u,u||'@example.invalid','{}');
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform public.register_building_v6(b,'Test','Test',null,'Test','Test','Test',null,b::text,'1','Apartman');
 if public.save_building_state(b,0,'{"a":1,"b":2}','3.4.0',14,k)<>1 then raise exception 'first';end if;
 if public.save_building_state(b,0,'{"b":2,"a":1}','3.4.0',14,k)<>1 then raise exception 'retry';end if;
 if public.save_building_state(b,1,'{"b":2,"a":1}','3.4.1',14,gen_random_uuid())<>1 then raise exception 'noop';end if;
 if public.save_building_state(b,1,'{"a":3}','3.4.0',14,gen_random_uuid())<>2 then raise exception 'update';end if;
 begin perform public.save_building_state(b,1,'{}','3.4.0',14,gen_random_uuid());raise exception 'conflict missed';
 exception when others then if sqlerrm not like 'SÜRÜM%' then raise;end if;end;
 begin perform public.save_building_state(b,0,'{}','3.4.0',14,k);raise exception 'key missed';
 exception when others then if sqlerrm not like 'İşlem%' then raise;end if;end;
 begin perform public.save_building_state(b,2,'{}','3.4.0',34000,gen_random_uuid());raise exception 'schema missed';
 exception when others then if sqlerrm not like 'Geçersiz%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin perform public.save_building_state(b,2,'{}','3.4.0',14,gen_random_uuid());raise exception 'permission missed';
 exception when insufficient_privilege then null;end;
end $test$;
select 'sync passed' test;
rollback;
