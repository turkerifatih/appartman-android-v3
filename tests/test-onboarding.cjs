// Run with Node and Playwright Chromium. All browser requests are intercepted.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const kotlin=fs.readFileSync('app/src/main/java/com/appartman/app/MainActivity.kt','utf8');
const facade=kotlin.match(/val facade = """([\s\S]*?)"""/)[1];
const fallback=kotlin.match(/private fun installNativeFacade\(\)[\s\S]*?val script = """([\s\S]*?)"""/)[1];
const html=fs.readFileSync('app/src/main/assets/index.html','utf8').replace('<head>','<head>'+facade);
const userId='11111111-1111-4111-8111-111111111111';
async function test(browser,mode){
 const p=await browser.newPage({viewport:{width:360,height:640},hasTouch:true});
 p.setDefaultTimeout(4000);
 if(mode==='account')await p.addInitScript(()=>{
  const interval=window.setInterval;
  window.setInterval=(fn,ms,...args)=>{
   if(fn.name==='checkHomeRevision'){window.tickHome=fn;return 1;}
   return interval(fn,ms,...args);
  };
 });
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 let user,building,cloud,recipient=false,proof=false,online=mode!=='offline',attempts=0;
 await p.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(url.href==='http://localhost/')return r.fulfill({body:html,contentType:'text/html'});
  let json={};
  if(req.method()!=='OPTIONS'){
   if(url.pathname.endsWith('/signup')){
    if(!online)return r.abort();
    const email=req.postDataJSON().email;
    user={id:recipient?'33333333-3333-4333-8333-333333333333':userId,email:email||'',is_anonymous:!email};
    json={access_token:'test',refresh_token:'test',expires_in:3600,user};
   }else if(url.pathname.endsWith('/user')){
    if(req.method()==='PUT')user={...user,email:req.postDataJSON().email,is_anonymous:false};
    json=user;
   }else if(url.pathname.endsWith('/verify'))json={user,access_token:'otp'};
   else if(url.pathname.endsWith('/account_email_status')||url.pathname.endsWith('/confirm_account_email')){
    if(url.pathname.endsWith('/confirm_account_email'))proof=true;
    json={user_id:user.id,server_ms:Date.now(),deadline_ms:Date.now()+604800000,allowed:true,verified:!recipient||proof};
   }
   else if(url.pathname.endsWith('/building_members'))json=building?[{building_id:building,role:'owner',buildings:{name:'Test'}}]:[];
   else if(url.pathname.endsWith('/register_building_v6')){
    assert.equal(recipient,false,'A transfer must never register a building');
    json=building=req.postDataJSON().p_building_id;
    if(mode==='offline'&&++attempts===1)return r.abort();
   }
   else if(url.pathname.endsWith('/load_building_state'))json=cloud?
    [url.searchParams.get('select')==='revision'?{revision:cloud.revision}:cloud]:[];
   else if(url.pathname.endsWith('/token'))json={access_token:'verified',user};
   else if(url.pathname.endsWith('/manage_building_transfer')){
    const params=req.postDataJSON();
    if(!params.p_cancel){assert.equal(params.p_revision,cloud.revision);assert.equal(req.headers().authorization,'Bearer verified');}
    json=params.p_cancel?{cancelled:true}:{code:'A'.repeat(40),expires_at:new Date(Date.now()+172800000).toISOString()};
   }
   else if(url.pathname.endsWith('/redeem_building_transfer'))json=building=cloud.data.cfg.localBuildingUuid;
   else if(url.pathname.endsWith('/save_building_state')){
    json=(cloud?.revision||0)+1;cloud={data:req.postDataJSON().p_data,revision:json,schema_version:14};
   }
  }
  return r.fulfill({json,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS'}});
 });
 await p.addInitScript(fallback=>{
  const reply=(id,value)=>setTimeout(()=>window.__APPartmanNativeResolve(id,value),80);
  window.exits=0;
  window.AppartmanBridge={
   isActiveWorkspace:(u,b,n)=>sessionStorage.ws===JSON.stringify([u,b,n]),
   operationEvent(event){window.notification=event;},
   copyText(id,v){window.copied=v;reply(id,true);},
   shareTransferCode(id,v){window.shared=v;reply(id,true);},
   lockWorkspace(id){delete sessionStorage.ws;reply(id,true);},
   activateGuestWorkspace(id,n){sessionStorage.ws=JSON.stringify(['','guest',n]);reply(id,{status:'guest'});},
   prepareGuestBinding(u,b,n,f){sessionStorage.prepared=JSON.stringify([u,b,n,f]);return true;},
   verifyAccountWorkspace(id,t,u,b,n){sessionStorage.ws=JSON.stringify([u,b,n]);reply(id,{status:'activated'});},
   exitApp(){window.exits++;},getInstallationId:()=> '22222222-2222-4222-8222-222222222222',
   hasBackupFolderAccess:()=>false
  };
  addEventListener('load',()=>window.eval(fallback));
 },fallback);
 const back=async()=>assert.equal(await p.evaluate(()=>window.__appBack()),'1');
 const step=async name=>{
  await p.waitForSelector('body[data-onboarding="'+name+'"]');
  assert.equal(await p.locator('#app').isVisible(),false);
  assert.equal(await p.locator('.ap33-auth-backdrop').count(),1);
  assert.equal(await p.locator('.ap-tour').count(),0);
 };
 const next=()=>p.locator('.ap33-setup-card .ap33-auth-primary').click();
 const id=()=>p.evaluate(()=>window.__APPartmanGetState().cfg.localBuildingUuid);
 await p.goto('http://localhost/');
 await step('auth');
 if(mode==='account'){
  const bounds=()=>p.evaluate(()=>['.ap-login .welcome-card','#ap33AuthTitle','#ap33Email','#ap33Password','#ap33AuthSubmit','.welcome-card > .ap-consent','#ap33Offline'].map(selector=>{
   const {top,height}=document.querySelector(selector).getBoundingClientRect();
   return [top,height];
  }));
  for(const [width,height] of [[390,810],[320,480],[360,640]]){
   await p.setViewportSize({width,height});
   const login=await bounds();
   await p.click('[data-mode=signup]');
   assert.equal(await p.isVisible('#ap33PasswordAgain'),true);
   assert.deepEqual(await bounds(),login);
   await p.click('[data-mode=login]');
   assert.equal(await p.isVisible('#ap33PasswordAgain'),false);
   assert.deepEqual(await bounds(),login);
   console.log('PASS stable auth layout',width,height,'card height',login[0][1]);
  }
 }
 await back();await step('auth');
 assert.equal(await p.evaluate(()=>window.exits),0);
 await p.waitForSelector('.backup-toast');
 await back();assert.equal(await p.evaluate(()=>window.exits),1);
 const consent=p.locator('.welcome-card > .ap-consent input');
 const tour=async()=>{
  const card=p.locator('dialog.ap-tour[open]');
  await card.waitFor();
  const exit=card.locator('.tour-skip');
  assert.equal(await exit.textContent(),'Tanıtımı geç');
  await card.locator('.tour-belt').focus();
  assert.equal(await card.locator('.tour-belt').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  assert.equal(await card.locator('.tour-page').count(),5);
  assert.deepEqual(await card.locator('.tour-page').evaluateAll(slides=>slides.map(slide=>slide.querySelectorAll('.tour-feature').length)),[2,2,2,2,2]);
  assert.match(await card.textContent(),/HAZİRAN 2027/);
  assert.match(await card.textContent(),/Veri ve yetki devri/);
  assert.doesNotMatch(await card.textContent(),/Yakında|2026/);
  const dims=await card.locator('.tour-page').evaluateAll(slides=>slides.map(slide=>[
   slide.scrollHeight-slide.clientHeight,slide.querySelector('.tour-art').clientHeight
  ]));
  assert.ok(dims.every(([over,h])=>over===0&&h>0&&h===dims[0][1]));
  const exits=await p.evaluate(()=>window.exits);
  await back();await back();await p.keyboard.press('Escape');await p.mouse.click(2,2);
  assert.equal(await card.count(),1);
  assert.equal(await p.evaluate(()=>window.exits),exits);
  if(mode!=='offline'){
   const box=await card.locator('.tour-belt').boundingBox();
   const cdp=await p.context().newCDPSession(p);
   for(let n=0;n<=8;n++){
    await cdp.send('Input.dispatchTouchEvent',{type:n?'touchMove':'touchStart',
     touchPoints:[{x:box.x+box.width*(.85-.08*n),y:box.y+box.height/2}]});
    await p.waitForTimeout(22);
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await card.locator('.tour-dot').nth(1).and(p.locator('[aria-current=true]')).waitFor();
   await p.waitForTimeout(360);
   assert.equal(await exit.textContent(),'Tanıtımı geç');
   for(let n=2;n<5;n++){
    await card.locator('.tour-arrow').last().click();
    await card.locator('.tour-dot').nth(n).and(p.locator('[aria-current=true]')).waitFor();
    await p.waitForTimeout(330);
    assert.equal(await exit.textContent(),n===4?'Kapat':'Tanıtımı geç');
   }
   await back();assert.equal(await card.count(),1);
  }
  await card.locator('.tour-skip').click();
  assert.equal(await card.count(),0);
  assert.equal(await p.locator('.tour-hint span').textContent(),'Ayrıntılı bilgiye Ayarlar > Kullanım Kılavuzu ve Yardım Merkezi’nden ulaşabilirsiniz.');
  const hint=p.locator('.tour-hint');
  assert.ok(await hint.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight&&el.getBoundingClientRect().top>innerHeight*.7));
  assert.equal(await hint.locator('button').textContent(),'Tanıtımı tekrar izle');
  if(mode==='offline'){
   const started=Date.now();
   await hint.waitFor({state:'detached',timeout:6000});
   assert.ok(Date.now()-started>4400);
  }else{
   await hint.locator('button').click();
   await card.waitFor();
   assert.equal(await card.locator('.tour-dot').first().getAttribute('aria-current'),'true');
   assert.equal(await exit.textContent(),'Tanıtımı geç');
   await back();await exit.click();
   assert.equal(await p.evaluate(()=>window.__APPartmanGetState().cfg.managerName),'Deneme');
  }
  await p.evaluate(()=>window.APPartmanFirstTour());
  assert.equal(await card.count(),0);
  console.log('PASS',mode,'tour, back protection, '+(mode==='offline'?'early skip':'swipe and last page')+', guide hint');
 };
 const guestEntry=async()=>{
  assert.equal(await consent.isVisible(),false);await p.click('#ap33Offline');
 };
 await p.evaluate(()=>document.querySelector('.backup-toast')?.remove());
 assert.equal(await p.locator('#ap33Offline').textContent(),'Misafir olarak giriş yap');
 assert.equal(await consent.isChecked(),false);
 assert.equal(await consent.isVisible(),false);
 await p.click('[data-mode=signup]');
 await p.fill('#ap33Email','test@example.org');await p.fill('#ap33Password','password123');
 await p.click('.ap-consent a');
 const inner=p.locator('dialog input');
 assert.equal(await inner.isChecked(),false);
 assert.ok(await p.locator('.ap-kvkk-text').evaluate(el=>el.scrollHeight>el.clientHeight));
 await inner.check();await back();
 assert.equal(await consent.isChecked(),true);
 assert.equal(await p.inputValue('#ap33Email'),'test@example.org');
 await consent.uncheck();await p.click('.ap-consent a');
 assert.equal(await inner.isChecked(),false);
 await p.click('dialog button');await step('auth');await p.click('[data-mode=login]');
 const signup=async(take=false)=>{
  await p.click('[data-mode=signup]');
  await p.fill('#ap33Email','test@example.org');
  await p.fill('#ap33Password','password123');
  await p.fill('#ap33PasswordAgain','password123');
  const positions=await p.evaluate(()=>['#ap33AuthSubmit','.welcome-card > .ap-consent','#ap33Offline'].map(q=>document.querySelector(q).getBoundingClientRect().top));
  assert.ok(positions[0]<positions[1]&&positions[1]<positions[2]);
  await p.click('#ap33AuthSubmit');await step('auth');assert.equal(user,undefined);
  if(take)await p.check('.ap-receive input');
  if(take&&process.env.AP_SHOTS)await p.screenshot({path:process.env.AP_SHOTS+'/signup.png'});
  await consent.check();
  await p.click('#ap33AuthSubmit');
  await step('building');
 };
 if(mode==='account'){
  await signup();
  user=undefined;await back();await step('auth');
  await signup();
 }else{
  await guestEntry();await step('building');await next();await step('building');
  await back();await step('auth');await p.evaluate(()=>sessionStorage.clear());await p.reload();await step('auth');
  await guestEntry();await step('building');
  assert.equal(await p.locator('.ap-tour').count(),0);
 }
 for(const [k,v] of Object.entries({buildingName:'Test',city:'Ankara',district:'Merkez',neighborhood:'Test',cadde:'Test',buildingNoOrSite:'1'}))
  await p.fill('#ap33-'+k,v);
 await p.check('#ap33AddressConsent');await next();await step('manager');
 const uuid=await id();assert.ok(uuid);
 await next();await step('manager');await back();await step('building');
 assert.equal(await p.inputValue('#ap33-buildingName'),'Test');
 if(mode!=='account'){await back();await step('auth');await guestEntry();await step('building');}
 await p.check('#ap33AddressConsent');await next();await step('manager');
 assert.equal(await id(),uuid);
 await p.fill('#ap33-managerName','Deneme');await next();
 await p.waitForSelector('dialog.ap-tour[open]');
 assert.equal(await p.locator('.ap33-setup-card').count(),0);
 assert.equal(await p.evaluate(()=>window.__APPartmanGetState().cfg.cloudSetupCompleted),true);
 assert.equal(await p.evaluate(()=>window.__APPartmanGetState().cfg.managerName),'Deneme');
 await tour();
 assert.equal(await p.locator('.ap-tour').count(),0);
 await p.waitForSelector('#app');
 console.log('PASS',mode,'mandatory setup, delayed Android bridge, exit and back navigation, draft UUID');
 const menu=async()=>{
  await p.evaluate(()=>openDrawer());
  await p.waitForSelector('.drawer-auth-action');
  assert.equal(await p.locator('.drawer-signout').count(),0);
  await p.waitForTimeout(350);
  assert.ok(await p.locator('.drawer-auth-action').evaluate(el=>el.getBoundingClientRect().top>=document.querySelector('#appDrawer').getBoundingClientRect().top));
 };
 if(mode==='account'){
  assert.equal(building,uuid);
  await p.reload();await p.waitForSelector('#app');
  assert.equal(await p.locator('.ap-tour').count(),0);
  await p.evaluate(()=>openDrawer());
  assert.equal(await p.locator('.drawer-auth-action').count(),0);
  assert.equal(await p.locator('.drawer-signout').count(),1);
  assert.equal(await id(),uuid);
  assert.deepEqual(errors,[]);
  await p.evaluate(()=>{closeDrawer();return window.__APPartmanStartNewBuilding();});
  await step('building');await back();await p.waitForSelector('#app');
  assert.equal(await id(),uuid);
  assert.equal(await p.evaluate(()=>window.APPartmanCloud.hasAccount()),true);
  console.log('PASS registered account after restart and cancelling second building');
  await p.evaluate(()=>openSystemSettings());
  const headings=await p.locator('.ap-system-section-title').allTextContents();
  assert.deepEqual(headings.slice(0,2),['Veri ve Yetki Devretme','Senkronizasyon']);
  await p.click('#apTryNotification');
  assert.equal(await p.evaluate(()=>window.notification),'test');
  await p.click('[onclick="openTransfer()"]');
  const dialog=p.locator('dialog.ap-transfer');
  await dialog.locator('input[type=password]').fill('password123');
  await dialog.locator('button[type=submit]').click();
  assert.equal(await dialog.locator('strong').textContent(),'');
  await dialog.locator('input[type=checkbox]').check();
  await dialog.locator('button[type=submit]').click();
  await p.waitForTimeout(700);
  assert.equal(await dialog.locator('strong').textContent(),'A'.repeat(40),await dialog.locator('output').textContent());
  await dialog.locator('[data-copy]').click();await dialog.locator('[data-share]').click();
  await p.waitForFunction(()=>window.shared===window.copied&&window.shared?.length===40);
  await dialog.locator('[data-cancel]').click();await dialog.locator('form').waitFor();
  await back();
  await p.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
  user=building=undefined;recipient=true;
  await p.reload();await step('auth');await signup(true);
  assert.equal(await id(),undefined);
  const proofBox=p.locator('dialog.ap-mail');
  await proofBox.locator('[data-send]').click();
  await proofBox.locator('[autocomplete=one-time-code]').fill('123456');
  await proofBox.locator('button[type=submit]').click();
  await dialog.locator('input[type=text]').fill('A'.repeat(40));
  await dialog.locator('input[type=checkbox]').check();
  await dialog.locator('button[type=submit]').click();
  await p.waitForFunction(()=>window.__APPartmanGetState?.().cfg.managerName==='Deneme',null,{timeout:8000}).catch(async e=>{console.log(await p.evaluate(()=>window.APPartmanSync.getStatus()));throw e;});
  assert.equal(await id(),uuid);
  console.log('PASS transfer consent, sync, password, copy, share, cancel, recipient setup and cloud restore');
  await p.waitForFunction(()=>APPartmanSync.getStatus().syncState==='success');
  await p.evaluate(()=>APPartmanSync.initialize());
  await p.waitForTimeout(1800);
  const expectedRevision=++cloud.revision;
  cloud.data.cfg.buildingName='Test Apartmanı';
  cloud.data.cfg.openingBalanceSet=true;
  cloud.data.tx=[{id:'opening',type:'gelir',a:11,d:'2026-12-24'},{id:'online',type:'gelir',a:4,d:'2026-12-25'}];
  await p.evaluate(()=>window.tickHome());
  assert.equal(await p.locator('#buildingNameDisplay').textContent(),'Test Apartmanı');
  const balance=p.locator('.balance .value').first();
  assert.match(await balance.textContent(),/15,00/);
  await p.evaluate(()=>txForm('gelir'));
  await p.fill('#sh [name=desc]','Yarım kalan işlem');
  cloud.revision++;cloud.data.tx.push({id:'next',type:'gelir',a:1,d:'2026-12-25'});
  await p.evaluate(()=>window.tickHome());
  assert.equal(await p.inputValue('#sh [name=desc]'),'Yarım kalan işlem');
  assert.match(await balance.textContent(),/15,00/);
  await p.evaluate(()=>{cl();return window.tickHome()});
  assert.match(await balance.textContent(),/16,00/);
  assert.equal(cloud.revision,expectedRevision+1);
  console.log('PASS home refresh, building identity and open payment draft');
  await p.evaluate(()=>{tab='ayar';R();openSystemSettings();document.querySelector('#apSystemLastAttempt').textContent='eski';});
  await p.evaluate(()=>window.dispatchEvent(new Event('appartman-resume')));
  await p.waitForFunction(()=>document.querySelector('#apSystemLastAttempt').textContent!=='eski'&&
   document.querySelector('#apSystemSyncState').textContent==='Son eşitleme başarılı',null,{timeout:6000});
  assert.equal(cloud.revision,expectedRevision+1);
  console.log('PASS Android resume updates the open sync status without another revision');
  const movement=(id,a)=>({id,d:'2026-12-25',t:1,type:'gelir',a,cat:'Kira',desc:'Deneme <i>hareket</i>'});
  cloud.data.tx.push(movement('other',3));cloud.revision++;
  await p.evaluate(t=>{S.tx.push(t);save();return APPartmanSync.syncNow()},movement('mine',2));
  await p.click('#apReviewConflict');
  const conflict=p.locator('dialog.ap-conflict');
  await conflict.locator('input[value=merge]').waitFor();
  assert.equal(await conflict.locator('li i').count(),0);
  assert.equal(await conflict.locator('li').count(),2);
  assert.equal(await conflict.locator('[data-apply]').isDisabled(),true);
  await back();await conflict.waitFor({state:'detached'});
  assert.equal(cloud.data.tx.at(-1).id,'other');
  await p.click('#apSystemSyncButton');
  await conflict.locator('input[value=merge]').check();
  assert.equal(await conflict.locator('[data-apply]').isDisabled(),true);
  await conflict.locator('input[type=checkbox]').check();
  for(const [width,height] of [[320,480],[390,810],[360,640]]){
   await p.setViewportSize({width,height});
   assert(await conflict.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().top>0&&
    d.querySelector('footer').getBoundingClientRect().bottom<=innerHeight&&
    d.querySelector('.ap-kvkk-text').clientHeight>70));
  }
  if(process.env.AP_CONFLICT_SHOT)await p.screenshot({path:process.env.AP_CONFLICT_SHOT});
  await conflict.locator('[data-apply]').click();await conflict.waitFor({state:'detached'});
  assert.equal(cloud.data.tx.at(-1).id,'mine');
  assert.equal(cloud.data.tx.at(-2).id,'other');
  assert.equal(await p.locator('#apReviewConflict').isVisible(),false);
  await p.evaluate(()=>{cl();tab='ozet';R()});
  assert.match(await balance.textContent(),/21,00/);
  console.log('PASS compare, Android back, reopen, consent, merge and balance at three screen sizes');
  // Exercise whole-version resolution with the Android backup facade.
  cloud.data.tx[0].a=12;cloud.revision++;
  await p.evaluate(()=>{
   window.savedCopies={};
   Object.assign(window.AppartmanBridge,{
    hasBackupFolderAccess:()=>true,
    saveBackup:(id,json,name)=>window.__APPartmanNativeResolve(id,true),
    publishBackup:(id,json,name)=>{window.savedCopies[name]=json;window.__APPartmanNativeResolve(id,true);},
    readBackup:(id,name)=>window.__APPartmanNativeResolve(id,window.savedCopies[name])
   });
   tab='ayar';R();openSystemSettings();
   S.tx[0].a=10;save();return APPartmanSync.syncNow();
  });
  for(const [width,height] of [[320,480],[390,810],[360,640]]){
   await p.setViewportSize({width,height});
   assert(await p.locator('.ap-system-sheet').evaluate(panel=>{
    panel.scrollTop=0;
    const top=panel.getBoundingClientRect().top,close=panel.querySelector('.ap-system-close');
    const visible=close.getBoundingClientRect().top>=top;
    panel.scrollTop=panel.scrollHeight;
    return visible&&top>=39&&panel.lastElementChild.getBoundingClientRect().bottom<=panel.getBoundingClientRect().bottom+1;
   }));
  }
  await p.click('#apReviewConflict');
  await conflict.locator('input[value=cloud]').check();
  assert.equal(await conflict.locator('input[value=merge]').count(),0);
  await conflict.locator('input[type=checkbox]').check();
  await conflict.locator('[data-apply]').click();
  await conflict.waitFor({state:'detached'});
  assert.deepEqual(await p.evaluate(()=>[S.tx[0].a,validateAppBackupPayload(JSON.parse(Object.values(window.savedCopies)[0])).data.apt.tx[0].a]),[12,10]);
  console.log('PASS short-screen settings panel, whole cloud selection and validated backup');
  await p.close();return;
 }
 await menu();await p.evaluate(()=>closeDrawer());
 if(mode==='offline'){
  await p.evaluate(()=>{delete sessionStorage.ws;});
  await p.reload();await p.waitForSelector('#app');
  assert.equal(await p.locator('.ap-tour').count(),0);
  await menu();await p.click('.drawer-auth-action');
  await p.waitForSelector('#ap33AuthTitle');await back();
  assert.equal(await p.locator('#ap33AuthTitle').count(),0);
  assert.equal(await id(),uuid);
  assert.deepEqual(errors,[]);
  const ids=()=>p.evaluate(()=>[window.APPartmanWorkspace.current.localBuildingNo,window.__APPartmanGetState().cfg.fileWorkspaceUuid]);
  const before=await ids();assert.ok(before[1]&&before[1]!==uuid);
  online=true;
  await p.evaluate(()=>window.__APPartmanGuestCloud());
  assert.equal(attempts,1);
  await p.evaluate(()=>window.__APPartmanCloudAuthReady());
  await p.waitForFunction(()=>window.APPartmanWorkspace.current.authenticated);
  assert.deepEqual(await ids(),before);assert.equal(building,uuid);
  assert.equal(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('apt::ap33::')).length),1);
  console.log('PASS offline restart, optional auth, lost registration response, single workspace, both UUIDs and local number');
  await p.close();return;
 }
 await p.waitForFunction(()=>window.APPartmanWorkspace.current.authenticated);
 assert.equal(building,uuid);
 await p.evaluate(()=>{window.__APPartmanGetState().cfg.managerPhone='123';window.save();});
 await menu();await p.evaluate(()=>closeDrawer());
 await p.evaluate(()=>{
  const key='appartman_supabase_session_v1',s=JSON.parse(localStorage[key]);
  delete s.user.is_anonymous;localStorage[key]=JSON.stringify(s);
 });
 await menu();await p.click('.drawer-auth-action');
 await p.fill('form input[type=email]','test@example.org');await p.fill('form input[type=password]','password123');
 await p.click('form button[type=submit]');
 assert.equal(user.is_anonymous,true);
 await consent.check();await p.click('form button[type=submit]');
 await p.waitForFunction(()=>window.APPartmanCloud.hasAccount());
 await p.evaluate(()=>openDrawer());
 assert.equal(await p.locator('.drawer-auth-action').count(),0);
 assert.equal(await p.locator('.drawer-signout').count(),1);
 assert.equal(await id(),uuid);
 assert.deepEqual(errors,[]);
 console.log('PASS anonymous session, first edit, missing anonymous flag, account upgrade and UUID');
 await p.close();
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{await Promise.all(['guest','offline','account'].map(mode=>test(browser,mode)));}finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
