# APPartman

**Apartman ve Site Yönetim Uygulaması**

APPartman; apartman ve site yöneticilerinin günlük yönetim ve mali takip
işlemlerini tek bir Android uygulaması üzerinden düzenli, anlaşılır ve
erişilebilir biçimde yürütebilmesi amacıyla geliştirilmektedir.

------------------------------------------------------------------------

## Uygulama Kimliği

  Alan                                 Bilgi
  ------------------------------------ ---------------------------
  Uygulama adı                         APPartman
  Uygulama açıklaması                  Apartman ve Site Yönetimi
  Android paket adı (Application ID)   `com.appartman.app`
  Mevcut sürüm                         `3.2.0`
  Android versionCode                  `32000`
  Platform                             Android
  Arayüz dili                          Türkçe
  Geliştirici                          Fatih Türkeri
  Yapay zekâ destekleri                ChatGPT ve Claude
  İletişim                             turkerifatih@gmail.com

## Uygulamanın Amacı

APPartman'ın temel amacı, apartman ve site yönetiminde ihtiyaç duyulan
kayıt, takip, tahsilat, raporlama ve belge işlemlerini tek bir yerde
toplamak; yöneticilerin işlemlerini daha düzenli ve verimli yürütmesine
yardımcı olmaktır.

Uygulama, özellikle profesyonel bir yönetim yazılımına ihtiyaç duymadan
kendi apartmanını veya sitesini yöneten kişiler için pratik bir yönetim
aracı olmayı hedefler.

## Temel Hedefler

-   Apartman, site ve bağımsız bölüm bilgilerinin düzenli tutulması.
-   Malik ve ilgili kişi bilgilerinin yönetilmesi.
-   Aidat ve diğer borçların oluşturulması ve takip edilmesi.
-   Tek seferlik ve dönemsel otomatik borçlandırma işlemlerinin
    desteklenmesi.
-   Tahsilatların kaydedilmesi ve makbuz oluşturulması.
-   Gelir ve gider hareketlerinin izlenmesi.
-   Gecikme tazminatı kayıtlarının ve hesaplamalarının yönetilmesi.
-   Mali durumun raporlar ve hesap dökümleriyle görüntülenmesi.
-   Makbuz, belge ve dökümlerin düzenli şekilde saklanması.
-   Verilerin yedeklenmesi ve gerektiğinde geri yüklenebilmesi.
-   Kullanıcıların uygulamayı daha kolay öğrenebilmesi için kullanım
    kılavuzu ve yardım desteği sunulması.

## Platform ve Teknik Yapı

-   Hedef platform: Android.
-   Uygulama paketi: Android APK.
-   Google Play dağıtımı için hedef paket biçimi: Android App Bundle
    (`.aab`).
-   Android uygulama kimliği: `com.appartman.app`.
-   Proje, Android uygulaması içinde HTML/JavaScript tabanlı arayüz ve
    uygulama işlevleri kullanır.
-   Android derleme ve paketleme işlemleri Gradle üzerinden yürütülür.
-   Kaynak kodu ve derleme süreçleri GitHub deposu ve GitHub Actions
    üzerinden yönetilir.

> Android minimum sürüm, hedef SDK ve diğer derleme gereksinimleri proje
> yapılandırmasında tutulur. Google Play'e gönderim öncesinde güncel
> Play Console koşulları ayrıca kontrol edilmelidir.

## Sürüm Bilgisi ve Güncelleme Kuralı

Bu README, projenin güncel ve kesinleşmiş uygulama kimliğini gösterir.
Uygulama kimliği veya sürüm bilgileri değiştiğinde bu dosya da aynı
değişiklik kapsamında güncellenmelidir.

Özellikle aşağıdaki alanlar birbiriyle tutarlı tutulmalıdır:

1.  Uygulama adı.
2.  Android paket adı (`applicationId`).
3.  Sürüm adı (`versionName`).
4.  Sürüm kodu (`versionCode`).
5.  Geliştirici ve iletişim bilgileri.
6.  Uygulamanın kapsamı veya temel özelliklerinde yapılan kalıcı
    değişiklikler.

Yeni bir sürüm hazırlanırken `versionName` ve `versionCode` değerleri
Android proje yapılandırması, APK/AAB dosyaları, GitHub Actions iş
akışları, sürüm etiketleri ve bu README arasında kontrol edilmelidir.

**Önemli:** Google Play'de yayımlanmış bir uygulamanın güncellemesi
olarak dağıtım yapılacaksa aynı paket adı ve uyumlu uygulama imzalama
anahtarı korunmalıdır. Paket adı veya imza anahtarının değiştirilmesi
mevcut uygulamaya güncelleme yüklenmesini etkileyebilir.

## Geliştirme ve Katkı

**Geliştirici:** Fatih Türkeri\
**Yapay zekâ destekleri:** ChatGPT ve Claude\
**İletişim:** <turkerifatih@gmail.com>

ChatGPT ve Claude, geliştirme sürecinde analiz, kod inceleme, hata
ayıklama, dokümantasyon ve geliştirme desteği amacıyla kullanılan yapay
zekâ araçlarıdır. Projenin sahibi ve geliştirici sorumlusu Fatih
Türkeri'dir.

## Bilgilendirme

APPartman geliştirme süreci devam eden bir yazılım projesidir. Yeni
özellikler, hata düzeltmeleri ve iyileştirmeler test edilerek sürümlere
aktarılır. Test sürümleri nihai veya hatasız sürüm olarak
değerlendirilmemelidir.

Uygulama verilerinin düzenli yedeklenmesi önerilir. Kullanıcılar, önemli
işlemlerden önce yedeklerinin güncel olduğundan emin olmalıdır.

------------------------------------------------------------------------

**APPartman --- Sade - Düzenli - Kolay**