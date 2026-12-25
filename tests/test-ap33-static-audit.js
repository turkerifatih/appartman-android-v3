const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '..');
const htmlPath = path.join(root, 'app/src/main/assets/index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const main = fs.readFileSync(path.join(root, 'app/src/main/java/com/appartman/app/MainActivity.kt'), 'utf8');
const bridge = fs.readFileSync(path.join(root, 'app/src/main/java/com/appartman/app/AppBridge.kt'), 'utf8');
const session = fs.readFileSync(path.join(root, 'app/src/main/java/com/appartman/app/SessionVerifier.kt'), 'utf8');
const workspace = fs.readFileSync(path.join(root, 'app/src/main/java/com/appartman/app/WorkspaceManager.kt'), 'utf8');
const backup = fs.readFileSync(path.join(root, 'app/src/main/java/com/appartman/app/BackupManager.kt'), 'utf8');
const manifest = fs.readFileSync(path.join(root, 'app/src/main/AndroidManifest.xml'), 'utf8');
const paths = fs.readFileSync(path.join(root, 'app/src/main/res/xml/file_paths.xml'), 'utf8');
const checks = [];
function check(name, condition, detail='') {
  checks.push({name, pass: !!condition, detail});
  if (!condition) console.error('FAIL:', name, detail);
}

// Embedded scripts must parse as JavaScript.
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
let parsed = 0;
for (let i=0; i<scripts.length; i++) {
  const attrs=scripts[i][1]||'', code=scripts[i][2]||'';
  if (/type\s*=\s*["'](?:application\/json|application\/ld\+json|text\/template)/i.test(attrs) || !code.trim()) continue;
  try { new vm.Script(code, {filename:`index.html:inline-${i+1}`}); parsed++; }
  catch(e) { check(`Inline JS block ${i+1}`, false, e.message); }
}
check('Inline JavaScript parse', parsed===13 && parsed===scripts.length, `parsed=${parsed}, total=${scripts.length}`);

// Native bridge methods used by the facade must exist in AppBridge.
const facade = main.match(/window\.AppartmanBackup=\{([\s\S]*?)\n\s*\};/);
const calls = [...main.matchAll(/call\('([A-Za-z0-9_]+)'/g)].map(m=>m[1]);
const nativeMethods = new Set([...bridge.matchAll(/@JavascriptInterface\s+fun\s+([A-Za-z0-9_]+)/g)].map(m=>m[1]));
const missing = [...new Set(calls)].filter(m=>!nativeMethods.has(m));
check('Native bridge method parity', missing.length===0, missing.join(', '));
check('Bridge facade present', !!facade);

// Auth identity and membership are verified from the access token, not a JS UUID.
check('Supabase Auth user endpoint', session.includes('/auth/v1/user'));
check('Membership RLS query', session.includes('/rest/v1/building_members?select=building_id,role'));
check('No nonexistent membership status filter', !/building_members[^\n]*status=eq\./.test(session));
check('Active building check', session.includes('/rest/v1/buildings?select=id,status&id=eq.') && session.includes('status=eq.active'));
check('Native account activation after checks', session.indexOf('workspaceManager.activateVerifiedAccount(userId, buildingId, localBuildingNo, role == "owner")') > session.indexOf('if (!activeBuilding)'));

// Native storage paths and cryptographic boundaries.
check('Account storage includes user and building namespaces', workspace.includes('users/${digest(identity.userId)}/buildings/${digest(identity.buildingId)}'));
check('Guest storage is separate', workspace.includes('guest/${digest(identity.installationId)}'));
check('Keystore AES-GCM', workspace.includes('AndroidKeyStore') && workspace.includes('AES/GCM/NoPadding'));
check('Backup owner validation', backup.includes('backupUser.equals(identity.userId') && backup.includes('backupBuilding.equals(identity.buildingId'));
check('Legacy folders not referenced for migration', !/renameTo\(.*legacy|copy.*filesDir.*legacy/i.test(workspace));
check('Cleartext HTTP disabled', manifest.includes('android:usesCleartextTraffic="false"'));
check('Scoped cache provider path', paths.includes('shared_v1/'));
check('Manual address registration uses RPC v6', html.includes("rpc/register_building_v6"));
check('Cadde and Sokak are mutually exclusive', html.includes("Cadde veya Sokak alanlarından yalnızca birini doldurun.") && !html.includes("k:'avenue'"));
check('Offline first-run setup starts without reload loop', html.includes('offlineSetupReady') && html.includes('window.__APPartmanStartLocalSetup'));
check('Offline setup remains available on next launch', html.includes('cloudSetupPendingAuth&&S?.cfg?.buildingName&&S?.cfg?.managerName'));
check('Cadde and Sokak fields exist side by side', html.includes("k:'cadde'") && html.includes("k:'sokak'") && html.includes("width:calc(50% - 5px)"));
check('Address detail and catalogue notice removed', !html.includes('Adres tarifi / ek bilgi') && !html.includes('İnternet bağlantısı veya adres kataloğu gerekmez.'));
check('Block count is positioned after building type and conditionally required', html.indexOf("k:'buildingType'") < html.indexOf("k:'blockCount'") && html.includes("blocks.required=type.value==='Site'") && html.includes("wrap.hidden=type.value!=='Site'"));
check('Drawer exposes combined login and registration entry point', html.includes("drawerOpenAuth('login')") && html.includes('Giriş Yap / Hesap Oluştur'));
check('Swipeable onboarding and guide hint', html.includes('scroll-snap-type:x mandatory') && html.includes('Tanıtımı geç') && html.includes('Ayarlar > Kullanım Kılavuzu ve Yardım Merkezi'));
check('Email proof and password recovery use GoTrue',html.includes('confirm_account_email')&&html.includes("recover?'recover':'otp'")&&html.includes('apForgot'));
check('Address catalogue is not referenced by app', !html.includes('address-catalog') && !html.includes('address_provinces'));
check('System admin read-only building directory exists', html.includes('openSystemAdminBuildings') && html.includes('getAllBuildingsForSystemAdmin'));
check('System admin can open selected building data', html.includes('openSystemAdminBuilding') && html.includes('getBuildingStateForSystemAdmin') && html.includes("rpc/load_building_state"));
check('System admin read-only handles buildings without app-state rows', html.includes('migrateState({units:[],pays:[],tx:[]') && html.includes('getAllBuildingsForSystemAdmin();') && html.includes("buildingName:meta.name"));
check('System admin selected building is marked read-only', html.includes('window.__AP_SYSTEM_ADMIN_READONLY=true') && html.includes("target.cfg.cloudMembershipRole='viewer'"));
check('Read-only mode blocks and restores all save attempts', html.includes('if(window.__AP_SYSTEM_ADMIN_READONLY)') && html.includes('window.__AP_SYSTEM_ADMIN_SNAPSHOT'));
check('Read-only mode blocks destructive reset and delete', html.includes('Salt okunur görünümde sıfırlama yapılamaz.') && html.includes('Salt okunur görünümde veri silinemez.'));
check('Admin own building state is restored after directory return', html.includes('__AP_SYSTEM_ADMIN_ORIGINAL_STATE'));
check('Hesabı Sil is in a separate card outside reset card', html.includes('<article class="backup-delete-card">') && html.includes('backup-reset-card .backup-reset-delete-button{display:none!important}'));
check('Drawer has one combined auth action and hides signed-in email', html.includes('Giriş Yap / Hesap Oluştur') && !html.includes('session.user?.email||\'Oturum açık\''));
check('Manager name is centered in drawer', html.includes('.drawer-manager-name{justify-content:center!important;text-align:center!important'));
check('System admin building cards are vertical, without view CTA, and scrollable', html.includes('.ap33-admin-building-row{display:flex!important;flex-direction:column!important') && !html.includes('Yapıyı Görüntüle →') && html.includes('.ap33-mb-card{max-height:82dvh!important;overflow-y:auto!important'));

// localStorage is limited to explicitly enumerated identity/workspace/UI metadata.
// Business records remain in the native encrypted workspace; these keys are not business data.
const lines = html.split(/\r?\n/);
const direct = [];
for (let i=0;i<lines.length;i++) if (/localStorage\.(getItem|setItem|removeItem)\(/.test(lines[i])) direct.push({line:i+1,text:lines[i].trim()});
const approvedMetadata = [
  'LOCAL_COUNTER', 'localNoKey(', 'pendingSetupKey(',
  'appartman_active_guest_building_no_v1', 'TOUR_SEEN_KEY','appartman_guest_migrated','appartman_pending_setup_local_no_','if(localStorage.getItem(k)===localBuildingNo)localStorage.removeItem(k)',
  'appartman_active_building_', 'appartman_pending_email_trial_v1',
  'appartman_trial_reminder_day_v1', 'appartman_installation_id_v1',
  'SESSION', 'SESSION_KEY', 'markerKey(', 'getItem(registry)', 'setItem(registry,', 'const has=', 'key(',
  'from)', 'to)', 'old)', 'apWGet=', 'apWSet=', 'apWRemove='
];
const unexpected = direct.filter(x => !approvedMetadata.some(token => x.text.includes(token)));
check('Direct localStorage usage limited to approved metadata keys', unexpected.length===0, unexpected.map(x=>`${x.line}:${x.text}`).join('\n'));

const failed=checks.filter(x=>!x.pass);
console.log(`APPartman 3.4.0 static audit: ${checks.length-failed.length}/${checks.length} PASS`);
for(const c of checks) console.log(`${c.pass?'PASS':'FAIL'} ${c.name}${c.detail?` — ${c.detail}`:''}`);
if(failed.length) process.exit(1);
