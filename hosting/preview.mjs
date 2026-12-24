// Yerel önizleme. Üretilen dosya Hosting yayın dizininin dışında kalır.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const here=dirname(fileURLToPath(import.meta.url));
const read=path=>readFileSync(resolve(here,path),'utf8');
const root='../app/src/main/';
const site=read('public/index.html');
const templates=read(root+'assets/index.html').split('window.APNews=(()=>{')[1].split('const targets=')[0];
const messages=[...templates.matchAll(/\['([^']+)','([^']+)','([^']+)','([^']+)'\]/g)].map(m=>m.slice(1,4));
if(messages.length!==8)throw Error('Duyuru şablonlarını kontrol edin');
const logo=readFileSync(resolve(here,root+'res/drawable-nodpi/notification_building.png')).toString('base64');
const icon=read(root+'res/drawable/ic_notification.xml').match(/pathData="([^"]+)"/)[1];
const mail=(name,example)=>{
  const html=read('../supabase/templates/'+name+'.html');
  const content=html.match(/<body[^>]*>([\s\S]+?)<\/body>/i)?.[1];
  if(!content?.includes('{{ .Token }}'))throw Error('E-posta şablonunu kontrol edin');
  return content.replace('{{ .Token }}',example);
};
const intro=`<section id="demo" aria-label="Yerel tasarım önizlemesi">
<small>Yerel önizleme · Örnek kodlar geçersizdir. Gönderim yapılmaz.</small>
<div id="tabs">
<button aria-pressed="true">Web sayfası</button><button aria-pressed="false">Doğrulama e-postası</button>
<button aria-pressed="false">Şifre e-postası</button><button aria-pressed="false">Bildirim</button>
</div></section><div class="view">`;
const extra=`</div>
<div class="view mail" hidden>${mail('magic_link','483729')}</div>
<div class="view mail" hidden>${mail('recovery','619842')}</div>
<div class="view" hidden>
<div id="compose">
<div class="draft">
<h2>Duyuru taslağı</h2>
<label>Hazır şablon<select id="choice">${messages.map(([name],i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select></label>
<label>Başlık<input id="subject" maxlength="80" autocomplete="off"></label>
<label>Mesaj<textarea id="message" rows="5" maxlength="800" autocomplete="off"></textarea></label>
</div>
<div>
<div class="badge">Android · Örnek görünüm</div>
<div class="sample">
<div class="by"><svg aria-hidden="true" viewBox="0 0 24 24" style="stroke:none;fill:currentColor"><path fill-rule="evenodd" d="${icon}"/></svg> APPartman · Şimdi</div>
<img src="data:image/png;base64,${logo}" alt="APPartman">
<b id="titleText"></b><div id="bodyText"></div>
</div>
<small>Bildirim düzeni telefon modeline ve Android sürümüne göre değişebilir.</small>
</div>
</div>
</div>
<script>
const tabs=Array.from(document.querySelectorAll('#tabs button'));
tabs.forEach((button,i)=>button.onclick=()=>{
  document.querySelectorAll('.view').forEach((node,j)=>node.hidden=i!==j);
  tabs.forEach((tab,j)=>tab.setAttribute('aria-pressed',String(i===j)));
});
const templates=${JSON.stringify(messages).replaceAll('<','\\u003c')};
const el=id=>document.getElementById(id);
function update(){
  el('titleText').textContent=el('subject').value;
  el('bodyText').textContent=el('message').value;
}
el('choice').onchange=()=>{
  const [,title,body]=templates[el('choice').selectedIndex];
  el('subject').value=title;
  el('message').value=body;
  update();
};
el('subject').oninput=el('message').oninput=update;
el('choice').onchange();
</script>`;
const style=`#demo{text-align:center;background:#0a1120;padding:13px 3% 16px;border-bottom:1px solid var(--line)}
small{font-size:13px;color:var(--hint)}
#tabs{display:flex;gap:7px;justify-content:center;margin:10px auto 0;max-width:800px}
button,select,input:not([type=radio]),textarea{font:inherit;color:inherit;background:#132137;border:1px solid #405371;border-radius:13px;padding:11px 15px}
button{cursor:pointer;font-size:14px;font-weight:600}
button[aria-pressed=true]{background:#684793;border-color:#ae90d6}
.mail{font-family:Arial,sans-serif;line-height:normal}
#compose{width:min(94%,900px);margin:5vh auto;display:grid;grid-template-columns:1fr 1fr;gap:5%;align-items:center;padding-bottom:65px}
#compose>div{min-width:0}
.draft{background:#1c2d45;padding:22px;border:1px solid #405371;border-radius:24px}
.draft h2{margin-top:0}
.draft label{display:block;margin-top:15px;font-size:14px;color:var(--hint)}
.draft select,.draft input,.draft textarea{display:block;width:100%;color:white;font-size:16px;margin-top:6px;resize:vertical}
.sample{background:#e4ebf8;color:#192134;border-radius:26px;padding:20px 22px;line-height:1.35;overflow-wrap:anywhere;display:flow-root;margin:14px 0 12px}
.sample img{float:right;width:24%;max-width:90px;background:#17263e;border-radius:14px;margin:0 0 4px 12px}
.sample b{display:block;margin-bottom:5px}
#bodyText{white-space:pre-line}
.by{font-size:13px;display:flex;gap:6px;align-items:center;margin-bottom:14px;color:#495775}
.by svg{width:18px;height:18px}
@media(max-width:650px){#tabs{display:grid;grid-template-columns:1fr 1fr}button{padding:10px 2px;font-size:13px}#compose{grid-template-columns:1fr;gap:25px;margin-top:22px}#demo small{font-size:12px;display:block}.mail td{overflow-wrap:anywhere}}`;
writeFileSync(resolve(here,'APPartman-onizleme.html'),site
.replace('</style>',style+'</style>').replace('<body>','<body>'+intro)
.replace('</body>',extra+'</body>'));
