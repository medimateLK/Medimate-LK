/*
 * Medimate production firmware foundation
 * Board: ESP32 DevKit 38-pin
 * Motor: 5V 28BYJ-48 + ULN2003
 *
 * IMPORTANT:
 * - Sensorless position is an estimate, not physical confirmation.
 * - First installation requires mechanically aligning Slot 1 and issuing
 *   CALIBRATE_SLOT1 in Serial Monitor (115200 baud).
 * - A reboot during motion locks the dispenser in FAULT; it never repeats
 *   the same occurrence automatically.
 * - Do not report medicine_dispensed: no physical actuator confirmation exists.
 *
 * Libraries: ArduinoJson 7
 * Uses ESP32 Arduino core 3.x.
 */

#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <time.h>
#include <esp_system.h>
#include <math.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_GC9A01A.h>

namespace Config {
  // GPIO assignments are configurable compile-time defaults. Verify against
  // the actual assembled wiring before upload; never connect motor coils to 3V3.
  constexpr uint8_t MOTOR_IN1 = 16;
  constexpr uint8_t MOTOR_IN2 = 17;
  constexpr uint8_t MOTOR_IN3 = 18;
  constexpr uint8_t MOTOR_IN4 = 19;
  constexpr uint8_t BUZZER_PIN = 25;
  constexpr uint8_t ACK_BUTTON_PIN = 26;

  constexpr uint16_t SLOT_COUNT = 21;
  // 28BYJ-48 commonly needs calibration; this is a starting estimate only.
  constexpr uint32_t HALF_STEPS_PER_REV = 4096;
  constexpr uint16_t STEP_INTERVAL_MS = 3;
  constexpr uint32_t WIFI_RETRY_MS = 10000;
  constexpr uint32_t HEARTBEAT_MS = 60000;
  constexpr uint32_t SCHEDULE_REFRESH_MS = 300000;
  constexpr uint32_t TIME_SYNC_WAIT_MS = 20000;
  constexpr char TZ[] = "Asia/Colombo";
  constexpr char FW_VERSION[] = "1.0.0-sensorless";
  constexpr char API_DEFAULT[] =
    "https://ydoshqpfdcquryungybs.supabase.co/functions/v1/medimate-device";
}

Preferences prefs;\nAdafruit_GC9A01A tft(Config::TFT_CS, Config::TFT_DC, Config::TFT_RST);
WebServer setupServer(80);
DNSServer setupDns;
String wifiSsid, wifiPassword, deviceId, deviceToken, apiUrl;
String scheduleSnapshot;
String lastOccurrence;
bool timeValid = false;
bool positionInitialized = false;
bool motionFault = false;
bool moving = false;
int64_t estimatedPosition = 0; // half-step position relative to Slot 1
uint32_t lastWifiAttempt = 0, lastHeartbeat = 0, lastScheduleRefresh = 0;
uint32_t lastStepAt = 0;\nuint32_t lastDisplayUpdate = 0;
int64_t targetPosition = 0;
int stepDirection = 0;
uint8_t stepIndex = 0;
bool buzzerActive = false;
int currentSlot = 0;
String currentScheduledFor;
uint32_t buzzerUntil = 0;

const uint8_t HALF_STEP[8][4] = {
  {1,0,0,0},{1,1,0,0},{0,1,0,0},{0,1,1,0},
  {0,0,1,0},{0,0,1,1},{0,0,0,1},{1,0,0,1}
};

String eventId() {
  char out[37];
  uint8_t b[16];
  for (int i=0;i<16;i+=4) { uint32_t v=esp_random(); memcpy(b+i,&v,4); }
  b[6]=(b[6]&0x0F)|0x40; b[8]=(b[8]&0x3F)|0x80;
  snprintf(out,sizeof(out),"%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x",
    b[0],b[1],b[2],b[3],b[4],b[5],b[6],b[7],b[8],b[9],b[10],b[11],b[12],b[13],b[14],b[15]);
  return String(out);
}

void motorWrite(uint8_t idx) {
  digitalWrite(Config::MOTOR_IN1, HALF_STEP[idx][0]);
  digitalWrite(Config::MOTOR_IN2, HALF_STEP[idx][1]);
  digitalWrite(Config::MOTOR_IN3, HALF_STEP[idx][2]);
  digitalWrite(Config::MOTOR_IN4, HALF_STEP[idx][3]);
}
void motorRelease() {
  digitalWrite(Config::MOTOR_IN1, LOW); digitalWrite(Config::MOTOR_IN2, LOW);
  digitalWrite(Config::MOTOR_IN3, LOW); digitalWrite(Config::MOTOR_IN4, LOW);
}

