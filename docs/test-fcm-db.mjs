// Offline PostgreSQL harness. pg_net and cron are inert. Run from the project root with @electric-sql/pglite 0.6.4.
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'node:fs';
const db=new PGlite({extensions:{pgcrypto}});
try {
await db.exec(`create role anon;create role authenticated;create role service_role;
create schema extensions;create extension pgcrypto schema extensions;
create schema auth;create schema app_private;create schema net;create schema cron;
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns bigint language sql as $$ select 1::bigint $$;
create function cron.schedule(text,text,text) returns bigint language sql as $$ select 1::bigint $$;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb,is_anonymous boolean default false,deleted_at timestamptz,banned_until timestamptz,created_at timestamptz default now(),last_sign_in_at timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid references auth.users,not_after timestamptz);
create table public.profiles(id uuid primary key,platform_role text);
create table app_private.email_access(user_id uuid,email text,verified_at timestamptz,started_at timestamptz);
create table public.building_members(user_id uuid,building_id uuid);
create table public.buildings(id uuid,status text);
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
create function public.is_system_admin() returns boolean language sql as $$select exists(select from public.profiles where id=auth.uid() and platform_role='system_admin')$$;
create function public.account_access_allowed() returns boolean language sql as $$select auth.uid() is not null$$;
create function init_user() returns trigger language plpgsql as $$begin
 insert into public.profiles values(new.id,'user');insert into app_private.email_access values(new.id,new.email,null,now());return new;end$$;
create trigger created after insert on auth.users for each row execute function init_user();`);
const migrations=fs.readdirSync('supabase/migrations').filter(f=>/admin_notification_center|fcm_scoped_dispatch|fcm_fix/.test(f)).sort();
for(const file of [...migrations.map(f=>'supabase/migrations/'+f),'supabase/tests/news.sql','supabase/tests/fcm.sql']){
 await db.exec(fs.readFileSync(file,'utf8'));console.log('PASS',file);
}
} catch(err){console.error(err.message,err.detail,err.where,err.position);process.exitCode=1}
finally{await db.close()}
