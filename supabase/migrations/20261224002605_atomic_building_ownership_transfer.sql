-- Only the owner RPC (running as postgres) can change created_by.
CREATE OR REPLACE FUNCTION public.prevent_building_identity_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.id is distinct from old.id
     or (new.created_by is distinct from old.created_by and current_user <> 'postgres')
     or new.created_at is distinct from old.created_at then
    raise exception 'Apartman kimliği, kayıt sahibi ve kayıt tarihi değiştirilemez.';
  end if;

  if new.environment is distinct from old.environment
     and (select auth.uid()) is not null
     and not public.is_system_admin() then
    raise exception 'Test/gerçek ortam sınıflandırmasını yalnızca sistem yöneticisi değiştirebilir.';
  end if;

  return new;
end;
$function$
;
revoke insert,update,delete on public.building_members from public,anon,authenticated;
create table public.building_transfers(
 id uuid primary key default gen_random_uuid(), building_id uuid not null references public.buildings,
 issuer uuid not null references auth.users, code_hash bytea not null unique, revision bigint not null,
 issued_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '48 hours',
 cancelled_at timestamptz, redeemed_at timestamptz, recipient uuid references auth.users,
 check(expires_at=issued_at+interval '48 hours'),check(cancelled_at is null or redeemed_at is null)
);
create unique index one_open_transfer on public.building_transfers(building_id)
 where cancelled_at is null and redeemed_at is null;
create index transfer_issuer on public.building_transfers(issuer);
create index transfer_recipient on public.building_transfers(recipient);
alter table public.building_transfers enable row level security;
revoke all on public.building_transfers from public,anon,authenticated;
create function public.check_transfer_snapshot(b uuid,r bigint) returns void
 language plpgsql security definer set search_path='' as $$
declare d jsonb;
begin
 select data into d from public.app_states where building_id=b and revision=r and schema_version=14;
 if d is null or (d#>>'{cfg,localBuildingUuid}') is distinct from b::text
 or exists(select from jsonb_path_query(d,'strict $.** ? (@.storage == "app-private")'::jsonpath,'{}',true) ref
   where not exists (select from storage.objects where bucket_id='appartman-documents' and name=b::text||'/'||(ref->>'id'))) then
   raise exception 'Veri veya belgeler değişmiş ya da eksik. Önce eşitleyin.';
 end if;
end $$;
revoke all on function public.check_transfer_snapshot(uuid,bigint) from public,anon,authenticated;

create function public.manage_building_transfer(p_building_id uuid,p_revision bigint,p_cancel boolean)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); code text; deadline timestamptz;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_building_id::text,0));
 if not exists(select from auth.users where id=u and not is_anonymous and email_confirmed_at is not null)
 or not exists(select from public.buildings where id=p_building_id and status='active' and created_by=u)
 or not public.has_building_role(p_building_id,array['owner']) then
  raise exception 'Yalnızca doğrulanmış yapı sahibi devir başlatabilir.' using errcode='42501';
 end if;
 update public.building_transfers set cancelled_at=now() where building_id=p_building_id and redeemed_at is null and cancelled_at is null;
 if p_cancel then return '{"cancelled":true}'::jsonb;end if;
 if not exists(select from jsonb_array_elements(auth.jwt()->'amr') a
   where a->>'method'='password' and (a->>'timestamp')::bigint between extract(epoch from now())-180 and extract(epoch from now())+5)
 then raise exception 'Şifrenizi yeniden doğrulayın.' using errcode='42501';end if;
 perform public.check_transfer_snapshot(p_building_id,p_revision);
 code:=upper(encode(extensions.gen_random_bytes(20),'hex'));
 insert into public.building_transfers(building_id,issuer,revision,code_hash)
 values(p_building_id,u,p_revision,sha256(convert_to(code,'UTF8'))) returning expires_at into deadline;
 return jsonb_build_object('code',code,'expires_at',deadline);
end $$;

create function public.redeem_building_transfer(p_code text) returns uuid
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); b uuid; t public.building_transfers%rowtype; h bytea; env text;
begin
 if not exists(select from auth.users where id=u and not is_anonymous and email_confirmed_at is not null)
 then raise exception 'Doğrulanmış bir hesap gerekli.' using errcode='42501';end if;
 h:=sha256(convert_to(upper(trim(p_code)),'UTF8'));
 select building_id into b from public.building_transfers where code_hash=h;
 if b is null then raise exception 'Kod geçersiz veya süresi doldu.';end if;
 perform pg_advisory_xact_lock(hashtextextended(b::text,0));
 select * into t from public.building_transfers where code_hash=h and redeemed_at is null
 and cancelled_at is null and expires_at>clock_timestamp() and issuer<>u for update;
 if not found then raise exception 'Kod geçersiz veya süresi doldu.';end if;
 select environment into env from public.buildings where id=b and created_by=t.issuer and status='active' for update;
 if not found or not exists(select from public.building_members where building_id=b and user_id=t.issuer and role='owner')
 then raise exception 'Yapı sahibi değişti.';end if;
 perform public.check_transfer_snapshot(b,t.revision);
 perform pg_advisory_xact_lock(hashtextextended(u::text,1));
 update public.buildings set created_by=u where id=b;
 if exists(select from public.building_members where building_id=b and user_id=u) then
  update public.building_members set role='owner' where building_id=b and user_id=u;
 else
  insert into public.building_members(building_id,user_id,role) values(b,u,'owner');
 end if;
 delete from public.building_members where building_id=b and user_id=t.issuer;
 delete from public.building_device_links where building_id=b and user_id=t.issuer;
 update public.building_transfers set redeemed_at=clock_timestamp(),recipient=u where id=t.id;
 insert into public.audit_logs(actor_user_id,actor_platform_role,actor_building_role,action,entity_type,entity_id,building_id,environment,metadata)
 select u,platform_role,'owner','transfer','building_transfers',t.id::text,b,env,
 jsonb_build_object('previous_owner',t.issuer,'new_owner',u,'revision',t.revision) from public.profiles where id=u;
 if not found then raise exception 'Devir kaydı oluşturulamadı.';end if;
 return b;
end $$;
revoke all on function public.manage_building_transfer(uuid,bigint,boolean),public.redeem_building_transfer(text) from public,anon;
grant execute on function public.manage_building_transfer(uuid,bigint,boolean),public.redeem_building_transfer(text) to authenticated;
