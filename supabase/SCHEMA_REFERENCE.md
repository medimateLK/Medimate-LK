# Medimate Supabase schema reference

Project ref: `ydoshqpfdcquryungybs`  
Schema: `public`  
Database: PostgreSQL 17

The schema was applied to the connected Supabase project. All listed public tables have Row Level Security enabled.

| Table | Purpose | Key relationships |
|---|---|---|
| `profiles` | Auth-linked account, role, role confirmation and contact | `auth.users.id`; role guardian/patient/doctor |
| `patient_profiles` | Patient demographic and emergency information | `linked_user_id`, `created_by` |
| `guardian_patient_links` | Guardian access to patient | guardian profile + patient |
| `doctor_profiles` | Doctor registration and verification state | doctor profile |
| `doctor_patient_links` | Guardian-approved doctor/patient association | doctor profile + patient |
| `medicines` | Patient medication master data | patient, created_by |
| `medication_schedules` | Recurrence, time, dose, per-dose reminder leads and dispenser slot | patient, medicine, device; slot 1–21 |
| `devices` | ESP32 dispenser identity and latest telemetry | patient; battery, voltage, capacity, average current, estimated runtime |
| `device_slots` | 21 physical compartment assignments | device, medicine, schedule |
| `prescriptions` | Doctor/clinic/date, file path and notes | patient, uploader |
| `medication_logs` | Dose confirmation and scheduled/actual timestamps | patient, schedule, medicine, device |
| `device_events` | Idempotent hardware event and telemetry history | device, unique device/event id |
| `messages` | Non-real-time messages between linked care-circle members | patient, sender, recipient |
| `notifications` | In-app alerts for account holders; deduplicated by schedule/date/recipient | recipient, optional patient |
| `notification_preferences` | Reminder channels, lead times and missed-dose grace period | user |
| `device_credentials` | Hashed per-device secret; server-only | device |

## Access model

- `profiles.role` is the canonical application role. `role_confirmed` is used only to complete the first Google OAuth role selection. Browser clients cannot update `role`, `account_status` or `role_confirmed`; the database trigger also blocks escalation if a future grant is accidentally widened.
- Guardian access is controlled by `guardian_patient_links`.
- Device, slot and device-event reads are Guardian-only through `app_private.can_manage_patient()`. Patient and Doctor accounts do not receive dispenser telemetry or provisioning data.
- Patient access is controlled by `patient_profiles.linked_user_id` after a single-use patient link code is redeemed through `link_patient_with_code()`.
- New patient creation and the Guardian relationship are written atomically through `create_patient_with_guardian()`; browser clients cannot insert either row separately.
- Schedule creation, edits, pause/activation, and physical-slot reservation/release are atomic through `save_medication_schedule()`. Browser clients have read-only access to `medication_schedules` and `device_slots`.
- Doctor access requires both an active `doctor_patient_links` row and `doctor_profiles.verification_status = 'verified'` with an active profile. Doctor registration details can be saved while pending, but browser clients cannot self-verify. An authorised administrator uses `supabase/admin/verify_doctor.sql` after independently checking registration.
- Dose logs are not browser-writable. The trusted device Edge Function creates sensor-confirmed logs after validating the schedule, device, slot, local occurrence time and duplicate event.
- Authenticated browser access follows column-level least-privilege grants; `device_credentials` and server-only writes remain unavailable to browser roles.
- `app_private` contains helper functions used by RLS and integrity triggers; its schema is not exposed to the public Data API.
- `device_credentials` is not accessible to browser roles. The Edge Function uses the server-side service-role credential and stores only SHA-256 hashes of per-device tokens.
- Prescription files are held in the private `medimate-private` bucket. File object paths begin with the patient UUID.

## RPC functions

- `link_patient_with_code(p_code text)` — patient self-links to a guardian-created profile using a one-time code.
- `link_doctor_by_email(p_patient_id uuid, p_doctor_email text)` — guardian links a verified Medimate doctor by registered email.
- `complete_social_role(p_role text)` — one-time role selection for a newly created Google OAuth account.
- `create_patient_with_guardian(...)` — atomically creates a patient profile and its initial Guardian link; only an active Guardian can call it.
- `save_medication_schedule(...)` — atomically creates/updates a schedule and reserves/releases the associated dispenser slot; validates patient ownership, slot availability, weekday, dose, reminder and date-range fields.

## Device Edge Function

Function: `medimate-device` (deployed, ACTIVE version 8; JWT gateway verification disabled because the function performs its own per-action authentication).

Actions:

- `provision`: requires a valid guardian Supabase JWT and the guardian's link to the device patient; returns a one-time per-device secret.
- `get_schedule`: requires device ID + device token; returns the device's active schedule.
- telemetry default: requires device ID + device token; accepts `heartbeat`, `button_pressed`, `compartment_opened`, `door_closed`, `low_battery`, `fault`, `schedule_synced`.

`button_pressed` stores the user's release request only and does not create a medication log. A separate `compartment_opened` event with `payload.sensor_confirmed = true` creates the log only after server validation of the device/slot, exact Sri Lanka local scheduled time, active weekday, schedule date range and non-duplicate occurrence. The log uses `confirmation_source = 'device_sensor'`. This proves compartment access, not swallowing. A unique partial index on `(schedule_id, scheduled_for)` prevents duplicate dose logs.

The one-time patient link code is generated by the database and is consumed by `link_patient_with_code()`. Device registration is performed through `public.register_medimate_device()`; the RPC validates the active Guardian/patient relationship and confirms all 21 `device_slots` rows before returning. The browser has no direct INSERT permission on `devices`. Creating or changing a schedule reserves/releases its physical slot in the same database transaction. The Guardian Device page shows recent device event telemetry; Patient and Doctor navigation do not expose device management.

Migrations `202612090004_role_data_integrity_hardening.sql`, `202612090005_client_least_privilege_after_rpc_deploy.sql` and `202612090006_register_medimate_device_rpc.sql` are applied in the connected project. The first adds integrity checks and atomic patient/schedule RPCs; the second removes legacy browser write paths; the third provides secure device registration after the direct insert path was found incompatible with least-privilege grants. Migration `202612090007_private_workflow_rpcs.sql` moves the five privileged public workflow implementations into the non-exposed `app_private` schema and keeps only authenticated `SECURITY INVOKER` wrappers in `public`.

## Scheduled reminders

The `pg_cron` job `medimate-minute-reminders` is active and calls `app_private.process_medication_reminders()` once per minute. It generates deduplicated in-app pre-reminders and missed-dose entries. Missed-dose entries are only created when the assigned device has checked in during the previous five minutes. The default grace period is 30 minutes and can be changed from the account settings.

## Data API note

Supabase Data API schema exposure is configured separately from SQL grants. Enable the `public` schema in the project Data API settings before using the browser client. Keep RLS enabled.
