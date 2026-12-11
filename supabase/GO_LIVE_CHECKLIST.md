# Medimate LK — Go-live checklist

This checklist separates the items already deployed from the external account settings and physical-device checks that still need an owner action.

## A. Already deployed in the connected Supabase project

- [x] PostgreSQL schema with 16 public tables.
- [x] RLS enabled on all 16 public tables.
- [x] Guardian and Patient relationships plus Doctor access scoped to each Guardian-authorised patient link.
- [x] Private Storage bucket `medimate-private` and object policies.
- [x] Device auto-provisioning of 21 slot records.
- [x] Device Edge Function `medimate-device` (active version 8).
- [x] Device token provisioning: random token shown once; SHA-256 hash stored server-side.
- [x] Device heartbeat / battery telemetry endpoint and estimated-runtime calculation fields.
- [x] Device event validation against Sri Lanka local schedule, weekday, start/end date and physical slot.
- [x] `last_sync_at` changes only after production firmware confirms it validated and persisted the schedule using `schedule_synced`.
- [x] Medication logs require sensor-confirmed `compartment_opened`; button presses alone do not mark a dose taken.
- [x] Device, slot and device-event reads are restricted to linked Guardians; Patient and Doctor roles do not receive device-management data.
- [x] Unique database index blocks duplicate logs for one schedule occurrence.
- [x] Supabase Cron job `medimate-minute-reminders`, active once per minute.
- [x] In-app Guardian and Patient pre-reminders, deduplication and configurable missed-dose grace logic.
- [x] Migration 202612090004: role protection, patient-level integrity triggers, sensor-source compatibility and atomic patient/schedule RPCs.
- [x] Migration 202612090005: least-privilege browser grants applied after the new RPC-based frontend was deployed.
- [x] Transaction smoke test after both migrations: patient + Guardian link, medicine, device + 21 slots, schedule move + old-slot release, and sensor log; all test records rolled back.

## B. Supabase Dashboard actions

### 1. Data API access and table grants

- [x] The `public` schema is enabled in the Data API exposed schemas.
- [x] All 16 public tables have RLS enabled.
- [x] The 15 application tables expose authenticated SELECT access with RLS; `device_credentials` remains server-only.
- [x] Browser writes use least-privilege column grants. Patient creation, Guardian linking, schedule/slot changes, Doctor self-registration and Doctor invite-code linking use validated RPCs; dose logs are server/device-function writes only.
- [x] Browser clients cannot change `profiles.role`, `profiles.account_status`, `profiles.role_confirmed` or `doctor_profiles.verification_status`.
- [x] No public table has SELECT access for the `anon` role.
- [x] `public.device_credentials` intentionally has no client-facing policies or table grants; device credentials are accessed only by privileged server-side code.

Do not expose tables to anonymous users just to change the dashboard's table counter. Keep RLS enabled. The browser uses the Supabase publishable key, not a service-role key.

### 2. Authentication URL configuration

In **Authentication → URL Configuration**:

- Set the production Site URL to `https://medimatelk.github.io/Medimate-LK/`.
- Add `http://localhost:5500/**` for local testing.
- Add `http://127.0.0.1:5500/**` for local testing.
- Add `https://medimatelk.github.io/Medimate-LK/**` as an allowed redirect URL.

### 3. Email confirmation delivery

Email/password signup uses the Supabase confirmation flow. For reliable real-user delivery, configure a verified sender and SMTP/email provider, check the confirmation email template, and test signup plus password reset. Until SMTP/provider delivery is configured, do not promise reliable delivery to client users.

### 4. Google sign-in

The app already exposes Google sign-in and preserves the selected role through the OAuth redirect. The provider itself still needs credentials:

1. Create a Google Cloud **Web application** OAuth client.
2. Add the local site origin `http://localhost:5500` to Authorized JavaScript origins.
3. Add the actual GitHub Pages origin after deployment (`https://medimatelk.github.io`).
4. Add this Authorized redirect URI:

   `https://ydoshqpfdcquryungybs.supabase.co/auth/v1/callback`

