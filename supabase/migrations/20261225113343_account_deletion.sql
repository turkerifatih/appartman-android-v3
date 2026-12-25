-- Account deletion is a resumable operation, not a sign-out or app reset.
-- The service worker is the only caller of the destructive RPC.
begin;
create table app_private.account_deletions (
 user_id uuid primary key,
 receipt_hash bytea not null unique,
 owned_buildings uuid[] not null,
 phase text not null default 'pending' check (phase in ('pending','db_cleaned','complete')),
 lease uuid, lease_until timestamptz,
 created_at timestamptz not null default now()
);
alter table app_private.account_deletions enable row level security;
revoke all on app_private.account_deletions from public,anon,authenticated;

create or replace function public.account_email_status() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('user_id',u.id,'guest',coalesce(u.is_anonymous,false),
  'verified',a.verified_at is not null and d.user_id is null,
  'server_ms',floor(extract(epoch from now())*1000),
  'deadline_ms',floor(extract(epoch from (a.started_at+interval '168 hours'))*1000),
  'allowed',d.user_id is null and not coalesce(u.is_anonymous,false) and (a.verified_at is not null or coalesce(now()<a.started_at+interval '168 hours',false)))
 from auth.users u left join app_private.email_access a on a.user_id=u.id and a.email=lower(u.email)
 left join app_private.account_deletions d on d.user_id=u.id
 where u.id=auth.uid() and u.deleted_at is null
$$;

-- A transfer already committed before deletion starts is respected. Once the
-- durable deletion intent is recorded, ownership cannot cross that boundary.
create function app_private.guard_deleting_owner() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from app_private.account_deletions d where d.user_id=new.created_by)
 or (tg_op='UPDATE' and exists(select from app_private.account_deletions d where d.user_id=old.created_by))
 then raise exception 'Hesap silme işlemi devam ediyor.' using errcode='42501';end if;
 return new;
end $$;
create trigger guard_deleting_owner before insert or update on public.buildings
for each row execute function app_private.guard_deleting_owner();
revoke all on function app_private.guard_deleting_owner() from public,anon,authenticated;

-- Do not allow promotion to a protected platform role during an active deletion.
create function app_private.guard_deleting_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.platform_role='system_admin' and exists(select from app_private.account_deletions where user_id=new.id)
 then raise exception 'Hesap silme işlemi devam ediyor.' using errcode='42501';end if;
 return new;
end $$;
create trigger guard_deleting_profile before insert or update on public.profiles
for each row execute function app_private.guard_deleting_profile();
revoke all on function app_private.guard_deleting_profile() from public,anon,authenticated;

-- Keep all reads by the new owner of a transferred building intact, but freeze
-- writes to rows being cleaned or re-owned by the service worker.
create function public.account_deletion_storage_writable(p_name text,p_owner text,p_legacy_owner text) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select from app_private.account_deletions d
 where d.phase<>'complete' and (d.user_id::text in (p_owner,p_legacy_owner)
 or split_part(p_name,'/',1)=any(select x::text from unnest(d.owned_buildings) x)))
$$;
revoke all on function public.account_deletion_storage_writable(text,text,text) from public,anon;
grant execute on function public.account_deletion_storage_writable(text,text,text) to authenticated;
create policy deletion_freeze_insert on storage.objects as restrictive for insert to authenticated
 with check(public.account_deletion_storage_writable(name,owner_id,owner::text));
create policy deletion_freeze_update on storage.objects as restrictive for update to authenticated
 using(public.account_deletion_storage_writable(name,owner_id,owner::text))
 with check(public.account_deletion_storage_writable(name,owner_id,owner::text));
create policy deletion_freeze_delete on storage.objects as restrictive for delete to authenticated
 using(public.account_deletion_storage_writable(name,owner_id,owner::text));

create function public.begin_account_deletion(p_receipt text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); h bytea; ids uuid[]; job app_private.account_deletions%rowtype;
begin
 if u is null or p_receipt is null or p_receipt !~ '^[0-9a-f]{64}$'
 or not exists(select from auth.users where id=u and not coalesce(is_anonymous,false) and deleted_at is null)
 or not exists(select from auth.sessions where user_id=u and id::text=auth.jwt()->>'session_id')
 or not exists(select from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) a
   where a->>'method'='password' and (a->>'timestamp')::bigint between extract(epoch from now())-180 and extract(epoch from now())+10)
 then raise exception 'Hesap şifrenizi yeniden doğrulayın.' using errcode='42501';end if;
 if exists(select from public.profiles where id=u and platform_role='system_admin')
 then raise exception 'Bu hesap uygulama üzerinden silinemez.' using errcode='42501';end if;
 h:=sha256(convert_to(p_receipt,'UTF8'));
 -- Serialize with registration and transfer; the locks are held only for this transaction.
 lock table public.profiles in share row exclusive mode;
 lock table public.buildings in share row exclusive mode;
 lock table public.building_members in share row exclusive mode;
 lock table storage.objects in share row exclusive mode;
 if exists(select from public.profiles where id=u and platform_role='system_admin') then raise exception 'Sistem yöneticisi silinemez.' using errcode='42501';end if;
 select * into job from app_private.account_deletions where user_id=u for update;
 if found then
  if job.receipt_hash<>h then raise exception 'Bu hesap için daha önce silme isteği oluşturulmuş.' using errcode='42501';end if;
  return jsonb_build_object('phase',job.phase,'user_id',u);
 end if;
 select coalesce(array_agg(id order by id),'{}'::uuid[]) into ids from public.buildings where created_by=u;
 if exists(select from public.building_members where role='owner' and ((user_id=u and not building_id=any(ids)) or (user_id<>u and building_id=any(ids))))
 then raise exception 'Yapı sahipliği tutarsız; veri silinmedi.';end if;
 insert into app_private.account_deletions(user_id,receipt_hash,owned_buildings) values(u,h,ids);
 return jsonb_build_object('phase','pending','user_id',u);
