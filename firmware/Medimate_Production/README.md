# Medimate ESP32 firmware

## Target
- ESP32 DevKit (38-pin)
- 5V 28BYJ-48 stepper + ULN2003
- Supabase Edge Function: `medimate-device`
- ArduinoJson 7
- ESP32 Arduino core 3.x

## Upload
Open `Medimate_Production.ino` in Arduino IDE, install ArduinoJson 7, select the ESP32 board and upload. Configure Wi-Fi, device ID and device token in NVS using the existing Medimate provisioning/setup flow or serial provisioning before use.

## GPIO defaults
- ULN2003 IN1..IN4: GPIO 16, 17, 18, 19
- Buzzer: GPIO 25
- Acknowledge button: GPIO 26 (reserved; current automatic firmware does not use it)

These are firmware defaults, not verified wiring facts. Change the constants in the sketch if the assembled board uses different pins. Do not use GPIOs 6–11 (flash), and check strapping-pin constraints.

## First start
1. Physically align the carousel so Slot 1 is at the dispensing opening.
2. Open Serial Monitor at 115200 baud.
3. Send `CALIBRATE_SLOT1`.
4. Firmware stores the estimated position reference in NVS.

## Safety limitations
This build uses open-loop step counting because no position sensor was specified. It cannot detect a missed step, jam, slipping pinion or actual compartment alignment. A power interruption during movement locks the unit until it is physically inspected and re-aligned. Do not represent a commanded movement as a verified medication dispense. The firmware intentionally does not send `medicine_dispensed` because the backend requires physical actuator confirmation.

The default 4096 half-step/revolution value is an initial calibration parameter, not a guaranteed value for every 28BYJ-48 gearbox or carousel. The exact step ratio and mechanical mapping must be measured on the assembled unit before medication use. This is not a certified medical device firmware release.

## Existing protocol
The device API requires a provisioned device ID and one-time device token. The token is stored in ESP32 Preferences and must never be committed to source control. The endpoint returns schedule rows with slot numbers, local time and weekdays (Sunday=0). Schedule snapshots are persisted only after validating all slot values.

## Important integration gaps
- Display controller/driver and SPI pin mapping are not present in this firmware because the invoice identifies the 1.28-inch round TFT but not its controller IC or wiring.
- The existing Edge Function does not expose a physical position confirmation event for sensorless movement. Heartbeat and schedule sync are supported; no false dispense confirmation is sent.
- The existing device protocol describes patient-button initiation, while the requested operating mode is automatic. This firmware follows automatic scheduling.
