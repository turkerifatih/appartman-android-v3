const {strict:assert}=require('assert'),vm=require('vm'),fs=require('fs');
const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
const code=html.match(/<script id="ap33-local-cloud-sync">([\s\S]*?)<\/script>/)[1];
const bid='33333333-3333-4333-8333-333333333333';
let row,drop=false,delay,uploads=0,keys=[],docs=new Map();
function device(fresh=false){
 const events={},kv={},timers=new Set(),files=new Map();
 const ws={userId:'a',authenticated:true,localBuildingNo:'YAPI-0001',buildingId:bid};
 const state={cfg:{cloudBuildingId:bid,cloudSetupCompleted:true,cloudMembershipRole:'owner',...(fresh?{}:{localBuildingUuid:bid,buildingName:'Test'})},units:[],tx:[]};
 const c={crypto,TextEncoder,atob,Blob,Response,TypeError,console,navigator:{onLine:true},appToast(){},
  apWGet:k=>kv[k],apWSet:(k,v)=>kv[k]=v,APPartmanBuild:{versionName:'3.4.0'},APPartmanWorkspace:{current:ws},
  APPartmanCloud:{url:'https://mock',linkLocalBuilding:async()=>{},getMemberships:async()=>[{building_id:bid,role:c.role}],refreshSession:async()=>({access_token:'test',user:{id:'a'}})},
  role:'owner',__APPartmanGetState:()=>state,__APPartmanSerializeState:JSON.stringify,__APPartmanExternalizeDocuments:async()=>{},
  save(opts){kv.apt=JSON.stringify(state);if(!opts?.fromSync)c.APPartmanSync.queue();return true},
  addEventListener:(e,fn)=>events[e]=fn,clearTimeout:t=>timers.delete(t),setTimeout:fn=>{timers.add(fn);return fn},
  FileReader:class{async readAsDataURL(b){this.result='data:image/png;base64,'+Buffer.from(await b.arrayBuffer()).toString('base64');this.onload()}},
  AppartmanBackup:{readPrivateDocument:async id=>files.get(id),saveSyncedDocument:async(id,d)=>files.set(id,d)},
  fetch:async(url,o)=>{
   if(url.includes('/storage/')){
    let id=url.split('/').at(-1);
    if(o.method==='POST'){docs.set(id,o.body);return new Response('{}')}
    return docs.has(id)?new Response(docs.get(id)):new Response('',{status:404});
   }
   if(url.endsWith('load_building_state'))return Response.json(row?[row]:[]);
   const p=JSON.parse(o.body);
   assert.equal(p.p_app_version,'3.4.0');assert.equal(p.p_schema_version,14);
   keys.push(p.p_idempotency_key);
   if(drop==='before'){drop=false;throw new TypeError('lost')}
   if(delay){const fn=delay;delay=null;await fn()}
   if((row?.revision||0)!==p.p_expected_revision)return Response.json({message:'conflict'},{status:409});
   uploads++;row={revision:uploads,data:p.p_data,schema_version:14};
   if(drop){drop=false;throw new TypeError('lost reply')}
   return Response.json(uploads);
  }};
 c.window=c;vm.runInNewContext(code,c);timers.clear();
 return {state,c,kv,files,ws,timers,events,sync:c.APPartmanSync.syncNow,async flush(){for(const t of [...timers]){timers.delete(t);await t()}}};
}
async function ok(d,opt){const r=await d.sync(opt);assert.equal(r.status,'success',r.message)}
async function fail(d,match,opt){const r=await d.sync(opt);assert.notEqual(r.status,'success');assert.match(r.message,match)}
(async()=>{
 const a=device(),b=device(true);
 a.kv.appartman_projects_v1='[{"title":"Plan"}]';
 a.files.set('photo','data:image/png;base64,YWJj');
 a.state.tx=[{docDataRef:{id:'photo',size:3,mime:'image/png',storage:'app-private'}}];
 await ok(a);await ok(a);assert.equal(uploads,1);assert.equal(a.timers.size,0);
 assert.equal(row.data.cfg.cloudMembershipRole,undefined);
 docs.delete('photo');await fail(b,/Belge/);assert.equal(b.state.tx.length,0);
 docs.set('photo',new Blob(['abc'],{type:'image/png'}));await ok(b);
 assert.equal(b.files.get('photo'),a.files.get('photo'));assert.equal(b.kv.appartman_projects_v1,a.kv.appartman_projects_v1);
 assert.equal(b.timers.size,0);await ok(b);assert.equal(uploads,1);
 delete row.data.cfg.localBuildingUuid;
 await ok(a,{full:true});assert.equal(uploads,1);
 row.data.cfg.localBuildingUuid='different';await fail(a,/kimliği/);
 row.data.cfg.localBuildingUuid=bid;
 row.app_version='99.0';await ok(a);row.schema_version=15;await fail(a,/şeması/);row.schema_version=14;
 a.c.navigator.onLine=false;a.state.tx.push({v:1});await fail(a,/Çevrim/);
 a.c.navigator.onLine=true;a.events.online();await a.flush();assert.equal(uploads,2);
 await ok(b);assert.equal(b.state.tx.length,2);
 b.state.tx.push({v:3});a.state.tx.push({v:2});await ok(a);await fail(b,/Çakışma/);assert.equal(b.state.tx[2].v,3);
 a.state.tx.push({v:4});drop='before';await fail(a,/lost/);await ok(a);assert.equal(keys.at(-1),keys.at(-2));
 a.state.tx.push({v:5});drop=true;await fail(a,/lost/);await ok(a);assert.equal(uploads,5);
 a.state.tx.push({v:6});drop=true;await fail(a,/lost/);a.state.tx.push({v:7});await ok(a);assert.equal(uploads,7);
 a.c.role='viewer';a.state.tx.push({v:8});await fail(a,/salt/);a.c.role='owner';
 delay=()=>{a.state.tx.push({v:9});a.c.save()};await ok(a);await a.flush();assert.equal(uploads,9);assert.equal(a.timers.size,0);
 await ok(a,{full:true});docs.set('photo',new Blob(['xyz']));await fail(a,/içeriği/,{full:true});
 let revoked=false;
 a.c.AppartmanBridge={revokeLocalAccess:(u,b)=>{revoked=u==='a'&&b===bid}};
 a.c.role=null;await fail(a,/erişiminiz/);assert.ok(revoked);
 a.ws.userId='other';await fail(a,/Oturum/);
 // Reopen a device with an empty list left by an older Files screen.
 row=null;uploads=0;
 const first=device(),second=device(true);
 first.state.tx.push({type:'gider',a:3});
 await ok(first);await ok(second);
 second.state.decisions=[];
 const restarted=device(true);
 Object.assign(restarted.state,structuredClone(second.state));
 Object.assign(restarted.kv,second.kv);
 await ok(restarted,{full:true});await ok(restarted);
 assert.equal(uploads,1);assert(!('decisions' in row.data));
 restarted.state.tx.push({type:'gelir',a:10});
 drop='before';await fail(restarted,/lost/);await ok(restarted);
 assert.equal(keys.at(-1),keys.at(-2));assert.equal(uploads,2);
 await ok(first);assert.equal(first.state.tx.length,2);
 delete first.state.decisions;await ok(first,{full:true});assert.equal(uploads,2);
 first.state.decisions=[{id:'decision',title:'Bakım'}];
 await ok(first);await ok(restarted);assert.equal(uploads,3);
 assert.equal(restarted.state.decisions[0].title,'Bakım');
 restarted.state.decisions=[];drop=true;await fail(restarted,/lost/);
 restarted.state.tx.push({type:'gelir',a:1});await ok(restarted);await ok(first);
 assert.equal(uploads,5);assert.equal(first.state.decisions.length,0);
 console.log('PASS restart, absent/empty lists in both directions, real decisions and retry integrity');
 console.log('PASS sync: two clients, no-op/loop, schema, projects, documents, authorization, conflicts, offline/retry, edits in flight');
})().catch(e=>{console.error(e);process.exitCode=1});
