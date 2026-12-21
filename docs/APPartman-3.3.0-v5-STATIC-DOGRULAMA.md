# APPartman 3.3.0 – v5 statik doğrulama notu

## Kapsam
Bu paket, v4 çalışma ağacının kaynak kodunu değiştirmeden ilave tekrar çalıştırılabilir kontroller ve doğrulama notları ekler. 3.2.3 muhasebe/borçlandırma HTML tabanı korunmuştur.

## Otomatik kontroller

- `node docs/test-workspace-isolation.js app/src/main/assets/index.html`
  - Kilitli açılışta eski global verinin okunmaması/değiştirilmemesi
  - Setup alanından doğrulanmış bina alanına geçiş
  - JS tarafından sahte kullanıcı/bina aktivasyonunun reddi
  - Native çalışma alanı değişince eski HTML alanının okunamaması
  - Misafir/hesap ayrımı ve hesaba yeniden giriş
- `node docs/test-ap33-static-audit.js`
  - 12 inline JavaScript bloğunun sözdizimi
  - JavaScript facade ile Android `@JavascriptInterface` metot eşleşmesi
  - Supabase Auth ve RLS üyelik doğrulaması
  - Bina aktiflik kontrolü
  - Android Keystore AES-GCM ve kullanıcı/bina klasör ayrımı
  - Yedek sahipliği kontrolü
  - Eski global kayıtların otomatik taşınmadığına ilişkin statik kontrol
  - Manifest, FileProvider ve yerel depolama erişim kontrolü
- `AndroidManifest.xml` ve `file_paths.xml` XML parse kontrolü

## Sonuç

- Çalışma alanı regresyon testi: PASS
- Statik denetim: 16/16 PASS
- Android XML: PASS
- ZIP bütünlüğü: ayrıca paketleme sonrasında kontrol edilmeli

## Açık kalan doğrulamalar

Bu kontroller gerçek Android derlemesinin veya cihaz testinin yerine geçmez. Bu çalışma ortamında Android SDK/AndroidX ve Gradle kurulumuyla tam derleme yapılamamıştır. Aşağıdakiler hâlâ gereklidir:

1. Gradle `assembleDebug` derlemesi.
2. Gerçek Supabase hesabıyla Auth/JWT ve RLS üyelik testi.
3. Aynı cihazda A/B kullanıcı geçişi ve çevrimdışı oturum testi.
4. Gerçek cihazda makbuz, PDF, özel belge ve yedek geri yükleme testi.
5. SAF üzerinden dışa aktarılan yedeklerin taşınabilirlik/gizlilik davranışının ayrıca kabul testi.

APK oluşturulmadı; GitHub'a commit/push yapılmadı; Supabase şema/verisi değiştirilmedi; 3.2.3 kararlılık APK'sına dokunulmadı.


## v6 – CI kapıları
- `test-workspace-isolation.js` artık parametre verilmeden çalıştırıldığında kaynak HTML dosyasını kendi konumuna göre bulur. İstenirse dosya yolu argümanı da verilebilir.
- GitHub Actions akışına çalışma alanı izolasyon regresyon testi ve 16 maddelik statik entegrasyon denetimi eklendi. Bu testler APK derlemesinden önce çalışır; başarısızlıkta derleme durur.
- Yerel doğrulama komutları: `node docs/test-workspace-isolation.js` ve `node docs/test-ap33-static-audit.js`.
