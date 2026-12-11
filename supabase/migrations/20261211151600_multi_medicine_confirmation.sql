-- A scheduled occurrence can contain more than one medicine.
-- Human confirmation and dispenser access are separate facts.
DROP INDEX IF EXISTS public.medication_logs_schedule_occurrence_uidx;
CREATE UNIQUE INDEX medication_logs_human_item_occurrence_uidx ON public.medication_logs(schedule_id,scheduled_for,medicine_id)
WHERE schedule_id IS NOT NULL AND scheduled_for IS NOT NULL AND medicine_id IS NOT NULL AND status IN ('taken','delayed') AND confirmation_source IN ('manual','guardian','patient');
CREATE UNIQUE INDEX medication_logs_device_occurrence_uidx ON public.medication_logs(schedule_id,scheduled_for)
WHERE schedule_id IS NOT NULL AND scheduled_for IS NOT NULL AND (confirmation_source IN ('device_sensor','device_button') OR status='missed');
CREATE OR REPLACE FUNCTION public.confirm_medication_dose(p_schedule_id uuid, p_scheduled_for timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE s public.medication_schedules%rowtype;v_user uuid:=auth.uid();v_local timestamp;v_day int;v_count int:=0;v_item record;v_source text;v_due timestamptz;
BEGIN
 IF v_user IS NULL OR p_scheduled_for IS NULL THEN RAISE EXCEPTION 'Authentication and scheduled occurrence required' USING ERRCODE='42501';END IF;
 SELECT * INTO s FROM public.medication_schedules WHERE id=p_schedule_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Schedule not found';END IF;
 IF NOT (app_private.can_manage_patient(s.patient_id) OR EXISTS(SELECT 1 FROM public.patient_profiles pp WHERE pp.id=s.patient_id AND pp.linked_user_id=v_user)) THEN RAISE EXCEPTION 'Patient or Guardian access required' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_user AND p.account_status='active' AND p.role IN ('patient','guardian')) THEN RAISE EXCEPTION 'Active Patient or Guardian required' USING ERRCODE='42501';END IF;
 v_local:=p_scheduled_for AT TIME ZONE 'Asia/Colombo';
 v_day:=EXTRACT(DOW FROM v_local)::int;
 IF NOT s.is_active OR v_local::date<s.start_date OR (s.end_date IS NOT NULL AND v_local::date>s.end_date) OR NOT v_day=ANY(s.days_of_week) OR abs(EXTRACT(EPOCH FROM(v_local::time-s.scheduled_time)))>60 THEN RAISE EXCEPTION 'Not a scheduled active occurrence';END IF;
 v_due:=(v_local::date+s.scheduled_time) AT TIME ZONE 'Asia/Colombo';
 IF v_due>now()+interval '2 minutes' OR v_due<now()-interval '48 hours' THEN RAISE EXCEPTION 'Confirmation outside allowed window';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(s.id::text||v_due::text,0));
 FOR v_item IN SELECT i.medicine_id FROM public.medication_schedule_items i WHERE i.schedule_id=s.id UNION SELECT s.medicine_id WHERE NOT EXISTS(SELECT 1 FROM public.medication_schedule_items WHERE schedule_id=s.id)
 LOOP
  IF EXISTS(SELECT 1 FROM public.medication_logs l WHERE l.schedule_id=s.id AND l.medicine_id=v_item.medicine_id AND l.scheduled_for=v_due AND l.status IN ('taken','delayed') AND l.confirmation_source IN ('manual','guardian','patient')) THEN CONTINUE;END IF;
  INSERT INTO public.medication_logs(patient_id,schedule_id,medicine_id,device_id,slot_number,scheduled_for,confirmed_at,status,confirmation_source,notes) VALUES(s.patient_id,s.id,v_item.medicine_id,s.device_id,s.slot_number,v_due,now(),CASE WHEN now()>v_due+interval '30 minutes' THEN 'delayed' ELSE 'taken' END,'manual','Self/guardian reported; ingestion not independently verified');
  v_count:=v_count+1;
 END LOOP;
 RETURN v_count;
END $function$;
