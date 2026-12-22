# APPartman 3.3.1 — Uygulama ve ilk doğrulama raporu

Tarih: 22.12.2026  
Dal: `3.3.1-auth-adres-duzeltme`

## Uygulanan kararlar

- Supabase Auth e-posta doğrulama akışı uygulamadan çıkarıldı. E-posta, kullanıcı kimliği olarak kullanılır; posta kutusu erişimi kontrol edilmez. Supabase Auth tarafında Confirm Email ayarı kullanıcı tarafından kapatılmıştır.
- E-posta ile şifre sıfırlama ekranı ve callback URL bağımlılığı kaldırıldı.
- `auth-callback`, `address-catalog` ve `trial-access` Edge Function uçları 410 / retired yanıtı verecek şekilde devre dışı bırakıldı.
- Çevrimdışı yerel çalışma için süre sınırı eklenmedi. Daha önce doğrulanmış hesap/yapı eşleşmesi çevrimdışı süresince yerel olarak kullanılabilir; ilk çevrimdışı kullanım misafir alanında çalışır.
- Adres JSON/katalog bağımlılığı kaldırıldı. İl, ilçe, mahalle, bulvar veya cadde/sokak ve bina numarası elle girilir.
- Bulvar ve Cadde/Sokak aynı satırda gösterilir; yalnızca biri doldurulabilir.
- Tam adres paketi `buildings.address_package` JSONB alanında tutulur; yapı UUID'si kayıt kimliği olarak döndürülür.
- Normalize edilmiş tam adres, yapı adından bağımsız olarak global tekil anahtardır. Aynı tam adres başka bir yapı adıyla da tekrar kaydedilemez.
- Her hesap, system admin dahil, en fazla iki yapı üyeliğine sahip olabilir. Kontrol hem kayıt RPC'sinde hem üyelik trigger'ında uygulanır.
- System admin tüm yapıların metadata, üyelik, uygulama durumu, senkronizasyon kayıtları ve belge nesnelerini SELECT ile okuyabilir. İş verisi yazma yetkisi verilmez.

## Veritabanı denemeleri

- Aynı tam adresin farklı yapı adıyla ikinci kez kaydı: engellendi.
- Aynı hesapta üçüncü yapı kaydı: engellendi.
- Bulvar ve Cadde/Sokak alanlarının birlikte gönderilmesi: engellendi.
- Deneme kayıtları transaction sonunda geri alındı; test adıyla kalıcı kayıt kalmadı.
- System admin rolüyle yapı, app state, üyelik ve senkronizasyon kayıtları okunabildi.
- System admin rolüyle `load_building_state` okuma çağrısı başarılı oldu.
- System admin rolüyle `save_building_state` çağrısı reddedildi.
- System admin olmayan örnek kimlikle yapı, app state, üyelik, senkronizasyon ve belge satırları görünmedi.
- Authenticated rolün `buildings` tablosuna doğrudan INSERT, UPDATE ve TRUNCATE yetkisi yok.
- Adres paketi boş veya adres anahtarı eksik aktif kayıt kalmadı.

## Kod testleri

- HTML içindeki 12 JavaScript bloğunun tamamı sözdizimi kontrolünden geçti.
- Güncellenmiş statik denetim: 18/18.
- Çalışma alanı izolasyonu denemesi: 8/8.
- Native bridge metot eşleşmesi: eksik metot yok.

## Kalan doğrulamalar

- Supabase Security Advisor: kritik bulgu 0. Uyarı seviyesinde 1 adet leaked-password koruması kapalı bulgusu ve 11 adet SECURITY DEFINER RPC uyarısı sürüyor. Bu RPC'lerin kimlik/üyelik/yetki kontrolleri mevcut; yetki sınırları birlikte yapılacak güvenlik testinde ayrıca sınanmalı.
- Supabase Auth Confirm Email ayarı bu denetimde yönetim API'sinden bağımsız olarak okunamadı; kullanıcı ayarın kapatıldığını bildirdi. Uygulama kodunda doğrulama callback akışı yok.
- Mevcut aktif eski yapı kaydında `building_type` alanı boştu. Kayıt silinmedi veya türü tahmin edilmedi; adres paketi geriye dönük dolduruldu. Yeni kayıtlar yapı türünü zorunlu tutar.
- Android gerçek cihaz uçtan uca testi ve yeni APK üretimi yapılmadı. 3.2.3 APK, Android kaynak dosyaları ve GitHub Actions değiştirilmedi.

