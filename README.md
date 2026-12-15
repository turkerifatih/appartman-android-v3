# APPartman Android V3

Temiz Android/WebView başlangıç projesi. Eski Android kaynak kodu taşınmamıştır.

- HTML başlangıç kaynağı: APPartman 2.4.4 TEST (byte-for-byte kopya)
- Android versionName: `3.1.1`
- Android versionCode: `31100`
- Debug applicationId: `com.appartman.app.v3test`
- Release applicationId: `com.appartman.app` (eski V2 uygulamasından bağımsız paket kimliği)

## Mimari

- `MainActivity.kt`: WebView, güvenli yerel asset yükleme, Android geri tuşu ve dosya seçici.
- `AppBridge.kt`: HTML'nin kullandığı dar kapsamlı JavaScript/Kotlin API'si.
- `BackupManager.kt`: SAF klasör erişimi, uygulama içi kurtarma yedeği, yedek ve makbuz dosyaları.
- `app/src/main/assets/index.html`: APPartman 2.4.4 TEST.

## Depolama kararı

Android scoped storage nedeniyle tüm depolamaya geniş izin istenmez. Kullanıcı ilk dosya işleminde Android klasör seçicisinden `APPartman` klasörünü seçer. Kalıcı SAF izni saklanır; `Yedekler` ve `Makbuzlar` alt klasörleri gerektiğinde oluşturulur.

## Henüz tamamlanmayanlar

1. HTML'nin harici belge referansları için kullandığı `__APPartmanExternalizeDocuments`, `__APPartmanReadDocument`, `__APPartmanCreateBackupDocuments` ve `__APPartmanRestoreBackupDocuments` fonksiyonları Android belge deposuna bağlanmadı.
2. Native SVG/PDF üretimi bilinçli olarak hata döndürür; sahte başarı verilmez.
3. Dosya seçici, paylaşım ve görüntüleme gerçek cihazda test edilmelidir.
4. Eski sürüm yedeklerinden veri göçü, release imzası ve Play Store AAB kapsam dışıdır.

## Derleme

Android Studio ile klasörü açın, Gradle Sync yapın. Debug APK: `gradle assembleDebug`. GitHub Actions workflow da debug APK üretir.

## Güvenlik

- Debug APK ayrı `.v3test` paket kimliğiyle kurulur; eski APPartman'ın üzerine yazmaz.
- Release paket kimliği mevcut uygulama ile aynıdır; ancak veri şeması ve yükseltme testi tamamlanmadan release kullanılmamalıdır.
- `allowUniversalAccessFromFileURLs=false`, `allowFileAccessFromFileURLs=false`, `MIXED_CONTENT_NEVER_ALLOW`.
- `allowBackup=false`; kontrolsüz Android Auto Backup kapalıdır.

## Kişisel bilgi kuralı

Kaynak HTML içindeki Hakkında bölümünde bulunan geliştirici adı ve Bize Ulaşın bölümündeki e-posta adresi korunur. Bu iki alan dışında proje kaynaklarında kişisel ad veya e-posta kullanılmaz. Android namespace ve applicationId kişisel bilgi içermeyen `com.appartman.app` olarak belirlenmiştir.
