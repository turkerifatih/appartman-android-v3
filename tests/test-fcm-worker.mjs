import assert from 'node:assert/strict';
import {deliver,handle} from '../supabase/functions/fcm-delivery/worker.js';
const sent=[];
const fid='c'+'x'.repeat(21), probe=crypto.randomUUID();
const fixture={fid,title:'private',body:'private',sid:'private'};
const test=(status,details=[])=>{
 globalThis.fetch=async (url,req)=>{
  assert.equal(url,'https://fcm.googleapis.com/v1/projects/appartman-907ac/messages:send');
  sent.push(JSON.parse(req.body));
  return Response.json({error:{details}},{status});
 };
};
test(200);
assert.equal(await deliver(fixture,'token'),'accepted');
assert.deepEqual(sent[0].message.data,{event:'news_changed'});
assert.equal(sent[0].message.fid,fid);
assert.equal(sent[0].validate_only,false);
assert.equal(await deliver({...fixture,id:probe,probe:true},'token'),'accepted');
assert.deepEqual(sent[1].message.data,{event:'ap_test_ping_v1',probe});
assert.ok(!JSON.stringify(sent).includes('private'));
await deliver({},'token',true);
assert.equal(sent[2].validate_only,true);assert(!sent[2].message.fid);
assert.equal(await deliver({fid:'bad'},'token'),'failed');assert.equal(sent.length,3);
for (const [status,expected] of [[401,'configuration'],[403,'configuration'],[429,'retry'],[500,'retry'],[400,'failed'],[404,'unregistered']]){
 test(status,[{errorCode:'UNREGISTERED'}]);assert.equal(await deliver(fixture,'token'),expected);
}
let calls=0;
globalThis.Deno={env:{get:()=>''}};
globalThis.fetch=async()=>{calls++;return new Response(null,{status:403})};
const make=t=>new Request('https://example.invalid',{method:'POST',headers:{'x-dispatch-ticket':t}});
assert.equal((await handle(make('bad'))).status,403);assert.equal(calls,0);
assert.equal((await handle(make('f'.repeat(64)))).status,403);assert.equal(calls,1);
console.log('PASS fixed FCM payloads, dry run, rejection, no content leakage, retry and invalid credentials');
