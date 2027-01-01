-- Student portal account support.
-- Student passwords are generated and managed by a server-side Edge Function.
-- Never store temporary or permanent passwords in this database.

alter table public.profiles
  add column if not exists must_change_password boolean not null default false;

alter table public.students
  add column if not exists login_created_at timestamptz;

create index if not exists students_profile_id_idx
  on public.students(profile_id);

comment on column public.profiles.must_change_password is
  'When true, the student must set a new password before using the portal.';
comment on column public.students.login_created_at is
  'Timestamp when the student login account was provisioned by an administrator.';
