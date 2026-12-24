# APPartman Supabase yönetici kurulumu

## İlk platform yöneticisi

Migration'lar şema ve güvenlik kurallarını kurar. İlk platform yöneticisi hesabı, e-posta adresi doğrulandıktan sonra proje sahibi tarafından ayrıca yetkilendirilmelidir. Aşağıdaki `<ADMIN_EMAIL>` yer tutucusunu ilgili hesapla değiştirin.

```sql
update public.profiles p
set platform_role='system_admin', updated_at=now()
from auth.users u
where u.id=p.id and lower(u.email)=lower('<ADMIN_EMAIL>');

insert into public.audit_logs(actor_user_id,actor_platform_role,action,entity_type,entity_id,environment,metadata)
select u.id,'system_admin','bootstrap_role_grant','profiles',u.id::text,'test',
       jsonb_build_object('source','approved_platform_admin_setup')
from auth.users u
where lower(u.email)=lower('<ADMIN_EMAIL>');
```

## Ortam sınıflandırması

- Normal hesapların ortamı varsayılan olarak `production`.
- Sistem yöneticisi test hesabını `set_account_environment(user_id, 'test')` ile işaretleyebilir.
- Yeni yapılar, oluşturan kullanıcının `account_environment` değerini devralır.
- Mevcut yapılar `set_building_environment(building_id, 'test')` ile sınıflandırılabilir.
- Ortam değişikliği yalnızca `system_admin` yetkisiyle yapılabilir.

## Denetim kayıtları

`audit_logs` satır bazında işlem türü, aktör, rol, yapı, ortam ve değişen alan adlarını kaydeder. Finansal JSON içeriği veya kişisel alan değerleri denetim kaydına kopyalanmaz. Tabloya doğrudan INSERT/UPDATE/DELETE yetkisi verilmez; kayıtlar tetikleyicilerle eklenir.

## 3.4.0 geçişi

Mevcut Supabase projesinin migration geçmişi esas alınmıştır. İlk kurulumdaki hesap kimlikleri, e-posta adresleri ve tek seferlik yönetici atama kayıtları kaynak depoya taşınmaz. SQL dosyaları mevcut temel şemayı gerektirir.

- 20261223222122 değişmeyen veri, revizyon kontrolü ve yinelenen istekleri yönetir.
- 20261223222410 yerel yapı UUID'sini doğrular ve aynı sahip için kayıp yanıtın tekrarına izin verir.
- 20261224002605 devir kodunun özetini saklar. Üyelik ve sahiplik tek işlemde değişir.
- 20261224003520 boş UAVT tablolarını bağımlılık denetimiyle kaldırır. Fiziksel silme sonrası denetim kaydını korur.

- 20261224004226 eski yapı kayıtlarındaki doğrulanmış bulut UUID’sini veri revizyonunu artırmadan kabul eder.

- 20261224011913 sunucuda yedi günlük doğrulama süresini, OTP kanıtını ve yetki denetimini uygular. Süre doğrulamasını admin veya istemci metadatasından değiştirmek mümkün değildir.
