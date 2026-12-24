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
    if(p_cmd==='history')json=rows;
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
 admin=true;await p.evaluate(()=>renderSettingsPage());await p.click('#apAdminEntry button');
 const shot=async name=>{if(process.env.AP_SHOTS)await p.screenshot({path:process.env.AP_SHOTS+'/'+name+'.png'});};
 await shot('panel');
 const dialog=p.locator('#apNews'),click=t=>dialog.getByText(t,{exact:false}).first().click();
 const back=()=>p.evaluate(()=>window.__appBack());
 await click('Bildirim Merkezi');await shot('center');
 await click('Bu telefonda FCM denemesi');await dialog.getByText('Bu telefon uzaktan', {exact:false}).waitFor();
 await click('Bu telefona gönder');await dialog.getByText('Firebase isteği kabul',{exact:false}).waitFor();
 await click('Durumu yenile');await dialog.getByText('Bu telefon deneme sinyalini aldı.',{exact:true}).waitFor();
 assert.equal(calls.filter(x=>x==='probe').length,1);assert.equal(rows.length,0);await shot('fcm');
 await back();await click('Yeni bildirim');
 const form=dialog.locator('form');
 assert.equal(await dialog.locator('#nt option').count(),9);
 await p.selectOption('#nt','2');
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
 await back();await back();await back();
 await p.evaluate(()=>APNews.check());await p.click('#apBell');await click('Güvenli içerik');
 await dialog.locator('section img').waitFor();assert.ok(rows[0].opened);assert.equal(await p.textContent('#apBell b'),'');
 await click('Sistem Ayarları');await p.waitForSelector('.ap-system-sheet');
 assert.equal(await p.locator('.ap-system-section:first-of-type .ap-system-sync-button').count(),2);
 await shot('system');
 assert.equal(await p.locator('#apSystemSyncUpgrade').count(),0);
 assert.deepEqual(errors,[]);console.log('PASS addresses, roles, templates, image, confirmation, schedule, cancellation, inbox, read, routing');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
