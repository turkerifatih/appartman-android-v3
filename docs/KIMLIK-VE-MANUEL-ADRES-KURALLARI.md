# APPartman 3.4.0 — Kimlik ve manuel adres kuralları

## Hesap
- E-posta alanı Supabase Auth kullanıcı adı/kimliği olarak kullanılır.
- Misafir kullanımı süresizdir. Kalıcı e-posta hesabı için sunucu ilk e-posta kaydında 168 saat başlatır. Misafirlikte geçen süre sayılmaz.
- Supabase Auth otomatik onayı ilk oturuma izin verir. Uygulamanın doğrulama kaydı için aynı e-posta hesabına ait, son 10 dakikada doğrulanmış OTP oturumu gerekir. Mevcut sistem yöneticisinin doğrulanmış erişimi korunur.
- Süre dolduğunda hesap verilerine erişim doğrulamaya kadar durur. Yeniden giriş veya e-posta değişikliği süreyi uzatmaz. Veri ve yetki devri için her iki hesap da doğrulanmış olmalıdır.
- Şifremi Unuttum geçici kurtarma oturumuyla şifre değiştirir. Bu oturum cihaza kaydedilmez. Kullanıcı yeni şifresiyle oturum açar.
- Supabase e-posta şablonlarında Magic Link ve Reset Password için `{{ .Token }}` kullanıldığında kullanıcı gelen sayısal kodu girer. Standart bağlantılı şablonda bağlantı açılmadan kopyalanıp uygulamaya yapıştırılır. Uygulama yalnızca ilgili Supabase projesinin doğrulama adresini kabul eder.
- Genel kullanıma açmadan önce özel SMTP ve gönderim sınırları kontrol edilmelidir.

## Adres
- İl, ilçe, mahalle, bulvar veya cadde/sokak ve bina numarası elle girilir.
- Bulvar ile Cadde/Sokak alanları aynı satırda gösterilir ve yalnızca biri doldurulur.
- Adres kataloğu/JSON verisi uygulama akışında kullanılmaz.
- Tam adres paketi Supabase `buildings.address_package` alanında tutulur; yapı UUID'si bu kayda atanır.
- Normalize edilmiş tam adres, yapı adından bağımsız olarak global unique index ile tekilleştirilir; aynı adres başka bir yapı adıyla da ikinci kez kaydedilemez.

## Yapı yetkileri
- Her hesap, system admin dahil, en fazla iki yapı üyeliğine sahip olabilir; sınır hem kayıt RPC'sinde hem üyelik trigger'ında uygulanır.
- System admin tüm yapıların kayıtlarını, üyeliklerini, uygulama durumlarını, senkronizasyon loglarını ve belge nesnelerini salt okunur görebilir. Bu okuma politikaları INSERT/UPDATE/DELETE yetkisi vermez.
- Uygulamada yapı oluşturma `register_building_v6` RPC üzerinden yapılır. Doğrudan authenticated INSERT/UPDATE kapalıdır.
- Eski adres kataloğu tablolarının istemci erişimi kaldırılmıştır; uygulama akışında adres JSON'u veya katalog Edge Function kullanılmaz.
- Eski callback sayfası devre dışıdır. E-posta işlemleri doğrudan uygulama içinde Supabase Auth ile tamamlanır.

## Test sınırları
- Bu değişiklikler 3.4.0 geliştirme dalına aittir.
- 3.2.3 kararlılık APK'sı ve ana dal değiştirilmez.
- System admin kapsamı ve diğer tabloların RLS davranışı güvenlik testlerinde ayrıca doğrulanır.