5. In Supabase **Authentication → Providers → Google**, enable Google and paste the Client ID and Client Secret.
6. Test Guardian, Patient and Doctor role selection with separate test accounts. Never put the Google Client Secret in this repository.

## C. GitHub Pages deployment

- [x] Source archive extracted and application files committed to `main`.
- [x] GitHub Actions deployment workflow configured.
- [x] Browser Supabase configuration and JavaScript syntax checks passed.
- [x] GitHub Pages artifact uploaded and deployment reported successful (workflow run 48157591294; production HTTP smoke checks passed).
- [x] Audited frontend cache version deployed: `app.js?v=20261209-0415`.
- [x] Live URL: https://medimatelk.github.io/Medimate-LK/
- [ ] Add the live URL to Supabase Authentication → URL Configuration as the Site URL and allowed redirect URL.
- [ ] Open the live app on a phone and desktop, then test the complete Guardian, Patient and Doctor sign-in flows with synthetic accounts.

## D. Doctor registration and patient connections

For the current prototype/showcase, a Doctor can register directly and submit a registration number, specialisation and workplace. The app generates a unique `MEDDOC-XXXXXXXXXX` invite code. A Guardian enters that code on an individual patient card to grant the Doctor access to that patient only. The Doctor can review linked medicine records and read the schedule; the Guardian remains responsible for dispenser controls and dose-slot assignments.

This prototype self-registration does **not** independently verify professional credentials. Use synthetic patient information in the demonstration. Before public clinical deployment, enable formal credential verification and require independent verification before access to real patient records.

- [x] Doctor self-registration and unique invite-code generation RPC.
- [x] Guardian-authorised per-patient Doctor linking.
- [x] Rejected Doctor registrations cannot self-reactivate.
- [ ] Browser test with separate Guardian, Patient and Doctor accounts.
- [ ] Independent professional credential verification before real-patient use.

## E. Prescriptions, multi-medicine dose slots and messaging

- [x] Prescription records are readable by linked Guardian, Patient and Doctor accounts.
- [x] Only Guardians can insert, edit or delete prescription records; Doctors and Patients are read-only.
- [x] One dose schedule can contain multiple medicine items with an individual dose amount and unit per medicine.
- [x] The bundle is saved atomically with the Guardian-owned schedule and physical slot mapping.
- [x] Message read receipts allow the recipient to update only the `read_at` column.
- [ ] Test prescription PDF/image upload, replacement and download in a real browser.
- [ ] Test Guardian–Doctor and Guardian–Patient private conversations using separate accounts.

## E. Interface, navigation and support QA

- [x] Reworked buttons, cards, typography, spacing and blended teal/blue surfaces for a cleaner responsive app appearance.
- [x] Role-specific Guardian/family, Patient and Doctor illustrations on sign-in.
- [x] Fixed viewport application shell; only the inner content panel scrolls when a section exceeds the available height.
- [x] Removed the redundant sidebar close icon and hide the hamburger control on desktop.
- [x] Added a draggable floating private Messenger launcher with remembered position.
- [x] Added conversation history, New chat flow, one-to-one recipient selection and recipient-only read receipts.
- [x] Added separate page-aware Quick Help panel and expanded role-specific Info & Guide instructions.
- [x] Added unread notification badge/count, periodic refresh and mark-all-read action.
- [x] Added profile popover with account details; sign-out is in Account settings.
- [x] Added current-password verification and new-password confirmation before password changes.
- [ ] Perform real-browser interaction checks on desktop, tablet and phone for every role, including keyboard, touch and screen-reader flows.

## F. ESP32 commissioning

Before real medication is loaded:

