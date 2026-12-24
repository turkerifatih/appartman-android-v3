const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('app/src/main/assets/index.html','utf8');
const take=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
const events=[];
const x={S:{cfg:{cloudSetupCompleted:true},units:[{}]},AppartmanBridge:{operationEvent:e=>events.push(e)},
 AppartmanBackup:{saveBackup:async()=>({publicSaved:true})},apDeviceDateStatus:()=>({}),td:()=>'2027-01-01',
 document:{getElementById:()=>null},save:()=>true,processLateFeeDailyAccrual:()=>({days:0}),
 processAutomaticDues:()=>{x.__autoRunStats={createdTotal:1};return true},R(){},showAutoRunCard(){},r2:Math.round,
 showBackupMessage(){},rememberBackupInfo(){},lateFeeDateDays:()=>0,_bkName:()=>'test',prepareBackupPayload:async()=>({})};
x.window=x;
vm.runInNewContext([take('function notifyOperation(','// 13.9.8'),take('let _lastAutomaticDuesDay','function showAutoRunCard('),src.split('\n').find(s=>s.startsWith('async function autoBackupIfDue'))].join('\n'),x);
(async()=>{
 x.runAutomaticDuesAtBoundary();x.runAutomaticDuesAtBoundary();
 assert.deepEqual(events,['dues']);
 x.processAutomaticDues=()=>{x.__autoRunStats={};return false};
 x.processLateFeeDailyAccrual=()=>({days:1});
 x.runAutomaticDuesAtBoundary({forceAnimation:true});
 x.__AP_TEST_DATE=true;x.runAutomaticDuesAtBoundary({forceAnimation:true});x.__AP_TEST_DATE=false;
 await x.autoBackupIfDue();await x.autoBackupIfDue();
 x.S.cfg.lastAutoBackup='';x.AppartmanBackup.saveBackup=async()=>{throw Error('storage')};await x.autoBackupIfDue();
 assert.deepEqual(events,['dues','fees','backup','backup_failed']);
 const read=p=>fs.readFileSync('app/src/main/'+p,'utf8');
 const kotlin=read('java/com/appartman/app/OperationNotifications.kt');
 assert.match(kotlin,/"test" to "Deneme/);
 assert.match(kotlin,/ACTION_APP_NOTIFICATION_SETTINGS/);
 assert.match(read('java/com/appartman/app/MainActivity.kt'),/event == "test".*notifications.enabled/);
 for(const pattern of ['>= 26','>= 33','IMPORTANCE_NONE','areNotificationsEnabled','setSmallIcon','bigPicture','FLAG_IMMUTABLE'])assert.ok(kotlin.includes(pattern));
 assert.match(read('AndroidManifest.xml'),/android.permission.POST_NOTIFICATIONS/);
 for(const [density,size] of Object.entries({mdpi:24,hdpi:36,xhdpi:48,xxhdpi:72,xxxhdpi:96,nodpi:768})){
  const png=fs.readFileSync('app/src/main/res/drawable-'+density+'/'+(density==='nodpi'?'notification_building':'ic_notification')+'.png');
  assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size===768?512:size);assert.equal(png[25],6);
 }
 console.log('PASS operation events, deduplication, virtual date suppression, static permission and channel checks');
})();
