-- Backward-compatible, additive changes for patient-read-only device status and Web Push.
-- This migration must be tested on a staging Supabase branch before production.

ALTER TABLE public.devices
  ADD COLUMN IF NOT EXISTS lid_status text NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS last_lid_event_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_lid_open_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_dispensed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'devices_lid_status_check'
      AND conrelid = 'public.devices'::regclass
  ) THEN
    ALTER TABLE public.devices
      ADD CONSTRAINT devices_lid_status_check
      CHECK (lid_status IN ('open','closed','unknown'));
  END IF;
END
$$;

-- A linked Patient can see the connection state of their own dispenser.
-- Guardian access remains governed by the existing Guardian policies.
DROP POLICY IF EXISTS devices_select_linked_patient ON public.devices;
CREATE POLICY devices_select_linked_patient
ON public.devices FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.patient_profiles pp
    WHERE pp.id = public.devices.patient_id
      AND pp.linked_user_id = (SELECT auth.uid())
  )
);

-- Patients may read events for their own dispenser, but not slot administration.
DROP POLICY IF EXISTS device_events_select_linked_patient ON public.device_events;
CREATE POLICY device_events_select_linked_patient
ON public.device_events FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.devices d
    JOIN public.patient_profiles pp ON pp.id = d.patient_id
    WHERE d.id = public.device_events.device_id
      AND pp.linked_user_id = (SELECT auth.uid())
  )
);

-- pg_net is used only by the backend Cron dispatcher, never by browser clients.
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Each signed-in account can manage only its own Web Push browser subscriptions.
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL CHECK (length(endpoint) BETWEEN 1 AND 2048),
  p256dh text NOT NULL CHECK (length(p256dh) BETWEEN 1 AND 256),
  auth text NOT NULL CHECK (length(auth) BETWEEN 1 AND 128),
  expiration_time timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, endpoint)
);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;
DROP POLICY IF EXISTS push_subscriptions_select_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_select_own
ON public.push_subscriptions FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS push_subscriptions_insert_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_insert_own
ON public.push_subscriptions FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS push_subscriptions_update_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_update_own
ON public.push_subscriptions FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS push_subscriptions_delete_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_delete_own
ON public.push_subscriptions FOR DELETE TO authenticated
USING (user_id = (SELECT auth.uid()));

-- Server-only retry queue. It is deliberately not exposed to browser roles.
CREATE TABLE IF NOT EXISTS public.push_delivery_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.push_subscriptions(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','sent','failed','cancelled')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (notification_id, subscription_id)
);
ALTER TABLE public.push_delivery_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_delivery_jobs FROM anon, authenticated;
GRANT ALL ON public.push_delivery_jobs TO service_role;
CREATE INDEX IF NOT EXISTS push_delivery_jobs_due_idx
ON public.push_delivery_jobs(status, next_attempt_at, created_at)
WHERE status IN ('pending','failed');

