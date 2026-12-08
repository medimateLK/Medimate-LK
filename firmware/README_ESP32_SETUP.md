# Medimate ESP32 Setup Guide

This guide explains how to register a physical dispenser in Medimate, obtain its credentials, connect an ESP32 to Wi-Fi, verify communication, and understand the schedule/event API.

> **Important:** The connection-test sketch below verifies Wi-Fi, HTTPS authentication, schedule download and heartbeat telemetry. It does **not** drive a servo, release medicine, run an RTC alarm, or verify that a dose was physically dispensed. Do not connect it to a real medicine mechanism and treat it as production dispensing firmware. Hardware pins and safe mechanical behaviour must be added after the exact board, motor/servo, driver, RTC, battery monitor and sensor parts are confirmed.

## 1. What you need

- Medimate Guardian account with access to the correct patient.
- ESP32 development board (Wi-Fi capable, 2.4 GHz network).
- USB data cable and a computer with Arduino IDE 2.x.
- A 2.4 GHz Wi-Fi network that has outbound internet access.
- The physical dispenser's unique device code (printed on its label or assigned by your project).
- For the connection test: ArduinoJson 7 library and the ESP32 Arduino board package 3.x.

The phone does **not** need to be on the same Wi-Fi network as the ESP32 after setup. The ESP32 makes an outbound HTTPS connection to Supabase. No static/public IP, router port forwarding or inbound firewall rule is required.

## 2. Register the dispenser in the Medimate app

1. Open the live app: https://medimatelk.github.io/Medimate-LK/
2. Sign in as the **Guardian** who manages the patient.
3. Open **Device** in the Guardian navigation.
4. Tap **Add device**.
5. Select the patient, enter a readable device name, and enter the unique **Device Code**. The device code must be unique in the project (for example, the code printed on the product label).
6. Save. Supabase creates the device record and its 21 empty compartment records automatically.
7. The device initially appears **Offline**. That is expected until the ESP32 sends its first authenticated heartbeat or schedule request.

Patient and Doctor workspaces do not have device provisioning controls. Device registration, slot assignment and key rotation belong to the Guardian.

## 3. Generate the ESP32 credentials

On the Guardian **Device** page, tap **Set up / replace ESP32 key** on the new device.

The app asks for confirmation because generating a new key **invalidates the previous device token**. When confirmed, the server:

- verifies the signed-in user and Guardian-to-Patient link;
- generates a random 256-bit token for that device;
- stores only its SHA-256 hash in the server-only `device_credentials` table;
- displays the raw token one time.

The app displays and copies these values:

| Value | Purpose |
|---|---|
| `DEVICE_ID` | Supabase UUID identifying the registered device |
| `DEVICE_TOKEN` | Secret per-device credential; shown once |
| `DEVICE_API_URL` | HTTPS Edge Function endpoint |

Use **Copy setup details** and paste the values into the ESP32 setup page or its private firmware configuration. The API URL for this project is:

```text
https://ydoshqpfdcquryungybs.supabase.co/functions/v1/medimate-device
```

### Protect the token

- Do not paste the token into GitHub, a public issue, a screenshot, a video or a shared document.
- Do not put a Supabase service-role key or a user's login password in the ESP32.
- Store the device token only in the ESP32's private configuration/NVS. NVS is not automatically encrypted on a typical development board; enable ESP32 Secure Boot and Flash Encryption, and restrict physical access, before deploying a production device.
- If the token is lost, generate a replacement in the Guardian app and provision the ESP32 again. The old token immediately stops working.
- A factory reset or replacement board requires provisioning again.

## 4. Flash the connection-test firmware

Open `firmware/ESP32_Connection_Test.ino` in Arduino IDE.

Install:
- **esp32 by Espressif Systems**, board package 3.x.
- **ArduinoJson**, major version 7.

Select the exact ESP32 board model and its serial port, then upload the sketch. The sketch uses the ESP32 built-in Mozilla CA certificate bundle to verify the HTTPS server certificate. It deliberately does **not** call `setInsecure()`.

### First-time Wi-Fi setup portal

