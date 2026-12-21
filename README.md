# APPartman 3.3.0 – Supabase test kaynağı

Bu kaynak paketi, APPartman 3.2.3 kararlılık sürümünün muhasebe/borçlandırma temelini koruyarak Supabase oturum doğrulaması ve kullanıcı+bina bazlı çalışma alanı izolasyonunu eklemek için hazırlanmıştır.

- HTML kaynak: `app/src/main/assets/index.html`
- Android `versionName`: `3.3.0`
- Android `versionCode`: `33000`
- Debug applicationId: `com.appartman.app.v3test`
- Release applicationId: `com.appartman.app`
- Test dalı önerisi: `3.3.0-supabase-test`

## Android bileşenleri

- `MainActivity.kt`: WebView, Android geri tuşu, dosya seçici ve PDF üretimi.
- `AppBridge.kt`: HTML ile Kotlin arasındaki dar kapsamlı köprü; hesap doğrulama, misafir alanı ve dosya işlemleri.
- `WorkspaceManager.kt`: kullanıcı+bina veya kurulum bazlı özel çalışma alanları ve Android Keystore AES-256-GCM şifreleme.
- `SessionVerifier.kt`: Supabase Auth `/auth/v1/user`, RLS korumalı `building_members` ve aktif `buildings` doğrulaması.
- `BackupManager.kt`: çalışma alanı kapsamlı belge/yedek depolama, sahiplik kontrolü ve SAF dışa aktarma.

## Veri güvenliği kararları

- Android uygulama açılışında önceki hesap alanı otomatik etkinleştirilmez.
- HTML yerel verileri, Android tarafında etkin olan kullanıcı+bina kimliğiyle eşleşmeden okunamaz.
- Misafir alanı kurulum ve hesap alanlarından ayrıdır.
- Yeni hesapta bina kaydı öncesi bilgiler geçici `setup` alanında tutulur; bina üyeliği Supabase üzerinden doğrulanınca yeni bina alanına aktarılır.
- Eski 3.2.x ortak verileri otomatik okunmaz, taşınmaz, bir hesaba atanmaz ve silinmez.
- Özel uygulama içi belgeler ve yedekler Android Keystore anahtarıyla şifrelenir. Kullanıcının SAF klasörüne dışa aktardığı dosyalar, paylaşılan depolama alanında normal dosya olarak bulunur.
- Yedek geri yüklemede kullanıcı ve bina sahipliği hem HTML hem Android tarafında kontrol edilir.
- Supabase `service_role` veya secret key Android kaynaklarında bulunmaz; yalnızca publishable key kullanılır.

## Supabase

Proje URL'si ve publishable key Android test kaynağında tanımlıdır. Üyelik kontrolü `building_members(user_id, building_id, role)` alanlarını kullanır; mevcut şemada olmayan `status` alanına başvurulmaz. Bu kaynak Supabase şemasını veya verilerini değiştirmez.

## Kontroller ve sınırlamalar

- 12 gömülü JavaScript bloğu Node.js sözdizimi kontrolünden geçti.
- Çalışma alanı testinde kilitli açılış, geçici kurulum alanı, bina alanına geçiş, A/B hesap ayrımı ve misafir ayrımı doğrulandı.
- AndroidManifest.xml ve file_paths.xml XML olarak doğrulandı.
- Kotlin kaynaklarında parser/redeclaration hatası görülmedi. Ancak bu ortamda Android SDK, AndroidX ve Gradle bulunmadığı için tam Android derlemesi yapılamadı.
- Gerçek cihazda Supabase oturum, üyelik, çevrimdışı kullanım, PDF, belge, yedek ve çoklu hesap testleri henüz tamamlanmadı.

## Derleme

Android Studio'da projeyi açıp Gradle Sync yaptıktan sonra `gradle assembleDebug` çalıştırılabilir. Bu kaynak paketi için APK oluşturulmamıştır.

## Yayın güvenliği

Bu sürüm test kaynağıdır. Release imzası, eski sürümden veri geçişi ve gerçek cihaz kabul testleri tamamlanmadan mevcut uygulamanın üzerine release kurulumu yapılmamalıdır.


## Tekrarlanabilir çalışma alanı testi

Node.js kurulu bir ortamda proje kökünden şu komut çalıştırılabilir:

```bash
node docs/test-workspace-isolation.js
```

Test; kilitli açılışı, eski global verinin korunmasını, setup aktarımını, native doğrulama kapısını, hesap/misafir izolasyonunu ve hesap alanına geri dönüşü kontrol eder.

## 3.3.0 doğrulama notu

İlave statik doğrulama komutları ve kapsamı için `docs/APPartman-3.3.0-v5-STATIC-DOGRULAMA.md` (v6 CI notları dahil) dosyasına bakın. Otomatik kontroller gerçek Android derlemesi veya cihaz testinin yerine geçmez.
