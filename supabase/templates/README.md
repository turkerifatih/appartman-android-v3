# APPartman e-posta kodları

Uygulama doğrulama için kayıtlı adrese `/otp` isteği gönderir. Şifre yenileme için `/recover` kullanır. E-postadaki tek kullanımlık kod uygulamanın kendi penceresinde girilir. Web sitesi gerekmez. Yeni kullanıcıların yedi günlük doğrulama süresi ayrı bir uygulama kuralıdır.

| Supabase Auth şablonu | Konu | Gövde |
| --- | --- | --- |
| Magic Link | APPartman e-posta doğrulama kodunuz | magic_link.html |
| Reset Password | APPartman şifre yenileme kodunuz | recovery.html |

Her gövdedeki `{{ .Token }}` alanı Supabase tarafından doldurulur. Şablon dosyalarının GitHub’a eklenmesi canlı ayarları değiştirmez.

## Uygulama

1. Node.js 20 veya üzeriyle bu klasörde `node apply.mjs` çalıştırarak dosyaları çevrimdışı kontrol edin.
2. Yetkili ortamda yalnızca işlem süresince `SUPABASE_ACCESS_TOKEN` tanımlayın. Anahtarı kaynak koda, sohbete, APK’ya veya komut geçmişine koymayın.
3. `node apply.mjs --apply` komutu APPartman projesindeki dört mevcut metin alanını geçici klasöre yedekler, yalnızca iki konu ve iki HTML gövdesini değiştirir ve tekrar okuyarak kontrol eder. Yedek dosyasını güvenli saklayın.
4. Uygulamadan iki ayrı kodla doğrulama ve şifre yenileme akışını test edin. Yeni kod, hatalı kod ve tekrar kullanma durumlarını kontrol edin.

SMTP, kodun geçerlilik süresi ve kayıt ayarları değişmez. Supabase’in varsayılan e-posta hizmeti kısıtlıdır. Genel kullanıma açmadan önce kendi SMTP hizmetinizle teslimatı doğrulayın.
