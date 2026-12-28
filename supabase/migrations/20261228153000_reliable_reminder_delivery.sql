-- STAGING FIRST. No motor commands or inferred medication intake.
-- Replaces overlapping reminder producers with one occurrence-based producer.
-- Guardian lead time is 5 minutes; missed means no human confirmation, not proven non-ingestion.
CREATE TABLE IF NOT EXISTS public.medimate_reminder_email_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL REFERENCES public.medication_schedules(id) ON DELETE CASCADE,
  guardian_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scheduled_for timestamptz NOT NULL,
  kind text NOT NULL CHECK (kind IN ('upcoming','unconfirmed')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','cancelled')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  sent_at timestamptz,
  UNIQUE (schedule_id, guardian_user_id, scheduled_for, kind)
);
ALTER TABLE public.medimate_reminder_email_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.medimate_reminder_email_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.medimate_reminder_email_jobs TO service_role;

CREATE OR REPLACE FUNCTION app_private.process_medication_reminders()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET row_security = 'off'
AS $$
DECLARE
  v_now timestamptz := statement_timestamp();
  v_date date := (v_now AT TIME ZONE 'Asia/Colombo')::date;
BEGIN
  -- Yesterday catches after-midnight grace periods; tomorrow catches pre-midnight reminders.
  WITH occurrences AS (
    SELECT ms.id schedule_id, ms.patient_id, ms.slot_number, pp.linked_user_id,
      (days.day + ms.scheduled_time) AT TIME ZONE 'Asia/Colombo' AS due
    FROM public.medication_schedules ms
    JOIN public.medicines m ON m.id = ms.medicine_id AND m.patient_id = ms.patient_id AND m.is_active
    JOIN public.patient_profiles pp ON pp.id = ms.patient_id
    CROSS JOIN (VALUES (v_date - 1), (v_date), (v_date + 1)) days(day)
    WHERE ms.is_active AND days.day >= ms.start_date
      AND (ms.end_date IS NULL OR days.day <= ms.end_date)
      AND extract(dow FROM days.day)::smallint = ANY(ms.days_of_week)
      AND NOT EXISTS (
        SELECT 1 FROM public.medication_schedule_items i
        JOIN public.medicines mi ON mi.id = i.medicine_id
        WHERE i.schedule_id = ms.id AND (mi.patient_id <> ms.patient_id OR NOT mi.is_active)
      )
  ), recipients AS (
    SELECT o.*, gl.guardian_user_id AS user_id, true AS guardian,
      coalesce(np.in_app_enabled,true) AS in_app,
      coalesce(np.email_enabled,true) AS email,
      coalesce(np.missed_dose_alert,true) AS missed,
      coalesce(np.missed_dose_grace_minutes,30) AS grace
    FROM occurrences o JOIN public.guardian_patient_links gl ON gl.patient_id = o.patient_id
    JOIN public.profiles p ON p.id = gl.guardian_user_id AND p.account_status = 'active' AND p.role = 'guardian'
    LEFT JOIN public.notification_preferences np ON np.user_id = gl.guardian_user_id
    UNION ALL
    SELECT o.*, o.linked_user_id, false, coalesce(np.in_app_enabled,true), false, true,
      coalesce(np.missed_dose_grace_minutes,30)
    FROM occurrences o
    JOIN public.profiles p ON p.id = o.linked_user_id AND p.account_status = 'active' AND p.role = 'patient'
    LEFT JOIN public.notification_preferences np ON np.user_id = o.linked_user_id
  ), eligible AS (
    SELECT r.*, k.kind,
      CASE k.kind WHEN 'upcoming' THEN 'Medicine time approaching'
                  WHEN 'due' THEN 'Scheduled medicine time'
                  ELSE 'Medicine intake not confirmed' END AS title,
      CASE k.kind WHEN 'upcoming' THEN 'A scheduled medicine time is approaching. Open Medi-Mate to review.'
                  WHEN 'due' THEN 'A scheduled medicine time is now due. Open Medi-Mate to review.'
                  ELSE 'No human intake confirmation is recorded after the grace period. Check on the patient and review the care plan.' END AS body
    FROM recipients r CROSS JOIN (VALUES ('upcoming'), ('due'), ('unconfirmed')) k(kind)
    WHERE (
      (k.kind = 'upcoming' AND v_now >= r.due - interval '5 minutes' AND v_now < r.due)
      OR (k.kind = 'due' AND v_now >= r.due AND v_now < r.due + interval '5 minutes')
      OR (k.kind = 'unconfirmed' AND r.missed AND v_now >= r.due + make_interval(mins => r.grace)
          AND v_now < r.due + make_interval(mins => r.grace) + interval '10 minutes')
    ) AND NOT EXISTS (
      SELECT 1 FROM public.medication_logs l
      WHERE l.schedule_id = r.schedule_id AND l.scheduled_for = r.due
        AND l.status IN ('taken','delayed','skipped')
    )
  ), notices AS (
    INSERT INTO public.notifications(recipient_user_id,patient_id,title,body,category,channel,dedupe_key,metadata)
    SELECT e.user_id,e.patient_id,e.title,e.body,'medication','in_app',
      'occurrence-v2:'||e.kind||':'||e.schedule_id::text||':'||extract(epoch FROM e.due)::text||':'||e.user_id::text,
      jsonb_build_object('schedule_id',e.schedule_id,'scheduled_for',e.due,'slot_number',e.slot_number,'reminder_kind',e.kind)
    FROM eligible e WHERE e.in_app
    ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
    RETURNING id
  )
  INSERT INTO public.medimate_reminder_email_jobs(schedule_id,guardian_user_id,scheduled_for,kind,expires_at)
  SELECT e.schedule_id,e.user_id,e.due,e.kind,
    CASE WHEN e.kind = 'upcoming' THEN e.due ELSE e.due + make_interval(mins => e.grace) + interval '10 minutes' END
  FROM eligible e WHERE e.guardian AND e.email AND e.kind IN ('upcoming','unconfirmed')
  ON CONFLICT (schedule_id,guardian_user_id,scheduled_for,kind) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION app_private.process_medication_reminders() FROM PUBLIC, anon, authenticated;