bool localTime(struct tm &t) {
  if (!getLocalTime(&t, 50)) return false;
  return t.tm_year >= (2026 - 1900);
}
String isoLocalOccurrence(const struct tm &t) {
  char b[40];
  snprintf(b,sizeof(b),"%04d-%02d-%02dT%02d:%02d:00+05:30",
    t.tm_year+1900,t.tm_mon+1,t.tm_mday,t.tm_hour,t.tm_min);
  return String(b);
}
String localDate(const struct tm &t) {
  char b[11]; snprintf(b,sizeof(b),"%04d-%02d-%02d",t.tm_year+1900,t.tm_mon+1,t.tm_mday);
  return String(b);
}
String localTimeText(const struct tm &t) {
  char b[6]; snprintf(b,sizeof(b),"%02d:%02d",t.tm_hour,t.tm_min); return String(b);
}

bool apiPost(JsonDocument &doc, String *response=nullptr) {
  if (WiFi.status()!=WL_CONNECTED || !apiUrl.startsWith("https://")) return false;
  WiFiClientSecure tls; tls.setHandshakeTimeout(15); tls.useBuiltinCACertBundle();
  HTTPClient http; http.setConnectTimeout(10000); http.setTimeout(15000);
  if (!http.begin(tls,apiUrl)) return false;
  http.addHeader("Content-Type","application/json");
  String body; serializeJson(doc,body);
  int code=http.POST(body); String reply=http.getString(); http.end();
  if (response) *response=reply;
  return code>=200 && code<300;
}

bool postTelemetry(const char *type, int slot=-1, const String &scheduledFor="",
                   JsonObjectConst extra=JsonObjectConst()) {
  JsonDocument d;
  d["action"]="telemetry"; d["device_id"]=deviceId; d["device_token"]=deviceToken;
  d["event_id"]=eventId(); d["event_type"]=type; d["firmware_version"]=Config::FW_VERSION;
  struct tm t;
  if (localTime(t)) {
    char utc[30]; time_t now=time(nullptr); struct tm u; gmtime_r(&now,&u);
    strftime(utc,sizeof(utc),"%Y-%m-%dT%H:%M:%SZ",&u); d["occurred_at"]=utc;
  }
  if (slot>0) d["slot_number"]=slot;
  if (scheduledFor.length()) d["payload"]["scheduled_for"]=scheduledFor;
  if (!extra.isNull()) d["payload"].set(extra);
  return apiPost(d);
}

bool postMotorMovementCompleted() {
  JsonDocument d;
  d["action"]="telemetry"; d["device_id"]=deviceId; d["device_token"]=deviceToken;
  d["event_id"]=eventId(); d["event_type"]="motor_movement_completed";
  d["firmware_version"]=Config::FW_VERSION; d["slot_number"]=currentSlot;
  time_t now=time(nullptr); struct tm u; gmtime_r(&now,&u);
  char utc[30]; strftime(utc,sizeof(utc),"%Y-%m-%dT%H:%M:%SZ",&u); d["occurred_at"]=utc;
  d["payload"]["scheduled_for"]=currentScheduledFor;
  d["payload"]["position_basis"]="open_loop_step_estimate";
  d["payload"]["physically_verified"]=false;
  d["payload"]["estimated_half_step_position"]=estimatedPosition;
  return apiPost(d);
}


