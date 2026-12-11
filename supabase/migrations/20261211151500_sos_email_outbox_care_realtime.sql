-- Queue only real guardian SOS notifications, in the same transaction as the existing in-app alert.
CREATE TABLE IF NOT EXISTS app_private.sos_email_outbox (
 notification_id uuid PRIMARY KEY REFERENCES public.notifications(id) ON DELETE CASCADE,
 patient_id uuid NOT NULL REFERENCES public.patient_profiles(id) ON DELETE CASCADE,
 sender_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 guardian_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','accepted','failed','expired')),
 attempts integer NOT NULL DEFAULT 0,
 claimed_at timestamptz,
 completed_at timestamptz
);
ALTER TABLE app_private.sos_email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.sos_email_outbox FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.send_patient_sos(p_patient_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_uid uuid:=auth.uid(); v_name text; v_count integer:=0; v_recipient uuid; v_message text; v_notification uuid;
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
  INSERT INTO public.notifications(recipient_user_id,patient_id,title,body,category,channel) VALUES(v_recipient,p_patient_id,'Patient SOS',v_message,'sos','in_app') RETURNING id INTO v_notification;
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_recipient AND p.role='guardian') THEN
   INSERT INTO app_private.sos_email_outbox(notification_id,patient_id,sender_user_id,guardian_user_id) VALUES(v_notification,p_patient_id,v_uid,v_recipient);
  END IF;
  v_count:=v_count+1;
 END LOOP;
 RETURN v_count;
END; $function$;
-- Service-only worker: recheck active guardian relationship and confirmed account email before sending.
CREATE OR REPLACE FUNCTION public.claim_sos_email_jobs(p_sender uuid)
RETURNS TABLE(notification_id uuid,recipient_email text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE app_private.sos_email_outbox q SET status='expired',completed_at=now()
 WHERE q.status IN ('queued','processing','failed') AND q.created_at<now()-interval '10 minutes';
 RETURN QUERY
 WITH candidates AS (
 SELECT q.notification_id,u.email
 FROM app_private.sos_email_outbox q
 JOIN public.guardian_patient_links g ON g.patient_id=q.patient_id AND g.guardian_user_id=q.guardian_user_id
 JOIN public.profiles p ON p.id=q.guardian_user_id AND p.role='guardian' AND p.account_status='active'
 JOIN public.patient_profiles pp ON pp.id=q.patient_id AND pp.linked_user_id=q.sender_user_id
 JOIN auth.users u ON u.id=q.guardian_user_id AND u.email_confirmed_at IS NOT NULL
 WHERE q.sender_user_id=p_sender AND q.created_at>=now()-interval '10 minutes' AND q.attempts<3
 AND (q.status='queued' OR q.status='failed' OR (q.status='processing' AND q.claimed_at<now()-interval '2 minutes'))
 AND nullif(btrim(u.email),'') IS NOT NULL
 ORDER BY q.created_at LIMIT 20 FOR UPDATE OF q SKIP LOCKED
 ), changed AS (
 UPDATE app_private.sos_email_outbox q SET status='processing',attempts=q.attempts+1,claimed_at=now()
 FROM candidates c WHERE q.notification_id=c.notification_id RETURNING q.notification_id
 )
 SELECT c.notification_id,c.email::text FROM candidates c JOIN changed x ON x.notification_id=c.notification_id;
END; $$;
CREATE OR REPLACE FUNCTION public.finish_sos_email_job(p_notification uuid,p_accepted boolean)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 UPDATE app_private.sos_email_outbox SET status=CASE WHEN p_accepted THEN 'accepted' ELSE 'failed' END,completed_at=now() WHERE notification_id=p_notification AND status='processing';
$$;
REVOKE ALL ON FUNCTION public.claim_sos_email_jobs(uuid),public.finish_sos_email_job(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_sos_email_jobs(uuid),public.finish_sos_email_job(uuid,boolean) TO service_role;
-- Subscribe only to RLS-protected care data. Clients will listen to INSERT/UPDATE, not unfiltered DELETE payloads.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['profiles','guardian_patient_links','doctor_patient_links','medicines','medication_schedules','medication_schedule_items','medication_logs','prescriptions','care_change_requests','devices','device_slots','device_events'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=t) THEN EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',t); END IF;
 END LOOP;
END $$;
