// Offline browser tests. No requests leave Playwright.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
const user={id:'11111111-1111-4111-8111-111111111111',email:'test@example.org',is_anonymous:false};
const session={user,access_token:'test',refresh_token:'test',expires_at:4102444800};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await browser.newPage({viewport:{width:360,height:640}});
 p.setDefaultTimeout(4000);
 const errors=[],calls=[],rows=[];let admin=false;
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url()),action=u.pathname.split('/').at(-1);
  if(u.href==='http://localhost/')return r.fulfill({body:html,contentType:'text/html'});
  let json={};
  if(req.method()!=='OPTIONS'){
   if(action==='user')json=user;
   if(action==='buildings')json=[{name:'Çınar Apartmanı',address:'Konak, İzmir',manager_name:'Esra Öz',status:'active',id:'1'},{name:'Mavi Evler',address:'Ankara',manager_name:'Ömer',id:'2'}];
   if(action==='building_members')json=[];
   if(action==='profiles')json=[{platform_role:admin?'system_admin':'user'}];
   if(action==='my_news'){
    const {p_open}=req.postDataJSON();
    json=rows.filter(r=>!r.planned&&!r.cancelled);
    json.forEach(x=>{if(x.id===p_open)x.opened='now';});
   }
   if(action==='admin_push_probe'){
    assert.ok(admin);const {p_request}=req.postDataJSON();
    if(p_request){assert.match(p_request,/^[0-9a-f-]{36}$/);calls.push('probe');}
    json={ready:true,state:p_request?'accepted':calls.includes('probe')?'received':null};
   }
   if(action==='admin_news'){
    assert.ok(admin);const {p_cmd,p_data}=req.postDataJSON();calls.push(p_cmd);
    if(p_cmd==='reach')json={count:1,devices:1,snapshot:'check'};
    if(p_cmd==='send'){
     assert.equal(p_data.snapshot,'check');assert.equal(p_data.audience,'self');
     rows.push({...p_data,planned:!!p_data.due,due:p_data.due||new Date().toISOString(),recipients:1,posted:0,blocked:0});
    }
    if(p_cmd==='history')json=rows.map(row=>({...row,opened:row.opened?1:0}));
    if(p_cmd==='cancel')Object.assign(rows.find(x=>x.id===p_data.id),{cancelled:true,planned:false});
   }
  }
  return r.fulfill({json,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'}});
 });
 await p.goto('http://localhost/');await p.waitForSelector('#ap33AuthSubmit');
 await p.evaluate(session=>{
  localStorage.setItem('appartman_supabase_session_v1',JSON.stringify(session));
  document.querySelector('.ap-login').remove();delete document.body.dataset.onboarding;
  Object.assign(S.cfg,{buildingName:'Test Apartmanı',neighborhood:'Alsancak',street:'İnönü',streetType:'Cadde',buildingNoOrSite:'1',district:'Çankaya',city:'Ankara'});
  refreshBuildingIdentity();tab='ayar';R();
 },session);
 assert.equal(await p.textContent('#buildingAddressDisplay'),'Alsancak Mah., İnönü Cd., No: 1, Çankaya, Ankara');
 for(const [n,r,expected] of [['Deniz Mahallesi','Kale Sokağı','Deniz Mahallesi, Kale Sokağı'],['Deniz MAH.','Kale Sk','Deniz MAH., Kale Sk'],['Deniz','Kale','Deniz Mah., Kale Sk.']]){
  assert.equal(await p.evaluate(([neighborhood,street])=>formatBuildingAddress({neighborhood,street,streetType:'Sokak'}),[n,r]),expected);
 }
 await p.evaluate(()=>openAppTests());assert.equal(await p.locator('.ap-test-sheet,#apAdminEntry').count(),0);
 const shot=async name=>{if(process.env.AP_SHOTS)await p.screenshot({path:process.env.AP_SHOTS+'/'+name+'.png'});};
 const sizes=[[320,480],[340,625],[360,740],[375,765],[390,844],[412,915],[360,640]];
 const settingsLayout=()=>p.evaluate(()=>{
  const app=document.getElementById('app');app.scrollTop=0;
  const cards=[...document.querySelectorAll('.ap-settings-seven .settings-category:not(#apAdminEntry)')];
  const bottom=document.getElementById('nv').getBoundingClientRect().top;
  return {
   bottom,scroll:app.scrollHeight-app.clientHeight,
   panel:document.getElementById('apAdminEntry')?.getBoundingClientRect().top,
   positions:cards.map(card=>{
    const {top,bottom}=card.getBoundingClientRect();
    const text=card.querySelector('.settings-category-title').parentElement.getBoundingClientRect();
    const button=card.querySelector('button');
    return {top,bottom,fits:text.top>=top&&text.bottom<=bottom&&button.scrollWidth<=button.clientWidth+1};
   })
  };
 });
 const normal=[];
 for(const [width,height] of sizes){
  await p.setViewportSize({width,height});
  const {positions,bottom,scroll,panel}=await settingsLayout();
  assert.equal(panel,undefined);assert.equal(scroll,0);assert.equal(positions.length,7);
  assert(positions.every(c=>c.fits),JSON.stringify({width,height,positions}));
  assert(bottom-positions.at(-1).bottom<=18&&positions.at(-1).bottom<=bottom);
  normal.push(positions);await shot('user'+width);
 }
 admin=true;await p.evaluate(()=>renderSettingsPage());await p.waitForSelector('#apAdminEntry button');
 for(const [index,[width,height]] of sizes.entries()){
  await p.setViewportSize({width,height});
  const {positions,bottom,scroll,panel}=await settingsLayout();
  assert.deepEqual(positions,normal[index]);assert(panel>=bottom&&scroll>0);
  await shot('admin'+width);
  await p.evaluate(()=>{const app=document.getElementById('app');app.scrollTop=app.scrollHeight;});
  assert(await p.evaluate(()=>{
   const rect=s=>document.querySelector(s).getBoundingClientRect();
   return rect('#apAdminEntry').width===rect('.settings-category').width &&
    rect('#apAdminEntry').bottom<=rect('#nv').top-8 && rect('.page-back').right<=rect('#apBell').left+1;
  }));
  await shot('settings'+width);
 }
 console.log('PASS seven shared cards, no clipping, scroll-only admin panel at',sizes.length,'viewport sizes');
 await p.click('#apAdminEntry button');await p.waitForSelector('#newsTitle');await shot('panel');
 const dialog=p.locator('#apNews'),click=t=>dialog.getByText(t,{exact:false}).first().click();
 const back=()=>p.evaluate(()=>window.__appBack());
 assert.equal(await dialog.locator('.news-tile').count(),3);
 assert.equal(await p.locator('#app > #apNews').count(),1);
 assert(await p.evaluate(()=>document.querySelector('#siteHeader').getBoundingClientRect().bottom<=document.querySelector('#newsTitle').getBoundingClientRect().top));
 await click('Tüm Yapılar');await dialog.locator('.admin-row').first().waitFor();
 assert.equal(await dialog.locator('.admin-row').count(),2);await shot('all');
 await dialog.locator('input[type=search]').fill('cinar izmir');
 assert.equal(await dialog.locator('.admin-row:visible').count(),1);
 await dialog.locator('.admin-row:visible').click();await p.waitForSelector('.ap33-admin-readonly-banner');
 assert.equal(await p.evaluate(()=>window.__AP_SYSTEM_ADMIN_READONLY&&S.cfg.buildingName),'Çınar Apartmanı');
 await p.click('.ap33-admin-readonly-banner button');await dialog.locator('.admin-row').first().waitFor();
 assert.equal(await p.evaluate(()=>!window.__AP_SYSTEM_ADMIN_READONLY&&S.cfg.buildingName),'Test Apartmanı');
 await p.click('#siteHeader .page-back');await click('Test Merkezi');await dialog.locator('#apTestDate').waitFor();
 await shot('tests');
 for(const label of ['Giriş / Kayıt','Yapı Bilgileri','Yönetici Bilgileri']){
  await dialog.getByRole('button',{name:label,exact:true}).click();
  await p.waitForSelector('.ap33-preview-close');await back();
  assert.equal(await p.evaluate(()=>!window.__AP_AUTH_PREVIEW_MODE&&S.cfg.buildingName),'Test Apartmanı');
  await dialog.locator('#apTestDate').waitFor();
 }
 await back();
 await click('Bildirim Merkezi');await shot('center');
 await click('Bu telefonda FCM denemesi');await dialog.getByText('Bu telefon uzaktan', {exact:false}).waitFor();
 await click('Bu telefona gönder');await dialog.getByText('Firebase isteği kabul',{exact:false}).waitFor();
 await click('Durumu yenile');await dialog.getByText('Bu telefon deneme sinyalini aldı.',{exact:true}).waitFor();
 assert.equal(calls.filter(x=>x==='probe').length,1);assert.equal(rows.length,0);await shot('fcm');
 await back();await click('Yeni bildirim');
 const form=dialog.locator('form');
 assert.equal(await dialog.locator('#nt option').count(),9);
 for(const selector of ['[name=audience]','[name=action]']){
  await dialog.locator(selector).click();await p.waitForSelector('.app-select-sheet');
  await back();assert.equal(await p.locator('.app-select-sheet').count(),0);
 }
 await p.click('#nt');await p.waitForSelector('.app-select-sheet');await shot('select');
 await p.locator('.app-select-option').nth(2).click();
 await p.click('#apBell');await dialog.getByText('Henüz bir duyuru yok.').waitFor();await back();
 await p.evaluate(()=>document.getElementById('app').scrollTop=0);
 await shot('new');
 assert.equal(await form.locator('[name=action]').inputValue(),'settings');
 await form.locator('[name=body]').fill('<img onerror=alert(1)> Güvenli içerik');
 await p.setInputFiles('#apNews input[type=file]','app/src/main/res/drawable-nodpi/notification_building.png');
 await dialog.locator('img:visible').waitFor();
 await click('Önizle');await dialog.locator('input[type=checkbox]').waitFor();
 assert.ok(await dialog.locator('.primary').isDisabled());assert.equal(rows.length,0);
 assert.equal(await dialog.locator('.msg img').count(),0);
 await dialog.locator('input[type=checkbox]').check();await dialog.locator('.primary').click();
 await dialog.getByText('Duyuru yayınlandı').waitFor();assert.equal(rows.length,1);
 await back();await click('Deneme bildirimi');
 await form.locator('[name=due]').fill('2027-01-10T15:10');await click('Önizle');
 await dialog.locator('input[type=checkbox]').check();await dialog.locator('.primary').click();
 await dialog.getByText('Bildirim planlandı').waitFor();await back();
 await click('Planlananlar');await click('Planı iptal et');await click('İptali onayla');await dialog.getByText('Henüz kayıt yok.').waitFor();
 assert.equal(rows[1].cancelled,true);await back();await click('Gönderim geçmişi');await dialog.getByText('İptal edildi').waitFor();
 await dialog.locator('input[type=search]').fill('eslesmeyen');assert.equal(await dialog.locator('section:visible').count(),0);
 await dialog.locator('input[type=search]').fill('guvenli');assert.equal(await dialog.locator('section:visible').count(),1);
 assert.doesNotMatch(await dialog.innerText(),/undefined/);await shot('history');await back();await back();await back();
 await p.evaluate(()=>APNews.check());await p.click('#apBell');await click('Güvenli içerik');
 await p.waitForSelector('.ap-system-sheet');assert.ok(rows[0].opened);assert.equal(await p.textContent('#apBell b'),'');
 assert.equal(await p.locator('.ap-system-section:first-of-type .ap-system-sync-button').count(),2);
 await shot('system');await back();
 rows[0].action='none';await click('Güvenli içerik');await dialog.locator('section img').waitFor();
 await back();await back();
 for(const [action,selector] of [['buildings','.ap33-mb-card'],['guide','.guide-center-page']]){
  rows[0].action=action;
  await p.evaluate(id=>{window.AppartmanBridge={consumeNews(){const value=id;id='';return value;}};return APNews.check()},rows[0].id);
  await p.waitForSelector(selector);await back();
 }
 rows[0].action='none';
 await p.evaluate(id=>{window.AppartmanBridge={consumeNews(){const value=id;id='';return value;}};return APNews.check()},rows[0].id);
 await dialog.getByRole('heading',{name:'Duyuru',exact:true}).waitFor();
 await back();await back();
 console.log('PASS shared header, safe navigation, search, select sheets, native and inbox destinations');
 assert.equal(await p.locator('#apSystemSyncUpgrade').count(),0);
 assert.deepEqual(errors,[]);console.log('PASS addresses, roles, templates, image, confirmation, schedule, cancellation, inbox, read, routing');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