end $$;
revoke all on function public.begin_account_deletion(text) from public,anon;
grant execute on function public.begin_account_deletion(text) to authenticated;

-- The only use of storage.objects is metadata lookup/verification. Actual files
-- are deleted or updated via the Storage HTTP API, not by SQL.
create function public.account_deletion_step(p_receipt text,p_operation text,p_lease uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j app_private.account_deletions%rowtype; files jsonb; lease_id uuid;
begin
 if p_receipt is null or p_receipt !~ '^[0-9a-f]{64}$' then return jsonb_build_object('phase','unknown');end if;
 select * into j from app_private.account_deletions where receipt_hash=sha256(convert_to(p_receipt,'UTF8')) for update;
 if not found then return jsonb_build_object('phase','unknown');end if;
 if p_operation='ack' and j.phase='complete' then
  delete from app_private.account_deletions where user_id=j.user_id;
  return jsonb_build_object('phase','acknowledged');
 end if;
 if p_operation='status' or j.phase='complete' then
  return jsonb_build_object('phase',j.phase,'user_id',j.user_id,'deleted_buildings',j.owned_buildings);
 end if;
 if p_operation='claim' then
  if j.lease_until>clock_timestamp() then return jsonb_build_object('phase','busy');end if;
  lease_id:=gen_random_uuid();
  update app_private.account_deletions set lease=lease_id,lease_until=clock_timestamp()+interval '180 seconds' where user_id=j.user_id;
  return jsonb_build_object('phase',j.phase,'lease',lease_id,'user_id',j.user_id);
 end if;
 if p_lease is null or j.lease is distinct from p_lease or j.lease_until<=clock_timestamp()
 then raise exception 'İşlem kilidi geçersiz.' using errcode='42501';end if;
 if p_operation='release' then
  update app_private.account_deletions set lease=null,lease_until=null where user_id=j.user_id;
  return jsonb_build_object('phase',j.phase);
 end if;
 -- Always recheck protection of a system administrator at the destructive boundary.
 if exists(select from public.profiles where id=j.user_id and platform_role='system_admin')
 then raise exception 'Sistem yöneticisi silinemez.' using errcode='42501';end if;
 if p_operation='files' and j.phase='pending' then
  select coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb) into files from (
   select o.bucket_id as bucket,o.name,o.metadata,
    case when o.bucket_id not in ('appartman-documents','building-documents') then 'blocked'
     when split_part(o.name,'/',1)=any(select x::text from unnest(j.owned_buildings) x) then 'delete'
     when exists(select from public.buildings b where b.id::text=split_part(o.name,'/',1) and b.created_by<>j.user_id) then 'preserve'
     else 'blocked' end as action
   from storage.objects o
   where o.owner_id=j.user_id::text or o.owner=j.user_id or
    (o.bucket_id in ('appartman-documents','building-documents') and split_part(o.name,'/',1)=any(select x::text from unnest(j.owned_buildings) x))
   order by case when o.bucket_id not in ('appartman-documents','building-documents') then 0
    when split_part(o.name,'/',1)=any(select x::text from unnest(j.owned_buildings) x) then 2 else 1 end,o.bucket_id,o.name
   limit 1
  ) f;
  return jsonb_build_object('phase',j.phase,'files',files);
 end if;
 if p_operation='finalize' and j.phase='pending' then
  lock table public.buildings in share row exclusive mode;
  lock table public.building_members in share row exclusive mode;
  lock table storage.objects in share row exclusive mode;
  if exists(select from public.buildings where coalesce(created_by=j.user_id,false)<>(id=any(j.owned_buildings)))
  or exists(select from public.building_members where role='owner' and ((user_id=j.user_id and not building_id=any(j.owned_buildings)) or (user_id<>j.user_id and building_id=any(j.owned_buildings))))
  then raise exception 'Yapı sahipliği değişti; güvenli silme durduruldu.';end if;
  if exists(select from storage.objects o where o.owner_id=j.user_id::text or o.owner=j.user_id or
    (o.bucket_id in ('appartman-documents','building-documents') and split_part(o.name,'/',1)=any(select x::text from unnest(j.owned_buildings) x)))
  then raise exception 'Bulut dosyaları henüz temizlenmedi.';end if;
  delete from public.building_transfers where issuer=j.user_id or recipient=j.user_id or building_id=any(j.owned_buildings);
  delete from public.sync_logs where user_id=j.user_id;
  update public.app_states set updated_by=null where updated_by=j.user_id and not building_id=any(j.owned_buildings);
  delete from public.buildings where id=any(j.owned_buildings) and created_by=j.user_id;
  delete from public.building_device_links where user_id=j.user_id;
  delete from public.building_members where user_id=j.user_id;
  update app_private.account_deletions set phase='db_cleaned' where user_id=j.user_id;
  return jsonb_build_object('phase','db_cleaned');
 end if;
 if p_operation='complete' and j.phase='db_cleaned' then
  if exists(select from auth.users where id=j.user_id) then raise exception 'Auth hesabı henüz silinmedi.';end if;
  update app_private.account_deletions set phase='complete',lease=null,lease_until=null where user_id=j.user_id;
  return jsonb_build_object('phase','complete','user_id',j.user_id,'deleted_buildings',j.owned_buildings);
 end if;
 raise exception 'Geçersiz silme aşaması.';
end $$;
revoke all on function public.account_deletion_step(text,text,uuid) from public,anon,authenticated;
grant execute on function public.account_deletion_step(text,text,uuid) to service_role;
commit;
