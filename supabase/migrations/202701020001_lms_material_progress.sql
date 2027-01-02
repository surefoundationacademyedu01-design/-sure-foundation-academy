-- Track student engagement with learning materials and teacher appraisals.
create table if not exists public.lms_material_engagements (
 id uuid primary key default gen_random_uuid(),
 material_id uuid not null references public.learning_materials(id) on delete cascade,
 student_id uuid not null references public.students(id) on delete cascade,
 first_opened_at timestamptz not null default now(),
 last_opened_at timestamptz not null default now(),
 open_count integer not null default 1 check (open_count > 0),
 completed_at timestamptz,
 unique(material_id, student_id)
);
create table if not exists public.lms_material_appraisals (
 id uuid primary key default gen_random_uuid(),
 material_id uuid not null references public.learning_materials(id) on delete cascade,
 student_id uuid not null references public.students(id) on delete cascade,
 teacher_profile_id uuid not null references public.profiles(id) on delete cascade,
 progress_status text not null default 'good' check (progress_status in ('excellent','good','needs_support')),
 comment text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(material_id, student_id, teacher_profile_id)
);
alter table public.lms_material_engagements enable row level security;
alter table public.lms_material_appraisals enable row level security;
drop policy if exists "Students track own material engagement" on public.lms_material_engagements;
create policy "Students track own material engagement" on public.lms_material_engagements for select to authenticated using (public.can_access_student(student_id));
drop policy if exists "Students insert own material engagement" on public.lms_material_engagements;
create policy "Students insert own material engagement" on public.lms_material_engagements for insert to authenticated with check (
 public.can_access_student(student_id) and exists (
  select 1 from public.students s join public.learning_materials m on m.id=material_id
  where s.id=student_id and s.class_id=m.class_id and m.is_published
 )
);
drop policy if exists "Students update own material engagement" on public.lms_material_engagements;
create policy "Students update own material engagement" on public.lms_material_engagements for update to authenticated using (public.can_access_student(student_id)) with check (public.can_access_student(student_id));
drop policy if exists "Assigned teachers read class engagement" on public.lms_material_engagements;
create policy "Assigned teachers read class engagement" on public.lms_material_engagements for select to authenticated using (
 exists(select 1 from public.learning_materials m where m.id=material_id and public.can_teach_class(m.class_id,m.subject_id))
);
drop policy if exists "Admins read all material engagement" on public.lms_material_engagements;
create policy "Admins read all material engagement" on public.lms_material_engagements for select to authenticated using (public.is_admin());
drop policy if exists "Students read own material appraisals" on public.lms_material_appraisals;
create policy "Students read own material appraisals" on public.lms_material_appraisals for select to authenticated using (public.can_access_student(student_id));
drop policy if exists "Assigned teachers manage material appraisals" on public.lms_material_appraisals;
create policy "Assigned teachers manage material appraisals" on public.lms_material_appraisals for all to authenticated using (
 teacher_profile_id=auth.uid() and exists(select 1 from public.learning_materials m where m.id=material_id and public.can_teach_class(m.class_id,m.subject_id))
) with check (
 teacher_profile_id=auth.uid() and exists(select 1 from public.learning_materials m where m.id=material_id and public.can_teach_class(m.class_id,m.subject_id))
);
drop policy if exists "Admins read material appraisals" on public.lms_material_appraisals;
create policy "Admins read material appraisals" on public.lms_material_appraisals for select to authenticated using (public.is_admin());
grant select,insert,update on public.lms_material_engagements to authenticated;
grant select,insert,update,delete on public.lms_material_appraisals to authenticated;
