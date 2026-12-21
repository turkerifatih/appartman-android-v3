-- Private document bucket for per-building APPartman sync.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('appartman-documents', 'appartman-documents', false, 15728640,
        array['application/pdf','image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','image/bmp','image/tiff','image/avif'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists appartman_documents_read_member on storage.objects;
create policy appartman_documents_read_member
on storage.objects for select to authenticated
using (
  bucket_id = 'appartman-documents'
  and case
    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    then public.is_building_member(((storage.foldername(name))[1])::uuid)
    else false
  end
);

drop policy if exists appartman_documents_insert_writer on storage.objects;
create policy appartman_documents_insert_writer
on storage.objects for insert to authenticated
with check (
  bucket_id = 'appartman-documents'
  and case
    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    then public.has_building_role(((storage.foldername(name))[1])::uuid, array['owner','admin','treasurer'])
    else false
  end
);

drop policy if exists appartman_documents_update_writer on storage.objects;
create policy appartman_documents_update_writer
on storage.objects for update to authenticated
using (
  bucket_id = 'appartman-documents'
  and case
    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    then public.has_building_role(((storage.foldername(name))[1])::uuid, array['owner','admin','treasurer'])
    else false
  end
)
with check (
  bucket_id = 'appartman-documents'
  and case
    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$'
    then public.has_building_role(((storage.foldername(name))[1])::uuid, array['owner','admin','treasurer'])
    else false
  end
);

drop policy if exists appartman_documents_delete_writer on storage.objects;
create policy appartman_documents_delete_writer
on storage.objects for delete to authenticated
using (
  bucket_id = 'appartman-documents'
  and case
    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    then public.has_building_role(((storage.foldername(name))[1])::uuid, array['owner','admin','treasurer'])
    else false
  end
);
