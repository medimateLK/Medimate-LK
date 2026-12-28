# Medi-Mate ESP32 integrated firmware

Single sketch: **Medimate_ESP32.ino**. Release candidate version `medimate-2.0.0-rc1`.
The same firmware accepts the existing device API and the revision-aware updated endpoint. No private device key or Wi-Fi password is included.

## Hardware boundary
The earlier purchase record confirms 28BYJ-48 (5 V) and ULN2003, but the installed GPIO assignments, display wiring, position sensor and actual carousel ratio are not confirmed. The profile uses the candidate source defaults (GPIO 16–19, buzzer GPIO25, 21 slots); verify them against the assembled unit. Do not energize unverified pin assignments. TFT is not initialized because its hardware/pins are unverified.

The device boots disarmed. Qualified local commissioning must align the empty carousel at slot 1, measure actual half-steps per **carousel** revolution verify the physical slot-numbering direction, and enter `COMMISSION_SLOT1 <measured half-steps> <+ or ->` in Serial Monitor (the sign is the experimentally verified direction from Slot 1 toward Slot 2, not an assumed value). It then uses the authenticated app schedule and calculated slot position automatically. This is a sensorless movement estimate, not physical slot verification. No automatic patient-medication use is safe without verified position feedback, mechanical validation and appropriate supervision. On reboot, calibration is required again; no unsafe automatic resumption. Never substitute an actuator estimate for a verified dispense or human intake confirmation.

## Upload and cloud integration
Arduino IDE: ESP32 Arduino core 3.3.7, ESP32 Dev Module (confirm actual board), ArduinoJson 7.4.2. Open the sketch matching its folder name. An existing provisioned device may retain the credentials in NVS if flash is not erased. Otherwise the local BOOT setup portal provides device pairing with password printed locally to serial; use the Guardian-generated unique token. Do not rotate an active customer's credentials inadvertently.

The sketch pulls authenticated device schedules immediately after network/time synchronization, checks every 15 seconds and refreshes on minute boundaries/reconnect; validates 21-slot mapping, date, day, Sri Lanka time and server time; commits the snapshot to NVS, acknowledges the SHA-256 schedule revision, and prevents duplicate/replayed minutes and unexpected catch-up. A five-minute buzzer is followed by the due-time rotation only once, when the controller is commissioned, the exact due minute has a fresh cloud snapshot and there is one matching slot. Multiple simultaneous slots are rejected by app, database guard and the device itself, rather than guessing which medicine to access. Connectivity loss during movement releases the motor and locks it until physical inspection.

The draft PR contains the corresponding revision-aware device Edge Function, schedule overlap guard, notification and reminder migration, email worker, and Guardian UI corrections. Roll out only after isolated staging and physical commissioning; no production deployment has occurred. OTA is not implemented on the known existing firmware, and no public unauthenticated update mechanism is introduced. A safe future OTA rollout needs an authenticated signed image, appropriate flash partitions and rollback validation.

## Status
This is a complete integrated source candidate, not a field-validated production release. Browser and server integration tests are limited to automated/static checks; physical GPIO, motor, buzzer/display, alignment, jam detection and phone/email delivery remain unverified.
