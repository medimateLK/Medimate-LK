# Medimate LK — Smart Medi Care Assistant

A responsive HTML/CSS/JavaScript application for Guardian, Patient and Doctor roles, connected to Supabase. The repository includes the browser client, Supabase integration notes, database reference and ESP32 device protocol.

## Included

- Animated Medimate splash and role selector (Guardian / Patient / Doctor)
- Email/password sign up and sign in across devices (role is loaded from the authenticated profile), email confirmation and password-reset link flow
- Google OAuth profile-name synchronization when a saved profile name is blank or just the email prefix
- Refresh-safe in-app routing, browser Back/Forward restoration, and an explicit leave-app confirmation
- Google OAuth client flow (requires provider setup in Supabase)
- Guardian dashboard, patient profiles, medicine details/photos, weekly schedules, prescription uploads, dispenser registration/provisioning, 21-slot mapping, medication history, reminders, messages and settings
- Patient read-only dashboard, schedule and history; patient account linking by one-time code
- Doctor verification gate, connected patient/device overview, current medicines, doctor-entered medicine records, prescription updates and non-live messaging
- Supabase PostgreSQL schema with RLS, private prescription storage bucket, and device Edge Function
- Responsive desktop/tablet/mobile layouts and accessible touch-sized controls

## 1. Run locally

The app uses ES modules and loads the pinned Supabase JS v2.120.0 module from jsDelivr. Run it through a local static server; do not open `index.html` using `file://`.

Example:

```bash
python -m http.server 5500
```

Then open `http://localhost:5500`.

The `config.js` file contains the Supabase project URL and browser-safe publishable key. It does **not** contain a service-role key.

## 2. Supabase project already connected

- Project: `ydoshqpfdcquryungybs`
- URL: `https://ydoshqpfdcquryungybs.supabase.co`
- Region: `ap-southeast-1`
- Edge Function: `medimate-device`
- Private Storage bucket: `medimate-private`

The schema, relationships, RLS policies, private storage policies and `medimate-device` Edge Function (active version 8) are deployed in the connected project. The Supabase Cron reminder job is also active. Sixteen public tables are present and RLS is enabled on all of them. Device credentials are deliberately server-only. Database migrations `202612090004` and `202612090005` are applied: patient creation/Guardian linking and schedule/slot changes use atomic RPCs, browser writes are least-privilege, and patient/medicine/device/schedule/log ownership is checked in the database.

### Required dashboard check: Data API exposure

The screenshot error seen during the initial QA was traced to a recursive `patient_profiles` RLS policy (`42P17`), not to missing Data API exposure. That RLS cycle has been corrected in the committed migration. **Do not disable RLS to hide a data-loading error.** Only change Data API schema exposure if a genuine schema-cache / API-exposure error is observed in current logs.

New Supabase projects may not automatically expose tables through the Data API. In the Supabase Dashboard, open **Project Settings → API / Data API** (the exact label can vary), enable the `public` schema for the Data API, and verify the application tables are exposed. The database grants and RLS policies have already been added; API exposure is a separate setting.

### Authentication settings

In **Authentication → URL Configuration**, add redirect URLs for local testing, for example:

- `http://localhost:5500/**`
- `http://127.0.0.1:5500/**`

After creating the GitHub Pages repository, add its deployed URL as an allowed redirect URL too. Keep the Site URL set to the production URL when deployed.

Email/password sign-up uses Supabase email confirmation when confirmation is enabled. **Email delivery is not yet production-ready until custom SMTP is configured.** Supabase's built-in Auth mailer is limited to 2 emails per hour and is intended for restricted testing/approved recipients. A verified custom SMTP sender is required for reliable sign-up confirmation and password recovery. A practical option is Resend:
1. Create a Resend account and verify the sending domain. Add the SPF/DKIM DNS records Resend provides; configure DMARC for the domain.
2. In Supabase Dashboard → Authentication → SMTP Settings, enable custom SMTP and use:
   - Host: `smtp.resend.com`
   - Port: `465` (SMTPS)
   - Username: `resend`
   - Password: your Resend API key
   - Sender address: an address on the verified sending domain
3. Save, then test a new sign-up confirmation and a password-reset email to an address outside the Supabase project team.
4. Review Supabase Authentication → Rate Limits after SMTP is active. Do not commit the Resend API key to GitHub or put it in browser code.

Resend's SMTP credentials are documented at https://resend.com/changelog/smtp-service. Supabase's default-mailer limits and custom-SMTP setup are documented at https://supabase.com/docs/guides/auth/rate-limits and https://supabase.com/docs/guides/auth/auth-smtp. This repository has the reset-link UI and password update flow, but the email delivery limit will remain until the above provider settings are saved in Supabase.

### Google OAuth setup (required before Google button can complete sign-in)

