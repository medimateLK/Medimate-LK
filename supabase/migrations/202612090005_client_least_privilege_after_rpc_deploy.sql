-- Apply only after the frontend using create_patient_with_guardian()
-- and save_medication_schedule() has been deployed to GitHub Pages.
-- This removes legacy browser write paths after the atomic RPC workflows are live.

DROP POLICY IF EXISTS patient_profiles_insert ON public.patient_profiles;
DROP POLICY IF EXISTS patient_profiles_delete ON public.patient_profiles;
DROP POLICY IF EXISTS guardian_links_insert ON public.guardian_patient_links;
DROP POLICY IF EXISTS guardian_links_delete ON public.guardian_patient_links;
DROP POLICY IF EXISTS schedules_insert ON public.medication_schedules;
DROP POLICY IF EXISTS schedules_update ON public.medication_schedules;
DROP POLICY IF EXISTS schedules_delete ON public.medication_schedules;
DROP POLICY IF EXISTS slots_insert ON public.device_slots;
DROP POLICY IF EXISTS slots_update ON public.device_slots;
DROP POLICY IF EXISTS slots_delete ON public.device_slots;

REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

GRANT SELECT ON
  public.profiles,
  public.patient_profiles,
  public.guardian_patient_links,
  public.doctor_patient_links,
  public.doctor_profiles,
  public.medicines,
  public.devices,
  public.device_slots,
  public.device_events,
  public.medication_schedules,
  public.medication_logs,
  public.prescriptions,
  public.messages,
  public.notifications,
  public.notification_preferences
TO authenticated;

GRANT INSERT (id, role, full_name, email, account_status)
  ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone, email)
  ON public.profiles TO authenticated;

GRANT UPDATE (full_name, date_of_birth, gender, phone, email, address,
              emergency_contact_name, emergency_contact_phone, medical_notes)
  ON public.patient_profiles TO authenticated;

GRANT INSERT (doctor_user_id, registration_number, specialization, workplace)
  ON public.doctor_profiles TO authenticated;
GRANT UPDATE (doctor_user_id, registration_number, specialization, workplace)
  ON public.doctor_profiles TO authenticated;

GRANT INSERT (patient_id, created_by, name, strength, dosage_form, dose_amount,
              dose_unit, route, start_date, end_date, instructions, is_active, image_path)
  ON public.medicines TO authenticated;
GRANT UPDATE (name, strength, dosage_form, dose_amount, dose_unit, route,
              start_date, end_date, instructions, is_active, image_path)
  ON public.medicines TO authenticated;

GRANT INSERT (patient_id, device_name, device_code, battery_capacity_mah, average_current_ma)
  ON public.devices TO authenticated;

GRANT INSERT (patient_id, uploaded_by, doctor_name, clinic_name, prescription_date,
              file_path, file_name, notes)
  ON public.prescriptions TO authenticated;

GRANT INSERT (patient_id, sender_user_id, recipient_user_id, message_text)
  ON public.messages TO authenticated;

GRANT UPDATE (is_read)
  ON public.notifications TO authenticated;

GRANT INSERT (user_id, guardian_lead_minutes, patient_lead_minutes,
              missed_dose_grace_minutes, missed_dose_alert)
  ON public.notification_preferences TO authenticated;
GRANT UPDATE (user_id, guardian_lead_minutes, patient_lead_minutes,
              missed_dose_grace_minutes, missed_dose_alert)
  ON public.notification_preferences TO authenticated;

-- The service role remains reserved for trusted server-side code.
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
