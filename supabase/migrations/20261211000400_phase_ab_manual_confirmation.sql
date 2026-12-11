-- Manual confirmations are self/guardian reports, not independent ingestion verification.
CREATE OR REPLACE FUNCTION public.confirm_medication_dose(p_schedule_id uuid,p_scheduled_for timestamptz) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.medication_schedules%rowtype;v_user uuid:=auth.uid();v_local timestamp;v_day int;v_count int:=0;v_item record;
BEGIN
 IF v_user IS NULL OR p_scheduled_for IS NULL THEN RAISE EXCEPTION 'Authentication and scheduled occurrence required' USING ERRCODE='42501';END IF;
 SELECT * INTO s FROM public.medication_schedules WHERE id=p_schedule_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Schedule not found';END IF;
 IF NOT (app_private.can_manage_patient(s.patient_id) OR EXISTS(SELECT 1 FROM public.patient_profiles pp WHERE pp.id=s.patient_id AND pp.linked_user_id=v_user)) THEN RAISE EXCEPTION 'Patient or Guardian access required' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_user AND p.account_status='active' AND p.role IN ('patient','guardian')) THEN RAISE EXCEPTION 'Active Patient or Guardian required' USING ERRCODE='42501';END IF;
 v_local:=p_scheduled_for AT TIME ZONE 'Asia/Colombo';v_day:=EXTRACT(DOW FROM v_local)::int;
 IF NOT s.is_active OR v_local::date<s.start_date OR (s.end_date IS NOT NULL AND v_local::date>s.end_date) OR NOT v_day=ANY(s.days_of_week) OR abs(EXTRACT(EPOCH FROM(v_local::time-s.scheduled_time)))>60 THEN RAISE EXCEPTION 'Not a scheduled active occurrence';END IF;
 IF p_scheduled_for>now()+interval '2 minutes' OR p_scheduled_for<now()-interval '48 hours' THEN RAISE EXCEPTION 'Confirmation outside allowed window';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(s.id::text||p_scheduled_for::text,0));
 FOR v_item IN SELECT i.medicine_id FROM public.medication_schedule_items i WHERE i.schedule_id=s.id UNION SELECT s.medicine_id WHERE NOT EXISTS(SELECT 1 FROM public.medication_schedule_items WHERE schedule_id=s.id)
 LOOP
  IF EXISTS(SELECT 1 FROM public.medication_logs l WHERE l.schedule_id=s.id AND l.medicine_id=v_item.medicine_id AND l.scheduled_for=p_scheduled_for AND l.status IN ('taken','delayed')) THEN RAISE EXCEPTION 'Dose already confirmed';END IF;
  INSERT INTO public.medication_logs(patient_id,schedule_id,medicine_id,device_id,slot_number,scheduled_for,confirmed_at,status,confirmation_source,notes) VALUES(s.patient_id,s.id,v_item.medicine_id,s.device_id,s.slot_number,p_scheduled_for,now(),CASE WHEN now()>p_scheduled_for+interval '30 minutes' THEN 'delayed' ELSE 'taken' END,'manual','Self/guardian reported; ingestion not independently verified');v_count:=v_count+1;
 END LOOP;
 RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.confirm_medication_dose(uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.confirm_medication_dose(uuid,timestamptz) TO authenticated;