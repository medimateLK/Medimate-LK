# Medi-Mate — medication reminder incident and device validation

## Release gate
The main branch contains only the ESP32 connection-test sketch. A separate candidate named Medimate_Production exists at feature/production-esp32-dispenser (commit ab5bcdc29b3c328492b1645b67c94c35682264e9). Its firmware version string is 1.0.0-sensorless, whereas recent database telemetry identifies medimate-1.0.0; deployed-source identity is not established. The connection test is not production controller code and cannot drive a motor or confirm intake. Do not flash it over a customer controller or infer that a network connection indicates medication dispensing. Keep patient care under manual caregiver supervision until the dispenser is verified.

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

## Additional source findings (separate production candidate branch)

The candidate is not a validated deployable controller. Review identified:
- Literal backslash-n text outside C++ string literals and references to undefined TFT pin constants. This can prevent compilation; the real display controller and wiring must be confirmed rather than guessed.
- Initial schedule retrieval waits for the refresh interval; reconnect does not force a current snapshot, and failed retrieval can leave the old persisted schedule usable.
- NTP setup attempts once; a failed or lost time synchronization can leave the controller unable to match schedule minutes.
- Only one last occurrence is stored. Multiple occurrences due in one minute can alternate and repeat, so it is unsafe to enable this controller on medication-loaded hardware.
- Sensorless estimates cannot verify compartment alignment; saving flash position each motor step creates unnecessary writes; a zero-distance move can leave an interrupted-motion flag set. These must be resolved with measured mechanics, position feedback and fail-closed hardware commissioning.
- A proposed motor-movement event is not accepted by the current device API. Do not substitute it for physically verified dispense or human confirmation.

For safe diagnosis this PR improves the existing non-actuating connection test: 30-second refresh, forced download after Wi-Fi reconnect, response identity and slot checks, Sri Lanka NTP clock, and a **serial-only due-minute log**. It does not send schedule execution claims, motor events or medication confirmation. Upload only to a dedicated test ESP32, not the customer controller. Firmware toolchain/hardware testing is still required.
