# APPartman Supabase yönetici kurulumu

## İlk platform yöneticisi

Migration'lar şema ve güvenlik kurallarını kurar. İlk platform yöneticisi hesabı, e-posta adresi doğrulandıktan sonra proje sahibi tarafından ayrıca yetkilendirilmelidir. Aşağıdaki `<ADMIN_EMAIL>` yer tutucusunu ilgili hesapla değiştirin.

```sql
update public.profiles p
set platform_role='system_admin', account_environment='test', updated_at=now()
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
