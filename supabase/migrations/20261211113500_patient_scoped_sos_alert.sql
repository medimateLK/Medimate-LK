-- Patient initiated alert only. No external emergency dispatch.
CREATE OR REPLACE FUNCTION public.send_patient_sos(p_patient_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_uid uuid:=auth.uid(); v_name text; v_count integer:=0; v_recipient uuid; v_message text;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 SELECT pp.full_name INTO v_name FROM public.patient_profiles pp JOIN public.profiles pr ON pr.id=v_uid
 WHERE pp.id=p_patient_id AND pp.linked_user_id=v_uid AND pr.role='patient' AND pr.account_status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'Only the linked patient can send this alert'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text||':'||p_patient_id::text,0));
 IF EXISTS (SELECT 1 FROM public.messages m WHERE m.sender_user_id=v_uid AND m.patient_id=p_patient_id AND m.message_text LIKE 'SOS:%' AND m.created_at>now()-interval '30 seconds') THEN RAISE EXCEPTION 'An SOS was sent recently. Call 1990 if you need urgent help.'; END IF;
 v_message:='SOS: '||coalesce(nullif(v_name,''),'Your patient')||' has requested urgent help. Please contact them as soon as possible.';
 FOR v_recipient IN
  SELECT DISTINCT p.id FROM public.profiles p WHERE p.id<>v_uid AND p.account_status='active'
  AND ((p.role='guardian' AND EXISTS (SELECT 1 FROM public.guardian_patient_links g WHERE g.patient_id=p_patient_id AND g.guardian_user_id=p.id))
  OR (p.role='doctor' AND EXISTS (SELECT 1 FROM public.doctor_patient_links d JOIN public.doctor_profiles dp ON dp.doctor_user_id=d.doctor_user_id WHERE d.patient_id=p_patient_id AND d.doctor_user_id=p.id AND d.status='active' AND dp.verification_status IN ('self_registered','verified'))))
 LOOP
  INSERT INTO public.messages(patient_id,sender_user_id,recipient_user_id,message_text) VALUES(p_patient_id,v_uid,v_recipient,v_message);
  INSERT INTO public.notifications(recipient_user_id,patient_id,title,body,category,channel) VALUES(v_recipient,p_patient_id,'Patient SOS',v_message,'sos','in_app');
  v_count:=v_count+1;
 END LOOP;
 RETURN v_count;
END; $$;
REVOKE ALL ON FUNCTION public.send_patient_sos(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.send_patient_sos(uuid) TO authenticated;