void drawStatus() {
  tft.fillScreen(0x0000);
  tft.setTextColor(0xFFFF); tft.setTextSize(2);
  tft.setCursor(52,34); tft.print("MEDIMATE");
  tft.drawFastHLine(35,62,170,0x07E0);
  tft.setTextSize(1); tft.setCursor(48,82); tft.print("DEVICE STATUS");
  tft.setTextSize(2); tft.setCursor(42,102);
  if (motionFault) { tft.setTextColor(0xF800); tft.print("FAULT"); }
  else if (moving) { tft.setTextColor(0xFFE0); tft.print("MOVING"); }
  else { tft.setTextColor(0x07E0); tft.print("READY"); }
  tft.setTextColor(0xFFFF); tft.setTextSize(1);
  tft.setCursor(35,140); tft.print("Wi-Fi: "); tft.print(WiFi.status()==WL_CONNECTED?"Connected":"Offline");
  tft.setCursor(35,158); tft.print("Time: "); struct tm tmNow;
  if (localTime(tmNow)) tft.print(localTimeText(tmNow)); else tft.print("Not synced");
  tft.setCursor(35,176); tft.print("Schedule: "); tft.print(scheduleSnapshot.isEmpty()?"Not loaded":"Loaded");
  tft.setCursor(35,194); tft.print("Slot estimate: "); tft.print((int)(estimatedPosition*Config::SLOT_COUNT/Config::HALF_STEPS_PER_REV)+1);
  tft.setCursor(35,214); tft.print("No position sensor");
}
\nbool syncSchedule() {
  JsonDocument req; req["action"]="get_schedule"; req["device_id"]=deviceId; req["device_token"]=deviceToken;
  String response;
  if (!apiPost(req,&response)) return false;
  JsonDocument parsed;
  if (deserializeJson(parsed,response) || !parsed["success"].as<bool>() || !parsed["schedules"].is<JsonArray>()) return false;
  // Persist only after validating the entire response shape and slot ranges.
  for (JsonObject s: parsed["schedules"].as<JsonArray>()) {
    int slot=s["slot_number"] | 0;
    if (slot<1 || slot>Config::SLOT_COUNT || !s["id"].is<const char*>() ||
        !s["scheduled_time"].is<const char*>() || !s["days_of_week"].is<JsonArray>()) return false;
  }
  String snapshot; serializeJson(parsed["schedules"],snapshot);
  prefs.putString("schedule",snapshot);
  scheduleSnapshot=snapshot;
  postTelemetry("schedule_synced");
  lastScheduleRefresh=millis();
  return true;
}

int64_t slotTarget(int slot) {
  // Absolute target position prevents cumulative rounding drift.
  return llround((double)(slot-1) * Config::HALF_STEPS_PER_REV / Config::SLOT_COUNT);
}
void startMoveToSlot(int slot) {
  if (!positionInitialized || motionFault || moving || slot<1 || slot>Config::SLOT_COUNT) return;
  targetPosition=slotTarget(slot);
  int64_t delta=targetPosition-estimatedPosition;
  // Choose shortest route around the circular carousel.
  const int64_t rev=Config::HALF_STEPS_PER_REV;
  if (delta>rev/2) delta-=rev;
  if (delta< -rev/2) delta+=rev;
  stepDirection=(delta>=0)?1:-1;
  targetPosition=estimatedPosition+delta;
  moving=(delta!=0);
  if (!moving) motorRelease();
  lastStepAt=millis();
}
void serviceMotor() {
  if (!moving) return;
  if (millis()-lastStepAt<Config::STEP_INTERVAL_MS) return;
  lastStepAt=millis();
  stepIndex=stepDirection>0?(stepIndex+1)%8:(stepIndex+7)%8;
  motorWrite(stepIndex);
  estimatedPosition+=stepDirection;
  prefs.putLong("pos",estimatedPosition);
  if (estimatedPosition==targetPosition) {
    moving=false; motorRelease();
    prefs.putBool("moving",false);
    Serial.println("Motor command completed (position is estimated, not sensed).");
  }
}

bool dueNow(JsonObjectConst s, const struct tm &t, String &occurrence) {
  const char *timeText=s["scheduled_time"] | "";
  if (String(timeText).substring(0,5)!=localTimeText(t)) return false;
  bool dayMatch=false;
  for (JsonVariant d:s["days_of_week"].as<JsonArrayConst>()) if (d.as<int>()==t.tm_wday) dayMatch=true;
  if (!dayMatch) return false;
  String date=localDate(t);
  const char *start=s["start_date"] | "0000-01-01";
  const char *end=s["end_date"] | "";
  if (date<String(start) || (strlen(end)>0 && date>String(end))) return false;
  occurrence=String(s["id"].as<const char*>())+"|"+date+"|"+localTimeText(t);
  return true;
}

void processSchedule() {
  if (!timeValid || !positionInitialized || motionFault || moving || scheduleSnapshot.isEmpty()) return;
  JsonDocument d;
  if (deserializeJson(d,scheduleSnapshot)) return;
  struct tm t; if (!localTime(t)) { timeValid=false; return; }
  for (JsonObjectConst s:d.as<JsonArray>()) {
    String occurrence;
    if (!dueNow(s,t,occurrence) || occurrence==lastOccurrence) continue;
    int slot=s["slot_number"] | 0;
    if (slot<1 || slot>Config::SLOT_COUNT) continue;

    // Persist the occurrence BEFORE motion. A reboot can never auto-repeat it.
    lastOccurrence=occurrence;
    prefs.putString("last_occ",lastOccurrence);
    prefs.putBool("moving",true);
    buzzerActive=true; buzzerUntil=millis()+5000;
    digitalWrite(Config::BUZZER_PIN,HIGH);
    startMoveToSlot(slot);
    Serial.printf("Dose due: slot %d; occurrence %s\n",slot,occurrence.c_str());
    break; // One mechanical action at a time.
  }
}

