CREATE OR REPLACE FUNCTION app_private.create_patient_with_guardian(p_full_name text, p_date_of_birth date, p_gender text, p_phone text, p_email text, p_address text, p_emergency_contact_name text, p_emergency_contact_phone text, p_medical_notes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_patient public.patient_profiles%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id=v_user_id AND p.role='guardian' AND p.account_status='active' AND p.role_confirmed
  ) THEN
    RAISE EXCEPTION 'Only an active Guardian can create a patient profile.' USING ERRCODE = '42501';
  END IF;
  IF nullif(btrim(p_full_name),'') IS NULL THEN
    RAISE EXCEPTION 'Patient full name is required.' USING ERRCODE = '22023';
  END IF;

  IF p_date_of_birth IS NOT NULL AND (p_date_of_birth>current_date OR p_date_of_birth<DATE '1800-01-01') THEN RAISE EXCEPTION 'Enter a valid date of birth'; END IF;
  IF nullif(btrim(p_email),'') IS NOT NULL AND (length(btrim(p_email))>254 OR btrim(p_email) !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') THEN RAISE EXCEPTION 'Enter a valid patient email address'; END IF;
  INSERT INTO public.patient_profiles(
    created_by,full_name,date_of_birth,gender,phone,email,address,
    emergency_contact_name,emergency_contact_phone,medical_notes
  )
  VALUES(
    v_user_id,btrim(p_full_name),p_date_of_birth,nullif(btrim(p_gender),''),
    nullif(btrim(p_phone),''),nullif(btrim(p_email),''),nullif(btrim(p_address),''),
    nullif(btrim(p_emergency_contact_name),''),nullif(btrim(p_emergency_contact_phone),''),
    nullif(btrim(p_medical_notes),'')
  )
  RETURNING * INTO v_patient;

  INSERT INTO public.guardian_patient_links(guardian_user_id,patient_id,relationship)
  VALUES(v_user_id,v_patient.id,'Guardian');

  RETURN to_jsonb(v_patient);
END;
$function$;
