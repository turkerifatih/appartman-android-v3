// Exercise the bundled form with a simulated Android folder grant. No network.
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const p=await browser.newPage({viewport:{width:360,height:640}});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(5000);
  await p.route('**/*',r=>r.request().url()==='http://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort());
  await p.goto('http://localhost/');await p.waitForSelector('#ap33AuthSubmit');
  await p.evaluate(()=>{
   document.querySelector('.ap-login').remove();delete document.body.dataset.onboarding;
   S.cfg.openingBalanceSet=true;
   window.device={grant:false,writes:0,fail:false};
   window.AppartmanBackup={
    isAndroid:true,hasBackupFolderAccess:()=>device.grant,
    chooseBackupFolder:async()=>{device.grant=true;return true;},
    ensureAppFolders:async()=>true,
    savePrivateDocument:async(id,url,dir)=>{
     device.writes++;
     if(device.fail||!device.grant||dir!=='Belgeler')throw Error('Klasöre yazılamadı.');
     return {id,size:atob(url.split(',')[1]).length};
    }
   };
   txForm('gider');
  });
  const confirmSave=async()=>{await p.click('#txSave');await p.click('.gac-yes');};
  const count=()=>p.evaluate(()=>S.tx.length);
  const file='app/src/main/res/drawable-nodpi/notification_building.png';
  const amount=p.locator('.tx-sheet [name=a]');
  await amount.fill('3');
  await p.click('.tx-file-pick');await p.click('#welcomeCancel');
  assert.equal(await amount.inputValue(),'3');assert.equal(await count(),0);
  await p.click('.tx-file-pick');
  const picker=p.waitForEvent('filechooser');
  await p.click('#welcomeGrant');await (await picker).setFiles(file);
  await p.waitForSelector('#txFileRemove');
  await p.evaluate(()=>device.grant=false);
  await confirmSave();await p.waitForSelector('#welcomeGrant');
  await p.evaluate(()=>window.__appBack());
  await p.waitForSelector('#txSave:enabled');
  assert.equal(await amount.inputValue(),'3');assert.equal(await count(),0);
  assert.equal(await p.evaluate(()=>device.writes),0);
  await confirmSave();await p.click('#welcomeGrant');
  await p.waitForSelector('#txSave',{state:'detached'});
  assert.equal(await count(),1);
  assert(await p.evaluate(()=>S.tx[0].docDataRef.size>0&&S.tx[0].a===3&&device.writes===1));
  console.log('PASS permission before picker, cancel, revoked before saving, Android back, retry');
  await p.evaluate(()=>{txForm('gider');device.fail=true;});
  await amount.fill('5');await p.setInputFiles('#txFile',file);await confirmSave();
  await p.waitForSelector('#appAlertOk');assert.match(await p.innerText('#alertHost'),/Gider kaydedilemedi/);
  await p.click('#appAlertOk');assert.equal(await count(),1);assert.equal(await amount.inputValue(),'5');
  await p.evaluate(()=>{device.fail=false;const b=document.querySelector('#txSave');b.click();document.querySelector('.gac-yes').click();b.click();});
  await p.waitForSelector('#txSave',{state:'detached'});assert.equal(await count(),2);
  assert.equal(await p.evaluate(()=>device.writes),3);
  await p.evaluate(()=>{device.grant=false;txForm('gider');});
  await amount.fill('7');await p.setInputFiles('#txFile',file);await p.click('#txFileRemove');
  await confirmSave();assert.equal(await count(),3);
  assert(await p.evaluate(()=>!S.tx[2].docDataRef&&S.tx[2].a===7));
  assert.deepEqual(errors,[]);
  console.log('PASS write error, preserved draft, double tap, explicit removal and expense without folder access');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
