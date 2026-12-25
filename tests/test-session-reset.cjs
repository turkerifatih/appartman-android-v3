const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
const native=fs.readFileSync('app/src/main/java/com/appartman/app/AppBridge.kt','utf8');
const storage=fs.readFileSync('app/src/main/java/com/appartman/app/BackupManager.kt','utf8');
const verifier=fs.readFileSync('app/src/main/java/com/appartman/app/SessionVerifier.kt','utf8');
const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const authCode=cut('const SUPABASE_URL=', 'async function getBuildingStateForSystemAdmin');
const resetCode=cut('function resetLocalScopes(){','function openDrawer(){');
const signOutCode=cut('async function drawerSignOut(){','function drawerOpenAuth');
const old={access_token:'access',refresh_token:'refresh',expires_at:1,user:{id:'user',email:'x@example.com',is_anonymous:false}};
const key='appartman_supabase_session_v1';
function makeStorage(values={}){
 const m=new Map(Object.entries(values));
 return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear(),get length(){return m.size},key:i=>[...m.keys()][i]??null,m};
}
function context(android=true){
 const localStorage=makeStorage({[key]:JSON.stringify(old),'apt::ap33::account':'local accounts','apt::ap33::guest':'guest data','appartman_local_buildings_registry_v1':'registry'});
 const sessionStorage=makeStorage({temp:'yes'}),calls=[],alerts=[],cancel={disabled:false};
 const btn={disabled:false,dataset:{},parentElement:{querySelector:()=>cancel}};
 const c={localStorage,sessionStorage,document:{getElementById:()=>btn},location:{reload:()=>calls.push('reload')},navigator:{onLine:true},
  AbortController,setTimeout,clearTimeout,console:{warn(){}},appAlert:m=>alerts.push(m),appToast:m=>alerts.push(m),closeDrawer(){},
  fetch:async(url)=>{calls.push(url);return new Response('{}')},AppartmanBridge:{clearNews:()=>calls.push('news-clear')},
  APPartmanSync:{pauseForSessionTransition:()=>true,resumeAfterSessionTransition:()=>calls.push('resume-sync')},
  APPartmanConfirmSignOut:async()=>true,AppartmanBackup:android?{isAndroid:true,endLocalSession:async()=>calls.push('native-end-session'),resetApplication:async(scopes)=>{c.resetScopes=JSON.parse(scopes);calls.push('native-reset')}}:undefined};
 c.window=c;vm.runInNewContext(authCode+'\nwindow.APPartmanCloud={signOut,getSession:readSession,refreshSession,archiveBuilding};\n'+resetCode+'\n'+signOutCode,c);
 return {c,calls,localStorage,sessionStorage,btn,cancel,alerts};
}
(async()=>{
 let t=context(),refreshResponse;
 t.c.fetch=async(url)=>{t.calls.push(url);if(url.includes('grant_type=refresh_token'))return new Promise(resolve=>refreshResponse=resolve);return new Response('{}')};
 const refresh=t.c.APPartmanCloud.refreshSession();
 await t.c.drawerSignOut();
 assert.equal(t.localStorage.getItem(key),null);
 assert.equal(t.localStorage.getItem('apt::ap33::account'),'local accounts');
 assert.equal(t.localStorage.getItem('apt::ap33::guest'),'guest data');
 assert.equal(t.localStorage.getItem('appartman_local_buildings_registry_v1'),'registry');
 assert.ok(t.calls.includes('native-end-session'));
 assert.ok(t.calls.some(x=>x.endsWith('/auth/v1/logout?scope=local')));
 assert.equal(t.calls.filter(x=>x.includes('/rest/v1/')).length,0);
 assert.equal(t.sessionStorage.getItem('apForceAuthAfterSignOut'),'1');
 refreshResponse(new Response(JSON.stringify({...old,access_token:'new',refresh_token:'new'})));
 assert.equal(await refresh,null);
 assert.equal(t.localStorage.getItem(key),null,'in-flight refresh must not restore signed-out session');
 console.log('PASS explicit device-only signout, data preserved, account switching and stale refresh blocked');
 t=context();t.c.navigator.onLine=false;await t.c.drawerSignOut();
 assert.equal(t.localStorage.getItem(key),null);assert.equal(t.calls.filter(x=>x.startsWith('https:')).length,0);
 assert.equal(t.localStorage.getItem('apt::ap33::account'),'local accounts');
 console.log('PASS offline signout leaves data intact');
 t=context();t.c.APPartmanSync.pauseForSessionTransition=()=>false;await t.c.drawerSignOut();
 assert.ok(t.localStorage.getItem(key));assert.equal(t.calls.length,0);assert.match(t.alerts[0],/Eşitleme/);
 console.log('PASS active sync prevents unsafe signout or reset');
 t=context(); t.c.APPartmanWorkspace={listLocalBuildings:()=>[{userId:'11111111-1111-4111-8111-111111111111',buildingId:'22222222-2222-4222-8222-222222222222',localBuildingNo:'YAPI-0001'}]}; await t.c.performAppReset(); assert.equal(t.c.resetScopes.length,1);
 assert.deepEqual(t.calls,['native-reset']);assert.equal(t.btn.disabled,true);
 assert.equal(t.cancel.disabled,true);assert.ok(t.localStorage.getItem(key),'Android system, not JS, clears user data');
 t=context();t.c.AppartmanBackup.resetApplication=async()=>{throw Error('no permission')};await t.c.performAppReset();
 assert.equal(t.btn.disabled,false);assert.ok(t.localStorage.getItem(key));assert.match(t.alerts[0],/Bulut kayıtlarına dokunulmadı/);assert.ok(t.calls.includes('resume-sync'));
 t=context(false);await t.c.performAppReset();assert.equal(t.localStorage.m.size,0);assert.equal(t.sessionStorage.m.size,0);assert.deepEqual(t.calls,['reload']);
 t=context();t.c.__AP_SYSTEM_ADMIN_READONLY=true;await t.c.performAppReset();assert.deepEqual(t.calls,[]);
 console.log('PASS Android/preview reset only local storage; failure and readonly protection');
 const reset=native.slice(native.indexOf('fun resetApplication('),native.indexOf('/** A stale share-cache'));
 assert.match(reset,/clearManagedPublicFoldersForReset\(installationId, JSONArray\(scopesJson\)\)/);assert.match(reset,/clearApplicationUserData\(\)/);assert.doesNotMatch(reset,/fetch|archive|Supabase/);
 assert.match(storage,/treeUri\(\) == null\) return/);assert.match(storage,/check\(hasTreeUri\(\)\)/);
 assert.match(verifier,/fun forgetLocalSession\(\)[\s\S]{0,130}verifiedPrefs.edit\(\).clear\(\).commit\(\)/);
 assert.doesNotMatch(resetCode,/archiveBuilding|safetyBackup|signOut|requestRpc|fetch\(/);
 console.log('PASS native reset boundary, permission check and offline authorization removal');
})().catch(e=>{console.error(e);process.exit(1)});
