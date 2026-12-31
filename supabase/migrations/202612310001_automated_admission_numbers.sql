-- Automated, section-specific admission numbers for Sure Foundation Academy.
create table if not exists public.admission_number_counters (
  school_level text not null check (school_level in ('Nursery','Primary','Junior Secondary')),
  admission_year integer not null,
  last_number bigint not null default 0,
  primary key (school_level, admission_year)
);

-- Keep existing admission numbers unchanged and seed counters from numbers already in use.
insert into public.admission_number_counters (school_level, admission_year, last_number)
select
  case
    when admission_number like 'SFA/NUR/%' then 'Nursery'
    when admission_number like 'SFA/PRI/%' then 'Primary'
    when admission_number like 'SFA/JSS/%' then 'Junior Secondary'
  end,
  split_part(admission_number, '/', 3)::integer,
  max(split_part(admission_number, '/', 4)::bigint)
from public.students
where admission_number ~ '^SFA/(NUR|PRI|JSS)/[0-9]{4}/[0-9]+$'
group by 1, 2
on conflict (school_level, admission_year)
do update set last_number = greatest(public.admission_number_counters.last_number, excluded.last_number);

create or replace function public.generate_student_admission_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_level text;
  v_code text;
  v_year integer;
  v_next bigint;
begin
  if new.admission_number is not null and btrim(new.admission_number) <> '' then
    return new;
  end if;

  if new.class_id is null then
    raise exception 'Select the student''s class before generating an admission number.';
  end if;

  select level into v_level from public.classes where id = new.class_id;
  if v_level is null then
    raise exception 'The selected class does not have a valid school level.';
  end if;

  v_code := case v_level
    when 'Nursery' then 'NUR'
    when 'Primary' then 'PRI'
    when 'Junior Secondary' then 'JSS'
  end;
  v_year := extract(year from coalesce(new.admission_date, current_date))::integer;

  insert into public.admission_number_counters (school_level, admission_year, last_number)
  values (v_level, v_year, 1)
  on conflict (school_level, admission_year)
  do update set last_number = public.admission_number_counters.last_number + 1
  returning last_number into v_next;

  new.admission_number := 'SFA/' || v_code || '/' || v_year::text || '/' || lpad(v_next::text, 4, '0');
  return new;
end;
$$;

drop trigger if exists set_student_admission_number on public.students;
create trigger set_student_admission_number
before insert on public.students
for each row execute function public.generate_student_admission_number();

grant select, insert, update on public.admission_number_counters to authenticated;
alter table public.admission_number_counters enable row level security;
drop policy if exists "admin reads admission counters" on public.admission_number_counters;
create policy "admin reads admission counters" on public.admission_number_counters
for select to authenticated using (public.is_admin());
