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

## 3.2.0 DEV – belge depolama düzeni
- Belge ikili içerikleri Android `filesDir/documents/` altında tutulur; uygulama ana kaydında yalnızca `id`, `mime`, `size` ve `storage` referansı bulunur.
- JavaScript köprüsü `savePrivateDocument`, `readPrivateDocument`, `deletePrivateDocument` ve `ensureAppFolders` işlemlerini sunar.
- Telefonun kullanıcı tarafından seçilen `APPartman` klasöründe şu klasörler hazırlanır: `Veriler/`, `Makbuzlar/`, `Belgeler/`, `Kararlar/`, `Dökümler/`, `Yedekler/`, `Loglar/`.
- Kullanıcı belgeleri türüne göre hem uygulama özel alanına hem de ilgili görünür klasöre yazılır. Rapor PDF'leri `Dökümler/` altında tutulur.
- Yedek oluşturma, referanslı belgeleri dosya deposundan okuyup yedek paketine ekler. Geri yükleme, belge dosyalarını yeniden oluşturup kayıt içindeki referansları günceller.
- Ana `localStorage` kaydı Base64 belge içeriği içeremez; belge önce dosya deposuna aktarılmalıdır.
- Bu çalışma tabanında eski kayıtlar için otomatik migrasyon hedeflenmemiştir.
