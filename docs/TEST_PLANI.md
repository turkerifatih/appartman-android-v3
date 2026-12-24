# APPartman 3.4.0 test planı

## Yerel otomatik kontroller
1. `index.html` içindeki tüm çalıştırılabilir script bloklarını Node.js ile sözdizimi kontrolünden geçir.
2. `AndroidManifest.xml` ve `res/xml/file_paths.xml` dosyalarını XML parser ile doğrula.
3. Çalışma alanı anahtarlarını test et: `apt`, projeler, belge sıra numaraları, kurtarma kopyası ve adres kataloğu önbelleği.
4. Kurulum alanından bina alanına geçişte hedefteki mevcut verinin üzerine yazılmadığını doğrula.
5. A/B hesap ve misafir alanlarının birbirinin verisini okuyamadığını doğrula.

## Gerçek cihaz senaryoları
1. İlk açılışta native alanın kilitli olduğunu doğrula.
2. Misafir alanı oluştur; uygulamayı kapat/aç; misafir verilerinin korunduğunu doğrula.
3. Hesap A ile giriş yap; bina üyeliğini doğrula; belge ve makbuz oluştur.
4. Çıkış yapıp hesap B ile giriş yap; A'nın kayıtlarının görünmediğini doğrula.
5. Tekrar A ile giriş yap; A'nın kendi kayıtlarının geri geldiğini doğrula.
6. Üyeliği olmayan yeni hesapta kurulum alanını kullan; bina kaydı sonrası aynı kullanıcının kurulum verilerinin yeni bina alanına taşındığını doğrula.
7. Aynı bina alanında önceden veri varsa kurulum aktarımının üzerine yazmayı reddettiğini doğrula.
8. İnternet kesintisinde oturum/çalışma alanı davranışını ve geçici ağ hatasında verilerin korunmasını doğrula.
9. Farklı kullanıcıya/bina ait yedeği geri yüklemeyi dene; işlemin engellendiğini doğrula.
10. Hesap yedeğini misafir alanına, misafir yedeğini hesap alanına geri yüklemeyi dene.
11. PDF, makbuz, karar belgesi, özel belge, paylaşım ve SAF dışa aktarımını test et.
12. Android uygulama verisi temizleme, cihaz değişimi ve Keystore anahtarı kaybı durumlarının kullanıcıya açık şekilde anlatıldığını doğrula.

Gerçek cihaz testleri yapılmadan bu kaynak paketi üretim sürümü olarak kabul edilmemelidir.

## 3.4.0 regresyon testleri

- Node.js 22 ile docs dizininde test-ap33-static-audit.js, test-workspace-isolation.js, test-sync.cjs ve test-notifications.cjs çalıştırılır.
- Playwright ve Chromium ile test-onboarding.cjs, test-email.cjs ve test-guide.cjs çalıştırılır. Sistem Chromium'u kullanılıyorsa CHROMIUM_PATH ayarlanır. Ağ ve Android köprüsü taklit edilir.
- Kotlin/JVM ve Python 3 ile test-workspace-native.py geçici dosya sisteminde misafir alanının aynı dosyayı koruduğunu denetler.
- supabase/tests altındaki SQL dosyaları ayrı işlemlerde çalıştırılır ve geri alınır. Yönetici testi etkin bir platform yöneticisi gerektirir.

## Telefonda doğrulanacak işlevler

1. İnternet kapalıyken misafir kurulumu yapın ve belge ekleyin. Bağlantıyı açın ve hesap oluşturun. Dosya dizinini, YAPI numarasını ve belgenin okunabildiğini kontrol edin.
2. İki cihazda eşitleme ve eşzamanlı değişiklik uyarısını deneyin. Eşitleme sırasında bağlantıyı kesip geri açın. Aynı kayıt veya belge ikinci kez oluşmamalı.
3. Sadece deneme yapısında devir oluşturun, iptal edin ve tekrar oluşturun. İkinci hesapta devri kabul edin. Eski sahibi çevrimiçi olduğunda erişim kapanmalı. Yeni hesapta mali kayıtları ve bulut belgelerini kontrol edin.
4. Android 13 ve üzerinde bildirim iznini reddederek ve ayrı kurulumda kabul ederek deneyin. Android 8 ve üzerinde kanalı kapatıp açın. Gerçek otomatik yedeklemeden sonra küçük simgeyi, açılır görseli ve bildirime dokununca uygulamaya dönüşü kontrol edin. Sanal tarih bildirim üretmez.

5. Sistem Ayarları içinden bildirim testini çalıştırın. E-posta onayı ve şifre yenileme için farklı e-postalarda gelen en son kodu kullanın. Geçersiz kodla şifre değişmemeli.

## İki cihazda çakışma kontrolü

- Her iki telefona da çakışma ekranını içeren sürümü kurun. Ayrı bir deneme yapısında aynı hesapla eşitleyin. Başlangıç bakiyesinin ve hareketlerin aynı olduğunu doğrulayın.
- İkinci telefonu çevrimdışı bırakın. İlk telefona 3 TL, ikinciye 2 TL belgesiz gelir ekleyin. İlk kayıt buluta ulaştıktan sonra ikinci telefonu çevrimiçi yapın.
- Sistem Ayarları → Senkronizasyon → Çakışmayı incele bölümünde iki hareketi karşılaştırın. Geri ve Daha sonra seçenekleriyle çıkınca iki sürüm de korunmalı. Tekrar açın ve onay kutusunu işaretlemeden işlem yapılamadığını doğrulayın.
- İkisini birleştir seçeneğini onaylayın. Her iki cihazda da başlangıca göre 5 TL artış ve her hareketten tek kayıt olmalı. Tekrar eşitleme revizyonu artırmamalı.
- Ayrı bir denemede aynı hareketi iki farklı şekilde düzenleyin. Birleştirme sunulmamalı. Her sürüm seçimini ayrı ayrı deneyin. Yedekler klasöründeki çakışma kopyasında değiştirilen sürümü ve belgelerini kontrol edin. Klasör izni yoksa veya karşılaştırma sırasında yeni kayıt girilirse değişiklik uygulanmamalı.

## Sonraki bildirim düzenlemesi

- [ ] Soldaki genel bina simgesini aynı ölçüde APPartman logosuyla değiştirin. Android küçük simgesinin tek renkli saydam maskesini, logonun küçük boyutta okunabilirliğini ve açılır bildirimde ikinci kez görünmemesini gerçek cihazda kontrol edin.
