-- Safe, account-scoped snooze support for notification action buttons.
CREATE TABLE IF NOT EXISTS public.medication_reminder_snoozes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patient_profiles(id) ON DELETE CASCADE,
  schedule_id uuid NOT NULL REFERENCES public.medication_schedules(id) ON DELETE CASCADE,
  scheduled_for timestamptz NOT NULL,
  remind_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE(user_id, schedule_id, scheduled_for)
);
ALTER TABLE public.medication_reminder_snoozes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.medication_reminder_snoozes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.medication_reminder_snoozes TO service_role;
CREATE INDEX IF NOT EXISTS medication_reminder_snoozes_due_idx
ON public.medication_reminder_snoozes(remind_at)
WHERE sent_at IS NULL;

CREATE OR REPLACE FUNCTION public.snooze_medication_reminder(
  p_schedule_id uuid,
  p_scheduled_for timestamptz,
  p_minutes integer DEFAULT 5
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_patient uuid;
  v_remind_at timestamptz;
BEGIN
  IF v_user IS NULL OR p_schedule_id IS NULL OR p_scheduled_for IS NULL
     OR p_minutes IS NULL OR p_minutes < 1 OR p_minutes > 30 THEN
    RAISE EXCEPTION 'A valid reminder and snooze interval (1–30 minutes) are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT patient_id INTO v_patient
  FROM public.medication_schedules
  WHERE id = p_schedule_id AND is_active = true;
  IF v_patient IS NULL THEN
    RAISE EXCEPTION 'Active medication schedule not found.';
  END IF;

  IF NOT (
    app_private.can_manage_patient(v_patient)
    OR EXISTS (
      SELECT 1 FROM public.patient_profiles pp
      WHERE pp.id = v_patient AND pp.linked_user_id = v_user
    )
  ) OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_user AND p.account_status = 'active'
      AND p.role IN ('guardian','patient')
  ) THEN
    RAISE EXCEPTION 'Patient or linked Guardian authorization required.'
      USING ERRCODE = '42501';
  END IF;

  v_remind_at := now() + make_interval(mins => p_minutes);
  INSERT INTO public.medication_reminder_snoozes
    (user_id, patient_id, schedule_id, scheduled_for, remind_at, sent_at)
  VALUES
    (v_user, v_patient, p_schedule_id, p_scheduled_for, v_remind_at, NULL)
  ON CONFLICT (user_id, schedule_id, scheduled_for)
  DO UPDATE SET remind_at = EXCLUDED.remind_at, sent_at = NULL, created_at = now()
  RETURNING remind_at INTO v_remind_at;

  RETURN v_remind_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.snooze_medication_reminder(uuid,timestamptz,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.snooze_medication_reminder(uuid,timestamptz,integer) TO authenticated;

CREATE OR REPLACE FUNCTION app_private.process_medimate_snoozed_reminders()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT s.id, s.user_id, s.patient_id, s.schedule_id, s.scheduled_for,
           ms.slot_number, m.name AS medicine_name
    FROM public.medication_reminder_snoozes s
    JOIN public.medication_schedules ms ON ms.id = s.schedule_id
    JOIN public.medicines m ON m.id = ms.medicine_id
    WHERE s.sent_at IS NULL AND s.remind_at <= now()
    FOR UPDATE OF s SKIP LOCKED
  LOOP
    INSERT INTO public.notifications
      (recipient_user_id, patient_id, title, body, category, channel, dedupe_key, metadata)
    VALUES
      (r.user_id, r.patient_id, 'Medicine reminder',
       'Your snoozed medicine reminder is due. Open Medi-Mate to review and confirm the dose.',
       'medication', 'in_app',
       'snoozed-dose:' || r.id::text,
       jsonb_build_object(
         'schedule_id', r.schedule_id,
         'scheduled_for', r.scheduled_for,
         'slot_number', r.slot_number,
         'medicine_name', r.medicine_name,
         'action', 'medication_confirmation'
       ))
    ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;

    UPDATE public.medication_reminder_snoozes
       SET sent_at = now()
     WHERE id = r.id;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.process_medimate_snoozed_reminders() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT jobid FROM cron.job WHERE jobname = 'medimate-minute-snoozed-reminders'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
  PERFORM cron.schedule(
    'medimate-minute-snoozed-reminders',
    '* * * * *',
    'select app_private.process_medimate_snoozed_reminders();'
  );
END
$$;
