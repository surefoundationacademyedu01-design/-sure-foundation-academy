-- Allow school administrators to review submitted quiz attempts and scores.
-- Student access remains restricted by the existing own-attempt policy.
drop policy if exists "LMS admins read quiz attempts" on public.lms_quiz_attempts;
create policy "LMS admins read quiz attempts"
on public.lms_quiz_attempts
for select
to authenticated
using (public.is_admin());
