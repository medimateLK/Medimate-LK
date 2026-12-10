-- A rejected Doctor registration cannot be converted back to self_registered by retrying the form.
CREATE OR REPLACE FUNCTION app_private.register_doctor_profile(
  p_registration_number text,
  p_specialization text,
  p_workplace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_saved public.doctor_profiles%ROWTYPE;
  v_code text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_user_id AND p.role = 'doctor' AND p.account_status = 'active'
  ) THEN
    RAISE EXCEPTION 'An active Doctor account is required.' USING ERRCODE = '42501';
  END IF;
  IF nullif(btrim(p_registration_number),'') IS NULL
     OR nullif(btrim(p_specialization),'') IS NULL
     OR nullif(btrim(p_workplace),'') IS NULL THEN
    RAISE EXCEPTION 'Registration number, specialisation and workplace are required.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.doctor_profiles(doctor_user_id,verification_status)
  VALUES(v_user_id,'pending')
  ON CONFLICT(doctor_user_id) DO NOTHING;

  IF EXISTS (
    SELECT 1 FROM public.doctor_profiles
    WHERE doctor_user_id = v_user_id AND verification_status = 'rejected'
  ) THEN
    RAISE EXCEPTION 'This Doctor registration was rejected. Contact Medimate support.' USING ERRCODE = '42501';
  END IF;

  LOOP
    v_code := 'MEDDOC-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
    BEGIN
      UPDATE public.doctor_profiles
      SET registration_number = btrim(p_registration_number),
          specialization = btrim(p_specialization),
          workplace = btrim(p_workplace),
          verification_status = CASE WHEN verification_status = 'verified' THEN 'verified' ELSE 'self_registered' END,
          invite_code = coalesce(invite_code,v_code)
      WHERE doctor_user_id = v_user_id
      RETURNING * INTO v_saved;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      NULL;
    END;
  END LOOP;

  RETURN to_jsonb(v_saved);
END;
$function$;

REVOKE ALL ON FUNCTION app_private.register_doctor_profile(text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.register_doctor_profile(text,text,text) TO authenticated;
