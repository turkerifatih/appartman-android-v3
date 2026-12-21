# APPartman 3.3.0 – Android mimarisi

## Çalışma alanı ilkeleri
- Uygulama açılışında native çalışma alanı kilitli başlar.
- WebView yerel verileri yalnızca native tarafta etkin çalışma alanı ile eşleştiğinde okuyabilir.
- Hesap alanı Supabase Auth kullanıcı kimliği + RLS ile doğrulanmış bina üyeliği sonucunda etkinleşir.
- Üyeliği henüz bulunmayan yeni kullanıcı için yalnızca ilk kurulum bilgilerini tutan geçici `setup` alanı kullanılır. Native belge/yedek işlemleri bina üyeliği doğrulanana kadar kapalıdır.
- Misafir alanı kurulum ve hesap alanlarından ayrıdır.
- Eski 3.2.x ortak verileri otomatik aktarılmaz veya silinmez.

## Native bileşenler
| Bileşen | Sorumluluk |
|---|---|
| `MainActivity.kt` | WebView, JS facade, geri tuşu, PDF üretimi |
| `AppBridge.kt` | Kimlik doğrulama çağrıları, çalışma alanı kontrolü, dosya API'leri |
| `WorkspaceManager.kt` | Kullanıcı+bina klasörleri ve Keystore AES-256-GCM |
| `SessionVerifier.kt` | Auth kullanıcı kimliği, bina üyeliği ve aktif bina doğrulaması |
| `BackupManager.kt` | Özel belge/yedek, SAF dışa aktarma, yedek sahipliği |

## JavaScript API
| API | İşlev |
|---|---|
| `isActiveWorkspace` | Başlangıçta native kimlik ile HTML aday kimliğini eşleştirir |
| `verifyAccountWorkspace` | Supabase token ve bina üyeliğini native doğrular |
| `activatePendingSetup` | Yalnızca ilk kurulum bilgileri için geçici HTML alanını açar |
| `activateGuestWorkspace` | Kurulum/hesap alanından ayrı misafir alanını etkinleştirir |
| `lockWorkspace` | Etkin alanı kilitler; dosyaları silmez |
| `validateBackupWorkspace` | Yedek kullanıcı+bina sahipliğini native kontrol eder |

## Dosya yerleşimi
- Özel uygulama dosyaları `filesDir/workspaces_v1` altında kullanıcı+bina veya misafir kimliğine göre ayrılır.
- SAF ile dışa aktarılan dosyalar, seçilen kök altında `Hesaplar` veya `Misafir` dizinlerine ayrılır.
- Uygulama içi özel belgeler ve yedekler Keystore anahtarıyla şifrelenir. SAF dışa aktarımları şifreli değildir.
- Paylaşım önbelleği çalışma alanı bazında ayrılır ve hesap değişiminde temizlenmeye çalışılır.

## Güvenlik sınırları
- JavaScript'ten gelen kullanıcı UUID'si yetkilendirme kanıtı kabul edilmez; native doğrulama kimliği Supabase Auth yanıtından alır ve JS aday kimliğiyle karşılaştırır.
- Ağ kesintisi/5xx durumları oturumu veya veriyi silmez. Çevrimdışı geri dönüş yalnızca daha önce native doğrulanmış aynı kullanıcı+bina ve aynı access-token özetiyle mümkündür.
- Yedek sahipliği geri yüklemenin son kayıt sınırında yeniden kontrol edilir.
