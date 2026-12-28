/*
  Medimate ESP32 Connection Test
  --------------------------------
  Verifies:
    - first-time local Wi-Fi configuration portal
    - secure HTTPS connection to Medimate (built-in Mozilla CA bundle)
    - authenticated schedule download
    - periodic heartbeat telemetry

  IMPORTANT:
    This is NOT the production dispensing firmware.
    It does NOT drive a motor/servo, buzzer, RTC, or medication compartment.
    Do not treat a network heartbeat/button event as proof of a swallowed dose.

  Board: ESP32 Arduino core 3.x
  Libraries: ArduinoJson 7 (plus ESP32 core built-ins)
*/

#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <esp_system.h>
#include <cstring>
#include <time.h>

static constexpr int CONFIG_BUTTON_PIN = 0;  // Common BOOT pin. Change for your board if needed.
static constexpr uint32_t WIFI_TIMEOUT_MS = 25000;
static constexpr uint32_t HEARTBEAT_INTERVAL_MS = 60000;
static constexpr uint32_t SCHEDULE_REFRESH_MS = 30000;
static constexpr uint32_t SCHEDULE_RETRY_INTERVAL_MS = 10000;

Preferences prefs;
WebServer server(80);
DNSServer dnsServer;

String wifiSsid;
String wifiPassword;
String deviceId;
String deviceToken;
String apiUrl;

uint32_t lastHeartbeatMs = 0;
uint32_t lastScheduleSyncMs = 0;
uint32_t lastScheduleAttemptMs = 0;
bool portalRunning = false;
bool wasConnected = false;
String diagnosticScheduleSnapshot;
String lastDiagnosticMinute;

String htmlEscape(const String &value) {
  String out;
  out.reserve(value.length() + 8);
  for (size_t i = 0; i < value.length(); i++) {
    const char c = value[i];
    if (c == '&') out += "&amp;";
    else if (c == '<') out += "&lt;";
    else if (c == '>') out += "&gt;";
    else if (c == '"') out += "&quot;";
    else if (c == '\'') out += "&#39;";
    else out += c;
  }
  return out;
}