- [ ] Confirm exact ESP32 board and firmware framework.
- [ ] Confirm servo motor model, drive mechanism, supply and safe stall-current margin.
- [ ] Confirm exact 21-slot mechanical geometry, indexing/position map and homing/reference method.
- [ ] Confirm buzzer, display, button and optional compartment sensor.
- [ ] Confirm RTC module and time-loss recovery.
- [ ] Confirm battery chemistry, series/parallel arrangement, rated capacity and protection circuit.
- [ ] Confirm voltage sensing or fuel-gauge IC, ADC divider/calibration and safe low-voltage cutoff.
- [ ] Measure average current over a representative operating cycle (ESP32 idle/Wi-Fi, buzzer, servo operations and display).
- [ ] Engineering team must calibrate battery capacity and measured average current internally before showing remaining-runtime estimates. These are not patient/Guardian-facing inputs.
- [ ] Provision each device from the Guardian Device page and store its one-time device token only in private ESP32 firmware configuration.
- [ ] Keep a local schedule and RTC so buzzer/servo operation does not depend on continuous Wi-Fi.
- [ ] Send a heartbeat at least once per minute while online.
- [ ] For `button_pressed`, send a stable `event_id`, `slot_number` and `payload.scheduled_for` as a timezone-aware ISO 8601 timestamp. This records a request only.
- [ ] After a physical compartment sensor confirms an opening, send a separate `compartment_opened` event with `payload.sensor_confirmed: true` and the same scheduled occurrence timestamp.
- [ ] Test retry/deduplication, invalid slot, servo jam, power failure, RTC reset, Wi-Fi loss, manual emergency access and low battery.

The remaining-runtime value is an estimate, not a guaranteed runtime. It must be calibrated after the final battery, regulator, servo and firmware duty cycle are selected.

## G. Notification scope

- [x] In-app notifications: active through Supabase tables and scheduled reminder processing.
- [x] Guardian pre-reminder default: 15 minutes.
- [x] Patient pre-reminder default: 5 minutes; per-schedule lead time can be adjusted.
- [x] Missed-dose grace default: 30 minutes; account setting supports 15/30/45/60 minutes.
- [ ] Email delivery: requires verified SMTP/provider setup and a sending workflow.
- [ ] SMS delivery: requires an approved SMS provider and credentials.
- [ ] WhatsApp delivery: requires WhatsApp Business Platform/provider credentials and approved templates/consent where applicable.

The current deployed Cron job creates in-app records only. It does not send WhatsApp, SMS or external email messages.

## H. Demo and safety validation

- [x] Existing test Guardian, Patient and Doctor accounts used for transaction-only role smoke tests; Doctor status was restored to pending after each test.
- [x] Database transaction smoke test: Guardian medicine/device registration, all 21 slots, schedule create/edit/pause/reactivate, slot release/reservation and occupied-slot conflict rejection.
- [x] Verify Patient can read their linked profile, medicines, schedules and prescriptions, while device telemetry remains Guardian-only and direct dose-log writes are blocked.
- [x] Prior transaction smoke tests covered Doctor patient access, medicine creation, prescription records and cross-role messaging with temporary verification. Re-run them for the new invite-code self-registration path before clinical use.
- [x] Reminder function smoke test: Guardian and Patient pre-reminders, missed-dose log/alert and deduplication; test transaction rolled back.
- [x] Messaging smoke test: Guardian ↔ Doctor ↔ Patient delivery and notification read-state update; test transaction rolled back.
- [x] Supabase Security Advisor recheck: no exposed `SECURITY DEFINER` RPC warnings remain; `device_credentials` has no client policies by design.
- [ ] Enable leaked-password protection in Supabase Auth settings before public launch.
- [ ] Create separate synthetic Auth users to test first-time patient link-code redemption in a dedicated staging environment.
- [ ] Upload/download real sample prescription files and medicine images through Supabase Storage.
- [ ] Verify Guardian sees the correct patient's live device battery and physical activity with an actual ESP32.
- [ ] Test schedule changes and slot assignments before syncing to the physical device.
- [x] Schedule data model supports multiple medicine items, each with its own dose amount and unit, inside one dose schedule/physical compartment.
- [ ] Physically verify that the actual compartment can safely hold the intended combination of tablets/capsules/liquid packaging. Database support does not prove mechanical compatibility.
- [ ] Confirm `button_pressed` represents a request only; only sensor-confirmed `compartment_opened` creates a medication log, and neither event proves swallowing.
- [ ] Do not use the demo as a certified medical device or for clinical decision-making until appropriate testing, risk controls and regulatory review are completed.
