# APPartman 3.2.0 – Android mimarisi

## Uygulama kimliği
- Application ID: `com.appartman.app`
- TEST Application ID: `com.appartman.app.v3test`
- Version name: `3.2.0`
- Version code: `32000`
- Minimum Android: API 23
- Compile / Target SDK: 35
- JDK: 17

## Uygulama bileşenleri
- HTML arayüzü: `app/src/main/assets/index.html`
- Android Activity: `MainActivity.kt`
- JavaScript köprüsü: `AppBridge.kt`
- Dosya ve yedek yönetimi: `BackupManager.kt`
- Uygulama simgeleri: `app/src/main/res/mipmap-nodpi/`

## Test derlemesi
`assembleDebug` komutu `com.appartman.app.v3test` kimliğine sahip, `3.2.0-TEST` etiketli APK üretir. Test paketi normal uygulama kimliğinden ayrıdır.

## Güvenlik
Keystore, imza parolaları ve yerel makine ayarları Git deposuna eklenmez. İmzalı dağıtım derlemesi ayrı bir işlem olarak yapılandırılmalıdır.
