// GoTrue and RPC responses are local fixtures. Never send mail from this test.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
const user={id:'11111111-1111-4111-8111-111111111111',email:'test@example.org',is_anonymous:false};
const session={user,access_token:'regular',refresh_token:'refresh',expires_at:4102444800};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await browser.newPage({viewport:{width:360,height:640}});
 p.setDefaultTimeout(4500);
 const errors=[],events=[];let deadline=Date.now()+604800000,verified=false;
 p.on('pageerror',e=>errors.push(e.message));
 const status=()=>({verified,deadline_ms:deadline,server_ms:Date.now(),user_id:user.id,allowed:verified||Date.now()<deadline});
 await p.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url()),method=req.method(),action=u.pathname.split('/').at(-1);
  if(u.href==='http://localhost/')return r.fulfill({body:html,contentType:'text/html'});
  let json={},http=200;
  if(method!=='OPTIONS'){
   const body=req.postData()?req.postDataJSON():{};
   const token=req.headers().authorization;
   events.push({action,method,body,token});
   if(action==='token')json=session;
   if(action==='account_email_status')json=status();
   if(action==='verify'){
    if(body.token==='000000'){http=403;json={msg:'expired'};}
    else json={user,access_token:'proof'};
   }
   if(action==='confirm_account_email'){assert.equal(token,'Bearer proof');verified=true;json=status();}
   if(action==='user'){if(method==='PUT')assert.equal(token,'Bearer proof');json=user;}
   if(action==='building_members')json=[];
  }
  return r.fulfill({status:http,json,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS'}});
 });
 const dialog=p.locator('dialog.ap-mail[open]'),send=dialog.locator('[data-send]'),code=dialog.locator('input[type=text]'),submit=dialog.locator('button[type=submit]');
 const count=action=>events.filter(x=>x.action===action).length;
 await p.goto('http://localhost/');
 await p.fill('#ap33Email',user.email);
 await p.click('#apForgot');
 await send.click();
 await code.fill('000000');
 const pw=dialog.locator('input[type=password]');
 await pw.nth(0).fill('Newpassword123');
 await pw.nth(1).fill('Wrongpassword123');
 await submit.click();assert.equal(count('recover'),1);assert.equal(count('verify'),0);
 await pw.nth(1).fill('Newpassword123');
 await submit.click();await dialog.getByText(/Kod geçersiz/).waitFor();
 assert.ok(!events.some(x=>x.action==='user'&&x.method==='PUT'));
 await code.fill('https://example.org/auth/v1/verify?type=recovery&token='+'x'.repeat(64));
 await submit.click();assert.equal(count('verify'),1);
 const endpoint=html.match(/const SUPABASE_URL='([^']+)'/)[1];
 await code.fill(endpoint+'/auth/v1/verify?type=recovery&token='+'x'.repeat(64));await submit.click();await dialog.waitFor({state:'hidden'});
 assert.equal(events.filter(x=>x.action==='verify').at(-1).body.type,'recovery');
 assert.equal(events.filter(x=>x.action==='verify').at(-1).body.token_hash,'x'.repeat(64));
 assert.equal(events.filter(x=>x.method==='PUT').length,1);
 assert.equal(await p.evaluate(()=>window.APPartmanCloud.getSession()),null);
 console.log('PASS recovery, mismatch, bad code, external URL, new password, session isolation');
 verified=false;
 await p.fill('#ap33Password','Newpassword123');await p.check('.ap-consent input');await p.click('#ap33AuthSubmit');
 await p.waitForSelector('.ap33-setup-card');
 assert.equal(await p.evaluate(()=>window.APPartmanEmail.emailAllowed()),true);
 deadline=Date.now()+350;
 await p.evaluate(()=>window.APPartmanEmail.ensureMail());
 await dialog.waitFor();
 assert.equal(await p.evaluate(()=>window.APPartmanEmail.emailAllowed()),false);
 await p.keyboard.press('Escape');await p.evaluate(()=>window.__appBack());assert.ok(await dialog.isVisible());
 await p.reload();await dialog.waitFor();
 assert.equal(count('building_members'),1);
 await send.click();await code.fill('123456');await submit.click();
 await p.waitForSelector('.ap33-setup-card');
 assert.equal(await p.evaluate(()=>window.APPartmanCloud.getSession().access_token),'regular');
 assert.equal(events.find(x=>x.action==='otp').body.create_user,false);
 assert.equal(events.filter(x=>x.action==='verify').at(-1).body.type,'email');
 assert.equal(await p.evaluate(()=>window.APPartmanEmail.emailAllowed()),true);
 assert.deepEqual(errors,[]);
 console.log('PASS grace, expiry in session, blocked restart/back, OTP proof and normal session retained');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