1. Create a **Web application** OAuth client in Google Cloud Console.
2. Add your deployed site origin and local origin (`http://localhost:5500`) to the Authorized JavaScript origins.
3. Add this Supabase callback URL as an Authorized redirect URI:

   `https://ydoshqpfdcquryungybs.supabase.co/auth/v1/callback`

4. In Supabase Dashboard → Authentication → Providers → Google, enable Google and enter the Google OAuth Client ID and Client Secret.
5. Save and test sign-in with each role. The app stores the selected role through the OAuth redirect; new Google accounts are asked to complete that role once. This only completes after Google OAuth is enabled with valid credentials in Supabase. Email/password users receive their selected role at registration. Google credentials are not present in this repository and must never be committed to GitHub.

### Doctor verification

Doctor self-registration creates a `pending` account. The registration number, specialisation and workplace are saved to `doctor_profiles`; saving these details does **not** approve the clinician. Patient records remain blocked until an authorised administrator independently verifies the professional registration.

After that check, run [`supabase/admin/verify_doctor.sql`](supabase/admin/verify_doctor.sql) in the Supabase SQL Editor as a trusted project owner. Replace the email placeholder first. The script requires all three professional fields, then sets `doctor_profiles.verification_status = 'verified'` and `profiles.account_status = 'active'`. It is an administrator-only operation; never expose it to browser users. A Guardian can then connect the verified Doctor to the relevant patient.

### Database integrity and save behavior

- Failed data reads no longer replace previously loaded records with empty arrays. The page shows which section failed and offers a retry.
- After a successful database write, the new record remains visible even if the subsequent refresh fails.
- New patient profile creation and Guardian linking run in one transaction through `create_patient_with_guardian()`.
- Schedule creation, editing, pause/activation, and physical slot reservation/release run in one transaction through `save_medication_schedule()`.
- The browser cannot directly create patient-link rows, write schedules/slots, create dose logs, or self-verify a Doctor. The validated RPCs and server-side device function own those operations.
- The database rejects cross-patient medicine, device, slot, schedule and dose-log references.

## 3. GitHub Pages deployment

**Deployment is live.** The application is published from the `main` branch using GitHub Actions:

- Live application: https://medimatelk.github.io/Medimate-LK/
- Source repository: https://github.com/medimateLK/Medimate-LK
- Workflow: `.github/workflows/deploy.yml`

The workflow validates the HTML/JavaScript entry files, checks that only a browser-safe Supabase publishable key is present, creates the Pages artifact, deploys it, and runs HTTP smoke tests against the published files.

### Required final Supabase Auth URL setting

In Supabase Dashboard → Authentication → URL Configuration, set:

- **Site URL:** `https://medimatelk.github.io/Medimate-LK/`
- **Additional Redirect URL:** `https://medimatelk.github.io/Medimate-LK/**`

Keep local testing redirects only if needed:

- `http://localhost:5500/**`
- `http://127.0.0.1:5500/**`

The repository's `config.js` already contains the correct project URL and browser-safe publishable key. Do not replace them with a service-role or secret key.

Do not commit a device provisioning token, service-role key, OAuth client secret, or any patient data. The publishable key is designed for browser use; RLS and least-privilege grants remain the access controls.

### Doctor verification SQL (administrator only)

After checking a doctor's professional registration, run this in the Supabase SQL Editor using the exact registered email:

```sql
update public.profiles
set account_status = 'active'
where id = (select id from auth.users where lower(email) = lower('doctor@example.com'))
  and role = 'doctor';

update public.doctor_profiles
set verification_status = 'verified'
where doctor_user_id = (select id from auth.users where lower(email) = lower('doctor@example.com'));
```

Do not make this SQL available to browser users. A Guardian then connects a verified doctor from the patient card.

## 4. ESP32 device integration

See [the step-by-step ESP32 setup guide](firmware/README_ESP32_SETUP.md) and [the API protocol](firmware/DEVICE_PROTOCOL.md). A first-boot Wi-Fi configuration portal and secure network commissioning sketch are included at `firmware/ESP32_Connection_Test.ino`. The checked-in `ESP32_Connection_Test.ino` is a commissioning sketch only. It starts a Wi-Fi setup portal, authenticates over HTTPS, prints the active schedule response and sends heartbeat telemetry. It does **not** persist schedules locally, operate an RTC/buzzer/motor/servo, or dispense medication. Production firmware must be developed and bench-tested against the actual hardware before use.

The Edge Function is deployed at:

`https://ydoshqpfdcquryungybs.supabase.co/functions/v1/medimate-device`

Provision a device from the Guardian Device page. The one-time device token is displayed once; copy it directly into the ESP32 secret configuration and do not put it in a public repository.

### Slot mapping assumption

The current web model uses one scheduled medicine intake per physical slot: 21 slots cover seven days × three planned intake periods per day. Each schedule record has one weekday, a time and one slot. It does not yet combine several different medicines into one shared dose/compartment. Confirm that this is how the 3D-printed mechanism will be loaded before using real medicines.

