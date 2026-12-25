// Service-role secrets live only in this worker. The high-entropy receipt permits
// retry after Auth has been deleted, but never selects a different user.
export function createHandler({url,serviceKey,publishableKey,fetcher=fetch}) {
 const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'};
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json'}});
 const serviceHeaders={'apikey':serviceKey,'Authorization':'Bearer '+serviceKey,'Content-Type':'application/json'};
 async function call(path,opts={}) {
  const r=await fetcher(url+path,{...opts,headers:{...serviceHeaders,...opts.headers},redirect:'error'});
  if(!r.ok)throw Object.assign(new Error('Sunucu işlemi tamamlanamadı.'),{status:r.status});
  return r;
 }
 const rpc=async(name,body,headers={})=>(await call('/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(body)})).json();
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 return async req=>{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST')return json({error:'Geçersiz istek.'},405);
  let data;try{data=await req.json()}catch{return json({error:'Geçersiz istek.'},400)}
  const {operation,receipt}=data||{};
  if(!['begin','status','resume','ack'].includes(operation)||typeof receipt!=='string'||!(/^[0-9a-f]{64}$/).test(receipt))return json({error:'Geçersiz silme isteği.'},400);
  let lease=null;
  const step=(op,extra={})=>rpc('account_deletion_step',{p_receipt:receipt,p_operation:op,p_lease:lease,...extra});
  try{
   if(operation==='begin'){
    const auth=req.headers.get('Authorization');
    if(!auth?.startsWith('Bearer '))return json({error:'Güncel şifre doğrulaması gerekli.'},401);
    await rpc('begin_account_deletion',{p_receipt:receipt},{apikey:publishableKey,Authorization:auth});
    // The durable intent is now committed. The next call can resume even if the
    // initial HTTP response is lost.
   }
   if(operation==='ack')return json(await step('ack'));
   if(operation==='status'||operation==='begin')return json(await step('status'));
   const job=await step('claim');
   if(!['pending','db_cleaned'].includes(job.phase))return json(job);
   lease=job.lease;
   if(job.phase==='pending'){
    const plan=await step('files');
    const file=plan.files?.[0];
    if(file){
     if(file.action==='blocked')return json({phase:'pending',error:'Sahipliği doğrulanamayan bulut dosyası var. Veri korunuyor.'},409);
     if(!['appartman-documents','building-documents'].includes(file.bucket)||typeof file.name!=='string'||!file.name.includes('/'))throw new Error('Invalid storage path');
     const path='/storage/v1/object/'+encodeURIComponent(file.bucket)+'/'+file.name.split('/').map(encodeURIComponent).join('/');
     if(file.action==='delete'){
      await call('/storage/v1/object/'+encodeURIComponent(file.bucket),{method:'DELETE',body:JSON.stringify({prefixes:[file.name]})});
      const next=await step('files');
      if(next.files?.[0]?.bucket===file.bucket&&next.files[0].name===file.name)return json({phase:'pending',error:'Bulut dosyası silme doğrulaması bekleniyor.'},409);
     }else if(file.action==='preserve'){
      // Never remove a transferred structure's file. Service-backed upsert must
      // preserve its bytes and clear the former owner's Storage ownership.
      const original=await call(path);
      const size=Number(original.headers.get('content-length')||file.metadata?.size);
      if(!Number.isFinite(size)||size<0||size>25*1024*1024)return json({phase:'pending',error:'Devredilmiş dosyanın güvenli sahiplik aktarımı doğrulanamadı.'},409);
      const bytes=await original.arrayBuffer(),hash=await digest(bytes);
      await call(path,{method:'PUT',headers:{'Content-Type':original.headers.get('content-type')||'application/octet-stream','cache-control':original.headers.get('cache-control')||'max-age=3600','x-upsert':'true'},body:bytes});
      const check=await call(path);
      if(await digest(await check.arrayBuffer())!==hash)throw new Error('Transferred file verification failed');
      const next=await step('files');
      if(next.files?.[0]?.bucket===file.bucket&&next.files[0].name===file.name)return json({phase:'pending',error:'Devredilmiş dosya korundu; eski sahiplik henüz kaldırılamadı.'},409);
     }else throw new Error('Invalid storage action');
     return json({phase:'pending'});
    }
    await step('finalize');
   }
   // Hard-delete Auth only after relational rows and Storage are confirmed clean.
   try{await call('/auth/v1/admin/users/'+encodeURIComponent(job.user_id),{method:'DELETE',body:JSON.stringify({should_soft_delete:false})})}
   catch(e){if(e.status!==404)throw e;}
   return json(await step('complete'));
  }catch(e){return json({error:'Hesap silme işlemi henüz tamamlanamadı. Yeniden deneyin.'},e.status===401||e.status===403?e.status:503);}
  finally{if(lease)try{await step('release')}catch{/* lease expires; retry remains possible */}}
 };
}
