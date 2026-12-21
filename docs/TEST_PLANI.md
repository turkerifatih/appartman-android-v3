# APPartman 3.3.0 test planı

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
