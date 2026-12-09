-- Move privileged workflow implementations into the non-exposed app_private schema.
-- Public RPC entry points remain SECURITY INVOKER and are callable only by authenticated users.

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
      account_status = CASE WHEN p_role = 'doctor' THEN 'pending' ELSE 'active' END,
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

CREATE OR REPLACE FUNCTION app_private.create_patient_with_guardian(
  p_full_name text,p_date_of_birth date,p_gender text,p_phone text,p_email text,
  p_address text,p_emergency_contact_name text,p_emergency_contact_phone text,p_medical_notes text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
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
    WHERE p.id=v_user_id AND p.role='guardian' AND p.account_status='active'
  ) THEN
    RAISE EXCEPTION 'Only an active Guardian can create a patient profile.' USING ERRCODE = '42501';
  END IF;
  IF nullif(btrim(p_full_name),'') IS NULL THEN
    RAISE EXCEPTION 'Patient full name is required.' USING ERRCODE = '22023';
  END IF;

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

CREATE OR REPLACE FUNCTION app_private.link_doctor_by_email(p_patient_id uuid,p_doctor_email text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_doctor_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT app_private.can_manage_patient(p_patient_id) THEN RAISE EXCEPTION 'You do not manage this patient'; END IF;

  SELECT p.id INTO v_doctor_id
  FROM public.profiles p
  JOIN public.doctor_profiles dp ON dp.doctor_user_id = p.id
  WHERE lower(p.email) = lower(trim(p_doctor_email))
    AND p.role = 'doctor'
    AND p.account_status = 'active'
    AND dp.verification_status = 'verified'
  LIMIT 1;

  IF v_doctor_id IS NULL THEN RAISE EXCEPTION 'No verified Medimate doctor found for that email'; END IF;

  INSERT INTO public.doctor_patient_links(doctor_user_id,patient_id,linked_by,status)
  VALUES(v_doctor_id,p_patient_id,auth.uid(),'active')
  ON CONFLICT (doctor_user_id,patient_id) DO UPDATE SET status='active',linked_by=auth.uid();

  RETURN v_doctor_id;
END;
$function$;

CREATE OR REPLACE FUNCTION app_private.link_patient_with_code(p_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_patient_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='patient') THEN
    RAISE EXCEPTION 'Only patient accounts can use a patient link code';
  END IF;

  UPDATE public.patient_profiles
  SET linked_user_id=auth.uid(),link_code=NULL,updated_at=now()
  WHERE upper(link_code)=upper(trim(p_code)) AND linked_user_id IS NULL
  RETURNING id INTO v_patient_id;

  IF v_patient_id IS NULL THEN RAISE EXCEPTION 'Invalid or already-used link code'; END IF;
  RETURN v_patient_id;
END;
$function$;

CREATE OR REPLACE FUNCTION app_private.save_medication_schedule(
  p_schedule_id uuid,p_patient_id uuid,p_medicine_id uuid,p_device_id uuid,p_slot_number integer,
  p_days_of_week smallint[],p_scheduled_time time without time zone,p_dose_amount numeric,
  p_dose_unit text,p_reminder_minutes integer[],p_start_date date,p_end_date date,p_is_active boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_current public.medication_schedules%ROWTYPE;
  v_saved public.medication_schedules%ROWTYPE;
  v_target_schedule_id uuid;
  v_old_schedule_id uuid;
  v_old_device_id uuid;
  v_old_slot_number smallint;
  v_rows integer;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id=v_user_id AND p.role='guardian' AND p.account_status='active'
  ) OR NOT app_private.can_manage_patient(p_patient_id) THEN
    RAISE EXCEPTION 'Only the linked active Guardian can manage this schedule.' USING ERRCODE = '42501';
  END IF;
  IF p_medicine_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.medicines m WHERE m.id=p_medicine_id AND m.patient_id=p_patient_id
  ) THEN
    RAISE EXCEPTION 'The selected medicine does not belong to this patient.' USING ERRCODE = '23514';
  END IF;
  IF (p_device_id IS NULL) <> (p_slot_number IS NULL) THEN
    RAISE EXCEPTION 'A schedule must have both a dispenser and a slot, or neither.' USING ERRCODE = '23514';
  END IF;
  IF p_device_id IS NOT NULL AND (
    p_slot_number < 1 OR p_slot_number > 21 OR NOT EXISTS (
      SELECT 1 FROM public.devices d WHERE d.id=p_device_id AND d.patient_id=p_patient_id
    )
  ) THEN
    RAISE EXCEPTION 'The selected dispenser or physical slot is invalid for this patient.' USING ERRCODE = '23514';
  END IF;
  IF p_days_of_week IS NULL OR cardinality(p_days_of_week)<1
     OR EXISTS(SELECT 1 FROM unnest(p_days_of_week) d WHERE d<0 OR d>6)
     OR cardinality(p_days_of_week)<>(SELECT count(DISTINCT d) FROM unnest(p_days_of_week) d) THEN
    RAISE EXCEPTION 'Select one or more valid weekdays.' USING ERRCODE = '22023';
  END IF;
  IF p_scheduled_time IS NULL OR p_dose_amount IS NULL OR p_dose_amount<=0
     OR nullif(btrim(p_dose_unit),'') IS NULL
     OR p_reminder_minutes IS NULL OR cardinality(p_reminder_minutes)<>2
     OR EXISTS(SELECT 1 FROM unnest(p_reminder_minutes) r WHERE r<0 OR r>180)
     OR p_start_date IS NULL OR (p_end_date IS NOT NULL AND p_end_date<p_start_date)
     OR p_is_active IS NULL THEN
    RAISE EXCEPTION 'One or more schedule fields are invalid.' USING ERRCODE = '22023';
  END IF;

  IF p_schedule_id IS NOT NULL THEN
    SELECT * INTO v_current FROM public.medication_schedules s WHERE s.id=p_schedule_id FOR UPDATE;
    IF NOT FOUND OR v_current.patient_id IS DISTINCT FROM p_patient_id THEN
      RAISE EXCEPTION 'The schedule does not belong to this patient.' USING ERRCODE = '42501';
    END IF;
    v_old_device_id:=v_current.device_id;
    v_old_slot_number:=v_current.slot_number;
  END IF;

  IF p_device_id IS NOT NULL THEN
    SELECT ds.schedule_id INTO v_target_schedule_id
    FROM public.device_slots ds
    WHERE ds.device_id=p_device_id AND ds.slot_number=p_slot_number FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'The selected dispenser slot does not exist.' USING ERRCODE = '23503'; END IF;
    IF v_target_schedule_id IS NOT NULL AND v_target_schedule_id IS DISTINCT FROM p_schedule_id THEN
      RAISE EXCEPTION 'The selected dispenser slot is already assigned.' USING ERRCODE = '23505';
    END IF;
  END IF;

  IF v_old_device_id IS NOT NULL THEN
    SELECT ds.schedule_id INTO v_old_schedule_id
    FROM public.device_slots ds
    WHERE ds.device_id=v_old_device_id AND ds.slot_number=v_old_slot_number FOR UPDATE;
    IF NOT FOUND OR v_old_schedule_id IS DISTINCT FROM p_schedule_id THEN
      RAISE EXCEPTION 'The existing schedule-to-slot mapping is inconsistent. Refresh device slots.' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF p_schedule_id IS NULL THEN
    INSERT INTO public.medication_schedules(
      patient_id,medicine_id,device_id,slot_number,days_of_week,scheduled_time,
      dose_amount,dose_unit,reminder_minutes,start_date,end_date,is_active
    )
    VALUES(
      p_patient_id,p_medicine_id,p_device_id,p_slot_number,p_days_of_week,p_scheduled_time,
      p_dose_amount,btrim(p_dose_unit),p_reminder_minutes,p_start_date,p_end_date,p_is_active
    ) RETURNING * INTO v_saved;
  ELSE
    UPDATE public.medication_schedules
    SET medicine_id=p_medicine_id,device_id=p_device_id,slot_number=p_slot_number,
        days_of_week=p_days_of_week,scheduled_time=p_scheduled_time,
        dose_amount=p_dose_amount,dose_unit=btrim(p_dose_unit),
        reminder_minutes=p_reminder_minutes,start_date=p_start_date,
        end_date=p_end_date,is_active=p_is_active
    WHERE id=p_schedule_id RETURNING * INTO v_saved;
  END IF;

  IF p_device_id IS NOT NULL THEN
    UPDATE public.device_slots
    SET medicine_id=p_medicine_id,schedule_id=v_saved.id,updated_at=now()
    WHERE device_id=p_device_id AND slot_number=p_slot_number;
    GET DIAGNOSTICS v_rows=ROW_COUNT;
    IF v_rows<>1 THEN RAISE EXCEPTION 'The dispenser slot could not be reserved.' USING ERRCODE = '23514'; END IF;
  END IF;

  IF v_old_device_id IS NOT NULL
     AND (v_old_device_id IS DISTINCT FROM p_device_id OR v_old_slot_number IS DISTINCT FROM p_slot_number) THEN
    UPDATE public.device_slots
    SET medicine_id=NULL,schedule_id=NULL,updated_at=now()
    WHERE device_id=v_old_device_id AND slot_number=v_old_slot_number AND schedule_id=v_saved.id;
    GET DIAGNOSTICS v_rows=ROW_COUNT;
    IF v_rows<>1 THEN RAISE EXCEPTION 'The previous dispenser slot could not be released.' USING ERRCODE = '23514'; END IF;
  END IF;

  RETURN to_jsonb(v_saved);
