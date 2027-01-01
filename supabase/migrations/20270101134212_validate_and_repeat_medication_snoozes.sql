-- The existing own-row RLS policy restricts both inserts and updates.
-- Grant only the preference flags the settings form actually submits.
grant insert (in_app_enabled, email_enabled, sms_enabled, whatsapp_enabled),
      update (in_app_enabled, email_enabled, sms_enabled, whatsapp_enabled)
  on public.notification_preferences to authenticated;

-- Private predicate shared by the existing authenticated RPC and its cron worker.
-- A pending reminder can become obsolete while waiting in the queue.
create or replace function app_private.pending_medimate_occurrence(
  p_user uuid, p_patient uuid, p_schedule uuid, p_due timestamptz
) returns boolean language sql stable security invoker set search_path = ''
as $valid$
  select exists (
    select 1 from public.medication_schedules s
    join public.medicines m on m.id=s.medicine_id and m.patient_id=s.patient_id and m.is_active
    join public.profiles u on u.id=p_user and u.account_status='active'
    cross join lateral (select p_due at time zone 'Asia/Colombo' as t) local_time
    where s.id=p_schedule and s.patient_id=p_patient and s.is_active
      and p_due <= now() and p_due > now() - interval '48 hours'
      and local_time.t::date >= s.start_date
      and (s.end_date is null or local_time.t::date <= s.end_date)
      and extract(dow from local_time.t)::smallint=any(s.days_of_week)
      and local_time.t::time=s.scheduled_time
      and ((u.role='guardian' and exists (
        select 1 from public.guardian_patient_links g
        where g.patient_id=p_patient and g.guardian_user_id=p_user
      )) or (u.role='patient' and exists (
        select 1 from public.patient_profiles pp where pp.id=p_patient and pp.linked_user_id=p_user
      )))
      and not exists (
        select 1 from public.medication_logs l where l.schedule_id=s.id
        and l.scheduled_for=p_due and l.status='skipped'
      )
      and exists (
        select 1 from (
          select s.medicine_id as mid
          union select i.medicine_id from public.medication_schedule_items i where i.schedule_id=s.id
        ) dose
        where not exists (
          select 1 from public.medication_logs l where l.schedule_id=s.id and l.medicine_id=dose.mid
            and l.scheduled_for=p_due and l.status in ('taken','delayed')
            and l.confirmation_source in ('guardian','patient','manual')
        )
      )
  );
$valid$;

revoke all on function app_private.pending_medimate_occurrence(uuid,uuid,uuid,timestamptz)
  from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.snooze_medication_reminder(p_schedule_id uuid, p_scheduled_for timestamp with time zone, p_minutes integer DEFAULT 5)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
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

  IF NOT app_private.pending_medimate_occurrence(v_user, v_patient, p_schedule_id, p_scheduled_for) THEN
    RAISE EXCEPTION 'Not a scheduled active occurrence or dose already confirmed.' USING ERRCODE='22023';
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
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT s.id, s.remind_at, s.created_at, ms.updated_at, s.user_id, s.patient_id, s.schedule_id, s.scheduled_for,
           ms.slot_number, m.name AS medicine_name
    FROM public.medication_reminder_snoozes s
    JOIN public.medication_schedules ms ON ms.id = s.schedule_id
    JOIN public.medicines m ON m.id = ms.medicine_id
    WHERE s.sent_at IS NULL AND s.remind_at <= now()
    FOR UPDATE OF s SKIP LOCKED
  LOOP
    IF r.updated_at > r.created_at OR NOT app_private.pending_medimate_occurrence(
         r.user_id, r.patient_id, r.schedule_id, r.scheduled_for
       ) THEN
      -- Discard only this invalid pending job. Leave the dose history alone.
      DELETE FROM public.medication_reminder_snoozes WHERE id = r.id AND sent_at IS NULL;
      CONTINUE;
    END IF;
    INSERT INTO public.notifications
      (recipient_user_id, patient_id, title, body, category, channel, dedupe_key, metadata)
    VALUES
      (r.user_id, r.patient_id, 'Medicine reminder',
       'Your snoozed medicine reminder is due. Open Medi-Mate to review and confirm the dose.',
       'medication', 'in_app',
       'snoozed-dose:' || r.id::text || ':' || extract(epoch from r.remind_at)::text,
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
