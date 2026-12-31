-- LMS foundation for Sure Foundation Academy
-- Supports AI-generated and teacher-uploaded materials across all school sections.

create table if not exists public.teacher_class_subjects (
  id uuid primary key default gen_random_uuid(),
  teacher_profile_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  academic_year text not null,
  created_at timestamptz not null default now(),
  unique (teacher_profile_id, class_id, subject_id, academic_year)
);

create table if not exists public.learning_materials (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  topic text not null,
  material_type text not null default 'lesson_note'
    check (material_type in ('lesson_note','worksheet','video','audio','other')),
  source_type text not null
    check (source_type in ('ai_generated','teacher_uploaded')),
  content text,
  file_path text,
  file_name text,
  mime_type text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (source_type = 'ai_generated' and content is not null)
    or (source_type = 'teacher_uploaded' and (content is not null or file_path is not null))
  )
);

create table if not exists public.lms_assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  instructions text not null,
  attachment_path text,
  due_at timestamptz,
  total_marks numeric(7,2) not null default 100 check (total_marks > 0),
  created_by uuid not null references public.profiles(id) on delete restrict,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lms_assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.lms_assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  response_text text,
  attachment_path text,
  submitted_at timestamptz not null default now(),
  marks_awarded numeric(7,2),
  teacher_feedback text,
  graded_by uuid references public.profiles(id) on delete set null,
  graded_at timestamptz,
  unique (assignment_id, student_id),
  check (marks_awarded is null or marks_awarded >= 0)
);

create table if not exists public.lms_quizzes (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  instructions text,
  duration_minutes integer check (duration_minutes is null or duration_minutes > 0),
  available_from timestamptz,
  available_until timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.lms_quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.lms_quizzes(id) on delete cascade,
  question_text text not null,
  question_type text not null default 'multiple_choice'
    check (question_type in ('multiple_choice','true_false','short_answer')),
  options jsonb not null default '[]'::jsonb,
  marks numeric(7,2) not null default 1 check (marks > 0),
  sort_order integer not null default 0
);

create table if not exists public.lms_quiz_answer_keys (
  question_id uuid primary key references public.lms_quiz_questions(id) on delete cascade,
  correct_answer text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.lms_quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.lms_quizzes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  score numeric(7,2),
  total_marks numeric(7,2),
  unique (quiz_id, student_id)
);

create table if not exists public.lms_quiz_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.lms_quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.lms_quiz_questions(id) on delete cascade,
  answer_text text,
  is_correct boolean,
  marks_awarded numeric(7,2),
  unique (attempt_id, question_id)
);

create or replace function public.can_teach_class(target_class uuid, target_subject uuid default null)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_admin()
  or exists (
    select 1 from public.teacher_class_subjects t
    where t.teacher_profile_id = auth.uid()
      and t.class_id = target_class
      and (target_subject is null or t.subject_id = target_subject)
  );
$$;

