const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
const body=Buffer.from(html.match(/const AP_GUIDE_HTML_BASE64='([^']+)'/)[1],'base64').toString();
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const p=await browser.newPage({viewport:{width:360,height:640}});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.setContent(body);
  assert.equal(await p.locator('.sec').count(),15);
  assert.ok(await p.locator('.shot img').evaluateAll(arr=>arr.length>10&&arr.every(i=>i.naturalWidth>0)));
  assert.match(await p.locator('#guideFooterVersion').textContent(),/3\.4\.0/);
  await p.fill('#q','KVKK');await p.waitForSelector('.item:visible');
  await p.click('[data-view=help]');await p.fill('#q','devir');
  await p.waitForSelector('.faqi:visible');assert.ok(await p.locator('.faqi:visible').count()>=2);
  assert.deepEqual(errors,[]);
  console.log('PASS guide images, sections, footer, search, help and transfer FAQ');
 }finally{await browser.close()}
})();
