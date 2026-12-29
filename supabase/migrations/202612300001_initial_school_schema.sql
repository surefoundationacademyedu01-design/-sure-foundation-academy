-- Sure Foundation Academy initial schema
create extension if not exists pgcrypto;

do $$ begin
  create type public.app_role as enum ('admin','teacher','parent','student');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text not null default '',
  role public.app_role not null default 'student',
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  level text not null check (level in ('Nursery','Primary','Junior Secondary')),
  section text,
  academic_year text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text,
  level text not null check (level in ('Nursery','Primary','Junior Secondary')),
  unique(name, level)
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  admission_number text not null unique,
  profile_id uuid unique references public.profiles(id) on delete set null,
  first_name text not null,
  middle_name text,
  last_name text not null,
  date_of_birth date,
  gender text check (gender in ('Male','Female','Other')),
  class_id uuid references public.classes(id) on delete set null,
  admission_date date not null default current_date,
  status text not null default 'Active' check (status in ('Active','Graduated','Withdrawn','Suspended')),
  address text,
  created_at timestamptz not null default now()
);

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  staff_number text unique,
  job_title text not null default 'Teacher',
  employment_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.student_guardians (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  guardian_profile_id uuid not null references public.profiles(id) on delete cascade,
  relationship text,
  is_primary boolean not null default false,
  unique(student_id, guardian_profile_id)
);

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  term text not null check (term in ('First Term','Second Term','Third Term')),
  academic_year text not null,
  created_at timestamptz not null default now(),
  unique(class_id, subject_id, term, academic_year)
);

create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  first_ca numeric(5,2) not null default 0 check (first_ca between 0 and 20),
  second_ca numeric(5,2) not null default 0 check (second_ca between 0 and 20),
  examination numeric(5,2) not null default 0 check (examination between 0 and 60),
  remarks text,
  entered_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique(assessment_id, student_id)
);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  attendance_date date not null,
  status text not null check (status in ('Present','Absent','Late','Excused')),
  recorded_by uuid references public.profiles(id) on delete set null,
  unique(student_id, attendance_date)
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  student_id uuid not null references public.students(id) on delete restrict,
  term text not null,
  academic_year text not null,
  description text not null,
  amount_due numeric(12,2) not null check (amount_due >= 0),
  due_date date,
  status text not null default 'Unpaid' check (status in ('Unpaid','Partially Paid','Paid','Cancelled')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete restrict,
  amount_paid numeric(12,2) not null check (amount_paid > 0),
  payment_method text not null,
  payment_reference text,
  payment_date date not null default current_date,
  received_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Profile is created on sign-up. Only the specified school administrator email
-- receives the admin role; all other new accounts default to student until
-- an administrator assigns the appropriate role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case when lower(coalesce(new.email,'')) = 'spako2009@gmail.com'
      then 'admin'::public.app_role else 'student'::public.app_role end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin' and is_active); $$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles where id = auth.uid() and role in ('admin','teacher') and is_active); $$;

create or replace function public.can_access_student(target_student uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select public.is_staff()
  or exists(select 1 from public.students s where s.id = target_student and s.profile_id = auth.uid())
  or exists(select 1 from public.student_guardians g where g.student_id = target_student and g.guardian_profile_id = auth.uid());
$$;

alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.subjects enable row level security;
alter table public.students enable row level security;
alter table public.staff enable row level security;
alter table public.student_guardians enable row level security;
alter table public.assessments enable row level security;
alter table public.scores enable row level security;
alter table public.attendance enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;

drop policy if exists "profiles read own or admin" on public.profiles;
create policy "profiles read own or admin" on public.profiles for select to authenticated
using (id = auth.uid() or public.is_admin());

drop policy if exists "admin manages profiles" on public.profiles;
create policy "admin manages profiles" on public.profiles for update to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read classes" on public.classes;
create policy "authenticated read classes" on public.classes for select to authenticated using (true);
drop policy if exists "admin manages classes" on public.classes;
create policy "admin manages classes" on public.classes for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read subjects" on public.subjects;
create policy "authenticated read subjects" on public.subjects for select to authenticated using (true);
drop policy if exists "admin manages subjects" on public.subjects;
create policy "admin manages subjects" on public.subjects for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "staff or linked student read students" on public.students;
create policy "staff or linked student read students" on public.students for select to authenticated using (public.can_access_student(id));
drop policy if exists "admin manages students" on public.students;
create policy "admin manages students" on public.students for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "staff read staff" on public.staff;
create policy "staff read staff" on public.staff for select to authenticated using (public.is_staff());
drop policy if exists "admin manages staff" on public.staff;
create policy "admin manages staff" on public.staff for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "guardians read own links or staff" on public.student_guardians;
create policy "guardians read own links or staff" on public.student_guardians for select to authenticated
using (guardian_profile_id = auth.uid() or public.is_staff());
drop policy if exists "admin manages guardian links" on public.student_guardians;
create policy "admin manages guardian links" on public.student_guardians for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read assessments" on public.assessments;
create policy "authenticated read assessments" on public.assessments for select to authenticated using (true);
drop policy if exists "staff manages assessments" on public.assessments;
create policy "staff manages assessments" on public.assessments for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "users read permitted scores" on public.scores;
create policy "users read permitted scores" on public.scores for select to authenticated
using (public.can_access_student(student_id));
drop policy if exists "staff manages scores" on public.scores;
create policy "staff manages scores" on public.scores for all to authenticated
using (public.is_staff()) with check (public.is_staff());

drop policy if exists "users read permitted attendance" on public.attendance;
create policy "users read permitted attendance" on public.attendance for select to authenticated
using (public.can_access_student(student_id));
drop policy if exists "staff manages attendance" on public.attendance;
create policy "staff manages attendance" on public.attendance for all to authenticated
using (public.is_staff()) with check (public.is_staff());

drop policy if exists "users read permitted invoices" on public.invoices;
create policy "users read permitted invoices" on public.invoices for select to authenticated
using (public.can_access_student(student_id));
drop policy if exists "admin manages invoices" on public.invoices;
create policy "admin manages invoices" on public.invoices for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "users read permitted payments" on public.payments;
create policy "users read permitted payments" on public.payments for select to authenticated
using (exists(select 1 from public.invoices i where i.id = invoice_id and public.can_access_student(i.student_id)));
drop policy if exists "admin manages payments" on public.payments;
create policy "admin manages payments" on public.payments for all to authenticated
using (public.is_admin()) with check (public.is_admin());

grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.classes, public.subjects, public.students,
  public.staff, public.student_guardians, public.assessments, public.scores,
  public.attendance, public.invoices, public.payments to authenticated;
