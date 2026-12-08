-- ADMIN ONLY: run in the Supabase SQL Editor as a trusted project owner.
-- First verify the doctor's professional registration outside this application.
-- Replace the placeholder with the exact email on the Doctor's Medimate account.
-- Never expose this SQL or a database-owner credential to browser users.

DO $verify_doctor$
DECLARE
  v_email text := lower(btrim('doctor@example.com'));
  v_doctor_id uuid;
BEGIN
  IF v_email = '' OR v_email = 'doctor@example.com' THEN
    RAISE EXCEPTION 'Replace doctor@example.com with the exact registered Doctor email.';
  END IF;

  SELECT p.id INTO v_doctor_id
  FROM public.profiles p
  JOIN public.doctor_profiles dp ON dp.doctor_user_id = p.id
  WHERE lower(p.email) = v_email
    AND p.role = 'doctor'
    AND nullif(btrim(dp.registration_number), '') IS NOT NULL
    AND nullif(btrim(dp.specialization), '') IS NOT NULL
    AND nullif(btrim(dp.workplace), '') IS NOT NULL
  FOR UPDATE OF p, dp;

  IF v_doctor_id IS NULL THEN
    RAISE EXCEPTION 'No Doctor account with all required professional details was found for %.', v_email;
  END IF;

  UPDATE public.doctor_profiles
  SET verification_status = 'verified'
  WHERE doctor_user_id = v_doctor_id;

  UPDATE public.profiles
  SET account_status = 'active'
  WHERE id = v_doctor_id
    AND role = 'doctor';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Doctor profile was not activated. No changes were committed.';
  END IF;
END;
$verify_doctor$;
