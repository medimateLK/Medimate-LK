# Medimate LK — Go-live checklist

This checklist separates the items already deployed from the external account settings and physical-device checks that still need an owner action.

## A. Already deployed in the connected Supabase project

- [x] PostgreSQL schema with 16 public tables.
- [x] RLS enabled on all 16 public tables.
- [x] Guardian, Patient and verified-Doctor relationship/access rules.
- [x] Private Storage bucket `medimate-private` and object policies.
- [x] Device auto-provisioning of 21 slot records.
- [x] Device Edge Function `medimate-device` (active version 5).
- [x] Device token provisioning: random token shown once; SHA-256 hash stored server-side.
- [x] Device heartbeat / battery telemetry endpoint and estimated-runtime calculation fields.
- [x] Supabase Cron job `medimate-minute-reminders`, active once per minute.
- [x] In-app Guardian and Patient pre-reminders, deduplication and configurable missed-dose grace logic.

## B. Supabase Dashboard actions

### 1. Expose the Data API schema

Open the Medimate project in Supabase Dashboard and check **Project Settings → API / Data API** (the exact menu label may change). Ensure the `public` schema is enabled/exposed to the Data API. SQL grants and RLS are already configured; schema exposure is a separate switch.

### 2. Authentication URL configuration

In **Authentication → URL Configuration**:

- Set the production Site URL after GitHub Pages is enabled.
- Add `http://localhost:5500/**` for local testing.
- Add `http://127.0.0.1:5500/**` for local testing.
- After publishing, add `https://medimateLK.github.io/Medimate-LK/**` (or the actual Pages URL if the repository name differs).

### 3. Email confirmation delivery

Email/password signup uses the Supabase confirmation flow. For reliable real-user delivery, configure a verified sender and SMTP/email provider, check the confirmation email template, and test signup plus password reset. Until SMTP/provider delivery is configured, do not promise reliable delivery to client users.

### 4. Google sign-in

The app already exposes Google sign-in and preserves the selected role through the OAuth redirect. The provider itself still needs credentials:

1. Create a Google Cloud **Web application** OAuth client.
2. Add the local site origin `http://localhost:5500` to Authorized JavaScript origins.
3. Add the actual GitHub Pages origin after deployment (for example `https://medimateLK.github.io`).
4. Add this Authorized redirect URI:

   `https://ydoshqpfdcquryungybs.supabase.co/auth/v1/callback`

5. In Supabase **Authentication → Providers → Google**, enable Google and paste the Client ID and Client Secret.
6. Test Guardian, Patient and Doctor role selection with separate test accounts. Never put the Google Client Secret in this repository.

## C. GitHub Pages actions

The connected Medimate LK GitHub account is `medimateLK`. The GitHub connector currently does not expose a repository-creation action and no Medimate repository was visible when checked. Create a repository named `Medimate-LK` while signed into that account, upload the contents of this project folder to the repository root, and enable **Settings → Pages → Deploy from a branch → main → /(root)**.

Then add the actual Pages URL to Supabase Auth URL Configuration and Google Cloud OAuth origins/redirect settings as required.

Do not commit device tokens, OAuth secrets, Supabase service-role keys, prescription files or real patient data. The `config.js` key is a publishable/browser key and is intentionally the only Supabase key in the browser project.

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
- [ ] For `button_pressed`, send a unique `event_id`, `slot_number` and `payload.scheduled_for` as an ISO 8601 timestamp including the Sri Lanka `+05:30` timezone offset.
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
- [ ] Confirm the `button_pressed` event represents patient button confirmation/compartment release request, not proof of swallowing.
- [ ] Do not use the demo as a certified medical device or for clinical decision-making until appropriate testing, risk controls and regulatory review are completed.