void startWifi() {
  if (wifiSsid.isEmpty()) return;
  WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true); WiFi.begin(wifiSsid.c_str(),wifiPassword.c_str());
  lastWifiAttempt=millis();
}
void setupTime() {
  setenv("TZ","Asia/Colombo-5:30",1); tzset();
  configTime(0,0,"pool.ntp.org","time.google.com","time.cloudflare.com");
  uint32_t start=millis(); struct tm t;
  while (millis()-start<Config::TIME_SYNC_WAIT_MS && !getLocalTime(&t,250)) delay(100);
  timeValid=localTime(t);
}

void serialCommands() {
  if (!Serial.available()) return;
  String cmd=Serial.readStringUntil('\n'); cmd.trim();
  if (cmd=="CALIBRATE_SLOT1") {
    if (moving) { Serial.println("Cannot calibrate while moving."); return; }
    estimatedPosition=0; positionInitialized=true; motionFault=false;
    prefs.putLong("pos",0); prefs.putBool("position_ok",true); prefs.putBool("moving",false);
    Serial.println("Slot 1 reference stored. This assumes you physically aligned Slot 1 first.");
  } else if (cmd=="CLEAR_FAULT") {
    if (prefs.getBool("moving",false)) {
      Serial.println("Interrupted movement detected. Manually inspect and align Slot 1, then CALIBRATE_SLOT1.");
    } else { motionFault=false; }
  }
}

void setup() {
  Serial.begin(115200); delay(300);
  pinMode(Config::MOTOR_IN1,OUTPUT); pinMode(Config::MOTOR_IN2,OUTPUT);
  pinMode(Config::MOTOR_IN3,OUTPUT); pinMode(Config::MOTOR_IN4,OUTPUT);
  pinMode(Config::BUZZER_PIN,OUTPUT); pinMode(Config::ACK_BUTTON_PIN,INPUT_PULLUP);\n  SPI.begin(Config::TFT_SCLK,-1,Config::TFT_MOSI,Config::TFT_CS);\n  tft.begin(); tft.setRotation(0); tft.fillScreen(0x0000);
  motorRelease(); digitalWrite(Config::BUZZER_PIN,LOW);

  prefs.begin("medimate",false);
  wifiSsid=prefs.getString("wifi_ssid","");
  wifiPassword=prefs.getString("wifi_pass","");
  deviceId=prefs.getString("device_id","");
  deviceToken=prefs.getString("device_token","");
  apiUrl=prefs.getString("api_url",Config::API_DEFAULT);
  scheduleSnapshot=prefs.getString("schedule","");
  lastOccurrence=prefs.getString("last_occ","");
  estimatedPosition=prefs.getLong("pos",0);
  positionInitialized=prefs.getBool("position_ok",false);
  if (prefs.getBool("moving",false)) {
    motionFault=true; moving=false; motorRelease();
    Serial.println("FAULT: reboot during motor movement. Inspect and realign before resuming.");
  }
  startWifi();
  setupTime();
  Serial.println("Medimate production firmware started.");
  Serial.println("Serial command CALIBRATE_SLOT1 is required after physically aligning Slot 1.");
}

void loop() {
  serialCommands();
  serviceMotor();
  if (buzzerActive && (int32_t)(millis()-buzzerUntil)>=0) {
    buzzerActive=false; digitalWrite(Config::BUZZER_PIN,LOW);
  }
  if (WiFi.status()!=WL_CONNECTED) {
    if (millis()-lastWifiAttempt>=Config::WIFI_RETRY_MS) startWifi();
  } else {
    if (millis()-lastHeartbeat>=Config::HEARTBEAT_MS) {
      postTelemetry("heartbeat"); lastHeartbeat=millis();
    }
    if (millis()-lastScheduleRefresh>=Config::SCHEDULE_REFRESH_MS) syncSchedule();
  }
  if (timeValid) processSchedule();
  delay(1);
}
