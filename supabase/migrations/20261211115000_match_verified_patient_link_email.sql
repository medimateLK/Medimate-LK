-- Bind an emailed patient profile to the verified email for the signed-in patient.
-- Legacy profiles without an email continue to use the existing one-time code.
CREATE OR REPLACE FUNCTION app_private.link_patient_with_code(p_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_patient_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = v_uid AND p.role = 'patient'
  ) THEN
    RAISE EXCEPTION 'Only patient accounts can use a patient link code';
  END IF;

  SELECT lower(btrim(u.email)) INTO v_email
    FROM auth.users u
    WHERE u.id = v_uid AND u.email_confirmed_at IS NOT NULL;

  UPDATE public.patient_profiles p
    SET linked_user_id = v_uid, link_code = NULL, updated_at = now()
    WHERE upper(p.link_code) = upper(btrim(p_code))
      AND p.linked_user_id IS NULL
      AND (nullif(btrim(p.email), '') IS NULL OR lower(btrim(p.email)) = v_email)
    RETURNING p.id INTO v_patient_id;

  IF v_patient_id IS NULL THEN
    RAISE EXCEPTION 'Unable to link. Check your private code and sign in with the email your guardian entered.';
  END IF;
  RETURN v_patient_id;
END;
$function$;
