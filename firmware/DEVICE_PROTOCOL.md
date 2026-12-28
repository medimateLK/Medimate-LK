# Medimate ESP32 — device integration protocol

## Hardware workflow

1. Guardian creates a patient, device and schedule in Medimate.
2. The database creates `device_slots` 1–21 when the device row is inserted.
3. Guardian selects **Generate device key**. The server checks the guardian/patient relationship, creates a cryptographically random per-device token, stores only its SHA-256 hash and shows the raw token once.
4. Put `device_id` and the one-time token into the ESP32's private firmware configuration. Never commit either token to a public repository.
5. ESP32 downloads the active schedule, stores it locally and synchronises its RTC using Sri Lanka local time (`Asia/Colombo`, UTC+05:30). Use the same weekday convention as JavaScript/Postgres: Sunday = 0, Monday = 1, … Saturday = 6. The device must keep reminder and slot logic working while temporarily offline.
6. Before a scheduled dose, ESP32 activates the buzzer. At the planned time, the patient presses the hardware button. Firmware validates the due slot, commands the servo/driver to release the indexed compartment, and posts a `button_pressed` event.
7. `button_pressed` records a request only. After a physical sensor confirms compartment access, firmware sends `compartment_opened` with `sensor_confirmed: true`. This records device activity only. It does not create a medication-intake confirmation. The Patient or an authorized Guardian must explicitly confirm intake in the app.
8. Send a heartbeat at least once per minute while Wi-Fi is available; the app marks the device offline after five minutes without a recent heartbeat. Heartbeats report battery percentage, voltage and firmware version.

## API endpoint

`POST https://ydoshqpfdcquryungybs.supabase.co/functions/v1/medimate-device`

Headers:

```http
Content-Type: application/json
```

## Get the schedule

```json
{
  "action": "get_schedule",
  "device_id": "<device UUID>",
  "device_token": "<one-time device token stored in firmware>"
}
```

Response contains active schedule rows, including schedule ID, slot number, time, day-of-week values, dose and medicine name/strength.

## Heartbeat / battery telemetry

```json
{
  "action": "telemetry",
  "device_id": "<device UUID>",
  "device_token": "<device token>",
  "event_id": "<unique UUID generated per event>",
  "event_type": "heartbeat",
  "battery_percent": 82.5,
  "battery_voltage": 4.01,
  "firmware_version": "0.1.0",
  "occurred_at": "2026-12-08T15:30:00.000Z",
  "payload": {
    "wifi_rssi_dbm": -61,
    "servo_cycles_today": 3
  }
}
```

## Button confirmation event

```json
{
  "action": "telemetry",
  "device_id": "<device UUID>",
  "device_token": "<device token>",
  "event_id": "<unique UUID generated per press>",
  "event_type": "button_pressed",
  "slot_number": 8,
  "battery_percent": 82,
  "battery_voltage": 4.00,
  "firmware_version": "0.1.0",
  "occurred_at": "2026-12-08T15:30:00.000Z",
  "payload": {
    "scheduled_for": "2026-12-08T21:00:00+05:30",
    "request": "release_slot"
  }
}
```

Use a new unique event ID for each physical event. If the network request is retried, reuse the same event ID so the backend can deduplicate it. Send `button_pressed` after local firmware validates the due dose and accepts the button action. This event is a request only. After a physical sensor confirms that the compartment actually opened, send `compartment_opened` with `payload.sensor_confirmed: true`. The event is stored in device history and can notify the linked Guardian and Patient; it is not proof of dispensing or ingestion and does not create a taken/delayed medication log.



## Compartment-open sensor event

After a physical sensor confirms that the compartment opened, send a separate event. This is a device-access event only:

```json
{
  "action": "telemetry",
  "device_id": "<device UUID>",
  "device_token": "<device token>",
  "event_id": "<new unique UUID>",
  "event_type": "compartment_opened",
  "slot_number": 8,
  "occurred_at": "2026-12-09T02:30:01.000Z",
  "payload": {
    "scheduled_for": "2026-12-09T08:00:00+05:30",
    "sensor_confirmed": true
  }
}
```

