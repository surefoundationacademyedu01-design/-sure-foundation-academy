-- Student passport photograph support for Sure Foundation Academy.
-- Student photos are kept in a private bucket and served using short-lived signed URLs.
alter table public.students add column if not exists passport_photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-passports', 'student-passports', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Admins read student passport photos" on storage.objects;
create policy "Admins read student passport photos" on storage.objects
for select to authenticated using (bucket_id = 'student-passports' and public.is_admin());

drop policy if exists "Admins upload student passport photos" on storage.objects;
create policy "Admins upload student passport photos" on storage.objects
for insert to authenticated with check (bucket_id = 'student-passports' and public.is_admin());

drop policy if exists "Admins update student passport photos" on storage.objects;
create policy "Admins update student passport photos" on storage.objects
for update to authenticated using (bucket_id = 'student-passports' and public.is_admin())
with check (bucket_id = 'student-passports' and public.is_admin());

drop policy if exists "Admins delete student passport photos" on storage.objects;
create policy "Admins delete student passport photos" on storage.objects
for delete to authenticated using (bucket_id = 'student-passports' and public.is_admin());
