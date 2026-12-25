# APPartman — Sürüm ve Geliştirme Günlüğü

Bu belge, kullanıma yönelik sürümlerin başlıca değişikliklerini kaydeder. Ara HTML önizlemeleri, deneme yamaları ve tekil commit'ler ayrı sürüm değildir. Geçmiş sürümler doğrulanabilen GitHub dalları ve proje kayıtlarına dayanır; eksik geçmiş için sürüm veya yayın tarihi tahmin edilmez.

## 3.4.0 — TEST hazırlığı (25.12.2026)

- Yerel yapı UUID'si, bulut yapı kimliği ve belge kimlikleri eşleştirildi; farklı hesap ve yapıların çalışma alanları ayrıldı.
- Çevrimdışı kullanımda anonim Supabase hesabı oluşturulmaz. Hesap oluşturulduğunda yerel yapı ve veriler buluta aktarılabilir.
- E-posta kodu, şifre yenileme ve yedi günlük doğrulama süreci; doğrulanmamış hesap için erişim kontrolü.
- Revizyon temelli iki yönlü eşitleme, çakışma inceleme, uygun hareketleri birleştirme, kesinti ve tekrar deneme.
- Veri ve yetki devri: tam eşitleme, şifre doğrulaması, tek kullanımlık 48 saatlik iptal edilebilir kod; kabul edilince eski sahip erişiminin kaldırılması.
- Android yerel bildirimleri, bildirim merkezi ve FCM bildirim sinyali altyapısı.
- Oturumu Kapat, Uygulamayı Sıfırla ve Hesabı Sil işlemleri birbirinden ayrıldı. Hesap silmede şifre ve açık onay, yapı sahipliği kontrolü, sunucu makbuzu ve kesinti sonrası devam mekanizması.
- Kullanım Kılavuzu ve Yardım Merkezi metinleri güncellendi; tasarım ve görseller korundu. Supabase ve depo test kalıntıları temizlendi.
- **Durum:** Kaynak ve veritabanı testleri; APK derleme ve Android cihaz kabul testi bekliyor. Gerçek Storage dosyasıyla uçtan uca silme ve devredilmiş belge testi henüz tamamlanmadı.

## 3.3.1 — Hesap ve adres TEST
- Giriş, kayıt ve çevrimdışı kurulum akışları düzenlendi.
- Manuel adres girişi, apartman/site seçimi, iki yapı sınırı ve yapı kimliği eşleşmesi geliştirildi.
- Sistem yöneticisi için yapıların salt okunur incelenmesi; hesap ve menü ekranı iyileştirmeleri.
- Kaynak: [3.3.1-auth-adres-duzeltme](https://github.com/turkerifatih/appartman-android-v3/tree/3.3.1-auth-adres-duzeltme).

## 3.3.0 — İlk Supabase TEST
- Supabase kimlik doğrulama, yapı kayıtları, üyelik ve bulut veri altyapısı uygulamaya eklendi.
- İlk açılış, yapı/yönetici bilgileri ve yerel kullanım akışı bulut entegrasyonu için hazırlandı.
- Kaynak: [3.3.0-supabase-test](https://github.com/turkerifatih/appartman-android-v3/tree/3.3.0-supabase-test).

## 3.2.3 — Kararlılık TEST
- Makbuz mükerrerliği, muafiyet ve iptal etiketleri, hesap hareketlerinde gecikme tazminatı ve toplam borç gösterimi düzeltildi.
- Borç ve plan kartlarının görünümü eşitlendi. Kararlılık senaryoları için test rehberi hazırlandı.
- Kaynak: [3.2.3-test](https://github.com/turkerifatih/appartman-android-v3/tree/3.2.3-test).

## 3.2.0 — Muhasebe ve dosya işlemleri TEST
- Yerel apartman yönetimi, borçlandırma, tahsilat, muafiyet, gecikme tazminatı ve rapor akışları geliştirildi.
- Android yerel belge arşivi, PDF/makbuz çıktıları, yedekleme ve geri yükleme işlevleri üzerinde çalışıldı.
- Kaynak: [3.2.0](https://github.com/turkerifatih/appartman-android-v3/tree/3.2.0).

## 3.1.1 — Android uygulama düzenlemeleri
- Uygulama ekranları ve Android manifesti güncellendi; başlatıcı simgeleri ve renk kaynakları eklendi.
- APK imzalama yapılandırması ve derleme iş akışı geliştirildi.
- Kaynak: [3.1.1](https://github.com/turkerifatih/appartman-android-v3/tree/3.1.1).

## 3.1.0 — Android V3 temel sürümü
- Android WebView tabanlı uygulama, TEST paket kimliği ve derleme yapılandırması.
- Kaynak: [3.1.0](https://github.com/turkerifatih/appartman-android-v3/tree/3.1.0).