## Event types

- `heartbeat` — regular connection/battery status
- `button_pressed` — user pressed the medicine confirmation button
- `compartment_opened` — the servo/lock mechanism reports the compartment opened
- `door_closed` — legacy optional door/cover close event; it updates lid state only when `payload.sensor_confirmed: true`
- `lid_opened` — main lid physically opened; requires `payload.sensor_confirmed: true`
- `lid_closed` — main lid physically closed; requires `payload.sensor_confirmed: true`
- `medicine_dispensed` — actuator reports an actual dispense completion; requires a valid slot and `payload.actuator_confirmed: true`. It is not proof that the Patient swallowed the medicine.
- `low_battery` — low battery threshold reached
- `fault` — device mechanism or controller error
- `schedule_synced` — schedule validated and committed to local persistent storage successfully

## Battery estimation

Backend estimate:

`remaining_minutes ≈ (capacity_mAh × (battery_percent / 100) ÷ average_current_mA) × 60`

Configure `battery_capacity_mah` and `average_current_ma` on the device record after measurement. Do not treat the first estimate as a guaranteed runtime. Validate:

- battery chemistry and discharge curve;
- ADC divider and voltage calibration (or fuel-gauge IC reading);
- ESP32 idle/deep-sleep and Wi-Fi duty cycle;
- servo idle, movement and stall current;
- buzzer duty cycle;
- regulator conversion efficiency;
- battery protection cutoff and usable capacity.

The actual battery, servo model, driver, buzzer, board revision and average current measurement are not yet specified. Therefore the UI shows an estimate only when capacity and average current have been configured.

## Firmware decisions still needed

- Servo model and electrical supply
- Exact 21-slot indexing mechanism and position map
- Button pin, servo control/driver pin, buzzer pin and battery ADC/fuel gauge
- Battery cell chemistry, series/parallel arrangement and rated capacity
- RTC module and alarm recovery behaviour
- Manual emergency access and jam/fault handling
- Maximum Wi-Fi retry duty cycle and telemetry interval

The ESP32 must not unlock a slot merely because it receives a network command. It must make the local due-slot check against its locally stored schedule and protect against duplicate releases across reboot. The backend additionally validates local Sri Lanka date/time, weekday, start/end date and slot mapping. A repeated HTTP request must reuse the same `event_id`; a unique database index prevents duplicate logs for the same schedule occurrence.


## Reminder timing and slot convention

`medication_schedules.reminder_minutes` contains the configured lead times as minute values (default `[15, 5]`). Firmware should use these as local alarm offsets and sound the buzzer according to the final agreed alarm pattern. The current database convention is one weekday per schedule row, with a unique physical slot per weekly dose. The initial product layout assumes 7 days × 3 planned intake periods = 21 slots. One slot currently represents one medicine record/intake. Confirm the mechanical loading convention before programming live dispensing.

**Required field:** Button event payloads must contain `scheduled_for` as a timezone-aware ISO-8601 timestamp. The backend uses it to reconcile scheduled reminders and missed-dose records.


## Backend telemetry rules

The device endpoint requires stable event IDs and timezone-aware timestamps, and validates button, compartment and dispense events against the assigned slot and the Sri Lanka local schedule. Physical lid events require `sensor_confirmed: true`; dispensing completion requires `actuator_confirmed: true`. Device events are idempotent by `(device_id, event_id)`.

A lid-open, button-press, compartment-open or dispensing event does not confirm ingestion. Only an explicit Patient or authorized Guardian confirmation recorded through the application is treated as intake confirmation. The current connection-test sketch does not contain a physical lid/compartment sensor or production dispensing controller, so it cannot send valid lid or actuator confirmation events.


A production device must send a `schedule_synced` telemetry event only after it has validated the full response and committed the schedule snapshot to non-volatile storage. The backend updates `devices.last_sync_at` on this event, not merely when the HTTP schedule response is requested. The connection-test sketch does not send `schedule_synced` because it only prints the response.
