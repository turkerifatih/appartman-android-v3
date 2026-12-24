begin;
do $test$
declare u uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); n int;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(u,u||'@example.invalid','{}');
 perform set_config('request.jwt.claim.sub',u::text,true);
 if public.register_building_v6(b,'Test',' Yönetici ',null,'Test','Test','Test',null,b::text,'1','Apartman')<>b then raise exception 'identity';end if;
 begin perform public.register_building_v6(c,'Other','Test',null,'Test','Test','Test',null,b::text,'1','Apartman');raise exception 'duplicate';
 exception when unique_violation then null;end;
 perform public.register_building_v6(c,'Other','Test',null,'Test','Test','Test',null,b::text,'2','Apartman');
 perform public.save_building_state(b,0,'{"cfg":{}}','3.4.0',14,gen_random_uuid());
 if public.register_building_v6(b,'Test','Yönetici',null,'Test','Test','Test',null,b::text,'1','Apartman')<>b then raise exception 'retry';end if;
 if (select count(*) from public.building_members where user_id=u and role='owner')<>2
 or (select manager_name from public.buildings where id=b)<>'Yönetici'
 or (select revision from public.app_states where building_id=b)<>1 then raise exception 'setup';end if;
 begin perform public.register_building_v6(gen_random_uuid(),'Other','Test',null,'Test','Test','Test',null,b::text,'3','Apartman');raise exception 'quota';
 exception when check_violation then null;end;
end $test$;
select 'register passed' test;
rollback;
