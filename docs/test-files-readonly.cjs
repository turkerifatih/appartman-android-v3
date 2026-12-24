// Real UI and local state, isolated from Supabase and Android storage.
const assert=require('node:assert/strict'), fs=require('node:fs');
const {chromium}=require('playwright');
const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await browser.newPage({viewport:{width:360,height:740}});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url()==='http://localhost/'?
   r.fulfill({contentType:'text/html',body:html}):r.abort());
  await page.goto('http://localhost/');await page.waitForSelector('#ap33AuthSubmit');
  await page.evaluate(()=>{
   document.querySelector('.ap-login').remove();delete document.body.dataset.onboarding;
   S.cfg.openingBalanceSet=true;
   S.tx=[{id:'test',cat:'Elektrik',type:'gider',d:td(),t:Date.now(),a:3,
     docNo:'APT-GDR-'+td().slice(0,4)+'-0004',docDataRef:{id:'sample',storage:'app-private',mime:'image/png',size:3}}];
   S.docSeq['GDR-'+td().slice(0,4)]=4;
   delete S.decisions;
   window.opens=0;
   window.AppartmanBackup={isAndroid:true,readPrivateDocument:async()=>'data:image/png;base64,YWJj',
    openDocumentAndView:async data=>{if(data==='data:image/png;base64,YWJj')window.opens++}};
   tab='ozet';R();
  });
  const snapshot=()=>page.evaluate(async()=>({state:JSON.stringify(S),hash:await APPartmanSync.currentHash()}));
  const before=await snapshot();
  await page.getByRole('button',{name:'Dosyalar',exact:true}).click();
  await page.waitForSelector('.files-page');
  const files=await snapshot();
  await page.locator('.file-record').first().click();
  await page.getByRole('button',{name:'Belge görüntüle'}).click();
  await page.waitForFunction(()=>window.opens===1);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const preview=await snapshot();
  assert.deepEqual(preview,files,'document preview must be read-only');
  console.log('PASS preview and return from viewer');
  assert.equal(files.state.length-before.state.length,0,'opening Files must not add fields');
  assert.deepEqual(files,before);
  assert.deepEqual(errors,[]);
  console.log('PASS Files navigation leaves the record and sync hash intact');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
