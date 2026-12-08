# MEDIMATE LK — සම්පූර්ණ Project Plan

**Product:** Medimate — Your Smart Medi Care Assistant  
**Architecture:** Responsive HTML/CSS/JavaScript + Supabase + ESP32 Smart Dispenser  
**Primary users:** Guardian, Patient, Doctor  
**Device concept:** 3D printed 21-slot compartment system, ESP32 controller, servo/servo driver, buzzer, push button, display and rechargeable battery monitoring.

---

## 1. ව්‍යාපෘතියේ අරමුණ

Medimate මගින් වයස්ගත සහ දිනපතා බෙහෙත් ගත යුතු පුද්ගලයන්ට නියමිත වේලාවට බෙහෙත් මතක් කිරීම, 21-slot smart dispenser එකෙන් අදාළ compartment එක ලබාදීම, button confirmation එක app එකට යැවීම සහ Guardian/Doctor වෙත අවශ්‍ය තොරතුරු ලබාදීම සිදු කරයි.

**ප්‍රධාන user roles:**

- **Guardian:** Patient profiles, medicine records, schedules, prescriptions, dispenser configuration, notification preferences, history සහ care-circle messages කළමනාකරණය.
- **Patient:** තමන්ගේ schedule, medicine information, dispenser status, confirmation history සහ messages කියවීම. Patient account එක Guardian දෙන one-time linking code එකෙන් profile එකට සම්බන්ධ වේ.
- **Doctor:** තමන් verify කරගත් පසු Guardian connect කළ patients, current medicine list, prescription history සහ guardian/patient messages බැලීම. Prescriptions updates සහ patient-specific medicine records add/update කිරීම. Doctorට Guardian connect කළ, verified patient ලාගේ records පමණක් edit කළ හැකියි.

Doctor account එකක් ලියාපදිංචි වීම පමණින් patient records වලට access නොලැබේ. Doctor verification සහ Guardian විසින් patient link කිරීම යන දෙකම අවශ්‍යය.

## 2. UI / UX Design Principles

- ලබාදුන් Medimate logo artwork සහ “Your Smart Medi Care Assistant” tagline එක එලෙසම තබා ඇත.
- Navy blue + teal + white palette; readable typography; consistent rounded cards.
- App startup එකේ logo fade/pop-up splash transition.
- Role selector එකෙන් Guardian / Patient / Doctor තෝරාගැනීම; පසුව එකම authentication form එක.
- Email/password sign-up, email confirmation, password reset සහ Google sign-in.
- Desktop/tablet layout එකේ sidebar; mobile layout එකේ compact bottom navigation.
- Touch targets ප්‍රමාණවත්, clear labels, simple forms, no crowded controls.
- Reduced-motion preference ගරු කරයි.

## 3. Application Pages

### Common Authentication

1. **Splash / Startup** — Medimate logo සහ fade animation.
2. **Role selection** — Sign in as Guardian / Patient / Doctor.
3. **Shared Sign in / Sign up** — Full name (sign up), email, password, Create account / Sign in, Google sign-in, forgot password.
4. **Email confirmation state** — Email confirmation link යැවූ පසු පැහැදිලි confirmation message.

### Guardian workspace

5. **Dashboard** — Active patient selector, active medicines, today's confirmations, next schedules, dispenser online/offline, battery level/runtime estimate, quick actions.
6. **My Patients** — Add/edit patient, DOB, gender, phone/email, address, emergency contact, medical notes, patient link code, connect verified doctor.
7. **Medicines** — Medicine name, optional medicine photo, strength, dosage form, amount per dose, unit, route, instructions, start/end date, active/inactive.
8. **Medication Schedule** — Patient + medicine + days + time + dose + reminder lead times + device + slot 1–21. A schedule row is distinct from a medicine master record. දැනට එක් physical slot එකකට එක් medicine intake/schedule එකක් පමණක් assign කළ හැකියි.
9. **Prescriptions** — Doctor, clinic, date, PDF/JPG/PNG upload, notes, private file viewing. Prescription content must be checked by a human before a medicine schedule is created.
10. **Device Management** — Register device code, assign patient, 21-slot map, connection state, firmware version, last-seen time, battery percentage, voltage, estimated remaining runtime, generate one-time device key.
11. **Medication History** — Scheduled time, confirmation time, medicine, dose, slot, event source and status: taken / delayed / missed / skipped / pending.
12. **Messages** — Non-real-time messages with linked patient, guardian and verified doctor.
13. **Notifications** — In-app medication/device alerts and read/unread state.
14. **Profile & Settings** — Account data, notification preferences, reminder lead times, password reset and sign out.

### Patient workspace

15. **My Dashboard** — Today's medicines, next reminder, dispenser status, care messages and confirmation history.
16. **My Schedule** — Read-only medicine schedule and weekly timetable.
17. **Medicine History** — Read-only device-button confirmation records and previous activity.
18. **Messages / Notifications / Profile** — Care circle communication, alerts and account settings.

