-- Personal profile DOB and secure one-time patient linking.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS date_of_birth date;
GRANT UPDATE (date_of_birth) ON public.profiles TO authenticated;
ALTER TABLE public.patient_profiles ALTER COLUMN link_code SET DEFAULT upper(replace(gen_random_uuid()::text,'-',''));
CREATE OR REPLACE FUNCTION app_private.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_role text; v_confirmed boolean; v_birth date; v_gender text; v_requested text;
BEGIN
 v_requested:=coalesce(new.raw_user_meta_data->>'desired_role',new.raw_user_meta_data->>'role');
 v_role:=CASE WHEN v_requested IN ('guardian','patient','doctor') THEN v_requested ELSE 'guardian' END;
 v_confirmed:=coalesce(v_requested IN ('guardian','patient','doctor'),false);
 v_gender:=new.raw_user_meta_data->>'gender';
 IF v_gender IS NOT NULL AND v_gender NOT IN ('male','female','other','prefer_not_to_say') THEN v_gender:=NULL; END IF;
 BEGIN
  v_birth:=nullif(new.raw_user_meta_data->>'date_of_birth','')::date;
  IF v_birth>current_date OR v_birth<DATE '1800-01-01' THEN v_birth:=NULL; END IF;
 EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN v_birth:=NULL;
 END;
 INSERT INTO public.profiles(id,role,full_name,email,phone,gender,date_of_birth,account_status,role_confirmed)
 VALUES(new.id,v_role,left(coalesce(new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'name',''),200),new.email,nullif(left(btrim(new.raw_user_meta_data->>'phone'),50),''),v_gender,v_birth,CASE WHEN v_role='doctor' THEN 'pending' ELSE 'active' END,v_confirmed)
 ON CONFLICT(id) DO UPDATE SET email=excluded.email;
 RETURN new;
END; $$;
CREATE OR REPLACE FUNCTION app_private.link_patient_with_code(p_code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_patient_id uuid; v_email text; v_uid uuid:=auth.uid();
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_uid AND p.role='patient' AND p.account_status='active' AND p.role_confirmed) THEN RAISE EXCEPTION 'Only an active Patient account can link a patient record'; END IF;
 SELECT lower(btrim(u.email)) INTO v_email FROM auth.users u WHERE u.id=v_uid AND u.email_confirmed_at IS NOT NULL;
 IF v_email IS NULL THEN RAISE EXCEPTION 'Confirm your account email before linking a patient record'; END IF;
 IF EXISTS(SELECT 1 FROM public.patient_profiles p WHERE p.linked_user_id=v_uid) THEN RAISE EXCEPTION 'Your account is already linked to a patient profile'; END IF;
 UPDATE public.patient_profiles SET linked_user_id=v_uid,link_code=NULL,updated_at=now()
 WHERE upper(link_code)=upper(btrim(p_code)) AND linked_user_id IS NULL
 AND (nullif(btrim(email),'') IS NULL OR lower(btrim(email))=v_email)
 RETURNING id INTO v_patient_id;
 IF v_patient_id IS NULL THEN RAISE EXCEPTION 'The code is invalid, already used, or not for your confirmed email. Ask your guardian to check the details.'; END IF;
 RETURN v_patient_id;
END; $$;
CREATE OR REPLACE FUNCTION app_private.register_doctor_profile(p_registration_number text, p_specialization text, p_workplace text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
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
    WHERE p.id = v_user_id AND p.role = 'doctor' AND p.account_status IN ('active','pending')
  ) THEN
    RAISE EXCEPTION 'An eligible Doctor account is required.' USING ERRCODE = '42501';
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

  UPDATE public.profiles SET account_status='active',updated_at=now() WHERE id=v_user_id AND role='doctor' AND account_status='pending';
  RETURN to_jsonb(v_saved);
END;
$function$;
CREATE OR REPLACE FUNCTION app_private.complete_social_role(p_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_user_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_role NOT IN ('guardian','patient','doctor') THEN RAISE EXCEPTION 'Invalid role'; END IF;

  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_user_id AND p.role<>p_role) AND (EXISTS (SELECT 1 FROM public.patient_profiles pp WHERE pp.created_by=v_user_id OR pp.linked_user_id=v_user_id) OR EXISTS (SELECT 1 FROM public.guardian_patient_links g WHERE g.guardian_user_id=v_user_id) OR EXISTS (SELECT 1 FROM public.doctor_patient_links d WHERE d.doctor_user_id=v_user_id)) THEN RAISE EXCEPTION 'This account already has care records. Contact support.'; END IF;
  UPDATE public.profiles
  SET role = p_role,
      account_status = CASE WHEN p_role='doctor' THEN 'pending' ELSE 'active' END,
      role_confirmed = true,
      updated_at = now()
  WHERE id = v_user_id AND role_confirmed = false;

  IF NOT FOUND THEN RAISE EXCEPTION 'Account role is already confirmed'; END IF;

  IF p_role = 'doctor' THEN
    INSERT INTO public.doctor_profiles(doctor_user_id,verification_status)
    VALUES (v_user_id,'pending')
    ON CONFLICT (doctor_user_id) DO NOTHING;
  END IF;
END;
$function$;
