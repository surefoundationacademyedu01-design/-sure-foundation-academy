-- Allow assigned teachers to upload and remove their own LMS material files.
-- The learning_materials table policy separately verifies the exact class/subject assignment.
drop policy if exists "LMS assigned teachers upload materials" on storage.objects;
create policy "LMS assigned teachers upload materials"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'lms-materials'
  and (storage.foldername(name))[1] = auth.uid()::text
  and (
    public.is_admin()
    or exists (
      select 1 from public.teacher_class_subjects t
      where t.teacher_profile_id = auth.uid()
    )
  )
);

drop policy if exists "LMS teachers delete own uploaded material files" on storage.objects;
create policy "LMS teachers delete own uploaded material files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'lms-materials'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (
    select 1 from public.teacher_class_subjects t
    where t.teacher_profile_id = auth.uid()
  )
);