1. Open Serial Monitor at **115200 baud**.
2. Power-cycle the ESP32. If it has no saved network configuration, it starts a temporary Wi-Fi network named `Medimate-Setup-XXXX`.
3. The Serial Monitor prints the temporary AP name and one-time setup password. Connect your phone/laptop to that network.
4. Open `http://192.168.4.1` in the connected device's browser.
5. Enter:
   - home Wi-Fi SSID and password;
   - the `DEVICE_ID` copied from Medimate;
   - the `DEVICE_TOKEN` copied from Medimate;
   - the `DEVICE_API_URL` copied from Medimate.
6. Save. The ESP32 stores the values in its NVS flash and restarts.
7. It connects to the home Wi-Fi and sends a `get_schedule` request.

If the saved network cannot be reached, the sketch returns to the setup portal. To force the portal again, hold the board's **BOOT / GPIO0** button while powering it on. Some boards wire this button differently; change `CONFIG_BUTTON_PIN` near the top of the sketch if required.

The portal is a local setup page served by the ESP32. It is not hosted by the Medimate website. The temporary AP password is printed in the Serial Monitor; it is not the home Wi-Fi password. The Medimate app generates the device credentials; the ESP32 portal collects the local Wi-Fi details and those credentials.

## 5. Confirm that it connected

After the ESP32 connects and its first schedule request succeeds:

- the Edge Function sets the database device status to `online` and updates `last_seen_at`;
- `last_sync_at` is updated only after production firmware sends `schedule_synced`, which must happen after the device validates and stores the new schedule locally. The connection-test sketch does not send this event because it does not persist a schedule;
- the Guardian Device card shows **Online**, the last heartbeat/sync, firmware version and battery telemetry where available;
- the page refreshes device status every 30 seconds while it is open. A manual **Refresh now** action is also available.

The app considers the device offline when there has been no valid `last_seen_at` in the previous five minutes. A recent connection does not mean the motor, RTC, battery gauge or sensors have been commissioned. A fresh device with no heartbeat yet stays Offline.

The connection-test sketch sends a heartbeat every 60 seconds and requests the schedule at boot and approximately every five minutes. It prints schedule entries for commissioning but does not cache them for offline dispensing or send `schedule_synced`. Production firmware must send `schedule_synced` only after it has validated and safely committed the new local schedule. It reports Wi-Fi signal strength and firmware version. It does not report battery percentage or voltage because no battery-monitor hardware/calibration has been specified yet; those fields correctly remain blank rather than showing invented values.

## 6. API reference

### Endpoint

```http
POST https://ydoshqpfdcquryungybs.supabase.co/functions/v1/medimate-device
Content-Type: application/json
```

No browser user's Supabase key is needed in the request body. The device is authenticated with its `device_id` and `device_token`.

### Download active schedule

Request:

```json
{
  "action": "get_schedule",
  "device_id": "<DEVICE_ID>",
  "device_token": "<DEVICE_TOKEN>"
}
```

The response has this structure (example values only):

```json
{
  "success": true,
  "device_id": "<DEVICE_ID>",
  "schedules": [
    {
      "id": "<SCHEDULE_UUID>",
      "slot_number": 8,
      "scheduled_time": "08:00:00",
      "days_of_week": [1],
      "reminder_minutes": [15, 5],
      "dose_amount": 1,
      "dose_unit": "tablet",
      "start_date": "2026-12-09",
      "end_date": null,
      "medicines": {
        "name": "Example medicine",
        "strength": "Example strength"
      }
    }
  ]
}
```

Weekday numbering is Sunday = 0, Monday = 1, ... Saturday = 6. Times are stored as local clock times. For Sri Lanka, use `Asia/Colombo` (UTC+05:30) when scheduling local alarms and generating event timestamps.

The production firmware must store the schedule locally and keep the reminder/index logic working when Wi-Fi is temporarily unavailable. The current connection-test sketch only prints the returned schedule; it does not persist it or run alarms. Do not actuate a compartment just because a network response arrived; check the local due slot and prevent duplicate releases.

### Heartbeat / telemetry

Request example:

