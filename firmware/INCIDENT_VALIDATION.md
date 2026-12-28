# Medi-Mate — medication reminder incident and device validation

## Release gate
Only the ESP32 connection-test sketch is checked into this repository. It is not production controller code; it has no motor, RTC, persistent schedule execution, physical sensor, dispensing safety interlock, or dose confirmation. Do not flash it over a customer controller or infer that a network connection indicates medication dispensing. Keep patient care under manual caregiver supervision until the dispenser is verified.

## Required bench test (empty compartments; no patient medication)
1. Identify the actual production firmware source/version and exact pin map, motor, sensor, RTC, driver, power supply and interlocks. Back up the actual controller firmware/configuration before changes.
2. Connect a test device on 2.4 GHz Wi-Fi to a staging project with a dedicated test patient and unique device credential. Do not rotate a customer credential as a diagnostic; re-provision only the identified device with consent and local access.
3. Verify authenticated schedule retrieval, including correct device and slot, explicit Sri Lanka time (Asia/Colombo), valid days and date bounds, and current schedule ID; verify the controller persists and validates the schedule before reporting acknowledgement.
4. Schedule a dummy occurrence at least 10 minutes ahead. Verify the guardian receives a notification/email approximately five minutes before it, then verify the due alert. Test a schedule update, cancellation, midnight rollover and reboot. Do not trigger physical dispensing using a real medicine schedule.
5. Test a powered-off device, Wi-Fi loss, reconnect, wrong credentials, stale/changed schedule, missed execution and a duplicate/replayed event. Confirm no unsafe catch-up, false dose confirmation, or duplicate physical action.
6. Test push on the actual phone after the user explicitly allows permission. On iOS, install to Home Screen first; check OS notification volume/focus/DND. Test foreground sound with a user gesture and background notification when app closed.
7. Confirm 'not confirmed' alert after configured grace period when no human confirmation exists. A device heartbeat, schedule fetch, lid sensor or motor movement must never imply medicine was taken.
8. Test email with an opted-in test guardian with a verified account email and configured Resend sender; verify provider acceptance and inbox delivery separately. Use a staging project and do not send test messages to real patient/guardian accounts.

## Deployment
Do not merge until staging tests pass and the device owner has run the bench checklist. Validate migration in a staging copy; the migration consolidates the overlapping reminder producer and adds a server-only queued email worker to the existing authenticated push dispatch function. Existing RESEND_API_KEY and SOS_SENDER_EMAIL must be configured, and the sender must be verified with the provider. Roll back via the previous recorded migration/function definitions and frontend commit if needed; retain the queue for audit. Web Push sound remains controlled by browser and operating system, not guaranteed by a website.