String makePortalPage() {
  String page = R"HTML(
<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Medimate ESP32 Setup</title>
<style>
body{font-family:Arial,sans-serif;background:#f3f6fa;margin:0;padding:20px;color:#17283b}
main{max-width:480px;margin:auto;background:#fff;padding:22px;border-radius:16px;box-shadow:0 8px 30px #10243b18}
h1{font-size:22px;margin:0 0 8px}p{line-height:1.5;color:#526276}
label{display:block;font-weight:700;margin:16px 0 6px}
input{width:100%;box-sizing:border-box;padding:13px;border:1px solid #cbd5e1;border-radius:9px;font-size:15px}
button{margin-top:20px;width:100%;border:0;border-radius:9px;background:#075eaa;color:#fff;padding:14px;font-size:16px;font-weight:700}
small{color:#607286}.warn{background:#fff5df;padding:12px;border-radius:9px;color:#684b12}
</style></head><body><main>
<h1>Medimate dispenser setup</h1>
<p>Connect this ESP32 to your home 2.4 GHz Wi-Fi, then enter the device credentials generated in the Medimate Guardian app.</p>
<div class="warn">Keep the device token private. Do not send a screenshot of this page to anyone.</div>
<form method="POST" action="/save">
<label>Home Wi-Fi name (SSID)</label><input name="ssid" maxlength="32" required autocomplete="off">
<label>Home Wi-Fi password</label><input name="wifi_password" type="password" maxlength="64" autocomplete="new-password">
<label>Medimate Device ID</label><input name="device_id" maxlength="40" required autocomplete="off">
<label>Medimate Device Token</label><input name="device_token" type="password" maxlength="80" required autocomplete="off">
<label>Medimate HTTPS API URL</label><input name="api_url" type="url" maxlength="180" required>
<button type="submit">Save and connect</button>
</form>
<p><small>After saving, the ESP32 restarts and securely tests its Medimate connection. Setup credentials are stored in ESP32 NVS flash.</small></p>
</main></body></html>
)HTML";
  return page;
}

void handlePortalRoot() {
  server.send(200, "text/html; charset=utf-8", makePortalPage());
}

void handlePortalSave() {
  const String newSsid = server.arg("ssid");
  const String newWifiPassword = server.arg("wifi_password");
  const String newDeviceId = server.arg("device_id");
  const String newDeviceToken = server.arg("device_token");
  const String newApiUrl = server.arg("api_url");

  if (newSsid.isEmpty() || newDeviceId.isEmpty() || newDeviceToken.isEmpty() ||
      !newApiUrl.startsWith("https://")) {
    server.send(400, "text/plain", "SSID, Device ID, Device Token and an HTTPS API URL are required.");
    return;
  }

  prefs.putString("wifi_ssid", newSsid);
  prefs.putString("wifi_pass", newWifiPassword);
  prefs.putString("device_id", newDeviceId);
  prefs.putString("device_token", newDeviceToken);
  prefs.putString("api_url", newApiUrl);

  server.send(200, "text/html; charset=utf-8",
    "<!doctype html><meta name='viewport' content='width=device-width'><h2>Saved</h2>"
    "<p>Medimate settings have been saved. The ESP32 is restarting and will connect to your Wi-Fi.</p>");
  delay(1200);
  ESP.restart();
}

void startSetupPortal() {
  portalRunning = true;
  WiFi.mode(WIFI_AP);

  char suffix[5];
  snprintf(suffix, sizeof(suffix), "%04X", static_cast<unsigned int>(ESP.getEfuseMac() & 0xFFFF));
  const String apName = String("Medimate-Setup-") + suffix;

  char apPassword[9];
  snprintf(apPassword, sizeof(apPassword), "%08lX", static_cast<unsigned long>(esp_random()));

  if (!WiFi.softAP(apName.c_str(), apPassword)) {
    Serial.println("ERROR: Could not start the Medimate setup Wi-Fi.");
    delay(3000);
    ESP.restart();
  }

  const IPAddress apIp = WiFi.softAPIP();
  dnsServer.start(53, "*", apIp);

  server.on("/", HTTP_GET, handlePortalRoot);
  server.on("/save", HTTP_POST, handlePortalSave);
  server.onNotFound([]() {
    server.sendHeader("Location", String("http://") + WiFi.softAPIP().toString() + "/", true);
    server.send(302, "text/plain", "");
  });
  server.begin();

  Serial.println();
  Serial.println("=== MEDIMATE SETUP PORTAL ===");
  Serial.print("Wi-Fi name: "); Serial.println(apName);
  Serial.print("Wi-Fi password: "); Serial.println(apPassword);
  Serial.print("Setup page: http://"); Serial.println(apIp);
  Serial.println("Enter the Guardian app's Device ID, one-time Device Token and API URL.");
  Serial.println("The token is not printed to Serial Monitor.");
  Serial.println("=============================");

  while (true) {
    dnsServer.processNextRequest();
    server.handleClient();
    delay(2);
  }
}

bool connectToSavedWiFi() {
  if (wifiSsid.isEmpty()) return false;

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(wifiSsid.c_str(), wifiPassword.c_str());

  Serial.print("Connecting to Wi-Fi");
  const uint32_t started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < WIFI_TIMEOUT_MS) {
    Serial.print(".");
    delay(500);
  }
  Serial.println();

  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Wi-Fi connection failed. Starting setup portal.");
    return false;
  }

  Serial.print("Wi-Fi connected. Local IP: ");
  Serial.println(WiFi.localIP());
  return true;
}

String makeEventId() {
  uint8_t bytes[16];
  for (int i = 0; i < 16; i += 4) {
    const uint32_t value = esp_random();
    memcpy(bytes + i, &value, 4);
  }
  bytes[6] = (bytes[6] & 0x0F) | 0x40;
  bytes[8] = (bytes[8] & 0x3F) | 0x80;

  char uuid[37];
  snprintf(uuid, sizeof(uuid),
    "%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x",
    bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
    bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]);
  return String(uuid);
}

bool postDeviceJson(JsonDocument &requestDoc, String *responseText = nullptr) {
  if (WiFi.status() != WL_CONNECTED) return false;
  if (!apiUrl.startsWith("https://")) {
    Serial.println("ERROR: Device API URL must use HTTPS.");
    return false;
  }

  WiFiClientSecure tlsClient;
  tlsClient.setHandshakeTimeout(20);
  tlsClient.useBuiltinCACertBundle();  // Validates the HTTPS server certificate.

  HTTPClient http;
  http.setConnectTimeout(15000);
  http.setTimeout(20000);
  if (!http.begin(tlsClient, apiUrl)) {
    Serial.println("ERROR: Could not initialize HTTPS request.");
    return false;
  }

  http.addHeader("Content-Type", "application/json");
  String requestBody;
  serializeJson(requestDoc, requestBody);
  const int httpCode = http.POST(requestBody);
  const String responseBody = http.getString();
  http.end();

  if (responseText) *responseText = responseBody;
  Serial.printf("Medimate API HTTP status: %d\n", httpCode);
  if (httpCode < 200 || httpCode >= 300) {
    Serial.println(responseBody);
    return false;
  }
  return true;
}

bool downloadSchedule() {
  JsonDocument requestDoc;
  requestDoc["action"] = "get_schedule";
  requestDoc["device_id"] = deviceId;
  requestDoc["device_token"] = deviceToken;

  String response;
  if (!postDeviceJson(requestDoc, &response)) return false;

  JsonDocument result;
  const DeserializationError parseError = deserializeJson(result, response);
  if (parseError) {
    Serial.print("ERROR: Schedule response JSON could not be parsed: ");
    Serial.println(parseError.c_str());
    return false;
  }
  if (!result["success"].as<bool>()) {
    Serial.println("ERROR: Medimate did not confirm schedule retrieval.");
    return false;
  }

  if (!result["schedules"].is<JsonArray>() ||
      String(result["timezone"] | "") != "Asia/Colombo" ||
      String(result["device_id"] | "") != deviceId) {
    Serial.println("ERROR: Schedule response does not match this device/timezone.");
    return false;
  }
  JsonArray schedules = result["schedules"].as<JsonArray>();
  for (JsonObject item : schedules) {
    int slot = item["slot_number"] | 0;
    String at = item["scheduled_time"] | "";
    if (slot < 1 || slot > 21 || at.length() < 5 || at.charAt(2) != ':' ||
        !item["id"].is<const char*>() || !item["days_of_week"].is<JsonArray>()) {
      Serial.println("ERROR: Invalid schedule row; refusing this snapshot.");
      return false;
    }
  }
  String validated;
  serializeJson(schedules, validated);
  diagnosticScheduleSnapshot = validated;
  Serial.printf("Authenticated with Medimate. Active schedules received: %u\n",
                static_cast<unsigned int>(schedules.size()));
  for (JsonObject schedule : schedules) {
    Serial.printf("Slot %d | %s | time %s | days: ",
      schedule["slot_number"] | 0,
      schedule["medicines"]["name"] | "Medicine",
      schedule["scheduled_time"] | "unknown");
    JsonArray days = schedule["days_of_week"].as<JsonArray>();
    for (JsonVariant day : days) {
      Serial.printf("%d ", day.as<int>());
    }
    Serial.println();
  }
  lastScheduleSyncMs = millis();
  return true;
}

// Diagnostics only: serial log of the configured due minute. No actuator or intake event.
void reportDueMinute() {
  if (WiFi.status() != WL_CONNECTED || diagnosticScheduleSnapshot.isEmpty() ||
      millis() - lastScheduleSyncMs > 2 * SCHEDULE_REFRESH_MS) return;
  struct tm local;
  if (!getLocalTime(&local, 20) || local.tm_year < 2020 - 1900) return;
  char minute[6], date[11];
  strftime(minute, sizeof(minute), "%H:%M", &local);
  strftime(date, sizeof(date), "%Y-%m-%d", &local);
  String key = String(date) + "T" + minute;
  if (key == lastDiagnosticMinute) return;
  lastDiagnosticMinute = key;
  JsonDocument snapshot;
  if (deserializeJson(snapshot, diagnosticScheduleSnapshot)) return;
  for (JsonObjectConst item : snapshot.as<JsonArrayConst>()) {
    String at = item["scheduled_time"] | "";
    String start = item["start_date"] | "";
    String end = item["end_date"] | "";
    if (at.substring(0,5) != String(minute) || start.isEmpty() ||
        String(date) < start || (!end.isEmpty() && String(date) > end)) continue;
    bool matchesDay = false;
    for (JsonVariantConst day : item["days_of_week"].as<JsonArrayConst>())
      if (day.as<int>() == local.tm_wday) matchesDay = true;
    if (matchesDay) Serial.printf("BENCH ONLY: occurrence due at %s %s (Colombo), slot %d. No motor action.\n",
      date, minute, item["slot_number"] | 0);
  }
}

bool sendHeartbeat() {
  JsonDocument requestDoc;
  requestDoc["action"] = "telemetry";
  requestDoc["device_id"] = deviceId;
  requestDoc["device_token"] = deviceToken;
  requestDoc["event_id"] = makeEventId();
  requestDoc["event_type"] = "heartbeat";
  requestDoc["firmware_version"] = "connection-test-0.2.0-bench";
  requestDoc["payload"]["wifi_rssi_dbm"] = WiFi.RSSI();
  // Battery fields are omitted until a real battery monitor is installed and calibrated.

  const bool ok = postDeviceJson(requestDoc);
  if (ok) Serial.println("Medimate heartbeat accepted.");
  return ok;
}

void setup() {
  Serial.begin(115200);
  delay(400);

  pinMode(CONFIG_BUTTON_PIN, INPUT_PULLUP);
  const bool forcePortal = digitalRead(CONFIG_BUTTON_PIN) == LOW;

  prefs.begin("medimate", false);
  wifiSsid = prefs.getString("wifi_ssid", "");
  wifiPassword = prefs.getString("wifi_pass", "");
  deviceId = prefs.getString("device_id", "");
  deviceToken = prefs.getString("device_token", "");
  apiUrl = prefs.getString("api_url", "");

  if (forcePortal || wifiSsid.isEmpty() || deviceId.isEmpty() ||
      deviceToken.isEmpty() || !apiUrl.startsWith("https://")) {
    startSetupPortal();
  }

  if (!connectToSavedWiFi()) {
    startSetupPortal();
  }

  configTzTime("IST-5:30", "pool.ntp.org", "time.google.com");
  wasConnected = true;
  Serial.println("Requesting the current Medimate schedule...");
  lastScheduleAttemptMs = millis();
  if (!downloadSchedule()) {
    Serial.println("Schedule request failed. Check Device ID, token, API URL and internet access.");
  } else {
    sendHeartbeat();
  }
  lastHeartbeatMs = millis();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    wasConnected = false;
    diagnosticScheduleSnapshot = "";
    Serial.println("Wi-Fi disconnected. Attempting reconnect...");
    WiFi.reconnect();
    delay(1000);
    return;
  }

  if (!wasConnected) {
    wasConnected = true;
    lastScheduleSyncMs = 0;
    lastScheduleAttemptMs = millis();
    configTzTime("IST-5:30", "pool.ntp.org", "time.google.com");
    if (!downloadSchedule()) Serial.println("Schedule refresh on reconnect failed; retrying.");
  }
  const uint32_t now = millis();
  if (now - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
    sendHeartbeat();
    lastHeartbeatMs = now;
  }
  if ((lastScheduleSyncMs == 0 || now - lastScheduleSyncMs >= SCHEDULE_REFRESH_MS) &&
      now - lastScheduleAttemptMs >= SCHEDULE_RETRY_INTERVAL_MS) {
    lastScheduleAttemptMs = now;
    if (!downloadSchedule()) {
      Serial.println("Schedule refresh failed; retrying after the back-off interval.");
    }
  }
  reportDueMinute();
  delay(50);
}
