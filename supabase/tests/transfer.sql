begin;
do $test$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); code text; d jsonb;
begin
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) select i,i||'@example.invalid',now(),'{}' from unnest(array[u,v]) i;
 perform set_config('request.jwt.claim.sub',u::text,true);
 update app_private.email_access set verified_at=now() where user_id in (u,v);
 perform public.register_building_v6(b,'Test','Mgr',null,'Test','Test','Test',null,b::text,'1','Apartman');
 d:=jsonb_build_object('cfg',jsonb_build_object('localBuildingUuid',b),'tx',jsonb_build_array(300));
 perform public.save_building_state(b,0,d,'3.4.0',14,gen_random_uuid());
 begin perform public.manage_building_transfer(b,1,false);raise exception 'password missing'; exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',extract(epoch from now())::bigint)))::text,true);
 begin perform public.manage_building_transfer(b,2,false);raise exception 'not synced';exception when others then if sqlerrm not like 'Veri%' then raise;end if;end;
 update public.app_states set data=d||'{"docRef":{"storage":"app-private","id":"missing"}}' where building_id=b;
 begin perform public.manage_building_transfer(b,1,false);raise exception 'missing document';exception when others then if sqlerrm not like 'Veri%' then raise;end if;end;
 update public.app_states set data=d where building_id=b;
 update public.app_states set data=jsonb_build_object('cfg',jsonb_build_object('cloudBuildingId',b)) where building_id=b;
 perform public.check_transfer_snapshot(b,1);
 update public.app_states set data=d where building_id=b;
 for i in 1..4 loop
  perform set_config('request.jwt.claim.sub',u::text,true);
  code:=public.manage_building_transfer(b,1,false)->>'code';
  if not public.has_building_role(b,array['owner']) then raise exception 'premature revoke';end if;
  if i=1 then perform public.manage_building_transfer(b,null,true);
  elsif i=2 then update public.building_transfers set issued_at=now()-interval '49 hours',expires_at=now()-interval '1 hour' where building_id=b and cancelled_at is null;
  elsif i=3 then code:='bad';
  end if;
  perform set_config('request.jwt.claim.sub',v::text,true);
  begin perform public.manage_building_transfer(b,1,false);raise exception 'unauthorized'; exception when insufficient_privilege then null;end;
  if i=4 then
   if public.redeem_building_transfer(code)<>b then raise exception 'building changed';end if;
  end if;
  begin perform public.redeem_building_transfer(code);raise exception 'accepted invalid'; exception when others then if sqlerrm not like 'Kod%' then raise;end if;end;
 end loop;
 if not public.has_building_role(b,array['owner']) or not exists(select from public.audit_logs where building_id=b and action='transfer')
 or not exists(select from public.app_states where building_id=b and revision=1 and data=d) then raise exception 'failed transfer';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if public.is_building_member(b) then raise exception 'old owner';end if;
 begin perform public.save_building_state(b,1,d,'3.4.0',14,gen_random_uuid());raise exception 'old owner write'; exception when insufficient_privilege then null;end;
end $test$;
select 'transfer passed' test;
rollback;
