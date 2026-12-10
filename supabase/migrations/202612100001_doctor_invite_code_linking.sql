-- Medimate Doctor self-registration and Guardian-authorised invite-code linking.
-- Doctors can register for the prototype without administrator activation. Each patient
-- remains private until that patient's Guardian explicitly links the Doctor by invite code.
-- Existing messages RLS policies remain sender/recipient-only.

ALTER TABLE public.doctor_profiles
  ADD COLUMN IF NOT EXISTS invite_code text;

ALTER TABLE public.doctor_profiles
  DROP CONSTRAINT IF EXISTS doctor_profiles_verification_status_check;

ALTER TABLE public.doctor_profiles
  ADD CONSTRAINT doctor_profiles_verification_status_check
  CHECK (verification_status = ANY (ARRAY['pending'::text, 'self_registered'::text, 'verified'::text, 'rejected'::text]));

CREATE UNIQUE INDEX IF NOT EXISTS doctor_profiles_invite_code_uidx
  ON public.doctor_profiles (upper(invite_code))
  WHERE invite_code IS NOT NULL;

UPDATE public.profiles
SET account_status = 'active', updated_at = now()
WHERE role = 'doctor' AND account_status = 'pending';

CREATE OR REPLACE FUNCTION app_private.complete_social_role(p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_user_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_role NOT IN ('guardian','patient','doctor') THEN RAISE EXCEPTION 'Invalid role'; END IF;

  UPDATE public.profiles
  SET role = p_role,
      account_status = 'active',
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

CREATE OR REPLACE FUNCTION app_private.can_access_patient(p_patient_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.patient_profiles p
    WHERE p.id = p_patient_id AND p.linked_user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.guardian_patient_links g
    WHERE g.patient_id = p_patient_id AND g.guardian_user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.doctor_patient_links d
    JOIN public.doctor_profiles dp ON dp.doctor_user_id = d.doctor_user_id
    JOIN public.profiles pr ON pr.id = d.doctor_user_id
    WHERE d.patient_id = p_patient_id
      AND d.doctor_user_id = auth.uid()
      AND d.status = 'active'
      AND dp.verification_status IN ('self_registered','verified')
      AND pr.account_status = 'active'
      AND pr.role = 'doctor'
  );
$function$;

CREATE OR REPLACE FUNCTION app_private.can_access_patient_for_user(p_patient_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.patient_profiles p
    WHERE p.id = p_patient_id AND p.linked_user_id = p_user_id
  )
  OR EXISTS (
    SELECT 1 FROM public.guardian_patient_links g
    WHERE g.patient_id = p_patient_id AND g.guardian_user_id = p_user_id
  )
  OR EXISTS (
    SELECT 1
    FROM public.doctor_patient_links d
    JOIN public.doctor_profiles dp ON dp.doctor_user_id = d.doctor_user_id
    JOIN public.profiles pr ON pr.id = d.doctor_user_id
    WHERE d.patient_id = p_patient_id
      AND d.doctor_user_id = p_user_id
      AND d.status = 'active'
      AND dp.verification_status IN ('self_registered','verified')
      AND pr.account_status = 'active'
      AND pr.role = 'doctor'
  );
$function$;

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

CREATE OR REPLACE FUNCTION app_private.link_doctor_by_code(
  p_patient_id uuid,
  p_doctor_code text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_doctor_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF NOT app_private.can_manage_patient(p_patient_id) THEN
    RAISE EXCEPTION 'Only the Guardian who manages this patient can connect a Doctor.' USING ERRCODE = '42501';
  END IF;
  IF nullif(btrim(p_doctor_code),'') IS NULL THEN
    RAISE EXCEPTION 'Enter the Doctor invite code.' USING ERRCODE = '22023';
  END IF;

  SELECT dp.doctor_user_id INTO v_doctor_id
  FROM public.doctor_profiles dp
  JOIN public.profiles pr ON pr.id = dp.doctor_user_id
  WHERE upper(dp.invite_code) = upper(btrim(p_doctor_code))
    AND dp.verification_status IN ('self_registered','verified')
    AND pr.role = 'doctor'
    AND pr.account_status = 'active'
  LIMIT 1;

  IF v_doctor_id IS NULL THEN
    RAISE EXCEPTION 'No active Doctor account was found for that invite code.' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.doctor_patient_links(doctor_user_id,patient_id,linked_by,status)
  VALUES(v_doctor_id,p_patient_id,auth.uid(),'active')
  ON CONFLICT (doctor_user_id,patient_id)
  DO UPDATE SET status='active', linked_by=auth.uid();

  RETURN v_doctor_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_doctor_profile(
  p_registration_number text,
  p_specialization text,
  p_workplace text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT app_private.register_doctor_profile(
    p_registration_number,p_specialization,p_workplace
  );
$function$;

CREATE OR REPLACE FUNCTION public.link_doctor_by_code(
  p_patient_id uuid,
  p_doctor_code text
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT app_private.link_doctor_by_code(p_patient_id,p_doctor_code);
$function$;

REVOKE ALL ON FUNCTION app_private.register_doctor_profile(text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.link_doctor_by_code(uuid,text) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA app_private TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.register_doctor_profile(text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.link_doctor_by_code(uuid,text) TO authenticated;

REVOKE ALL ON FUNCTION public.register_doctor_profile(text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.link_doctor_by_code(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_doctor_profile(text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_doctor_by_code(uuid,text) TO authenticated;

DROP POLICY IF EXISTS medicines_insert ON public.medicines;
CREATE POLICY medicines_insert ON public.medicines
FOR INSERT TO authenticated
WITH CHECK (
  (app_private.can_manage_patient(patient_id) AND created_by = (SELECT auth.uid()))
  OR (
    app_private.can_access_patient(patient_id)
    AND created_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.doctor_profiles dp
      JOIN public.profiles pr ON pr.id = dp.doctor_user_id
      WHERE dp.doctor_user_id = (SELECT auth.uid())
        AND dp.verification_status IN ('self_registered','verified')
        AND pr.account_status = 'active'
        AND pr.role = 'doctor'
    )
  )
);

DROP POLICY IF EXISTS medicines_update ON public.medicines;
CREATE POLICY medicines_update ON public.medicines
FOR UPDATE TO authenticated
USING (
  app_private.can_manage_patient(patient_id)
  OR (
    app_private.can_access_patient(patient_id)
    AND EXISTS (
      SELECT 1
      FROM public.doctor_profiles dp
      JOIN public.profiles pr ON pr.id = dp.doctor_user_id
      WHERE dp.doctor_user_id = (SELECT auth.uid())
        AND dp.verification_status IN ('self_registered','verified')
        AND pr.account_status = 'active'
        AND pr.role = 'doctor'
    )
  )
)
WITH CHECK (
  app_private.can_manage_patient(patient_id)
  OR (
    app_private.can_access_patient(patient_id)
    AND EXISTS (
      SELECT 1
      FROM public.doctor_profiles dp
      JOIN public.profiles pr ON pr.id = dp.doctor_user_id
      WHERE dp.doctor_user_id = (SELECT auth.uid())
        AND dp.verification_status IN ('self_registered','verified')
        AND pr.account_status = 'active'
        AND pr.role = 'doctor'
    )
  )
);

DROP POLICY IF EXISTS prescriptions_insert ON public.prescriptions;
CREATE POLICY prescriptions_insert ON public.prescriptions
FOR INSERT TO authenticated
WITH CHECK (
  (app_private.can_manage_patient(patient_id) AND uploaded_by = (SELECT auth.uid()))
  OR (
    app_private.can_access_patient(patient_id)
    AND uploaded_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.doctor_profiles dp
      JOIN public.profiles pr ON pr.id = dp.doctor_user_id
      WHERE dp.doctor_user_id = (SELECT auth.uid())
        AND dp.verification_status IN ('self_registered','verified')
        AND pr.account_status = 'active'
        AND pr.role = 'doctor'
    )
  )
);
