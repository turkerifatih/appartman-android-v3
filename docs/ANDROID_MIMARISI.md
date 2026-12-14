# APPartman V3 – Android mimarisi

## İlkeler
- Yerel HTML yalnızca `file:///android_asset/index.html` üzerinden açılır.
- JavaScript köprüsü dar kapsamlıdır; genel dosya sistemi erişimi vermez.
- Kullanıcı klasör erişimini Storage Access Framework (SAF) üzerinden verir.
- Özel kurtarma yedekleri `filesDir/recovery-backups` altında tutulur.
- Kullanıcıya görünen dosyalar seçilen `APPartman/Yedekler` ve `APPartman/Makbuzlar` altında tutulur.
- Debug ve release applicationId ayrıdır.

## JavaScript API
| API | Durum |
|---|---|
| `isAndroid`, `hasBackupFolderAccess`, `chooseBackupFolder` | İskelet hazır |
| `saveBackup`, `publishBackup`, `listBackups`, `readBackup` | Temel JSON yedek işlemleri |
| `saveReceipt` | SAF makbuz yazımı |
| `shareDataUrl`, `openDocumentAndView`, `copyText` | Temel yerel entegrasyon |
| `saveSvgPdfAndOpen` | Bilinçli olarak beklemede |

## Eksik belge deposu entegrasyonu
HTML'nin çağırabildiği `__APPartmanExternalizeDocuments`, `__APPartmanReadDocument`, `__APPartmanCreateBackupDocuments`, `__APPartmanRestoreBackupDocuments` fonksiyonları henüz native katmana bağlanmamıştır. Büyük belgeli yedekler için bu entegrasyon tamamlanmadan Android yedekleme sistemi tamamlanmış sayılmaz.

## Geri tuşu
Android geri tuşu `window.__appBack()` çağırır. HTML `1` döndürürse olayı işler; aksi halde Activity kapanır. Ana ekrandaki çift basış kuralı HTML'de kalır.
