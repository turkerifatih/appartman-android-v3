const {strict:assert}=require('assert'),vm=require('vm'),fs=require('fs');
const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
const activity=fs.readFileSync('app/src/main/java/com/appartman/app/MainActivity.kt','utf8');
const resume=activity.match(/override fun onResume\(\) \{([\s\S]+?)\n    \}/)[1];
const script=resume.match(/evaluateJavascript\("([^"]+)", null\)/)[1];
const androidResume=d=>vm.runInNewContext(script,{Event,window:{dispatchEvent:e=>d.events[e.type]()}});
const code=html.match(/<script id="ap33-local-cloud-sync">([\s\S]*?)<\/script>/)[1];
const fragment=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const backupCode=fragment('const BACKUP_FORMAT=', 'function downloadBackupSnapshot')+
 fragment('async function apWalkDocumentRefs','async function prepareBackupPayload(')+
 fragment('function validateAppBackupPayload','async function selectAppBackup')+
 fragment('const AP_DOCUMENT_FIELDS=', 'window.__APPartmanSerializeState=');
const bid='33333333-3333-4333-8333-333333333333';
let row,drop=false,delay,uploads=0,keys=[],docs=new Map();
function device(fresh=false){
 const events={},kv={},timers=new Set(),files=new Map();
 const ws={userId:'a',authenticated:true,localBuildingNo:'YAPI-0001',buildingId:bid};
 const state={cfg:{cloudBuildingId:bid,cloudSetupCompleted:true,cloudMembershipRole:'owner',...(fresh?{}:{localBuildingUuid:bid,buildingName:'Test'})},units:[],tx:[]};
 const c={document:{hidden:false,body:{dataset:{}},querySelector:q=>q.includes('#sh')&&c.editing,
   addEventListener:(e,fn)=>events[e]=fn},tab:'ozet',drawerOpen:false,
  setInterval:(fn,ms)=>{c.tick=fn;c.interval=ms},checks:0,loads:0,renders:0,
  __APPartmanRender:()=>c.renders++,crypto,TextEncoder,atob,Blob,Response,TypeError,console,navigator:{onLine:true},appToast(){},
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
   if(url.endsWith('load_building_state?select=revision')){
    c.checks++;assert.equal(JSON.parse(o.body).p_building_id,bid);
    return Response.json(row?[{revision:row.revision}]:[]);
   }
   if(url.endsWith('load_building_state')){
    c.loads++;c.onLoad?.();return Response.json(row?[row]:[]);
   }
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
 c.window=c;vm.runInNewContext(backupCode+code,c);timers.clear();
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
 row=null;uploads=0;
 const phone=device(),other=device(true);
 phone.state.tx=[{type:'gelir',a:11}];
 await phone.c.APPartmanSync.initialize();await ok(other);
 other.c.navigator.onLine=false;other.state.tx.push({type:'gelir',a:4});
 await fail(other,/Çevrim/);other.c.navigator.onLine=true;other.events.online();await other.flush();
 assert.equal(uploads,2);assert.equal(phone.state.tx.length,1);
 assert.equal(typeof phone.c.tick,'function','visible home screen must check for remote changes');
 const ctx=phone.c;
 assert(ctx.interval>=15000&&ctx.interval<=30000);
 ctx.document.hidden=true;await ctx.tick();ctx.document.hidden=false;
 ctx.editing=true;await ctx.tick();androidResume(phone);phone.events.visibilitychange();phone.events.focus();
 assert.equal(phone.timers.size,0);ctx.editing=false;
 ctx.navigator.onLine=false;await ctx.tick();ctx.navigator.onLine=true;
 ctx.tab='ayar';await ctx.tick();ctx.tab='ozet';
 ctx.__AP_SYSTEM_ADMIN_READONLY=true;await ctx.tick();ctx.__AP_SYSTEM_ADMIN_READONLY=false;
 assert.equal(ctx.checks,0);
 ctx.onLoad=()=>{ctx.editing=true};
 await ctx.tick();assert.equal(phone.state.tx.length,1,'never interrupt an opened form');
 ctx.onLoad=null;ctx.editing=false;
 await Promise.all([ctx.tick(),ctx.tick()]);
 assert.equal(ctx.checks,2);assert.equal(ctx.renders,1);
 assert.equal(phone.state.tx.reduce((sum,t)=>sum+t.a,0),15);
 const loads=ctx.loads;await ctx.tick();assert.equal(ctx.loads,loads);
 assert.equal(uploads,2);assert.equal(phone.timers.size,0);
 other.state.tx.push({type:'gelir',a:1});await ok(other);
 androidResume(phone);assert.equal(phone.timers.size,1,'Android resume alone must queue a sync');
 await phone.flush();assert.equal(phone.state.tx.length,3);
 const previousLoads=ctx.loads;
 androidResume(phone);phone.events.visibilitychange();phone.events.focus();assert.equal(phone.timers.size,1);
 await phone.flush();assert.equal(phone.state.tx.length,3);assert.equal(uploads,3);
 assert.equal(ctx.loads,previousLoads+1);
 console.log('PASS Android app resume without WebView focus, combined events coalesced');
 phone.state.tx.push({type:'gelir',a:2});other.state.tx.push({type:'gelir',a:3});await ok(other);
 await ctx.tick();const afterConflict=ctx.checks;
 assert.match(ctx.APPartmanSync.getStatus().lastError,/Çakışma/);
 await ctx.tick();assert.equal(ctx.checks,afterConflict);
 assert.equal(phone.state.tx.at(-1).a,2);assert.equal(row.data.tx.at(-1).a,3);
 assert.equal(uploads,4);
 console.log('PASS conflicting edits stay separate, no repeated automatic conflict checks');
 console.log('PASS idle home 11→15, revision-only check, draft guard, resume and no duplicate upload');
 const tx=(id,a=5)=>({id,type:'gelir',d:'2026-12-25',a});
 const makePair=async()=>{
  row=null;uploads=0;drop=false;docs.clear();
  const left=device(),right=device(true);
  left.state.pays=[];left.state.tx=[tx('base',15)];
  await ok(left);await ok(right);
  left.state.tx.push(tx('mobile',2));right.state.tx.push(tx('server',3));
  await ok(right);await fail(left,/Çakışma/);
  return [left,right];
 };
 const inspect=async d=>{const result=await d.sync({review:true});assert.equal(result.status,'conflict',result.message);return result;};
 const resolve=(r,choice)=>({ticket:r.ticket,confirmed:true,resolve:choice});
 let [d1,d2]=await makePair();
 let r=await inspect(d1);
 assert(r.canMerge&&r.canReplace);assert.equal(r.cloud.changes.length,1);
 await fail(d1,/güncel/,{...resolve(r,'merge'),confirmed:false});
 await ok(d1,resolve(r,'merge'));await ok(d2);await ok(d1);
 assert.equal(row.data.tx.reduce((n,t)=>n+t.a,0),20);
 assert.equal(d2.state.tx.length,3);assert.equal(uploads,3);
 assert(!d1.c.APPartmanSync.getStatus().conflictRevision);
 await fail(d1,/değişti/,resolve(r,'merge'));
 [d1,d2]=await makePair();r=await inspect(d1);
 drop=true;await fail(d1,/lost/,resolve(r,'merge'));await ok(d1);
 assert.equal(d1.state.tx.length,3);assert.equal(uploads,3);
 [d1,d2]=await makePair();r=await inspect(d1);
 d2.state.tx.push(tx('new',8));await ok(d2);
 await fail(d1,/güncel/,resolve(r,'merge'));assert.equal(d1.state.tx.length,2);
 r=await inspect(d1);d1.state.tx[0].a=17;
 await fail(d1,/güncel/,resolve(r,'device'));
 assert.equal((await inspect(d1)).canMerge,false,'edits cannot be auto-merged');
 d1.state.tx.shift();assert.equal((await inspect(d1)).canMerge,false,'deleted rows cannot reappear');
 [d1,d2]=await makePair();d1.state.tx[1].a=3;
 assert.equal((await inspect(d1)).canMerge,false,'potential duplicate');
 d1.state.tx[1]=tx('server',4);assert.equal((await inspect(d1)).canMerge,false,'same ID');
 d1.state.tx[1]=tx('new',4);d1.state.cfg.buildingName='edited';
 assert.equal((await inspect(d1)).canMerge,false,'settings changed');
 d1.c.role='viewer';r=await inspect(d1);assert(!r.canReplace&&!r.canMerge);
 await fail(d1,/sahibi/,resolve(r,'device'));await fail(d1,/birleştirilemiyor/,resolve(r,'merge'));
 console.log('PASS merge, lost reply, stale review, no double use, duplicate, delete, edit and permissions');
 const backups=d=>{
  const saved=new Map(),storage=d.c.AppartmanBackup;
  Object.assign(storage,{hasBackupFolderAccess:()=>true,saveBackup:async()=>{},publishBackup:async(json,name)=>saved.set(name,json),readBackup:async name=>saved.get(name)});
  return saved;
 };
 const withDoc=(d,id)=>{
  d.state.tx[1].docDataRef={id,storage:'app-private',mime:'image/png',size:3};
  d.files.set(id,'data:image/png;base64,YWJj');
 };
 [d1,d2]=await makePair();withDoc(d1,'localDoc');
 d1.kv.appartman_projects_v1='[{"title":"Proje"}]';
 r=await inspect(d1);assert(!r.canMerge);
 const localCopies=backups(d1),bridge=d1.c.AppartmanBackup;
 bridge.hasBackupFolderAccess=()=>false;
 await fail(d1,/klasörüne/,resolve(r,'cloud'));assert.equal(d1.state.tx[1].id,'mobile');
 bridge.hasBackupFolderAccess=()=>true;
 const read=bridge.readBackup;bridge.readBackup=async()=>'bad';
 await fail(d1,/doğrulanamadı/,resolve(r,'cloud'));assert.equal(d1.state.tx[1].id,'mobile');
 bridge.readBackup=read;
 const result=await d1.sync(resolve(r,'cloud'));assert.equal(result.status,'success',result.message);
 assert.equal(d1.state.tx[1].id,'server');assert.equal(uploads,2);
 const copy=JSON.parse(localCopies.get(result.backup)).data;
 assert.equal(copy.projects[0].title,'Proje');assert.equal(copy.documents[0].data,d1.files.get('localDoc'));
 bridge.savePrivateDocument=async(id,data)=>{d1.files.set(id,data);return {id}};
 await d1.c.__APPartmanRestoreBackupDocuments(copy.documents,result.backup);
 await d1.c.__APPartmanAttachRestoredDocumentRefs(copy.apt);
 assert.notEqual(copy.apt.tx[1].docDataRef.id,'localDoc');
 assert.equal(d1.files.get(copy.apt.tx[1].docDataRef.id),d1.files.get('localDoc'));
 assert.equal(copy.apt.tx[1].id,'mobile');assert.equal(copy.workspace.buildingId,bid);
 [d1,d2]=await makePair();withDoc(d2,'remoteDoc');await ok(d2);
 const remoteCopies=backups(d1);r=await inspect(d1);
 const remoteBlob=docs.get('remoteDoc');docs.delete('remoteDoc');
 await fail(d1,/Belge/,resolve(r,'device'));assert.equal(row.data.tx[1].id,'server');docs.set('remoteDoc',remoteBlob);
 await ok(d1,resolve(r,'device'));assert.equal(row.data.tx[1].id,'mobile');
 const remoteCopy=JSON.parse([...remoteCopies.values()][0]).data;
 assert.equal(remoteCopy.documents[0].data,d2.files.get('remoteDoc'));assert.equal(remoteCopy.apt.tx[1].id,'server');
 [d1,d2]=await makePair();backups(d1);r=await inspect(d1);
 const readSaved=d1.c.AppartmanBackup.readBackup;
 d1.c.AppartmanBackup.readBackup=async name=>{d2.state.tx.push(tx('concurrent',8));await ok(d2);return readSaved(name)};
 await fail(d1,/Bulut değişti/,resolve(r,'cloud'));assert.equal(d1.state.tx[1].id,'mobile');
 assert.equal(row.data.tx.at(-1).id,'concurrent');
 console.log('PASS cloud and device choices, projects, local/remote document backups, missing permission, readback mismatch and concurrent write');
 // A pending automatic upload must never run after an explicit reset/signout begins.
 row=null;uploads=0;
 const resetDevice=device();
 await ok(resetDevice);
 resetDevice.state.tx.push(tx('unsynced',1));
 resetDevice.c.save();
 assert.equal(resetDevice.timers.size,1);
 assert.equal(resetDevice.c.APPartmanSync.pauseForSessionTransition(),true);
 assert.equal(resetDevice.timers.size,0);
 resetDevice.events.online();await resetDevice.flush();
 assert.equal(uploads,1);
 assert.equal((await resetDevice.sync()).status,'blocked');
 resetDevice.c.APPartmanSync.resumeAfterSessionTransition();
 assert.equal(resetDevice.timers.size,1);
 delay=()=>assert.equal(resetDevice.c.APPartmanSync.pauseForSessionTransition(),false);
 await resetDevice.flush();assert.equal(uploads,2);
 const afterReset=device(true);await ok(afterReset);assert.equal(uploads,2);
 assert.equal(afterReset.state.tx.at(-1).id,'unsynced');
 console.log('PASS session transition pauses retries, blocks in-flight reset, fresh device pulls cloud without overwriting');
 console.log('PASS sync: two clients, no-op/loop, schema, projects, documents, authorization, conflicts, offline/retry, edits in flight');
})().catch(e=>{console.error(e);process.exitCode=1});
