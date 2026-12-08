-- Medimate production hardening: role protection, least-privilege grants,
-- patient-consistent schedules/slots/logs, and sensor-source compatibility.
-- This migration intentionally preserves existing patient and device data.

-- Protect account authorization fields against direct self-service changes.
CREATE OR REPLACE FUNCTION app_private.prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  IF current_user IN ('authenticated','anon')
     AND (
       NEW.role IS DISTINCT FROM OLD.role
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.role_confirmed IS DISTINCT FROM OLD.role_confirmed
     ) THEN
    RAISE EXCEPTION 'Account role and status can only be changed by Medimate account-management functions.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_protect_authorization_fields ON public.profiles;
CREATE TRIGGER profiles_protect_authorization_fields
BEFORE UPDATE OF role, account_status, role_confirmed
ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION app_private.prevent_profile_role_escalation();

-- A medication schedule may only reference medicine and device records
-- belonging to the same patient.
CREATE OR REPLACE FUNCTION app_private.enforce_schedule_patient_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET row_security TO 'off'
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF (NEW.device_id IS NULL) <> (NEW.slot_number IS NULL) THEN
    RAISE EXCEPTION 'A schedule must have both a device and a slot, or neither.'
      USING ERRCODE = '23514';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.medicines m
    WHERE m.id = NEW.medicine_id AND m.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'The selected medicine does not belong to this patient.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.device_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.devices d
    WHERE d.id = NEW.device_id AND d.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'The selected dispenser does not belong to this patient.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS medication_schedules_patient_integrity ON public.medication_schedules;
CREATE TRIGGER medication_schedules_patient_integrity
BEFORE INSERT OR UPDATE OF patient_id, medicine_id, device_id, slot_number
ON public.medication_schedules
FOR EACH ROW
EXECUTE FUNCTION app_private.enforce_schedule_patient_integrity();

-- A dispenser slot must reference a medicine/schedule for that same
-- patient's device, device ID and physical slot number.
CREATE OR REPLACE FUNCTION app_private.enforce_device_slot_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET row_security TO 'off'
AS $$
DECLARE
  v_device_patient_id uuid;
  v_schedule_patient_id uuid;
  v_schedule_device_id uuid;
  v_schedule_slot_number smallint;
  v_schedule_medicine_id uuid;
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  SELECT d.patient_id INTO v_device_patient_id
  FROM public.devices d
  WHERE d.id = NEW.device_id;

  IF v_device_patient_id IS NULL THEN
    RAISE EXCEPTION 'The dispenser does not exist.'
      USING ERRCODE = '23503';
  END IF;

  IF NEW.medicine_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.medicines m
    WHERE m.id = NEW.medicine_id
      AND m.patient_id = v_device_patient_id
  ) THEN
    RAISE EXCEPTION 'A slot cannot be assigned a medicine belonging to another patient.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.schedule_id IS NOT NULL THEN
    SELECT s.patient_id, s.device_id, s.slot_number, s.medicine_id
      INTO v_schedule_patient_id, v_schedule_device_id, v_schedule_slot_number, v_schedule_medicine_id
    FROM public.medication_schedules s
    WHERE s.id = NEW.schedule_id;

    IF NOT FOUND
       OR v_schedule_patient_id IS DISTINCT FROM v_device_patient_id
       OR v_schedule_device_id IS DISTINCT FROM NEW.device_id
       OR v_schedule_slot_number IS DISTINCT FROM NEW.slot_number
       OR v_schedule_medicine_id IS DISTINCT FROM NEW.medicine_id THEN
      RAISE EXCEPTION 'The selected schedule, medicine and dispenser slot do not match.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS device_slots_patient_integrity ON public.device_slots;
CREATE TRIGGER device_slots_patient_integrity
BEFORE INSERT OR UPDATE OF device_id, slot_number, medicine_id, schedule_id
ON public.device_slots
FOR EACH ROW
EXECUTE FUNCTION app_private.enforce_device_slot_integrity();