create or replace function public.can_access_class(target_class uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_admin()
  or exists (
    select 1 from public.teacher_class_subjects t
    where t.teacher_profile_id = auth.uid() and t.class_id = target_class
  )
  or exists (
    select 1 from public.students s
    where s.class_id = target_class and s.profile_id = auth.uid() and s.status = 'Active'
  );
$$;

alter table public.teacher_class_subjects enable row level security;
alter table public.learning_materials enable row level security;
alter table public.lms_assignments enable row level security;
alter table public.lms_assignment_submissions enable row level security;
alter table public.lms_quizzes enable row level security;
alter table public.lms_quiz_questions enable row level security;
alter table public.lms_quiz_answer_keys enable row level security;
alter table public.lms_quiz_attempts enable row level security;
alter table public.lms_quiz_answers enable row level security;

drop policy if exists "LMS staff and students read teaching assignments" on public.teacher_class_subjects;
create policy "LMS staff and students read teaching assignments"
on public.teacher_class_subjects for select to authenticated
using (public.is_staff() or teacher_profile_id = auth.uid());

drop policy if exists "LMS admins manage teaching assignments" on public.teacher_class_subjects;
create policy "LMS admins manage teaching assignments"
on public.teacher_class_subjects for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "LMS read published class materials" on public.learning_materials;
create policy "LMS read published class materials"
on public.learning_materials for select to authenticated
using (public.can_access_class(class_id) and (is_published or public.can_teach_class(class_id, subject_id)));

drop policy if exists "LMS teachers manage own class materials" on public.learning_materials;
create policy "LMS teachers manage own class materials"
on public.learning_materials for all to authenticated
using (public.can_teach_class(class_id, subject_id))
with check (public.can_teach_class(class_id, subject_id) and created_by = auth.uid());

drop policy if exists "LMS read published class assignments" on public.lms_assignments;
create policy "LMS read published class assignments"
on public.lms_assignments for select to authenticated
using (public.can_access_class(class_id) and (is_published or public.can_teach_class(class_id, subject_id)));

drop policy if exists "LMS teachers manage own class assignments" on public.lms_assignments;
create policy "LMS teachers manage own class assignments"
on public.lms_assignments for all to authenticated
using (public.can_teach_class(class_id, subject_id))
with check (public.can_teach_class(class_id, subject_id) and created_by = auth.uid());

drop policy if exists "LMS students read own submissions" on public.lms_assignment_submissions;
create policy "LMS students read own submissions"
on public.lms_assignment_submissions for select to authenticated
using (public.can_access_student(student_id));

drop policy if exists "LMS students submit own work" on public.lms_assignment_submissions;
create policy "LMS students submit own work"
on public.lms_assignment_submissions for insert to authenticated
with check (
  public.can_access_student(student_id)
  and exists (
    select 1 from public.lms_assignments a
    join public.students s on s.id = student_id
    where a.id = assignment_id and a.class_id = s.class_id and a.is_published
  )
);

drop policy if exists "LMS students update own ungraded submission" on public.lms_assignment_submissions;
create policy "LMS students update own ungraded submission"
on public.lms_assignment_submissions for update to authenticated
using (public.can_access_student(student_id) and graded_at is null)
with check (public.can_access_student(student_id) and graded_at is null);

drop policy if exists "LMS teachers read and grade class submissions" on public.lms_assignment_submissions;
create policy "LMS teachers read and grade class submissions"
on public.lms_assignment_submissions for all to authenticated
using (
  exists (select 1 from public.lms_assignments a
    where a.id = assignment_id and public.can_teach_class(a.class_id, a.subject_id))
)
with check (
  exists (select 1 from public.lms_assignments a
    where a.id = assignment_id and public.can_teach_class(a.class_id, a.subject_id))
);

drop policy if exists "LMS read published class quizzes" on public.lms_quizzes;
create policy "LMS read published class quizzes"
on public.lms_quizzes for select to authenticated
using (public.can_access_class(class_id) and (is_published or public.can_teach_class(class_id, subject_id)));

drop policy if exists "LMS teachers manage own class quizzes" on public.lms_quizzes;
create policy "LMS teachers manage own class quizzes"
on public.lms_quizzes for all to authenticated
using (public.can_teach_class(class_id, subject_id))
with check (public.can_teach_class(class_id, subject_id) and created_by = auth.uid());

drop policy if exists "LMS read quiz questions" on public.lms_quiz_questions;
create policy "LMS read quiz questions"
on public.lms_quiz_questions for select to authenticated
using (
  exists (select 1 from public.lms_quizzes q
    where q.id = quiz_id and public.can_access_class(q.class_id)
      and (q.is_published or public.can_teach_class(q.class_id, q.subject_id)))
);

drop policy if exists "LMS teachers manage quiz questions" on public.lms_quiz_questions;
create policy "LMS teachers manage quiz questions"
on public.lms_quiz_questions for all to authenticated
using (
  exists (select 1 from public.lms_quizzes q
    where q.id = quiz_id and public.can_teach_class(q.class_id, q.subject_id))
)
with check (
  exists (select 1 from public.lms_quizzes q
    where q.id = quiz_id and public.can_teach_class(q.class_id, q.subject_id))
);

drop policy if exists "LMS teachers manage quiz answer keys" on public.lms_quiz_answer_keys;
create policy "LMS teachers manage quiz answer keys"
on public.lms_quiz_answer_keys for all to authenticated
using (
  exists (select 1 from public.lms_quiz_questions qq
    join public.lms_quizzes q on q.id = qq.quiz_id
    where qq.id = question_id and public.can_teach_class(q.class_id, q.subject_id))
)
with check (
  exists (select 1 from public.lms_quiz_questions qq
    join public.lms_quizzes q on q.id = qq.quiz_id
    where qq.id = question_id and public.can_teach_class(q.class_id, q.subject_id))
);

drop policy if exists "LMS students read own quiz attempts" on public.lms_quiz_attempts;
create policy "LMS students read own quiz attempts"
on public.lms_quiz_attempts for select to authenticated
using (public.can_access_student(student_id));

drop policy if exists "LMS students start own quiz attempts" on public.lms_quiz_attempts;
create policy "LMS students start own quiz attempts"
on public.lms_quiz_attempts for insert to authenticated
with check (
  public.can_access_student(student_id)
  and exists (select 1 from public.lms_quizzes q
    join public.students s on s.id = student_id
    where q.id = quiz_id and q.class_id = s.class_id and q.is_published)
);

drop policy if exists "LMS students read and save own quiz answers" on public.lms_quiz_answers;
create policy "LMS students read and save own quiz answers"
on public.lms_quiz_answers for all to authenticated
using (
  exists (select 1 from public.lms_quiz_attempts a
    where a.id = attempt_id and public.can_access_student(a.student_id))
)
with check (
  exists (select 1 from public.lms_quiz_attempts a
    join public.lms_quiz_questions qq on qq.id = question_id and qq.quiz_id = a.quiz_id
    where a.id = attempt_id and public.can_access_student(a.student_id))
);

grant select, insert, update, delete on public.teacher_class_subjects,
  public.learning_materials, public.lms_assignments,
  public.lms_assignment_submissions, public.lms_quizzes,
  public.lms_quiz_questions, public.lms_quiz_answer_keys, public.lms_quiz_attempts,
  public.lms_quiz_answers to authenticated;
