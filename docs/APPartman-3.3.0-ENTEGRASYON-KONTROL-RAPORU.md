# APPartman 3.3.0 – 3.2.3 tabanına Supabase çalışma alanı entegrasyonu

## Temel karar
3.2.3 kaynak ağacı temel alınmıştır. Muhasebe/borçlandırma HTML'si ve Android PDF/WebView akışı korunmuştur. Entegrasyon ayrı `3.3.0-supabase-test` çalışma dalı/kopyası içindir.

## Veri izolasyonu denetimi ve düzeltme
- Yerel uygulama verileri kullanıcı + bina veya misafir çalışma alanı altında anahtarlanır.
- Kurulum sırasında kullanılan geçici kullanıcı alanından yalnızca aynı kullanıcının yeni bina alanına aktarım yapılır; hedefte veri varsa üzerine yazılmaz.
- Hesap A, hesap B ve misafir alanları birbirinden ayrıdır.
- Bu sürümde ek denetimde iki ek yerel veri anahtarı bulundu ve çalışma alanı kapsamına alındı: bozuk veri kurtarma kopyası (`appartman_corrupt_apt_recovery_v1`) ve adres kataloğu önbelleği (`appartman_address_catalog_cache_v1`). Adres kataloğu önbelleği artık çalışma alanı yardımcıları üzerinden okunup yazılır.
- Supabase oturum anahtarı (`appartman_supabase_session_v1`) bilerek ortak oturum anahtarıdır; kimlik doğrulama oturumunu taşır, apartman mali kayıtlarını içermez.
- Eski 3.2.x global verileri otomatik içe aktarılmaz, silinmez veya kullanıcıya atanmaz.

## Güvenlik katmanı
- Android açılışında native çalışma alanı kilitli başlar.
- HTML tarafındaki `activate`, `bindBuilding`, `guest`, `get` ve `set` işlemleri Android native etkin çalışma alanıyla eşleşmeyi zorunlu tutar; JavaScript tek başına farklı bir kullanıcı/bina alanını açamaz.
- Geçici `setup` alanı yalnızca mevcut Supabase oturumundaki kullanıcı UUID’siyle açılabilir. Bina alanına geçişte hedef bina kimliği native tarafta etkin olmalıdır.
- HTML hesap alanına erişmeden önce native tarafta Supabase Auth kullanıcı kimliği ve RLS korumalı `building_members` üyeliği doğrulanır.
- Bina durumu `active` olarak doğrulanır.
- Yeni üyeliği olmayan kullanıcı için geçici `setup` alanı kullanılır; native belge/yedek işlemleri bina üyeliği doğrulanana kadar kilitlidir.
- Özel uygulama içi belgeler ve yedekler çalışma alanına özgü Android Keystore AES-256-GCM anahtarıyla şifrelenir.
- SAF üzerinden dışa aktarılan dosyalar kullanıcı tarafından seçilen ortak depolamada normal dosya olarak bulunur; bu dışa aktarımlar Keystore şifrelemesiyle korunmaz.
- Yedek sahipliği native tarafta doğrulanır; farklı kullanıcı/bina yedeği geri yüklenemez.
- Çalışma alanı toplu silme köprüsü devre dışıdır.

## Kontroller
- 12 JavaScript bloğu Node.js `vm.Script` ile sözdizimi kontrolünden geçti.
- AndroidManifest.xml ve file_paths.xml XML parse kontrolünden geçti.
- Node.js çalışma alanı testi: kilitli açılışta veri okunmaması; eski global `apt` kaydının değişmeden kalması; setup alanından doğrulanmış bina alanına geçiş; JavaScript üzerinden sahte bina aktivasyonunun reddi; native alan değiştiğinde eski HTML alanının okunamaması; misafir/hesap ayrımı ve hesaba geri dönüş başarılı.
- 12 JavaScript bloğu ayrıca `node --check` ile kontrol edildi; hata yok.
- `docs/test-workspace-isolation.js` aynı çalışma alanı senaryolarını tekrar çalıştırmak için eklendi.
- Kotlin kaynakları statik olarak incelendi; Android SDK/AndroidX ve Gradle derleme ortamı bulunmadığından tam Android derlemesi yapılmadı.

## Henüz yapılmayanlar
- APK oluşturulmadı.
- GitHub commit/push yapılmadı.
- Supabase şeması veya verisi değiştirilmedi.
- Gerçek cihazda Auth/JWT, üyelik, çevrimdışı oturum, PDF, belge ve yedek testleri yapılmadı.
- Eski 3.2.x verileri taşınmadı veya silinmedi.

## Test dalı
`3.3.0-supabase-test`
