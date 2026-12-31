-- Automatically assign unique subject codes by school level.
create table if not exists public.subject_code_counters (
  level text primary key check (level in ('Nursery','Primary','Junior Secondary')),
  last_number integer not null default 0
);

insert into public.subject_code_counters(level, last_number)
values ('Nursery',0),('Primary',0),('Junior Secondary',0)
on conflict (level) do nothing;

create or replace function public.assign_subject_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  prefix text;
  next_number integer;
begin
  if new.level = 'Nursery' then
    prefix := 'NUR';
  elsif new.level = 'Primary' then
    prefix := 'PRI';
  elsif new.level = 'Junior Secondary' then
    prefix := 'JSS';
  else
    raise exception 'Invalid subject school level: %', new.level;
  end if;

  if tg_op = 'INSERT'
     or new.level is distinct from old.level
     or nullif(trim(coalesce(new.code,'')), '') is null then
    insert into public.subject_code_counters(level, last_number)
    values (new.level, 0)
    on conflict (level) do nothing;

    update public.subject_code_counters
       set last_number = last_number + 1
     where level = new.level
     returning last_number into next_number;

    new.code := prefix || '-' || lpad(next_number::text, 3, '0');
  end if;

  return new;
end;
$$;

drop trigger if exists set_automatic_subject_code on public.subjects;
create trigger set_automatic_subject_code
before insert or update of level, code on public.subjects
for each row execute function public.assign_subject_code();

-- Replace existing manually entered codes without deleting any subjects.
update public.subjects set code = null;

create unique index if not exists subjects_code_unique
  on public.subjects(code);

alter table public.subject_code_counters enable row level security;
