# APPartman – Bakım ve dağıtım

Ürün kimliği ve amacı kökteki README belgesindedir. Bu dosya yalnızca proje sahibi için gerekli teknik işletim ve doğrulama bilgilerini tutar.

## Android ve imzalama

- Android kaynakları `app/`, otomatik derleme `.github/workflows/build-apk.yml`, regresyon testleri `tests/` dizinindedir. Derlemeyi GitHub Actions üzerinden yalnızca açıkça istendiğinde başlatın.
- Ürün paket adı `com.appartman.app`; debug TEST paket adı `com.appartman.app.v3test`. JDK 17 ve Gradle 8.9 kullanılır.
- FCM TEST derlemesi için GitHub Actions sırrı `AP_GSERVICES_ANDROID_TEST` gerekir. Yerelde Android istemci JSON'u `app/src/fcmTest/google-services.json` konumuna yazılır; ardından `node app/src/fcmTest/prepare.mjs` ve `gradle --no-daemon -PapFcmTest=true assembleDebug` çalıştırılır. Hizmet hesabı veya sunucu anahtarı istemciye konmaz.
- Actions çıktısı **kurulum için değil, imzalama girdisidir**. Telefona yalnızca önceki kurulumla aynı kalıcı TEST anahtarıyla imzalanan APK kurulur. `apksigner verify --print-certs` ile TEST sertifikasını doğrulayın: `426e70304f15adb65371464d7ed98032075710b0ac105ab68d664dcdace47af2`.
- APK kaldırma yerel verileri silebilir. Önce tüm yapıları eşitleyin, hesap erişimini ve uygulama dışındaki yedekleri kontrol edin. Anahtarlar, parolalar, istemci JSON'u ve paket çıktıları depoya eklenmez.

## Supabase ve bildirimler

- `supabase/migrations/` mevcut veritabanının şema geçmişidir; bir sürüm günlüğü değildir. Uygulanmış migration dosyalarını silmeyin veya yeniden yazmayın. İlk kurulum için temel şema gerekir. Gerçek kullanıcı verisi üzerinde yıkıcı test çalıştırmayın.
- Mevcut adres akışı manueldir ve `register_building_v6` kullanır. Eski katalog ve deneme erişimi uç noktaları yalnız eski istemcilere 410 uyumluluk yanıtı verir. Yapı sınırı iki, sistem yöneticisinin diğer yapılara erişimi salt okunurdur. Yetkilendirme sunucu tarafında doğrulanır.
- Misafir yerelde çalışır. Kalıcı hesap, yerel yapı ve sahiplik doğrulaması olmadan başka hesabın verisine erişemez. Native çalışma alanı ve Keystore şifreleme sınırlarını; rol ve RLS politikalarını koruyun.
- İlk sistem yöneticisini yetkili proje sahibi, doğrulanmış hesabı `auth.users` ile eşleştirip `public.profiles.platform_role='system_admin'` olarak atar. Yetki atamasını `audit_logs` içine `bootstrap_role_grant` eylemiyle kaydeder. Kullanıcı kimliklerini kaynak depoya taşımayın. Denetim kayıtları finansal JSON verisini kopyalamaz; yapı ve hesap ortamları yetkili yönetici işlevleriyle sınıflandırılır.
- E-posta doğrulama/kurtarma şablonları ve uygulama yöntemi `supabase/templates/README.md` dosyasındadır. Yayın öncesi SMTP teslimatı ve OTP süresini doğrulayın.
- `fcm-delivery` Edge Function için `APPARTMAN_FCM_SERVICE_ACCOUNT` sunucu sırrı ve ilgili Firebase Cloud Messaging gönderim yetkisi gerekir. Cihaza yalnız değişiklik sinyali iletilir; bildirim içeriğini yetkili uygulama Supabase'den alır. Yetkili operatör `select app_private.fcm_dispatch(true)` ile yalnız doğrulama isteği yapabilir. Gerçek teslimat için Android'de tek cihaz testi ayrıca yapılmalıdır.
- Firebase Hosting yalnız `hosting/public/` dizinini yayımlar. Yerel önizleme `node hosting/preview.mjs`, tarayıcı kontrolü `node hosting/test.cjs` ile yapılır. Android e-posta kodu için Hosting zorunlu değildir.

## Doğrulama

- Proje kökünden Node.js 24 ile `node tests/test-ap33-static-audit.js`, `node tests/test-workspace-isolation.js`, `node tests/test-sync.cjs`, `node tests/test-notifications.cjs`, `node tests/test-fcm-config.mjs` ve `node tests/test-fcm-worker.mjs` çalıştırın.
- Playwright + Chromium gereken arayüz testleri de `tests/` içindedir; sistem tarayıcısı için `CHROMIUM_PATH` kullanılabilir. `test-workspace-native.py` Python 3 ve Kotlin/JVM, `test-fcm-db.mjs` PGlite 0.6.4 gerektirir. Veritabanı regresyonları `supabase/tests/` altında ayrı test ortamında geri alınabilir işlemler olarak yürütülür.
- Cihazda: çevrimdışı kurulum ve hesap eşleme; hesap/yapı izolasyonu; yedek ve belge erişimi; iki cihazda eşitleme, kesinti ve çakışma; yapı devri ve belge korunması; e-posta kodu ve şifre yenileme; bildirim izni ve FCM teslimatı doğrulanmalıdır.
- Hesap silme veya cihaz sıfırlama gibi yıkıcı işlemlerde yalnız deneme hesapları kullanın; başka hesapların, misafir alanının ve devredilmiş yapılardaki belgelerin korunduğunu doğrulayın. Başarısız veya yarım kalmış işlemlerde başarı bildirimi verilmemelidir.

### Hesap silme altyapısı

- `account-deletion` migration ve Edge Function aynı test projesinde birlikte doğrulanır. Gateway JWT doğrulaması kapalıdır; başlatmada SQL tarafında güncel şifre oturumu, sonraki aşamalarda yüksek entropili işlem makbuzu doğrulanır. Hizmet anahtarı yalnız sunucu ortamında tutulur.
- `node tests/test-session-reset.cjs` ve `node tests/test-account-deletion.mjs` otomatik güvenlik senaryolarını çalıştırır. Canlı dağıtım öncesinde deneme hesaplarında gerçek bulut silme, devredilmiş belgenin Storage sahipliğinin güvenli değişmesi, bağlantı kesilip devam etme ve gerçek Android dosya temizliği ayrıca doğrulanmalıdır. Başka cihazların çevrimdışı kopyaları uzaktan silinemez.

- Anonim kayıtlar `reject_anonymous_cloud_accounts` migration ile veritabanında da engellenir. Auth panelindeki anonim giriş ayarını kapalı tutun. Misafir kullanımının ağ bağlantısı Supabase kaydı oluşturmaz.
- `supabase/tests/account_deletion.sql` canlı şemada yalnız sentetik verilerle, geri alınan bir işlem içinde anonim giriş engelini, güncel şifre oturumunu, yönetici korumasını, yapı kapsamını ve tamamlanan işlem makbuzunu doğrular. Gerçek depolama dosyaları ve Android temizliği için ayrı uçtan uca test gerekir.
