const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const get=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const config=JSON.parse(get('firebase.json')).hosting;
assert.equal(config.site,'appartman-907ac');
assert.equal(config.public,'public');
assert.deepEqual(fs.readdirSync(path.join(__dirname,config.public)),['index.html']);
const site=get('public/index.html'),preview=get('APPartman-onizleme.html');
assert.doesNotMatch(site,/<script|<form|https?:|483729|619842|Token|\.json/i);
assert.doesNotMatch(preview,/\.Token|supabase\.co|eyJhbG/);
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
for(const [html,isDemo] of [[site,false],[preview,true]]){
 const p=await browser.newPage();
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',async r=>{
  if(r.request().url()!=='http://localhost/'){errors.push(r.request().url());return r.abort()}
  await r.fulfill({body:html,contentType:'text/html',headers:isDemo?{}:Object.fromEntries(config.headers[0].headers.map(h=>[h.key,h.value]))});
 });
 p.setDefaultTimeout(2500);
 await p.goto('http://localhost/');
 for (const width of [320,360,390,768,1280]) {
  await p.setViewportSize({width,height:width===1280?800:844});
  const fit=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  const pic=async name=>{if(process.env.OUT && [390,1280].includes(width))await p.screenshot({path:path.join(process.env.OUT,name+'-'+width+'.png'),fullPage:true})};
  if(isDemo)await p.locator('#tabs button').first().click();
  for (const [i,id] of ['verify','reset','notifications'].entries()){
   await p.locator('nav label').nth(i).click();
   assert.equal(await p.locator('article:visible').count(),1);
   assert(await p.locator('#'+id).isVisible());
   await fit();
   if(!i&&!isDemo)await pic('web');
   await p.locator('summary:visible').click();
   assert(await p.locator('details[open] p:visible').isVisible());
   await fit();
   await p.locator('summary:visible').click();
  }
  if(!isDemo)continue;
  for(const [i,code] of ['483729','619842'].entries()){
   await p.locator('#tabs button').nth(i+1).click();
   assert(await p.getByText(code,{exact:true}).isVisible());
   assert(await p.locator('.mail:visible').getByText('Kodunuzu kimseyle paylaşmayın.').isVisible());
   await fit();
   await pic('mail'+i);
  }
  await p.locator('#tabs button').last().click();
  assert.equal(await p.locator('.sample svg').count(),1);
  assert.equal(await p.locator('.sample img').count(),0);
  assert.equal(await p.locator('.sample svg path').evaluate(el=>el.getBBox().width>21),true);
  for(let k=0;k<8;k++){
   await p.selectOption('#choice',String(k));
   assert.equal(await p.inputValue('#subject'),await p.innerText('#titleText'));
   assert.equal(await p.inputValue('#message'),await p.innerText('#bodyText'));
   await fit();
   if(k===3)await pic('duyuru');
  }
  const s='<img src=x>İğüşÖç'.repeat(40);
  await p.fill('#message',s);
  assert.equal(await p.innerText('#bodyText'),s);
  assert.equal(await p.locator('#bodyText img').count(),0);
  await fit();
 }
 assert.deepEqual(errors,[]);
 await p.close();
 console.log('PASS',isDemo?'preview, two emails, eight announcements, text safety':'static website and CSP','at 320/360/390/768/1280');
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
