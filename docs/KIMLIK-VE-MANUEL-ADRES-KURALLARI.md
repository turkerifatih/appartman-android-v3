# APPartman 3.4.0 — Kimlik ve manuel adres kuralları

## Hesap
- E-posta alanı Supabase Auth kullanıcı adı/kimliği olarak kullanılır.
- Yapı devri için Supabase Auth üzerinde e-posta onayı bulunan kalıcı hesap gerekir.
- Kullanıcı çevrimdışı çalışmayı süresiz sürdürebilir. Yerel çalışma, hesap açma veya bulut oturumu zorunluluğuna bağlanmaz.
- E-posta üzerinden şifre sıfırlama ve doğrulama bağlantısı akışı uygulamada kullanılmaz.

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
- E-posta callback Edge Function 410 `retired` yanıtı verir; doğrulama ve e-posta ile şifre sıfırlama akışı kullanılmaz.

## Test sınırları
- Bu değişiklikler 3.4.0 geliştirme dalına aittir.
- 3.2.3 kararlılık APK'sı ve ana dal değiştirilmez.
- System admin kapsamı ve diğer tabloların RLS davranışı güvenlik testlerinde ayrıca doğrulanır.
