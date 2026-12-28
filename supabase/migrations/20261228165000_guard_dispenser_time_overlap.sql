-- Staging verification required before production.
-- A single circular carousel must not receive overlapping slot occurrences.
-- This guard applies to the existing schedule creation, editing and reactivation RPCs.
CREATE OR REPLACE FUNCTION app_private.reject_overlapping_dispenser_slots()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
  IF NOT NEW.is_active OR NEW.device_id IS NULL THEN RETURN NEW; END IF;
  IF extract(second FROM NEW.scheduled_time)<>0 THEN
    RAISE EXCEPTION 'Device schedule must be specified at whole-minute resolution' USING ERRCODE='22023';
  END IF;
  -- Serialize writes targeting the same device, including concurrent app saves.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.device_id::text, 21421));
  IF EXISTS (
    SELECT 1 FROM public.medication_schedules s
    WHERE s.id IS DISTINCT FROM NEW.id AND s.device_id=NEW.device_id AND s.is_active
      AND s.scheduled_time=NEW.scheduled_time
      AND s.days_of_week && NEW.days_of_week
      AND s.start_date<=coalesce(NEW.end_date,'infinity'::date)
      AND NEW.start_date<=coalesce(s.end_date,'infinity'::date)
  ) THEN
    RAISE EXCEPTION 'Another active slot is scheduled for this dispenser at the same minute' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.reject_overlapping_dispenser_slots() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS medication_schedules_reject_overlapping_slots ON public.medication_schedules;
CREATE TRIGGER medication_schedules_reject_overlapping_slots
BEFORE INSERT OR UPDATE OF device_id,scheduled_time,days_of_week,start_date,end_date,is_active
ON public.medication_schedules FOR EACH ROW EXECUTE FUNCTION app_private.reject_overlapping_dispenser_slots();
