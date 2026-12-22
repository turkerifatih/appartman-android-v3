# APPartman 3.3.1 — Kimlik ve manuel adres kuralları

## Hesap
- E-posta alanı Supabase Auth kullanıcı adı/kimliği olarak kullanılır.
- E-posta doğrulaması yapılmaz; kullanıcıdan posta kutusuna erişim istenmez.
- Kullanıcı çevrimdışı çalışmayı süresiz sürdürebilir. Yerel çalışma, hesap açma veya bulut oturumu zorunluluğuna bağlanmaz.
- E-posta üzerinden şifre sıfırlama ve doğrulama bağlantısı akışı uygulamada kullanılmaz.

## Adres
- İl, ilçe, mahalle, bulvar veya cadde/sokak ve bina numarası elle girilir.
- Bulvar ile Cadde/Sokak alanları aynı satırda gösterilir ve yalnızca biri doldurulur.
- Adres kataloğu/JSON verisi uygulama akışında kullanılmaz.
- Tam adres paketi Supabase `buildings.address_package` alanında tutulur; yapı UUID'si bu kayda atanır.
- Yapı adı ve normalize edilmiş tam adres eşleşmesi, veritabanındaki unique index ile tekilleştirilir.

## Yapı yetkileri
- Standart hesap en fazla iki yapı üyeliğine sahip olabilir; kontrol üyelik trigger'ında uygulanır.
- System admin tüm yapı kayıtlarını SELECT ile görebilir; bu politika yazma yetkisi vermez.
- Yapı oluşturma yalnızca `register_building_v5` RPC üzerinden yapılır. Doğrudan authenticated INSERT kapalıdır.

## Test sınırları
- Bu değişiklikler 3.3.1 geliştirme dalına aittir.
- 3.2.3 kararlılık APK'sı ve ana dal değiştirilmez.
- System admin kapsamı ve diğer tabloların RLS davranışı güvenlik testlerinde ayrıca doğrulanır.
