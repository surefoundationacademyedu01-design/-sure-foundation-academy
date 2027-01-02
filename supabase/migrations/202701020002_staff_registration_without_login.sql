-- Allow staff records to exist before a portal login is created.
ALTER TABLE public.staff
  ALTER COLUMN profile_id DROP NOT NULL;

ALTER TABLE public.staff
  DROP CONSTRAINT IF EXISTS staff_profile_id_fkey;

ALTER TABLE public.staff
  ADD CONSTRAINT staff_profile_id_fkey
  FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS full_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS phone text;

-- Populate the new staff identity fields for existing linked staff records.
UPDATE public.staff s
SET full_name = COALESCE(NULLIF(s.full_name, ''), p.full_name, ''),
    email = COALESCE(s.email, p.email),
    phone = COALESCE(s.phone, p.phone)
FROM public.profiles p
WHERE p.id = s.profile_id;

-- Keep staff numbers unique and generate them automatically when omitted.
CREATE TABLE IF NOT EXISTS public.staff_number_sequences (
  year integer PRIMARY KEY,
  last_number integer NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION public.generate_staff_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $
DECLARE
  current_year integer := EXTRACT(YEAR FROM CURRENT_DATE)::integer;
  next_number integer;
BEGIN
  IF NEW.staff_number IS NULL OR btrim(NEW.staff_number) = '' THEN
    INSERT INTO public.staff_number_sequences(year, last_number)
    VALUES (current_year, 1)
    ON CONFLICT (year)
    DO UPDATE SET last_number = public.staff_number_sequences.last_number + 1
    RETURNING last_number INTO next_number;

    NEW.staff_number := 'SFA/STAFF/' || current_year::text || '/' || lpad(next_number::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS staff_number_before_insert ON public.staff;
CREATE TRIGGER staff_number_before_insert
BEFORE INSERT ON public.staff
FOR EACH ROW
EXECUTE FUNCTION public.generate_staff_number();

ALTER TABLE public.staff_number_sequences ENABLE ROW LEVEL SECURITY;