### Doctor workspace

19. **Verification Pending** — Doctor account registration review status; no patient data before approval.
20. **Doctor Dashboard** — Connected patient count, prescription record count, recent updates and messages.
21. **Connected Patients** — Patient details, assigned device code/status, battery level, current medicine overview and latest prescription information.
22. **Medicine Records** — Doctor can add a medicine record and update existing medicine information for a verified, Guardian-connected patient. This does not create or alter the dispenser schedule automatically; the Guardian reviews and applies schedule changes.
23. **Prescriptions** — View connected patient records and add a prescription update/document after verification.
24. **Messages / Profile** — Non-real-time messaging with connected patients/guardians and profile information.

## 4. Dispenser workflow

### Hardware concept

- 3D printed enclosure / rotating or indexed 21-slot mechanism (final mechanical arrangement to confirm).
- ESP32 controller.
- Servo motor + suitable driver / supply (exact part to confirm).
- Buzzer for audible reminders.
- Push button for patient action.
- Display for time/status/instructions.
- Battery and battery measurement circuit (ADC divider or suitable fuel gauge).
- RTC module or equivalent reliable time source. The device must continue scheduled operation offline.

### Normal operation

1. Guardian registers dispenser and assigns it to a patient.
2. Backend creates 21 slot records automatically.
3. Guardian maps medicines/schedules to slots.
4. Guardian uses **Generate device key**. A unique secret is generated and shown once; only the secret hash is stored server-side.
5. ESP32 downloads the device's active schedule and stores it locally; RTC is synchronized.
6. ESP32 uses its locally stored schedule and Sri Lanka local time (`Asia/Colombo`). It activates the buzzer for the configured lead-time/reminder sequence (default patient pre-alert 5 minutes before).
7. At the due time, patient presses the physical button.
8. ESP32 validates that an allowed dose is due and controls the agreed servo/driver mechanism to release/index the corresponding compartment.
9. ESP32 sends an authenticated `button_pressed` event with device ID, slot number, unique event ID, time, battery percentage and voltage.
10. Backend stores an idempotent device event, creates a medication log with `confirmation_source = device_button`, marks the dose as taken in the current product workflow, and sends an in-app notification to the Guardian. A retry with the same event ID cannot create a duplicate log.
11. ESP32 sends regular `heartbeat` telemetry. App displays online/offline state based on device reports and the last-seen time.

**Event meaning:** The application records the user's button action/compartment release request as the confirmation signal requested by the client. It does not claim to prove that the person swallowed the tablet. The event is explicitly stored with `device_button` source and an explanatory audit note.

### Device API

Deployed HTTPS endpoint:

`https://ydoshqpfdcquryungybs.supabase.co/functions/v1/medimate-device`

Actions:

- `provision` — Guardian JWT + assigned device ID; returns one-time device token.
- `get_schedule` — Device ID + device token; returns active schedules for the device.
- `telemetry` — Device ID + token + event type + event ID + battery telemetry.

Supported events: `heartbeat`, `button_pressed`, `compartment_opened`, `door_closed`, `low_battery`, `fault`, `schedule_synced`.

### Battery monitoring and runtime estimate

The current database stores:

- `battery_percent`
- `battery_voltage`
- `battery_capacity_mah`
- `average_current_ma`
- `battery_estimated_minutes`

First-order remaining-runtime estimate:

\[
T_{minutes} \approx \frac{C_{mAh}\times (SOC/100)}{I_{avg,mA}}\times 60
\]

The value is only an estimate. Actual capacity, chemistry, discharge curve, regulator losses, ESP32 Wi-Fi duty cycle, sleep current, buzzer duty cycle, servo movement/stall current and battery cutoff must be measured. The component model numbers and power data are not final yet; once supplied, measure average current over representative operating cycles and replace the provisional values.

## 5. Database structure

| Table | Purpose |
|---|---|
| `profiles` | Auth-linked role, name, contact, email, account status and role confirmation |
| `patient_profiles` | Patient profile and one-time link code |
| `guardian_patient_links` | Guardian-to-patient access relationship |
| `doctor_profiles` | Professional registration and verification status |
| `doctor_patient_links` | Guardian-approved doctor/patient connection |
| `medicines` | Medicine master data, optional photo path and creator |
| `medication_schedules` | Weekly timing, dose, slot mapping and per-dose reminder lead times |
| `devices` | Device identity, connection and battery telemetry |
| `device_slots` | 21 slots per device |
| `prescriptions` | Prescription details and private file path |
| `medication_logs` | Dose confirmation and history |
| `device_events` | Raw device telemetry/event log with deduplication ID |
| `messages` | Non-real-time care-circle messages |
| `notifications` | In-app notifications with deduplication key |
| `notification_preferences` | User alert preferences and missed-dose grace period |
| `device_credentials` | Hashed device secret; server-only access |

