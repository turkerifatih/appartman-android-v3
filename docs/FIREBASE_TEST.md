# APPartman Android TEST ve Hosting

3.4.0 dalında yerel deneme. Firebase projesi `appartman-907ac`. Konsolda Hosting kurulumu başlatıldı. İçerik yayımlanmadı. Mevcut APK ve Supabase Auth aynı kaldı.

## Türkçe sayfa ve önizleme

- Proje kökünde `node hosting/preview.mjs` ve ardından Playwright Chromium bulunan ortamda `node hosting/test.cjs` çalıştırılır.
- `hosting/APPartman-onizleme.html` örnek kodları ve duyuru düzenleyicisini içerir. Yereldir. Ağ isteği göndermez.
- Firebase CLI proje klasörü `hosting/`. Yayın kapsamı yalnızca `public/index.html`. Site veri toplamaz. Gerçek şablonlar `supabase/templates/` içindedir. Supabase Free kısıtlaması nedeniyle canlı Türkçe kod e-postaları için özel SMTP kurulmalı ve iki şablon ayrıca etkinleştirilmelidir.

## Android TEST derlemesi

GitHub Actions bu geliştirme dalında `AP_GSERVICES_ANDROID_TEST` adlı depo sırrını kullanır. Yalnızca Android TEST istemci JSON'u kabul edilir. Yerelde aynı dosya `app/src/fcmTest/google-services.json` yoluna konur. `node app/src/fcmTest/prepare.mjs` çalıştırılır. Gradle için `-PapFcmTest=true assembleDebug` kullanılır. İstemci tanımlayıcıları derlenen APK'dan okunabilir. Sunucu anahtarları burada bulunmamalıdır. Release çeşidinde Firebase SDK etkinleşmez.

## Gönderim

- Supabase Edge Function `fcm-delivery`, yalnızca `APPARTMAN_FCM_SERVICE_ACCOUNT` ile Google OAuth erişimi alır. Bu hizmet hesabının ilgili Google Cloud projesinde `cloudmessaging.messages.create` yetkisi gerekir. Özel anahtarları GitHub'a, APK'ya, günlüklere veya sohbete koymayın.
- Fonksiyonun JWT denetimi yerine veritabanının verdiği 55 saniyelik tek kullanımlık gönderim anahtarı doğrulanır. Hedefleri sunucu seçer. Dışarıdan alıcı veya mesaj kabul edilmez. Yönetici yetkisi ve oturum denetimi Supabase'de yapılır.
- Normal duyurular `news_changed` sinyaliyle cihazı uyandırır. Duyuru metni ve görseli Firebase'e gönderilmez. Android işi Supabase'den yetkili oturuma ait bekleyen kayıtları alır. Uygulama içi kontrol ve yaklaşık 15 dakikalık arka plan işi yedek olarak çalışmaya devam eder.
- Zamanlanmış kayıtlar ve geçici hatalar dakika başında denetlenir. Duyuru iptali, okunma, teslim kaydı, geçersiz oturum ve bildirim izni kapalı cihazlar filtrelenir. Kayıttan önceki duyurular için yeni FCM sinyali üretilmez.
- Yetkili veritabanı operatörü yalnızca yapılandırmayı sınamak için `select app_private.fcm_dispatch(true)` çalıştırabilir. Dönen istek kimliği ile `net._http_response` sonucu kontrol edilir. Bu işlem Google'a validate_only isteği iletir. Gerçek cihaza mesaj göndermez.

## Güncelleme ve imza

GitHub Actions’ın geçici debug sertifikası her çalıştırmada değişebilir. İmzalama girdisi olan GitHub ZIP’indeki APK’yı telefona kurmayın. Dağıtılacak TEST dosyasının paket adı `com.appartman.app.v3test` olmalıdır. Sabit TEST sertifikasının SHA-256 parmak izi `426e70304f15adb65371464d7ed98032075710b0ac105ab68d664dcdace47af2`. Dağıtımdan önce `apksigner verify --print-certs` ile kontrol edin.

Önceden geçici imzalı bir APK kurulduysa orijinal imza anahtarı olmadan üzerine güncelleme yapılamaz. Uygulamayı kaldırmak yerel verileri siler. Önce misafir verilerini bir hesaba bağlayın, her yapının eşitlemesini ve hesap erişimini doğrulayın. Yedekleri ve belgeleri telefonun uygulama dışındaki güvenli bir konumuna kopyalayıp açılabildiklerini kontrol edin. Bunları yapamıyorsanız uygulamayı kaldırmayın. Yeni kurulumda aynı hesapla girin ve bulut kayıtlarını kontrol edin. Eski yedekleri güncel verinin üzerine geri yüklemeyin.

## Fatih'in telefonunda deneme

1. Yalnızca aynı TEST sertifikasını taşıyan kurulumların üzerine sabit imzalı TEST APK’sını kurun. Bildirim iznini açın ve sistem yöneticisi hesabıyla oturum açın.
2. Ayarlar → Yönetim Paneli → Bildirim Merkezi → **Bu telefonda FCM denemesi** yolunu açın. Cihaz kaydı bekleniyorsa uygulamayı çevrimiçi ve açık tutup yaklaşık bir dakika sonra **Durumu yenile** seçeneğine dokunun.
3. **Bu telefona gönder** seçeneğine bir kez dokunun. İlk denemeyi uygulama açıkken yapın. Firebase’in kabulü, telefonun aldığına dair onay ve Android’in bildirim göstermesi ayrı aşamalardır. Telefon onayı sinyalin yetkili uygulamaya ulaştığını gösterir. Bildirimin ekranda belirdiğini ayrıca kontrol edin.
4. En az 30 saniye sonra tekrarlayıp uygulamayı ana ekran tuşuyla arka plana alın. Zorla durdurma, pil kısıtlaması veya Google Play hizmetlerinin yokluğu teslimatı engelleyebilir. Uygulamaya dönüp durumu yenileyin.
5. **Deneme bildirimi** seçeneği hesabın diğer cihazlarına da gidebilir. **Sistem Ayarları → Bildirim Gönder ve Test Et** ise yerel cihaz testidir. Yalnızca tek telefon denemesi için ikinci adımdaki seçeneği kullanın.

## Otomatik kontroller

`node docs/test-fcm-config.mjs`, `node docs/test-fcm-worker.mjs`, `node docs/test-news.cjs` ve `docs/PushSignalTest.kt` istemci, gönderici ve arayüzü sınar. `node docs/test-fcm-db.mjs` PGlite 0.6.4 ile yerel ve ağsız olarak duyuru ve FCM SQL testlerini yürütür. Yerel veritabanında Auth, zamanlayıcı ve HTTP taşıyıcısı taklit edilir. Doğrudan telefon teslimatı ayrıca sınanmalıdır.
