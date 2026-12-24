import assert from 'node:assert/strict';
import {xmlFor} from '../app/src/fcmTest/prepare.mjs';
import {readFileSync} from 'node:fs';
const good={
 project_info:{project_id:'appartman-907ac',project_number:'927903851186'},
 client:[{client_info:{android_client_info:{package_name:'com.appartman.app.v3test'},
 mobilesdk_app_id:'1:927903851186:android:5deaeb8a9273af5f7c1fab'},api_key:[{current_key:'AIza'+'x'.repeat(35)}]}]
};
const xml=xmlFor(good);
assert.equal(xml.match(/<string /g).length,4);
for(const change of [
 c=>c.project_info.project_id='other',
 c=>c.project_info.project_number='999',
 c=>c.client[0].client_info.android_client_info.package_name='com.appartman.app',
 c=>c.client[0].client_info.mobilesdk_app_id='wrong',
 c=>c.client[0].api_key[0].current_key='<string/>',
 c=>c.client.push(c.client[0]),
 c=>c.private_key='private',
 c=>c.type='service_account'
]){
 const config=structuredClone(good);change(config);assert.throws(()=>xmlFor(config));
}
const manifest=readFileSync('app/src/fcmTest/AndroidManifest.xml','utf8');
assert.match(manifest,/\.TestMessagingService" android:exported="false"/);
assert.match(manifest,/\.TestWakeJob" android:permission="android.permission.BIND_JOB_SERVICE"/);
assert.doesNotMatch(readFileSync('app/src/main/AndroidManifest.xml','utf8'),/firebase|TestMessagingService/i);
console.log('PASS test-only FCM resources, invalid variants, manifest boundaries');