## 5. Battery estimate

The backend calculates:

`remaining_minutes ≈ (battery_capacity_mAh × battery_percent / 100 ÷ average_current_mA) × 60`

This is a first-order estimate. Replace configured capacity and average current with measured values after the actual battery, ESP32 board, servo/driver, buzzer and duty cycle are confirmed. Voltage-to-percentage mapping must be calibrated for the chosen cell chemistry and battery protection/monitoring circuit. Servo stall current and Wi-Fi transmit peaks must be considered in the power design.

## 6. Important demo / safety boundaries

- Explore Interactive Demo uses fictional browser-local data; it does not write to Supabase.
- A `button_pressed` event records only a physical user action request. A medication log is created only after a `compartment_opened` event includes `sensor_confirmed: true` and its slot/date/time/weekday match an active schedule in Asia/Colombo. This proves the compartment sensor reported an opening, not that the patient swallowed the medicine.
- Do not present the prototype as a certified medical device or rely on it for emergency or clinical decisions.
- The current UI supports medication records and reminders; it is not a prescribing or dose-calculation engine. In-app reminder records are scheduled by Supabase Cron (every minute); the current Cron job does not dispatch email, SMS or WhatsApp messages.

## 7. Files

- `index.html` — app shell and splash screen
- `styles.css` — design system and responsive layouts
- `app.js` — app screens, role flows and Supabase operations
- `config.js` — public project configuration
- `assets/medimate-logo.png` — supplied Medimate logo; shown on a white surface for consistent contrast across light and dark layouts
- `supabase/SCHEMA_REFERENCE.md` — deployed schema and access model
- `firmware/README_ESP32_SETUP.md` — Guardian-side provisioning steps, Wi-Fi setup portal, credentials, endpoint and production checklist
- `firmware/ESP32_Connection_Test.ino` — ESP32 Wi-Fi captive portal, secure HTTPS schedule test and heartbeat (not motor/dispensing firmware)
- `firmware/DEVICE_PROTOCOL.md` — ESP32 HTTP protocol, event validation and battery telemetry
- `supabase/functions/medimate-device/index.ts` — source for the deployed device Edge Function
- `supabase/migrations/202612090001_guard_duplicate_schedule_occurrences.sql` — one-dose-per-schedule-occurrence database guard
- `supabase/migrations/202612090002_fix_patient_profile_rls_recursion_and_rollback.sql` — fixes recursive patient-profile RLS evaluation and permits safe cleanup when initial Guardian linking fails
- `supabase/migrations/202612090003_restrict_dispenser_reads_to_guardians.sql` — limits dispenser, slot and hardware-event reads to the managing Guardian
- `supabase/migrations/202612090004_role_data_integrity_hardening.sql` — account-role protection, patient-level integrity triggers, sensor-source compatibility and atomic RPCs
- `supabase/migrations/202612090005_client_least_privilege_after_rpc_deploy.sql` — removes legacy direct browser write permissions after the atomic-RPC frontend deployment
- `supabase/migrations/202612090006_register_medimate_device_rpc.sql` — adds authenticated Guardian-only dispenser registration and validates all 21 slots
- `supabase/migrations/202612090007_private_workflow_rpcs.sql` — moves privileged workflow implementations into `app_private` and exposes authenticated-only `SECURITY INVOKER` wrappers
- `supabase/migrations/202612100001_doctor_invite_code_linking.sql` — enables Doctor self-registration, creates unique Doctor invite codes, and lets Guardians grant per-patient access without administrator activation
- `supabase/migrations/202612100002_preserve_rejected_doctor_registration.sql` — prevents a rejected Doctor profile from reactivating itself by resubmitting the registration form
- `supabase/migrations/202612110001_guardian_prescriptions_multi_medicine_doses.sql` — Guardian-only prescription CRUD and multiple medicine items in one dose slot
- `supabase/migrations/202612110002_message_read_receipts.sql` — recipient-only message read receipts
- `supabase/migrations/202612110003_index_schedule_item_medicine_fk.sql` — index for schedule-item medicine lookups
- `supabase/migrations/202612110004_scope_message_read_receipts_to_linked_patients.sql` — restrict read receipts to current linked-patient conversations
- `supabase/admin/verify_doctor.sql` — owner-only Doctor approval procedure
- `supabase/GO_LIVE_CHECKLIST.md` — remaining dashboard/provider setup, hardware commissioning and admin tasks
- `PROJECT_PLAN_SI.md` — client-facing project plan in Sinhala

### Brand asset preparation

The v6 scalable SVG theme-specific logo artwork is generated from the original client artwork during GitHub Actions. For a local build, run `python -m pip install pillow==11.3.0 numpy==2.2.6 opencv-python-headless==4.12.0.88` and `python scripts/prepare_brand.py assets/medimate-logo.png public` before `npm run build` or `npm run dev`.
