const fs=require('fs'),path=require('path'),vm=require('vm');
const htmlPath=process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname,'../app/src/main/assets/index.html');
const html=fs.readFileSync(htmlPath,'utf8');
const m=html.match(/<script id="ap33-workspace-isolation">([\s\S]*?)<\/script>/);
if(!m)throw Error('workspace script missing');
const user='11111111-1111-4111-8111-111111111111',building='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333';
const store=new Map([['apt','{"legacy":true}'],['appartman_supabase_session_v1',JSON.stringify({user:{id:user}})]]);
const localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
let nativeUser='',nativeBuilding='',nativeGuest=false;
const bridge={isActiveWorkspace:(u,b)=>u?nativeUser.toLowerCase()===u.toLowerCase()&&nativeBuilding.toLowerCase()===b.toLowerCase():nativeGuest};
const ctx={window:{AppartmanBridge:bridge},localStorage,encodeURIComponent,console};
vm.runInNewContext(m[1],ctx);const w=ctx.window.APPartmanWorkspace;
if(w.get('apt')!==null)throw Error('locked startup read was not blocked');
if(store.get('apt')!=='{"legacy":true}')throw Error('legacy global key was modified');
// Setup namespace can only be opened for the active Supabase session identity.
w.activatePendingSetup(user);w.set('apt','setup-data');
nativeUser=user;nativeBuilding=building;w.bindBuilding(building);
if(w.get('apt')!=='setup-data')throw Error('setup data not transferred');
// Arbitrary JS-side activation must not bypass native verification.
let rejected=false;try{w.activate(user,other)}catch(_){rejected=true}if(!rejected)throw Error('arbitrary account/building activation bypassed native gate');
nativeBuilding=other; if(w.get('apt')!==null)throw Error('stale JS namespace read while native workspace changed');
nativeBuilding=building;
w.activate(user,building);if(w.get('apt')!=='setup-data')throw Error('account data not restored');
nativeUser='';nativeBuilding='';nativeGuest=true;w.guest();w.set('apt','guest-data');
nativeGuest=false;if(w.get('apt')!==null)throw Error('guest data readable after native lock');
nativeUser=user;nativeBuilding=building;w.activate(user,building);if(w.get('apt')!=='setup-data')throw Error('account data not restored after guest switch');
console.log('PASS: startup lock, legacy untouched, setup->building, native gate, stale-workspace read blocked, guest isolation, account re-entry');