All 16 public tables have RLS enabled. Private helper functions are in a non-exposed `app_private` schema. Role authorization is performed through `profiles.role` and relationship tables, not by trusting client-editable user metadata. `profiles.role_confirmed` records the first role confirmation for Google sign-up, and `complete_social_role()` only allows that initial selection.

## 6. Reminder logic

- Guardian reminder: configurable lead time (default 15 minutes).
- Patient pre-reminder: configurable lead time (default 5 minutes; 2 minutes can be selected).
- Scheduled time: ESP32 local buzzer/device action.
- Button press / release request: event and confirmation log.
- Supabase Cron runs `app_private.process_medication_reminders()` every minute. It creates in-app Guardian reminders (schedule lead time, default 15 min), Patient pre-reminders (default 5 min), and a missed-dose log/Guardian alert after the configured grace period (default 30 min). The missed-dose transition is withheld when the assigned device has not checked in recently, to reduce false missed alerts during an offline period. Reminder records are deduplicated per schedule/date/recipient.

External WhatsApp and SMS delivery requires a provider account/API and templates/consent where applicable. The current build includes in-app notification records and integration-ready structure; it does not claim WhatsApp/SMS delivery is configured.

## 7. Security and privacy

- Supabase Auth sessions; email confirmation if enabled in Auth settings.
- Google OAuth requires Google Cloud Web OAuth Client ID/Secret and Supabase provider configuration.
- Public frontend only contains the Supabase publishable key. No `service_role` key is in `config.js`.
- RLS protects guardian, patient and verified-doctor data access.
- Doctor self-registration is pending and requires admin verification. Verified doctors can add/update medicine records for connected patients; Guardian approval and doctor verification are both required.
- Prescription bucket is private; signed URLs are short-lived.
- Device-specific random token is stored as a hash; token is only shown once.
- Do not upload real patient data into the public GitHub repository or demo dataset.

## 8. Deployment plan

1. Supabase project and schema created; RLS enabled on 16 tables.
2. Private `medimate-private` bucket and file policies created.
3. `medimate-device` Edge Function deployed and active.
4. Supabase Cron `medimate-minute-reminders` is active (every minute); in-app reminder/missed-dose processing is deployed. Enable/expose `public` schema in Data API settings (separate from SQL grants/RLS).
5. Add local and GitHub Pages redirect URLs in Authentication URL Configuration.
6. Configure email delivery/SMTP for reliable confirmation mail.
7. Configure Google provider with Google Cloud OAuth credentials.
8. Create repository `Medimate-LK` under the Medimate LK GitHub account; upload project root and enable GitHub Pages.
9. Test all roles with synthetic test accounts and dummy patients before using real patient data.
10. Once hardware components are finalized, flash ESP32 firmware with device ID/token, RTC and pins; validate offline behavior, servo index and battery telemetry.

## 9. Outstanding decisions / client approvals

- Does one compartment hold one medicine intake (one dose) or one medicine type for multiple days?
- Is the 21-slot mechanism a rotating wheel, linear tray or another indexed layout?
- Which servo/driver, ESP32 board, RTC, display, battery chemistry and fuel-gauge/voltage sensor are selected?
- What is the exact buzzer pattern and missed-dose grace period? The demo default is 30 minutes, configurable to 15/30/45/60.
- Should a single Guardian manage multiple patients? Current database supports this.
- Does one slot represent one medicine, or should several tablets be grouped as one dose? Current app uses one medicine per dose slot.
- Should a Patient be able to send a manual confirmation as well as use the device button? Current log supports both device and manual sources.
- Which SMS/WhatsApp provider is budgeted/approved?
- Who is allowed to verify Doctor accounts?

## 10. Current implementation status

- Supabase schema: deployed.
- RLS: enabled on all 16 public tables; Guardian-created patient readback, doctor medicine authorisation and patient linking policies are in place.
- Private prescription storage bucket/policies: created.
- Device Edge Function: deployed and ACTIVE version 5; provisions per-device credentials, returns active schedules and accepts heartbeat, button and battery telemetry.
- Browser app: role-based, responsive, Supabase-ready; Explore Demo is local fictional data.
- Google OAuth: front-end flow and role preservation implemented; external Google Cloud Client ID/Secret and Supabase provider enablement remain required. Email confirmation delivery also requires reliable SMTP configuration.
- Google Cloud OAuth credentials, production SMTP, Data API `public` schema exposure, WhatsApp/SMS provider, real firmware pin mapping and mechanical slot-index calibration remain pending. GitHub Pages also requires manually creating the `Medimate-LK` repository under the Medimate LK account because repository creation is not available through the connected GitHub tool. In-app Guardian/Patient reminders and missed-dose processing are scheduled with Supabase Cron.
- Browser JavaScript syntax was checked; full browser/OAuth/ESP32 end-to-end tests still require a deployed site, OAuth secrets and physical hardware.
