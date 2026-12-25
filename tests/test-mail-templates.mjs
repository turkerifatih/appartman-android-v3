// No network or credentials. Simulate the official management API, including read-back.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const config={mailer_autoconfirm:true,other:'untouched'};
for(const k of ['magic_link','recovery']){
 config['mailer_subjects_'+k]='Subject';
 config['mailer_templates_'+k+'_content']='Previous';
}
let patches=0,reads=0;
globalThis.fetch=async(url,options)=>{
 assert.equal(url,'https://api.supabase.com/v1/projects/odsqjtjqodkwfvnwehus/config/auth');
 assert.equal(options.headers.authorization,'Bearer dummy');
 if(options.method==='PATCH'){
  patches++;
  const data=JSON.parse(options.body);
  assert.equal(Object.keys(data).length,4);
  Object.assign(config,data);
 }else reads++;
 return {ok:true,json:async()=>({...config})};
};
process.argv.push('--apply');
process.env.SUPABASE_ACCESS_TOKEN='dummy';
await import('../supabase/templates/apply.mjs');
assert.equal(patches,1);assert.equal(reads,2);
for(const k of ['magic_link','recovery']){
 assert.equal(config['mailer_templates_'+k+'_content'],readFileSync('supabase/templates/'+k+'.html','utf8'));
}
assert.equal(config.other,'untouched');assert.equal(config.mailer_autoconfirm,true);
console.log('PASS mocked Auth template deployment and read-back (offline)');