-- Existing minute-reminders cron already calls the replacement above.
-- Stop the overlapping due-alert producer to avoid duplicate alerts.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT jobid FROM cron.job WHERE jobname='medimate-minute-dose-alerts'
  LOOP PERFORM cron.unschedule(r.jobid); END LOOP;
END $$;

-- Server-only claim: verify guardian link, active account, verified Auth email,
-- preference, current schedule and human-confirmation state immediately before sending.
CREATE OR REPLACE FUNCTION public.claim_medimate_reminder_email_jobs()
RETURNS TABLE(id uuid, recipient_email text, kind text, attempts integer, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET row_security = 'off'
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service role required'; END IF;
  UPDATE public.medimate_reminder_email_jobs j SET status='cancelled',updated_at=now()
  WHERE j.status IN ('pending','failed','processing') AND
    (j.expires_at <= now() OR j.attempts >= 4 OR NOT EXISTS (
      SELECT 1 FROM public.medication_schedules ms
      JOIN public.guardian_patient_links gl ON gl.patient_id=ms.patient_id AND gl.guardian_user_id=j.guardian_user_id
      JOIN public.profiles p ON p.id=gl.guardian_user_id AND p.role='guardian' AND p.account_status='active'
      JOIN auth.users u ON u.id=p.id AND u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL
      LEFT JOIN public.notification_preferences np ON np.user_id=p.id
      JOIN public.medicines m ON m.id=ms.medicine_id AND m.is_active
      WHERE ms.id=j.schedule_id AND ms.is_active AND coalesce(np.email_enabled,true)
        AND (j.kind<>'unconfirmed' OR coalesce(np.missed_dose_alert,true))
        AND (j.scheduled_for AT TIME ZONE 'Asia/Colombo')::date >= ms.start_date
        AND (ms.end_date IS NULL OR (j.scheduled_for AT TIME ZONE 'Asia/Colombo')::date <= ms.end_date)
        AND (j.scheduled_for AT TIME ZONE 'Asia/Colombo')::time = ms.scheduled_time
        AND extract(dow from j.scheduled_for AT TIME ZONE 'Asia/Colombo')::smallint=ANY(ms.days_of_week)
        AND NOT EXISTS (SELECT 1 FROM public.medication_logs l WHERE l.schedule_id=ms.id AND l.scheduled_for=j.scheduled_for AND l.status IN ('taken','delayed','skipped'))
    ));
  RETURN QUERY
    WITH selected AS (
      SELECT j.id FROM public.medimate_reminder_email_jobs j
      WHERE j.expires_at>now() AND j.attempts<4 AND
       ((j.status IN ('pending','failed') AND j.next_attempt_at<=now())
         OR (j.status='processing' AND j.updated_at<now()-interval '2 minutes'))
      ORDER BY j.expires_at LIMIT 5 FOR UPDATE SKIP LOCKED
    ), claimed AS (
      UPDATE public.medimate_reminder_email_jobs j SET status='processing',attempts=j.attempts+1,updated_at=now()
      FROM selected s WHERE j.id=s.id
      RETURNING j.id,j.guardian_user_id,j.kind,j.attempts,j.expires_at
    )
    SELECT c.id,u.email::text,c.kind,c.attempts,c.expires_at
    FROM claimed c JOIN auth.users u ON u.id=c.guardian_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_medimate_reminder_email_jobs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_medimate_reminder_email_jobs() TO service_role;

-- Multiple successful snoozes of the same occurrence must have new dedupe keys.
-- Check the schedule and the recipient's current relationship again before delivery.
CREATE OR REPLACE FUNCTION app_private.process_medimate_snoozed_reminders()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET row_security = 'off'
AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT s.*,ms.slot_number
    FROM public.medication_reminder_snoozes s
    JOIN public.medication_schedules ms ON ms.id=s.schedule_id AND ms.patient_id=s.patient_id
    WHERE s.sent_at IS NULL AND s.remind_at<=now()
    FOR UPDATE OF s SKIP LOCKED
  LOOP
    IF r.remind_at>now()-interval '10 minutes' AND EXISTS (
      SELECT 1 FROM public.medication_schedules ms
      JOIN public.medicines m ON m.id=ms.medicine_id AND m.is_active
      JOIN public.profiles p ON p.id=r.user_id AND p.account_status='active'
      LEFT JOIN public.notification_preferences np ON np.user_id=p.id
      WHERE ms.id=r.schedule_id AND ms.is_active AND coalesce(np.in_app_enabled,true)
        AND (r.scheduled_for AT TIME ZONE 'Asia/Colombo')::date>=ms.start_date
        AND (ms.end_date IS NULL OR (r.scheduled_for AT TIME ZONE 'Asia/Colombo')::date<=ms.end_date)
        AND (r.scheduled_for AT TIME ZONE 'Asia/Colombo')::time=ms.scheduled_time
        AND extract(dow FROM r.scheduled_for AT TIME ZONE 'Asia/Colombo')::smallint=ANY(ms.days_of_week)
        AND ((p.role='guardian' AND EXISTS(SELECT 1 FROM public.guardian_patient_links g WHERE g.patient_id=r.patient_id AND g.guardian_user_id=r.user_id))
          OR (p.role='patient' AND EXISTS(SELECT 1 FROM public.patient_profiles pp WHERE pp.id=r.patient_id AND pp.linked_user_id=r.user_id)))
        AND NOT EXISTS(SELECT 1 FROM public.medication_logs l WHERE l.schedule_id=r.schedule_id AND l.scheduled_for=r.scheduled_for AND l.status IN ('taken','delayed','skipped'))
    ) THEN
      INSERT INTO public.notifications(recipient_user_id,patient_id,title,body,category,channel,dedupe_key,metadata)
      VALUES(r.user_id,r.patient_id,'Snoozed care reminder','Open Medi-Mate to review the scheduled care time.',
        'medication','in_app','snoozed-v2:'||r.id::text||':'||extract(epoch FROM r.remind_at)::text,
        jsonb_build_object('schedule_id',r.schedule_id,'scheduled_for',r.scheduled_for,'slot_number',r.slot_number,'reminder_kind','snoozed'))
      ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;
    UPDATE public.medication_reminder_snoozes SET sent_at=now() WHERE id=r.id;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION app_private.process_medimate_snoozed_reminders() FROM PUBLIC, anon, authenticated;
