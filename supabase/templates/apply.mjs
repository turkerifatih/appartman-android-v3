// Requires a Supabase Management API token in the environment, never an app key.
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const base='https://api.supabase.com/v1/projects/odsqjtjqodkwfvnwehus/config/auth';
const fields={};
for(const [name,subject] of Object.entries({magic_link:'APPartman e-posta doğrulama kodunuz',recovery:'APPartman şifre yenileme kodunuz'})){
 const body=readFileSync(new URL(name+'.html',import.meta.url),'utf8');
 assert.equal(body.match(/{{ *\.Token *}}/g)?.length,1);
 assert.doesNotMatch(body,/ConfirmationURL|TokenHash|href=|<script|<form|<img/i);
 fields['mailer_subjects_'+name]=subject;
 fields['mailer_templates_'+name+'_content']=body;
}
if(!process.argv.includes('--apply')){console.log('PASS Turkish code templates. No changes requested.');process.exit(0);}
const key=process.env.SUPABASE_ACCESS_TOKEN;
if(!key)throw new Error('SUPABASE_ACCESS_TOKEN gerekli. Değişiklik yapılmadı.');
async function config(body){
 const r=await fetch(base,{method:body?'PATCH':'GET',redirect:'error',headers:{authorization:'Bearer '+key,'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
 if(!r.ok)throw Error('Supabase Auth HTTP '+r.status);
 return r.json();
}
const old=await config();
const keys=Object.keys(fields);
if(!keys.every(k=>k in old))throw Error('Şablon alanları doğrulanamadı. İşlem durduruldu.');
const file=join(mkdtempSync(join(tmpdir(),'ap-mail-')),'previous.json');
writeFileSync(file,JSON.stringify(Object.fromEntries(keys.map(k=>[k,old[k]]))),{mode:0o600,flag:'wx'});
console.log('Önceki şablonlar',file);
if(keys.some(k=>old[k]!==fields[k]))await config(fields);
const saved=await config();
if(!keys.every(k=>saved[k]?.trim()===fields[k].trim()))throw Error('Kaydedilen şablonlar eşleşmedi.');
console.log('PASS Auth template read-back');
