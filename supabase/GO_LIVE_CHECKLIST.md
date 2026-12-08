# Medimate LK — Go-live checklist

This checklist separates the items already deployed from the external account settings and physical-device checks that still need an owner action.

## A. Already deployed in the connected Supabase project

- [x] PostgreSQL schema with 16 public tables.
- [x] RLS enabled on all 16 public tables.
- [x] Guardian, Patient and verified-Doctor relationship/access rules.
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

## B. Supabase Dashboard actions

### 1. Data API access and table grants

- [x] The `public` schema is enabled in the Data API exposed schemas.
- [x] All 16 public tables have RLS enabled.
- [x] 15 public tables have SELECT/INSERT/UPDATE/DELETE grants for the `authenticated` role; their RLS policies scope access by user/guardian/doctor relationships.
- [x] No public table has SELECT access for the `anon` role.
- [x] `public.device_credentials` intentionally has no client-facing policies or table grants; device credentials are accessed only by privileged server-side code.

Do not expose all 16 tables to anonymous users just to change the dashboard's table counter. Keep the app on authenticated access and retain the RLS policies. The browser uses the Supabase publishable key, not a service-role key.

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
- [x] GitHub Pages artifact uploaded and deployment reported successful.
- [x] Live URL: https://medimatelk.github.io/Medimate-LK/
- [ ] Add the live URL to Supabase Authentication → URL Configuration as the Site URL and allowed redirect URL.
- [ ] Open the live app on a phone and desktop, then test the complete Guardian, Patient and Doctor sign-in flows with synthetic accounts.

## D. Doctor verification and connections

Doctor self-registration is pending by design. An authorised Medimate administrator must verify the clinician's identity/registration before activating the account. Use the exact registered email in the admin-only SQL procedure documented in the project README. Do not provide administrator privileges or self-verification to doctors. A Guardian can then connect an approved doctor from the relevant patient record.

## E. ESP32 commissioning

Before real medication is loaded:

- [ ] Confirm exact ESP32 board and firmware framework.
- [ ] Confirm servo motor model, drive mechanism, supply and safe stall-current margin.
- [ ] Confirm exact 21-slot mechanical geometry, indexing/position map and homing/reference method.
- [ ] Confirm buzzer, display, button and optional compartment sensor.
- [ ] Confirm RTC module and time-loss recovery.
- [ ] Confirm battery chemistry, series/parallel arrangement, rated capacity and protection circuit.
- [ ] Confirm voltage sensing or fuel-gauge IC, ADC divider/calibration and safe low-voltage cutoff.
- [ ] Measure average current over a representative operating cycle (ESP32 idle/Wi-Fi, buzzer, servo operations and display).
- [ ] Set `battery_capacity_mah` and measured `average_current_ma` on the device record before showing remaining-runtime estimates.
- [ ] Provision each device from the Guardian Device page and store its one-time device token only in private ESP32 firmware configuration.
- [ ] Keep a local schedule and RTC so buzzer/servo operation does not depend on continuous Wi-Fi.
- [ ] Send a heartbeat at least once per minute while online.
- [ ] For `button_pressed`, send a stable `event_id`, `slot_number` and `payload.scheduled_for` as a timezone-aware ISO 8601 timestamp. This records a request only.
- [ ] After a physical compartment sensor confirms an opening, send a separate `compartment_opened` event with `payload.sensor_confirmed: true` and the same scheduled occurrence timestamp.
- [ ] Test retry/deduplication, invalid slot, servo jam, power failure, RTC reset, Wi-Fi loss, manual emergency access and low battery.

The remaining-runtime value is an estimate, not a guaranteed runtime. It must be calibrated after the final battery, regulator, servo and firmware duty cycle are selected.

## F. Notification scope

- [x] In-app notifications: active through Supabase tables and scheduled reminder processing.
- [x] Guardian pre-reminder default: 15 minutes.
- [x] Patient pre-reminder default: 5 minutes; per-schedule lead time can be adjusted.
- [x] Missed-dose grace default: 30 minutes; account setting supports 15/30/45/60 minutes.
- [ ] Email delivery: requires verified SMTP/provider setup and a sending workflow.
- [ ] SMS delivery: requires an approved SMS provider and credentials.
- [ ] WhatsApp delivery: requires WhatsApp Business Platform/provider credentials and approved templates/consent where applicable.

The current deployed Cron job creates in-app records only. It does not send WhatsApp, SMS or external email messages.

## G. Demo and safety validation

- [ ] Create synthetic Guardian, Patient and Doctor accounts.
- [ ] Create a fictional patient, medicine, schedule, prescription and demo device.
- [ ] Verify Patient can only read their linked profile and cannot edit medicines/schedules.
- [ ] Verify Doctor is blocked until verified and linked by Guardian.
- [ ] Verify Guardian sees the correct patient's devices, battery and activity.
- [ ] Test schedule changes and slot assignments before syncing to the physical device.
- [ ] Confirm one physical slot represents exactly one medicine intake in the current MVP. If a single dose/compartment must contain several different medicines, the schedule/slot model needs a dose-group extension before use.
- [ ] Confirm `button_pressed` represents a request only; only sensor-confirmed `compartment_opened` creates a medication log, and neither event proves swallowing.
- [ ] Do not use the demo as a certified medical device or for clinical decision-making until appropriate testing, risk controls and regulatory review are completed.
