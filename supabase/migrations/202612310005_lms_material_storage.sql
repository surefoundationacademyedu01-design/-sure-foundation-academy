-- Private storage for LMS learning materials.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lms-materials',
  'lms-materials',
  false,
  52428800,
  array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','image/jpeg','image/png','image/webp','video/mp4','audio/mpeg','audio/mp4']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "LMS assigned teachers upload materials" on storage.objects;
create policy "LMS assigned teachers upload materials"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'lms-materials'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_admin()
);

drop policy if exists "LMS staff read materials files" on storage.objects;
create policy "LMS staff read materials files"
on storage.objects for select to authenticated
using (
  bucket_id = 'lms-materials'
  and (
    public.is_admin()
    or exists (
      select 1 from public.learning_materials lm
      where lm.file_path = name
        and ((lm.is_published and public.can_access_class(lm.class_id)) or public.can_teach_class(lm.class_id, lm.subject_id))
    )
  )
);

drop policy if exists "LMS admins update materials files" on storage.objects;
create policy "LMS admins update materials files"
on storage.objects for update to authenticated
using (bucket_id = 'lms-materials' and public.is_admin())
with check (bucket_id = 'lms-materials' and public.is_admin());

drop policy if exists "LMS admins delete materials files" on storage.objects;
create policy "LMS admins delete materials files"
on storage.objects for delete to authenticated
using (bucket_id = 'lms-materials' and public.is_admin());