CREATE OR REPLACE FUNCTION app_private.enqueue_medimate_push_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
BEGIN
  IF NEW.channel NOT IN ('in_app','push') THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.push_subscriptions ps
    WHERE ps.user_id = NEW.recipient_user_id
      AND (ps.expiration_time IS NULL OR ps.expiration_time > now())
  ) THEN
    INSERT INTO public.push_delivery_jobs(notification_id, recipient_user_id, subscription_id)
    SELECT NEW.id, NEW.recipient_user_id, ps.id
    FROM public.push_subscriptions ps
    WHERE ps.user_id = NEW.recipient_user_id
      AND (ps.expiration_time IS NULL OR ps.expiration_time > now())
    ON CONFLICT (notification_id, subscription_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS notifications_enqueue_medimate_push ON public.notifications;
CREATE TRIGGER notifications_enqueue_medimate_push
AFTER INSERT ON public.notifications
FOR EACH ROW EXECUTE FUNCTION app_private.enqueue_medimate_push_delivery();

-- Notify linked Guardians only after a human Patient/Guardian confirmation.
-- Sensor/dispense/lid events are intentionally excluded: they do not prove ingestion.
CREATE OR REPLACE FUNCTION app_private.notify_guardians_of_human_dose_confirmation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_guardian record;
BEGIN
  IF NEW.status NOT IN ('taken','delayed')
     OR NEW.confirmation_source NOT IN ('manual','guardian','patient') THEN
    RETURN NEW;
  END IF;

  FOR v_guardian IN
    SELECT gl.guardian_user_id
    FROM public.guardian_patient_links gl
    WHERE gl.patient_id = NEW.patient_id
  LOOP
    INSERT INTO public.notifications
      (recipient_user_id, patient_id, title, body, category, channel, dedupe_key)
    VALUES
      (v_guardian.guardian_user_id, NEW.patient_id,
       'Medication confirmation received',
       'A patient or caregiver recorded a medication confirmation. Open Medi-Mate to review the care history.',
       'medication', 'in_app',
       'human-dose-confirmed:' || NEW.id::text || ':' || v_guardian.guardian_user_id::text)
    ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  END LOOP;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS medication_logs_notify_human_confirmation ON public.medication_logs;
CREATE TRIGGER medication_logs_notify_human_confirmation
AFTER INSERT ON public.medication_logs
FOR EACH ROW EXECUTE FUNCTION app_private.notify_guardians_of_human_dose_confirmation();

-- Transition stale online devices to Offline once, then notify only linked Guardians
-- and the linked Patient account. Subsequent reconnect/alert cycles use a new heartbeat.
CREATE OR REPLACE FUNCTION app_private.process_medimate_device_status()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_device record;
  v_recipient record;
  v_dedupe text;
BEGIN
  FOR v_device IN
    UPDATE public.devices d
       SET status = 'offline', updated_at = now()
     WHERE d.status = 'online'
       AND (d.last_seen_at IS NULL OR d.last_seen_at < now() - interval '5 minutes')
    RETURNING d.id, d.patient_id, d.device_name, d.last_seen_at
  LOOP
    FOR v_recipient IN
      SELECT gl.guardian_user_id AS user_id
      FROM public.guardian_patient_links gl
      WHERE gl.patient_id = v_device.patient_id
      UNION
      SELECT pp.linked_user_id AS user_id
      FROM public.patient_profiles pp
      WHERE pp.id = v_device.patient_id AND pp.linked_user_id IS NOT NULL
    LOOP
      v_dedupe := 'device-offline:' || v_device.id::text || ':' ||
        coalesce(v_device.last_seen_at::text, 'never') || ':' || v_recipient.user_id::text;

      INSERT INTO public.notifications
        (recipient_user_id, patient_id, title, body, category, channel, dedupe_key)
      VALUES
        (v_recipient.user_id, v_device.patient_id,
         'Dispenser connection lost',
         'Your linked Medi-Mate dispenser has not sent a recent heartbeat. Check its power and Wi-Fi connection.',
         'device', 'in_app', v_dedupe)
      ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END LOOP;
  END LOOP;
END;
$function$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT jobid FROM cron.job WHERE jobname = 'medimate-minute-device-status'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
  PERFORM cron.schedule(
    'medimate-minute-device-status',
    '* * * * *',
    'select app_private.process_medimate_device_status();'
  );
END
$$;

-- Emit one dose-due notification per scheduled occurrence for the Patient and linked Guardians.
-- The job is minute-granular; it does not command or prove physical dispensing.
CREATE OR REPLACE FUNCTION app_private.process_medimate_dose_due_alerts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_local_now timestamp without time zone;
  v_local_date date;
  v_due_local timestamp without time zone;
  v_due timestamptz;
  r record;
  g record;
  v_key text;
  v_meta jsonb;
  v_grace integer;
  v_patient_notify boolean;
BEGIN
  v_local_now := timezone('Asia/Colombo', statement_timestamp());
  v_local_date := v_local_now::date;

  FOR r IN
    SELECT
      ms.id,
      ms.patient_id,
      ms.medicine_id,
      ms.device_id,
      ms.slot_number,
      ms.scheduled_time,
      ms.days_of_week,
      m.name AS medicine_name,
      pp.linked_user_id
    FROM public.medication_schedules ms
    JOIN public.medicines m ON m.id = ms.medicine_id
    JOIN public.patient_profiles pp ON pp.id = ms.patient_id
    WHERE ms.is_active = true
      AND m.is_active = true
      AND v_local_date >= ms.start_date
      AND (ms.end_date IS NULL OR v_local_date <= ms.end_date)
      AND extract(dow from v_local_date)::smallint = ANY(ms.days_of_week)
  LOOP
    v_due_local := v_local_date + r.scheduled_time;
    v_due := v_due_local AT TIME ZONE 'Asia/Colombo';

    v_patient_notify := true;
    IF r.linked_user_id IS NOT NULL THEN
      SELECT coalesce(np.in_app_enabled, true)
      INTO v_patient_notify
      FROM public.notification_preferences np
      WHERE np.user_id = r.linked_user_id;
      IF NOT FOUND THEN v_patient_notify := true; END IF;
    END IF;

    IF statement_timestamp() >= v_due
       AND statement_timestamp() < v_due + interval '90 seconds' THEN
      v_meta := jsonb_build_object(
        'schedule_id', r.id,
        'scheduled_for', v_due,
        'slot_number', r.slot_number,
        'medicine_name', r.medicine_name,
        'action', 'medication_confirmation'
      );

      IF r.linked_user_id IS NOT NULL AND v_patient_notify THEN
        v_key := 'dose-due-patient:' || r.id::text || ':' || v_local_date::text || ':' || r.linked_user_id::text;
        INSERT INTO public.notifications
          (recipient_user_id, patient_id, title, body, category, channel, dedupe_key, metadata)
        VALUES
          (r.linked_user_id, r.patient_id, 'Time to take your medicine',
           'Your scheduled medicine time is now due. Open Medi-Mate to review the dose.',
           'medication', 'in_app', v_key, v_meta)
        ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
      END IF;

      FOR g IN
        SELECT gl.guardian_user_id
        FROM public.guardian_patient_links gl
        LEFT JOIN public.notification_preferences np ON np.user_id = gl.guardian_user_id
        WHERE gl.patient_id = r.patient_id
          AND coalesce(np.in_app_enabled, true) = true
      LOOP
        v_key := 'dose-due-guardian:' || r.id::text || ':' || v_local_date::text || ':' || g.guardian_user_id::text;
        INSERT INTO public.notifications
          (recipient_user_id, patient_id, title, body, category, channel, dedupe_key, metadata)
        VALUES
          (g.guardian_user_id, r.patient_id, 'Patient medicine time is due',
           'A scheduled medicine time is now due. Check Medi-Mate for the Patient confirmation.',
           'medication', 'in_app', v_key, v_meta)
        ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
      END LOOP;
    END IF;

    SELECT coalesce(min(np.missed_dose_grace_minutes), 30)
    INTO v_grace
    FROM public.guardian_patient_links gl
    LEFT JOIN public.notification_preferences np ON np.user_id = gl.guardian_user_id
    WHERE gl.patient_id = r.patient_id;
    IF v_grace IS NULL THEN v_grace := 30; END IF;

    -- Alert about a missing human confirmation without labelling the dose as taken/missed.
    -- Existing automatic missed-dose alerts remain authoritative when they already created a missed log.
    IF statement_timestamp() >= v_due + make_interval(mins => v_grace)
       AND NOT EXISTS (
         SELECT 1 FROM public.medication_logs ml
         WHERE ml.schedule_id = r.id
           AND ml.scheduled_for = v_due
           AND ml.status IN ('taken', 'delayed', 'skipped', 'missed')
       ) THEN
      v_meta := jsonb_build_object(
        'schedule_id', r.id,
        'scheduled_for', v_due,
        'slot_number', r.slot_number,
        'medicine_name', r.medicine_name,
        'action', 'medication_confirmation'
      );

      IF r.linked_user_id IS NOT NULL AND v_patient_notify THEN
        v_key := 'dose-unconfirmed-patient:' || r.id::text || ':' || v_local_date::text || ':' || r.linked_user_id::text;
        INSERT INTO public.notifications
          (recipient_user_id, patient_id, title, body, category, channel, dedupe_key, metadata)
        VALUES
          (r.linked_user_id, r.patient_id, 'Medicine intake not confirmed',
           'No Patient or Guardian intake confirmation is recorded after the grace period. Please review the care plan.',
           'medication', 'in_app', v_key, v_meta)
        ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
      END IF;

      FOR g IN
        SELECT gl.guardian_user_id
        FROM public.guardian_patient_links gl
        LEFT JOIN public.notification_preferences np ON np.user_id = gl.guardian_user_id
        WHERE gl.patient_id = r.patient_id
          AND coalesce(np.in_app_enabled, true) = true
          AND coalesce(np.missed_dose_alert, true) = true
      LOOP
        v_key := 'dose-unconfirmed-guardian:' || r.id::text || ':' || v_local_date::text || ':' || g.guardian_user_id::text;
        INSERT INTO public.notifications
          (recipient_user_id, patient_id, title, body, category, channel, dedupe_key, metadata)
        VALUES
          (g.guardian_user_id, r.patient_id, 'Urgent: medicine intake not confirmed',
           'No Patient or Guardian intake confirmation is recorded after the grace period. Check on the Patient and review the dispenser status.',
           'medication', 'in_app', v_key, v_meta)
        ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
      END LOOP;
    END IF;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.process_medimate_dose_due_alerts() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT jobid FROM cron.job WHERE jobname = 'medimate-minute-dose-alerts'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
  PERFORM cron.schedule(
    'medimate-minute-dose-alerts',
    '* * * * *',
    'select app_private.process_medimate_dose_due_alerts();'
  );
END
$$;

