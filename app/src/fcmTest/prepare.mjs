// Offline conversion for the debug-only Messaging SDK. Never print the API key.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function xmlFor(config) {
  const project=config.project_info;
  const clients=config.client?.filter(c=>c.client_info?.android_client_info?.package_name==='com.appartman.app.v3test');
  if(config.private_key || config.type==='service_account' ||
     project?.project_id!=='appartman-907ac' || project.project_number!=='927903851186' ||
     clients?.length!==1 || clients[0].client_info.mobilesdk_app_id!=='1:927903851186:android:5deaeb8a9273af5f7c1fab')
    throw Error('APPartman Android TEST yapılandırması bekleniyor.');
  const key=clients[0].api_key?.[0]?.current_key;
  if(typeof key!=='string'||!/^AIza[\w-]{35}$/.test(key)) throw Error('Geçersiz Android istemci anahtarı.');
  const values={google_app_id:clients[0].client_info.mobilesdk_app_id,
    google_api_key:key,project_id:project.project_id,gcm_defaultSenderId:project.project_number};
  return '<resources>\n'+Object.entries(values).map(([name,value])=>
    '  <string name="'+name+'" translatable="false">'+value+'</string>').join('\n')+'\n</resources>\n';
}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const local=new URL('./local/res/values/',import.meta.url);
  let xml;
  try { xml=xmlFor(JSON.parse(readFileSync(new URL('./google-services.json',import.meta.url),'utf8'))); }
  catch { console.error('APPartman Android TEST için geçerli google-services.json gerekli.'); process.exit(1); }
  mkdirSync(local,{recursive:true,mode:0o700});
  writeFileSync(new URL('firebase.xml',local),xml,{mode:0o600});
  console.log('APPartman Android TEST istemci kaynakları doğrulandı.');
}