END;
$function$;

-- Private implementations are not reachable through the Supabase Data API schema.
REVOKE ALL ON FUNCTION app_private.complete_social_role(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.create_patient_with_guardian(text,date,text,text,text,text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.link_doctor_by_email(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.link_patient_with_code(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.save_medication_schedule(uuid,uuid,uuid,uuid,integer,smallint[],time,numeric,text,integer[],date,date,boolean) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA app_private TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.complete_social_role(text) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.create_patient_with_guardian(text,date,text,text,text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.link_doctor_by_email(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.link_patient_with_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.save_medication_schedule(uuid,uuid,uuid,uuid,integer,smallint[],time,numeric,text,integer[],date,date,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_social_role(p_role text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $function$ SELECT app_private.complete_social_role(p_role); $function$;
CREATE OR REPLACE FUNCTION public.create_patient_with_guardian(
  p_full_name text,p_date_of_birth date,p_gender text,p_phone text,p_email text,p_address text,
  p_emergency_contact_name text,p_emergency_contact_phone text,p_medical_notes text
)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $function$ SELECT app_private.create_patient_with_guardian(
  p_full_name,p_date_of_birth,p_gender,p_phone,p_email,p_address,
  p_emergency_contact_name,p_emergency_contact_phone,p_medical_notes
); $function$;
CREATE OR REPLACE FUNCTION public.link_doctor_by_email(p_patient_id uuid,p_doctor_email text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $function$ SELECT app_private.link_doctor_by_email(p_patient_id,p_doctor_email); $function$;
CREATE OR REPLACE FUNCTION public.link_patient_with_code(p_code text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $function$ SELECT app_private.link_patient_with_code(p_code); $function$;
CREATE OR REPLACE FUNCTION public.save_medication_schedule(
  p_schedule_id uuid,p_patient_id uuid,p_medicine_id uuid,p_device_id uuid,p_slot_number integer,
  p_days_of_week smallint[],p_scheduled_time time without time zone,p_dose_amount numeric,
  p_dose_unit text,p_reminder_minutes integer[],p_start_date date,p_end_date date,p_is_active boolean
)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $function$ SELECT app_private.save_medication_schedule(
  p_schedule_id,p_patient_id,p_medicine_id,p_device_id,p_slot_number,p_days_of_week,p_scheduled_time,
  p_dose_amount,p_dose_unit,p_reminder_minutes,p_start_date,p_end_date,p_is_active
); $function$;

REVOKE ALL ON FUNCTION public.complete_social_role(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_patient_with_guardian(text,date,text,text,text,text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.link_doctor_by_email(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.link_patient_with_code(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_medication_schedule(uuid,uuid,uuid,uuid,integer,smallint[],time,numeric,text,integer[],date,date,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_social_role(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_patient_with_guardian(text,date,text,text,text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_doctor_by_email(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_patient_with_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_medication_schedule(uuid,uuid,uuid,uuid,integer,smallint[],time,numeric,text,integer[],date,date,boolean) TO authenticated;
