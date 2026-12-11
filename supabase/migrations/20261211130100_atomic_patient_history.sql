-- Atomic creation of the patient and optional reported health information.
CREATE OR REPLACE FUNCTION app_private.create_patient_with_history(p_details jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v jsonb; p public.patient_profiles%ROWTYPE; k text;
BEGIN
 IF jsonb_typeof(p_details) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Patient details must be an object'; END IF;
 IF array_length(regexp_split_to_array(btrim(coalesce(p_details->>'full_name','')),'[[:space:]]+'),1)<2 OR length(btrim(coalesce(p_details->>'full_name','')))>200 THEN RAISE EXCEPTION 'Enter full name or initials and surname'; END IF;
 IF nullif(p_details->>'date_of_birth','') IS NULL THEN RAISE EXCEPTION 'Date of birth is required'; END IF;
 FOREACH k IN ARRAY ARRAY['surgery_history','chronic_conditions','long_term_medications','clinic_registrations','allergies','medical_notes'] LOOP
 IF length(coalesce(p_details->>k,''))>2000 THEN RAISE EXCEPTION 'Health notes must be at most 2000 characters per field'; END IF;
 END LOOP;
 v:=app_private.create_patient_with_guardian(p_details->>'full_name',(p_details->>'date_of_birth')::date,p_details->>'gender',p_details->>'phone',p_details->>'email',p_details->>'address',p_details->>'emergency_contact_name',p_details->>'emergency_contact_phone',p_details->>'medical_notes');
 UPDATE public.patient_profiles SET surgery_history=nullif(btrim(p_details->>'surgery_history'),''),chronic_conditions=nullif(btrim(p_details->>'chronic_conditions'),''),long_term_medications=nullif(btrim(p_details->>'long_term_medications'),''),clinic_registrations=nullif(btrim(p_details->>'clinic_registrations'),''),allergies=nullif(btrim(p_details->>'allergies'),'') WHERE id=(v->>'id')::uuid RETURNING * INTO p;
 RETURN to_jsonb(p);
END; $$;
CREATE OR REPLACE FUNCTION public.create_patient_with_history(p_details jsonb) RETURNS jsonb LANGUAGE sql SET search_path='' AS $$ SELECT app_private.create_patient_with_history(p_details); $$;
REVOKE ALL ON FUNCTION app_private.create_patient_with_history(jsonb),public.create_patient_with_history(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION app_private.create_patient_with_history(jsonb),public.create_patient_with_history(jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION app_private.create_own_patient_profile() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); p public.profiles%ROWTYPE; em text; existing uuid;
BEGIN
 SELECT * INTO p FROM public.profiles WHERE id=u AND role='patient' AND account_status='active' AND role_confirmed FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'An active patient account is required'; END IF;
 SELECT lower(btrim(email)) INTO em FROM auth.users WHERE id=u AND email_confirmed_at IS NOT NULL;
 IF em IS NULL THEN RAISE EXCEPTION 'Confirm your email first'; END IF;
 SELECT id INTO existing FROM public.patient_profiles WHERE linked_user_id=u;
 IF existing IS NOT NULL THEN RETURN existing; END IF;
 IF EXISTS(SELECT 1 FROM public.patient_profiles WHERE lower(btrim(email))=em AND linked_user_id IS NULL) THEN RAISE EXCEPTION 'A care profile already uses your email. Ask your guardian for its private link code.'; END IF;
 IF nullif(btrim(p.full_name),'') IS NULL OR p.date_of_birth IS NULL OR p.date_of_birth>current_date THEN RAISE EXCEPTION 'Complete your name and date of birth first'; END IF;
 INSERT INTO public.patient_profiles(created_by,linked_user_id,full_name,date_of_birth,gender,phone,email) VALUES(u,u,p.full_name,p.date_of_birth,p.gender,p.phone,em) RETURNING id INTO existing;
 RETURN existing;
END; $$;
