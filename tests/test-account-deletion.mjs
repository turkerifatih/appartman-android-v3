import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {createHandler} from '../supabase/functions/account-deletion/worker.mjs';
globalThis.crypto ||= webcrypto;
const uid='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',owned='33333333-3333-4333-8333-333333333333',transferred='44444444-4444-4444-8444-444444444444',receipt='a'.repeat(64),bucket='appartman-documents';
function fixture({admin=false,failAuthOnce=false,neutralize=true,blocked=false}={}){
 let phase='unknown',auth=true,lease=false,begin=0;
 const original='same immutable PDF bytes';
 const files=new Map([[transferred+'/one',{action:'preserve',body:original,bucket}],[owned+'/two',{action:'delete',body:'owned document',bucket}],[other+'/keep',{action:'none',body:'other user',bucket}]]);
 if(blocked)files.set('unrecognized',{action:'blocked',body:'unknown owner',bucket:'other'});
 const log=[],reply=(x,status=200)=>new Response(JSON.stringify(x),{status});
 const fetcher=async(url,opts={})=>{
  const path=new URL(url).pathname,method=opts.method||'GET',headers=opts.headers||{},isService=headers.Authorization==='Bearer service-only';
  log.push({path,method,isService});
  if(path.endsWith('/begin_account_deletion')){
   assert.equal(headers.apikey,'anon');assert.equal(isService,false);
   if(headers.Authorization!=='Bearer fresh-password'||admin)return reply({},403);
   const p=JSON.parse(opts.body);assert.equal(p.p_receipt,receipt);phase='pending';begin++;return reply({phase,user_id:uid});
  }
  assert.equal(isService,true,'privileged requests must never use caller credentials');
  if(path.endsWith('/account_deletion_step')){
   const p=JSON.parse(opts.body);if(p.p_receipt!==receipt||phase==='unknown')return reply({phase:'unknown'});
   if(p.p_operation==='ack'&&phase==='complete'){phase='unknown';return reply({phase:'acknowledged'});}
   if(p.p_operation==='status'||phase==='complete')return reply({phase,user_id:uid,deleted_buildings:[owned]});
   if(p.p_operation==='claim'){if(lease)return reply({phase:'busy'});lease=true;return reply({phase,user_id:uid,lease:'lease'});}
   assert.equal(p.p_lease,'lease');
   if(p.p_operation==='release'){lease=false;return reply({phase});}
   if(p.p_operation==='files'){
    const list=[...files].filter(([,v])=>v.action!=='none').sort(([,a],[,b])=>({blocked:0,preserve:1,delete:2}[a.action]-{blocked:0,preserve:1,delete:2}[b.action]));
    const f=list[0];return reply({phase,files:f?[{name:f[0],action:f[1].action,bucket:f[1].bucket,metadata:{size:f[1].body.length}}]:[]});
   }
   if(p.p_operation==='finalize'){assert.ok([...files.values()].every(v=>v.action==='none'));phase='db_cleaned';return reply({phase});}
   if(p.p_operation==='complete'){assert.equal(auth,false);phase='complete';lease=false;return reply({phase,user_id:uid,deleted_buildings:[owned]});}
   throw Error('unexpected step');
  }
  if(path.startsWith('/auth/v1/admin/users/')){
   assert.equal(path.split('/').pop(),uid);assert.equal(phase,'db_cleaned');
   if(failAuthOnce){failAuthOnce=false;return reply({},503);}
   auth=false;return reply({});
  }
  const prefix='/storage/v1/object/'+bucket;
  if(path===prefix&&method==='DELETE'){
   for(const name of JSON.parse(opts.body).prefixes){assert.equal(files.get(name).action,'delete');files.delete(name);}
   return reply([]);
  }
  if(path.startsWith(prefix+'/')){
   const name=path.slice(prefix.length+1),v=files.get(name);assert.equal(v.body,original);
   if(method==='PUT'){assert.equal(new TextDecoder().decode(opts.body),original);if(neutralize)v.action='none';return reply({});}
   return new Response(v.body,{headers:{'content-length':String(v.body.length),'content-type':'application/pdf'}});
  }
  throw Error('unexpected route '+path);
 };
 const handler=createHandler({url:'https://mock.invalid',serviceKey:'service-only',publishableKey:'anon',fetcher});
 const request=async(operation,token,code=receipt)=>{const r=await handler(new Request('https://mock.invalid',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({operation,receipt:code,user_id:other,building_ids:[other]})}));return {status:r.status,...await r.json()};};
 return {request,files,log,get phase(){return phase},get auth(){return auth},get begin(){return begin}};
}
{
 const t=fixture();assert.equal((await t.request('resume')).phase,'unknown');
 assert.equal((await t.request('begin','old-token')).status,403);assert.equal(t.auth,true);
 assert.equal((await t.request('begin','fresh-password')).phase,'pending');assert.equal(t.begin,1);
 assert.equal(t.files.size,3);assert.equal((await t.request('resume',null,'b'.repeat(64))).phase,'unknown');
 await t.request('resume');assert.equal(t.files.get(transferred+'/one').body,'same immutable PDF bytes');assert.ok(t.files.has(owned+'/two'));
 await t.request('resume');assert.ok(!t.files.has(owned+'/two'));assert.equal(t.auth,true);
 const result=await t.request('resume');assert.equal(result.phase,'complete');assert.equal(result.user_id,uid);assert.deepEqual(result.deleted_buildings,[owned]);
 assert.equal(t.auth,false);assert.equal(t.files.get(other+'/keep').body,'other user');assert.ok(t.files.has(transferred+'/one'));
 assert.equal((await t.request('resume')).phase,'complete');
 assert.equal((await t.request('ack')).phase,'acknowledged');assert.equal((await t.request('status')).phase,'unknown');
 console.log('PASS unauthorized, wrong receipt, owner-only deletion, transferred documents, other accounts, hard Auth deletion, idempotent receipt');
}
{
 const t=fixture({admin:true});assert.equal((await t.request('begin','fresh-password')).status,403);assert.equal(t.files.size,3);assert.equal(t.auth,true);
 const b=fixture({neutralize:false});await b.request('begin','fresh-password');assert.equal((await b.request('resume')).status,409);assert.equal(b.files.size,3);assert.equal(b.auth,true);
 const u=fixture({blocked:true});await u.request('begin','fresh-password');assert.equal((await u.request('resume')).status,409);assert.equal(u.files.size,4);
 console.log('PASS protected admin, retained document ownership failure, unrecognized storage fail closed');
}
{
 const t=fixture({failAuthOnce:true});await t.request('begin','fresh-password');await t.request('resume');await t.request('resume');
 assert.equal((await t.request('resume')).status,503);assert.equal(t.phase,'db_cleaned');assert.equal(t.auth,true);
 assert.equal((await t.request('resume')).phase,'complete');assert.equal(t.auth,false);
 console.log('PASS interruption and retry after DB cleanup without deleting a second account');
}
const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
const source=html.slice(html.indexOf(' function purgeDeletedAccount('),html.indexOf(' window.APPartmanWorkspace={purgeDeletedAccount'));
const scope=(user,bid)=>'apt::ap33::'+encodeURIComponent('user:'+user+':building:'+bid);
const guest=no=>'apt::ap33::'+encodeURIComponent('device:guest:building:'+no);
const session='appartman_supabase_session_v1',registry='appartman_local_buildings_registry_v1';
const m=new Map([[scope(uid,owned),'own'],[scope(uid,transferred),'old owner'],[scope(other,transferred),'new owner'],[guest('YAPI-0001'),'promoted'],[guest('YAPI-0002'),'unrelated guest'],['apt','3.2.3'],[session,JSON.stringify({user:{id:uid}})],[registry,JSON.stringify([{userId:uid},{userId:other},{userId:'',localBuildingNo:'YAPI-0001'},{userId:'',localBuildingNo:'YAPI-0002'}])]]);
const ls={get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
const context={localStorage:ls,enc:encodeURIComponent, markerKey:u=>'appartman_active_building_'+u,pendingSetupKey:u=>'appartman_pending_setup_local_no_'+u,localNoKey:(u,b)=>'appartman_local_building_no_'+u+'_'+b,readSession:()=>JSON.parse(ls.getItem(session)||'null'),SESSION:session,userId:uid,verified:true,pendingSetup:false};
vm.runInNewContext(source+'\npurgeDeletedAccount("'+uid+'",["YAPI-0001"]);',context);
assert.equal(m.has(scope(uid,owned)),false);assert.equal(m.has(scope(uid,transferred)),false);assert.equal(m.has(session),false);
assert.equal(m.get(scope(other,transferred)),'new owner');assert.equal(m.get(guest('YAPI-0002')),'unrelated guest');assert.equal(m.has(guest('YAPI-0001')),false);assert.equal(m.get('apt'),'3.2.3');assert.equal(JSON.parse(m.get(registry)).length,2);
const sql=fs.readFileSync('supabase/migrations/20261225113343_account_deletion.sql','utf8');
const bridge=fs.readFileSync('app/src/main/java/com/appartman/app/AppBridge.kt','utf8');
assert.ok(sql.includes("a->>'method'='password'"));assert.ok(sql.includes('grant execute on function public.account_deletion_step(text,text,uuid) to service_role'));
assert.ok(sql.includes('revoke all on function public.account_deletion_step(text,text,uuid) from public,anon,authenticated'));
assert.ok(!sql.toLowerCase().includes('delete from storage.objects')&&!sql.toLowerCase().includes('update storage.objects'));assert.ok(sql.includes('deleted_buildings'));
assert.ok(bridge.includes('sessionVerifier.deletionStatus(receipt)'));assert.ok(bridge.includes('status.optString("phase") == "complete"'));
assert.ok(html.includes('onclick="openAccountDelete()">Hesabı Sil'));
assert.ok(html.includes('if(pending?.receipt){window.APPartmanSync?.pauseForSessionTransition'));
console.log('PASS selective WebView data purge, native confirmed-only boundary, receipt boot recovery, SQL privilege boundaries');
