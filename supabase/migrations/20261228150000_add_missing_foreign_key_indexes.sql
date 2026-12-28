-- Add covering indexes for foreign keys identified by Supabase Performance Advisor.
-- Existing primary/unique and patient lookup indexes are intentionally reused.
CREATE INDEX IF NOT EXISTS sos_email_outbox_guardian_user_id_idx
  ON app_private.sos_email_outbox (guardian_user_id);
CREATE INDEX IF NOT EXISTS sos_email_outbox_patient_id_idx
  ON app_private.sos_email_outbox (patient_id);
CREATE INDEX IF NOT EXISTS sos_email_outbox_sender_user_id_idx
  ON app_private.sos_email_outbox (sender_user_id);
CREATE INDEX IF NOT EXISTS care_change_requests_doctor_user_id_idx
  ON public.care_change_requests (doctor_user_id);
CREATE INDEX IF NOT EXISTS care_change_requests_guardian_user_id_idx
  ON public.care_change_requests (guardian_user_id);
CREATE INDEX IF NOT EXISTS care_change_requests_reviewed_by_idx
  ON public.care_change_requests (reviewed_by);
CREATE INDEX IF NOT EXISTS medication_reminder_snoozes_patient_id_idx
  ON public.medication_reminder_snoozes (patient_id);
CREATE INDEX IF NOT EXISTS medication_reminder_snoozes_schedule_id_idx
  ON public.medication_reminder_snoozes (schedule_id);
CREATE INDEX IF NOT EXISTS push_delivery_jobs_recipient_user_id_idx
  ON public.push_delivery_jobs (recipient_user_id);
CREATE INDEX IF NOT EXISTS push_delivery_jobs_subscription_id_idx
  ON public.push_delivery_jobs (subscription_id);