-- Dose logs must match their schedule, medicine, device and patient.
-- Schedule-derived references are filled for automatically generated logs.
CREATE OR REPLACE FUNCTION app_private.enforce_medication_log_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET row_security TO 'off'
AS $$
DECLARE
  v_schedule_patient_id uuid;
  v_schedule_medicine_id uuid;
  v_schedule_device_id uuid;
  v_schedule_slot_number smallint;
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.schedule_id IS NOT NULL THEN
    SELECT s.patient_id, s.medicine_id, s.device_id, s.slot_number
      INTO v_schedule_patient_id, v_schedule_medicine_id, v_schedule_device_id, v_schedule_slot_number
    FROM public.medication_schedules s
    WHERE s.id = NEW.schedule_id;

    IF NOT FOUND OR v_schedule_patient_id IS DISTINCT FROM NEW.patient_id THEN
      RAISE EXCEPTION 'The dose log schedule does not belong to this patient.'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.medicine_id IS NOT NULL AND NEW.medicine_id IS DISTINCT FROM v_schedule_medicine_id THEN
      RAISE EXCEPTION 'The dose log medicine does not match the schedule.'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.device_id IS NOT NULL AND NEW.device_id IS DISTINCT FROM v_schedule_device_id THEN
      RAISE EXCEPTION 'The dose log dispenser does not match the schedule.'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.slot_number IS NOT NULL AND NEW.slot_number IS DISTINCT FROM v_schedule_slot_number THEN
      RAISE EXCEPTION 'The dose log slot does not match the schedule.'
        USING ERRCODE = '23514';
    END IF;

    NEW.medicine_id := coalesce(NEW.medicine_id, v_schedule_medicine_id);
    NEW.device_id := coalesce(NEW.device_id, v_schedule_device_id);
    NEW.slot_number := coalesce(NEW.slot_number, v_schedule_slot_number);
  ELSE
    IF NEW.medicine_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.medicines m
      WHERE m.id = NEW.medicine_id AND m.patient_id = NEW.patient_id
    ) THEN
      RAISE EXCEPTION 'The dose log medicine does not belong to this patient.'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.device_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.devices d
      WHERE d.id = NEW.device_id AND d.patient_id = NEW.patient_id
    ) THEN
      RAISE EXCEPTION 'The dose log dispenser does not belong to this patient.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS medication_logs_patient_integrity ON public.medication_logs;
CREATE TRIGGER medication_logs_patient_integrity
BEFORE INSERT OR UPDATE OF patient_id, schedule_id, medicine_id, device_id, slot_number
ON public.medication_logs
FOR EACH ROW
EXECUTE FUNCTION app_private.enforce_medication_log_integrity();


