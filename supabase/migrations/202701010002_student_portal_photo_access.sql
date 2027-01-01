-- Allow each authenticated student to view only their own private passport photograph.
-- Administrators retain access through the existing admin policy.
drop policy if exists "Students read own passport photo" on storage.objects;
create policy "Students read own passport photo"
on storage.objects for select to authenticated
using (
  bucket_id = 'student-passports'
  and exists (
    select 1
    from public.students s
    where s.profile_id = auth.uid()
      and s.passport_photo_path = name
      and s.status = 'Active'
  )
);