```json
{
  "action": "telemetry",
  "device_id": "<DEVICE_ID>",
  "device_token": "<DEVICE_TOKEN>",
  "event_id": "<UNIQUE_EVENT_UUID>",
  "event_type": "heartbeat",
  "firmware_version": "0.1.0",
  "payload": {
    "wifi_rssi_dbm": -61
  }
}
```

Add `battery_percent` and `battery_voltage` only after the relevant hardware has been installed and calibrated. Valid battery percentage range is 0–100.

Send one heartbeat approximately every 60 seconds while online. The backend updates device status and last-seen time.

### Button / dispensing confirmation

When production firmware has checked that a scheduled dose is due, the user presses the physical button and the mechanism accepts the action, send:

```json
{
  "action": "telemetry",
  "device_id": "<DEVICE_ID>",
  "device_token": "<DEVICE_TOKEN>",
  "event_id": "<UNIQUE_EVENT_UUID>",
  "event_type": "button_pressed",
  "slot_number": 8,
  "firmware_version": "1.0.0",
  "occurred_at": "2026-12-09T02:30:00.000Z",
  "payload": {
    "scheduled_for": "2026-12-09T08:00:00+05:30"
  }
}
```

The `scheduled_for` field is mandatory for `button_pressed` and must be a timezone-aware ISO-8601 timestamp matching the active slot's configured local time, weekday and start/end date in `Asia/Colombo`. A button press is recorded as a request only; it does not create a medication history row. After a physical compartment sensor confirms the opening, send a separate `compartment_opened` event with `payload.sensor_confirmed: true`. Only that event creates the medication log and notifies linked guardians. This proves compartment access, not swallowing.


Example sensor-confirmed event (this is the event that creates the medication history record):

```json
{
  "action": "telemetry",
  "device_id": "<DEVICE_ID>",
  "device_token": "<DEVICE_TOKEN>",
  "event_id": "<NEW_UNIQUE_EVENT_UUID>",
  "event_type": "compartment_opened",
  "slot_number": 8,
  "firmware_version": "1.0.0",
  "occurred_at": "2026-12-09T02:30:01.000Z",
  "payload": {
    "scheduled_for": "2026-12-09T08:00:00+05:30",
    "sensor_confirmed": true
  }
}
```

Use a new unique event ID for each real hardware event. When retrying the same HTTP event because of a network timeout, reuse the same event ID so the server can deduplicate it.

### Supported event types

- `heartbeat`
- `button_pressed`
- `compartment_opened`
- `door_closed`
- `low_battery`
- `fault`
- `schedule_synced`

## 7. Current 21-slot rule

The current Medimate database/UI convention is:

- one schedule row represents one weekday + time + medicine dose;
- one physical slot maps to one schedule row;
- the 21-slot assumption is seven weekdays × three planned intake periods per day.

For example, if a medicine is scheduled every day, the current data model expects a separate weekday schedule/slot for each of those weekly doses. It does not currently model several medicines mixed into one compartment or multiple doses inside one slot. Confirm the real dispenser's loading and indexing design before creating production schedules or loading medication.

The Guardian schedule form lets you edit/pause a schedule, selects an available slot, and rejects an occupied slot. A failed slot reservation rolls back the schedule change.

## 8. Production firmware work still required

The connection-test sketch is a network commissioning tool. Before any real medication use, finish and verify the following against the actual hardware:

1. Exact ESP32 board and pin allocation.
2. Actual 21-compartment mechanical indexing map and safe homing method.
3. Servo/stepper/driver model, power supply and stall/jam detection.
4. Physical button, door/compartment sensors and buzzer.
5. RTC (or reliable time-sync) and UTC+05:30/weekday handling.
6. Local schedule persistence, offline operation and safe schedule refresh.
7. Duplicate-dose prevention, watchdog, reboot recovery and manual override.
8. Battery chemistry, voltage sensing/fuel gauge, ADC calibration and measured average current.
9. Fault-event behaviour and controlled recovery if a compartment fails to open.
10. Bench tests with empty compartments before any medicine is loaded.

**Do not connect a servo/stepper to an ESP32 GPIO directly.** Use the driver's recommended power stage, common ground where required, a suitable supply, and protection against motor transients. Never power a servo from the ESP32 3.3 V regulator.