-- Atomic patient creation: the patient row and Guardian link commit together.
CREATE OR REPLACE FUNCTION public.create_patient_with_guardian(
  p_full_name text, p_date_of_birth date, p_gender text, p_phone text,
  p_email text, p_address text, p_emergency_contact_name text,
  p_emergency_contact_phone text, p_medical_notes text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET row_security TO 'off'
AS $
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
$;

-- Atomic schedule/physical-slot reservation; browser clients cannot write either table.
CREATE OR REPLACE FUNCTION public.save_medication_schedule(
  p_schedule_id uuid, p_patient_id uuid, p_medicine_id uuid, p_device_id uuid,
  p_slot_number smallint, p_days_of_week smallint[], p_scheduled_time time,
  p_dose_amount numeric, p_dose_unit text, p_reminder_minutes integer[],
  p_start_date date, p_end_date date, p_is_active boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET row_security TO 'off'
AS $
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
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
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
    SELECT * INTO v_current FROM public.medication_schedules s
    WHERE s.id=p_schedule_id FOR UPDATE;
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
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected dispenser slot does not exist.' USING ERRCODE = '23503';
    END IF;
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
    IF v_rows<>1 THEN
      RAISE EXCEPTION 'The dispenser slot could not be reserved.' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF v_old_device_id IS NOT NULL
     AND (v_old_device_id IS DISTINCT FROM p_device_id OR v_old_slot_number IS DISTINCT FROM p_slot_number) THEN
    UPDATE public.device_slots
    SET medicine_id=NULL,schedule_id=NULL,updated_at=now()
    WHERE device_id=v_old_device_id AND slot_number=v_old_slot_number AND schedule_id=v_saved.id;
    GET DIAGNOSTICS v_rows=ROW_COUNT;
    IF v_rows<>1 THEN
      RAISE EXCEPTION 'The previous dispenser slot could not be released.' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN to_jsonb(v_saved);
END;
$;

-- The deployed Edge Function emits device_sensor; the old CHECK rejected it.
ALTER TABLE public.medication_logs
  DROP CONSTRAINT IF EXISTS medication_logs_confirmation_source_check;
ALTER TABLE public.medication_logs
  ADD CONSTRAINT medication_logs_confirmation_source_check
  CHECK (confirmation_source = ANY (ARRAY[
    'device_button'::text,
    'device_sensor'::text,
    'guardian'::text,
    'patient'::text,
    'manual'::text,
    'system'::text
  ]));

ALTER TABLE public.medication_schedules
  DROP CONSTRAINT IF EXISTS schedules_device_slot_pair_check;
ALTER TABLE public.medication_schedules
  ADD CONSTRAINT schedules_device_slot_pair_check
  CHECK ((device_id IS NULL) = (slot_number IS NULL));

-- No direct client inserts for doctor links or medication logs:
-- validated RPC / service-side event handling owns those operations.
DROP POLICY IF EXISTS doctor_patient_insert ON public.doctor_patient_links;
DROP POLICY IF EXISTS logs_insert_guardian ON public.medication_logs;
DROP POLICY IF EXISTS patient_profiles_insert ON public.patient_profiles;
DROP POLICY IF EXISTS patient_profiles_delete ON public.patient_profiles;
DROP POLICY IF EXISTS guardian_links_insert ON public.guardian_patient_links;
DROP POLICY IF EXISTS guardian_links_delete ON public.guardian_patient_links;
DROP POLICY IF EXISTS schedules_insert ON public.medication_schedules;
DROP POLICY IF EXISTS schedules_update ON public.medication_schedules;
DROP POLICY IF EXISTS schedules_delete ON public.medication_schedules;
DROP POLICY IF EXISTS slots_insert ON public.device_slots;
DROP POLICY IF EXISTS slots_update ON public.device_slots;
DROP POLICY IF EXISTS slots_delete ON public.device_slots;
DROP POLICY IF EXISTS devices_update ON public.devices;
DROP POLICY IF EXISTS devices_delete ON public.devices;
DROP POLICY IF EXISTS slots_insert ON public.device_slots;
DROP POLICY IF EXISTS slots_delete ON public.device_slots;
DROP POLICY IF EXISTS messages_update_read ON public.messages;
DROP POLICY IF EXISTS guardian_links_delete ON public.guardian_patient_links;
DROP POLICY IF EXISTS medicines_delete ON public.medicines;
DROP POLICY IF EXISTS prescriptions_update ON public.prescriptions;
DROP POLICY IF EXISTS prescriptions_delete ON public.prescriptions;

-- Remove broad browser grants (including TRUNCATE/TRIGGER/REFERENCES), then
-- grant only the exact operations used by the frontend.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

GRANT SELECT ON
  public.profiles,
  public.patient_profiles,
  public.guardian_patient_links,
  public.doctor_patient_links,
  public.doctor_profiles,
  public.medicines,
  public.devices,
  public.device_slots,
  public.device_events,
  public.medication_schedules,
  public.medication_logs,
  public.prescriptions,
  public.messages,
  public.notifications,
  public.notification_preferences
TO authenticated;

GRANT INSERT (id, role, full_name, email, account_status)
  ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone, email)
  ON public.profiles TO authenticated;

GRANT UPDATE (full_name, date_of_birth, gender, phone, email, address,
              emergency_contact_name, emergency_contact_phone, medical_notes)
  ON public.patient_profiles TO authenticated;

GRANT INSERT (doctor_user_id, registration_number, specialization, workplace)
  ON public.doctor_profiles TO authenticated;
GRANT UPDATE (doctor_user_id, registration_number, specialization, workplace)
  ON public.doctor_profiles TO authenticated;

GRANT INSERT (patient_id, created_by, name, strength, dosage_form, dose_amount,
              dose_unit, route, start_date, end_date, instructions, is_active, image_path)
  ON public.medicines TO authenticated;
GRANT UPDATE (name, strength, dosage_form, dose_amount, dose_unit, route,
              start_date, end_date, instructions, is_active, image_path)
  ON public.medicines TO authenticated;

GRANT INSERT (patient_id, device_name, device_code, battery_capacity_mah, average_current_ma)
  ON public.devices TO authenticated;

GRANT INSERT (patient_id, uploaded_by, doctor_name, clinic_name, prescription_date,
              file_path, file_name, notes)
  ON public.prescriptions TO authenticated;

GRANT INSERT (patient_id, sender_user_id, recipient_user_id, message_text)
  ON public.messages TO authenticated;

GRANT UPDATE (is_read)
  ON public.notifications TO authenticated;

GRANT INSERT (user_id, guardian_lead_minutes, patient_lead_minutes,
              missed_dose_grace_minutes, missed_dose_alert)
  ON public.notification_preferences TO authenticated;
GRANT UPDATE (user_id, guardian_lead_minutes, patient_lead_minutes,
              missed_dose_grace_minutes, missed_dose_alert)
  ON public.notification_preferences TO authenticated;

-- Trusted server-side services retain full access.
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;

-- app_private is not a browser RPC schema. Authenticated users need EXECUTE
-- only on the five helper functions referenced by RLS policies.
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA app_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA app_private TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.can_access_patient(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.can_access_patient_for_user(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.can_manage_patient(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.current_user_created_patient(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_current_user_guardian() TO authenticated;

-- Only the validated public RPCs are callable from the browser.
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_social_role(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_patient_with_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_doctor_by_email(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_patient_with_guardian(text, date, text, text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_medication_schedule(uuid, uuid, uuid, uuid, smallint, smallint[], time, numeric, text, integer[], date, date, boolean) TO authenticated;

-- Future objects are secure by default; server role remains privileged.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA app_private
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
