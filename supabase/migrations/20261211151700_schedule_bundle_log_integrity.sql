CREATE OR REPLACE FUNCTION app_private.enforce_medication_log_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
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

    IF NEW.medicine_id IS NOT NULL AND (NOT EXISTS(SELECT 1 FROM public.medicines m WHERE m.id=NEW.medicine_id AND m.patient_id=NEW.patient_id) OR (NEW.medicine_id IS DISTINCT FROM v_schedule_medicine_id AND NOT EXISTS(SELECT 1 FROM public.medication_schedule_items i WHERE i.schedule_id=NEW.schedule_id AND i.medicine_id=NEW.medicine_id))) THEN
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
$function$;
