/*
 * MEDIMATE ESP32 — integrated release candidate (single Arduino sketch)
 * Device API: Medimate Edge Function, authenticated device_id + device_token.
 * Hardware profile from the repository: ESP32 DevKit, 28BYJ-48/ULN2003,
 * 21-slot carousel, GPIO16/17/18/19 and buzzer GPIO25. Verify actual wiring.
 *
 * IMPORTANT: This is a sensorless indexing controller, not a verified clinical
 * dispenser. Open-loop steps cannot prove physical slot alignment or ingestion.
 * It boots disarmed, requires physical alignment and measured travel calibration,
 * only acts on a fresh authenticated schedule, and disarms on uncertainty.
 * Do not use for unattended patient medication without position feedback,
 * mechanical validation and commissioning. Never fabricate actuator confirmation.
 *
 * Requirements: Arduino-ESP32 3.x with ESP-IDF certificate bundle; ArduinoJson 7.
 * No credentials are compiled in. The setup portal is local and password protected.
 */

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <esp_http_client.h>
#include <esp_crt_bundle.h>
#include <esp_system.h>
#include <esp_random.h>
#include <time.h>
#include <math.h>
#include <cstring>

namespace Config {
  constexpr int IN1=16, IN2=17, IN3=18, IN4=19, BUZZER=25, BOOT=0;
  constexpr int SLOTS=21;
  constexpr uint32_t POLL_MS=15000, RETRY_MS=5000, HEARTBEAT_MS=60000;
  constexpr uint32_t FRESH_MS=20000, STEP_MS=3, MOVE_TIMEOUT_MS=40000;
  constexpr int MIN_STEPS=1000, MAX_STEPS=20000;
  constexpr const char* VERSION="medimate-2.0.0-rc1";
  constexpr const char* API="https://ydoshqpfdcquryungybs.supabase.co/functions/v1/medimate-device";
}
Preferences prefs;
WebServer portal(80);
DNSServer dns;
String wifiSsid,wifiPass,deviceId,deviceToken,apiUrl;
String snapshot,revision,ackId,serialLine;
bool onlineBefore=false, snapshotValid=false, ackAccepted=false, armed=false, moving=false, fault=false;
bool outputsEnabled=false;
uint32_t lastAttempt=0,lastSync=0,lastHeartbeat=0,lastStep=0,moveStart=0,buzzStart=0,buzzDuration=0;
uint32_t lastClaimedMinute=0,lastAlarmMinute=0;
int stepsPerRev=0,positionSteps=0,targetSlot=0,remainingSteps=0,direction=1,motorPolarity=1,phase=0;
time_t snapshotTime=0;
const int pins[]={Config::IN1,Config::IN2,Config::IN3,Config::IN4};
const uint8_t coils[8][4]={{1,0,0,0},{1,1,0,0},{0,1,0,0},{0,1,1,0},{0,0,1,0},{0,0,1,1},{0,0,0,1},{1,0,0,1}};

void releaseMotor() {
  if(outputsEnabled) for(int p:pins) digitalWrite(p,LOW);
}
void stopBuzzer() {
  if(outputsEnabled) digitalWrite(Config::BUZZER,LOW);
  buzzDuration=0;
}
void disarm(const char* reason) {
  armed=false; snapshotValid=false; releaseMotor(); stopBuzzer();
  if(moving) { moving=false; fault=true; } // NVS moving flag remains set after interrupted movement.
  Serial.printf("DISARMED: %s\n",reason);
}
void buzz(uint32_t duration) {
  if(!armed||!outputsEnabled) return;
  buzzStart=millis(); buzzDuration=duration; digitalWrite(Config::BUZZER,HIGH);
}
bool clockReady() { return time(nullptr)>1767225600; } // 2026-01-01 UTC; SNTP must succeed.
bool cloudTimeMatches(const String& value,time_t& verifiedServer) {
  if(!value.endsWith("Z"))return false;
  int y,m,d,h,min,sec;
  if(sscanf(value.c_str(),"%d-%d-%dT%d:%d:%d",&y,&m,&d,&h,&min,&sec)!=6)return false;
  if(y<2026||m<1||m>12||d<1||d>31||h<0||h>23||min<0||min>59||sec<0||sec>59)return false;
  struct tm t={};t.tm_year=y-1900;t.tm_mon=m-1;t.tm_mday=d;t.tm_hour=h;t.tm_min=min;t.tm_sec=sec;t.tm_isdst=0;
  // The timezone is explicitly IST-5:30; convert server UTC components from local representation.
  time_t serverUtc=mktime(&t)+19800;
  if(fabs(difftime(time(nullptr),serverUtc))>30.0)return false;
  verifiedServer=serverUtc;return true;
}
bool validEndpoint(const String& s) {
  // Only a trusted Supabase project Edge Function endpoint is accepted.
  if(!s.startsWith("https://")||!s.endsWith(".supabase.co/functions/v1/medimate-device"))return false;
  String ref=s.substring(8,s.indexOf(".supabase.co"));
  if(ref.length()!=20)return false;
  for(unsigned i=0;i<ref.length();i++){char ch=ref.charAt(i);if(!((ch>='a'&&ch<='z')||(ch>='0'&&ch<='9')))return false;}
  return true;
}
String uuid() {
  uint8_t b[16];esp_fill_random(b,sizeof(b));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
  char out[37];snprintf(out,sizeof(out),"%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x",
    b[0],b[1],b[2],b[3],b[4],b[5],b[6],b[7],b[8],b[9],b[10],b[11],b[12],b[13],b[14],b[15]);return String(out);
}
String utcNow() {
  time_t t=time(nullptr);struct tm u;gmtime_r(&t,&u);char s[32];
  strftime(s,sizeof(s),"%Y-%m-%dT%H:%M:%SZ",&u);return String(s);
}

struct ResponseBuffer { String data; bool overflow=false; };
esp_err_t httpEvent(esp_http_client_event_t* e) {
  if(e->event_id==HTTP_EVENT_ON_DATA) {
    auto* b=static_cast<ResponseBuffer*>(e->user_data);
    if(b->data.length()+e->data_len>32768) {b->overflow=true; return ESP_FAIL;}
    b->data.concat(static_cast<const char*>(e->data),e->data_len);
  }
  return ESP_OK;
}
bool post(JsonDocument& doc,String* response=nullptr) {
  if(WiFi.status()!=WL_CONNECTED||!clockReady()||!validEndpoint(apiUrl))return false;
  String body;serializeJson(doc,body);ResponseBuffer buf;
  esp_http_client_config_t cfg={};
  cfg.url=apiUrl.c_str();cfg.timeout_ms=7000;cfg.event_handler=httpEvent;cfg.user_data=&buf;
  cfg.crt_bundle_attach=esp_crt_bundle_attach;cfg.disable_auto_redirect=true;
  esp_http_client_handle_t client=esp_http_client_init(&cfg);
  if(!client)return false;
  esp_http_client_set_method(client,HTTP_METHOD_POST);
  esp_http_client_set_header(client,"Content-Type","application/json");
  esp_http_client_set_post_field(client,body.c_str(),body.length());
  esp_err_t ret=esp_http_client_perform(client);
  int status=esp_http_client_get_status_code(client);
  esp_http_client_cleanup(client);
  if(response)*response=buf.data;
  if(ret!=ESP_OK||buf.overflow||status<200||status>=300) {Serial.printf("Device API failed: HTTP %d\n",status);return false;}
  return true;
}
void auth(JsonDocument& d,const char* action) {
  d["action"]=action;d["device_id"]=deviceId;d["device_token"]=deviceToken;
}
bool telemetry(const char* event,const String& stableId,const String& rev="") {
  JsonDocument d;auth(d,"telemetry");d["event_id"]=stableId;d["event_type"]=event;
  d["firmware_version"]=Config::VERSION;d["occurred_at"]=utcNow();
  d["payload"]["wifi_rssi_dbm"]=WiFi.RSSI();
  d["payload"]["position_basis"]="sensorless_unverified";
  d["payload"]["controller_armed"]=armed;
  d["payload"]["controller_fault"]=fault;
  if(rev.length())d["payload"]["schedule_revision"]=rev;
  return post(d);
}

bool validDate(const String& s) {
  if(s.length()!=10||s.charAt(4)!='-'||s.charAt(7)!='-')return false;
  for(unsigned i=0;i<s.length();i++) if(i!=4&&i!=7&&!isDigit(s.charAt(i)))return false;
  int y=s.substring(0,4).toInt(),m=s.substring(5,7).toInt(),d=s.substring(8,10).toInt();
  if(y<2020||y>2099||m<1||m>12||d<1)return false;
  const int monthDays[]={31,28,31,30,31,30,31,31,30,31,30,31};
  int max=monthDays[m-1]+(m==2&&((y%4==0&&y%100!=0)||y%400==0));
  return d<=max;
}
bool validTime(const String& s) {
  if(s.length()<5||s.charAt(2)!=':'||!isDigit(s.charAt(0))||!isDigit(s.charAt(1))||!isDigit(s.charAt(3))||!isDigit(s.charAt(4)))return false;
  if(s.length()!=5&&s.substring(5)!=":00")return false;
  return s.substring(0,2).toInt()<24&&s.substring(3,5).toInt()<60;
}
bool validateSchedule(JsonArrayConst rows) {
  bool used[Config::SLOTS+1]={false};
  if(rows.size()>Config::SLOTS)return false;
  for(JsonObjectConst row:rows) {
    if(!row["slot_number"].is<int>()||!row["id"].is<const char*>()||!row["days_of_week"].is<JsonArrayConst>())return false;
    int slot=row["slot_number"].as<int>();
    String id=row["id"].as<const char*>(),at=row["scheduled_time"]|"",start=row["start_date"]|"",end=row["end_date"]|"";
    if(slot<1||slot>Config::SLOTS||used[slot]||id.length()!=36||!validTime(at)||!validDate(start)||(!end.isEmpty()&&(!validDate(end)||end<start)))return false;
    used[slot]=true;bool days[7]={false};int count=0;
    for(JsonVariantConst day:row["days_of_week"].as<JsonArrayConst>()) {
      if(!day.is<int>())return false;
      int n=day.as<int>();if(n<0||n>6||days[n])return false;days[n]=true;count++;
    }
    if(!count)return false;
  }
  return true;
}
bool refreshSchedule() {
  snapshotValid=false;
  JsonDocument req;auth(req,"get_schedule");String response;
  if(!post(req,&response))return false;
  time_t downloadedAt=0;
  JsonDocument parsed;
  if(deserializeJson(parsed,response)||!parsed["success"].as<bool>()||
      String(parsed["device_id"]|"")!=deviceId||String(parsed["timezone"]|"")!="Asia/Colombo"||
      !parsed["schedules"].is<JsonArrayConst>()||!cloudTimeMatches(String(parsed["server_time"]|""),downloadedAt))return false;
  JsonArrayConst rows=parsed["schedules"].as<JsonArrayConst>();
  if(!validateSchedule(rows)) {Serial.println("Rejected malformed/conflicting schedule.");return false;}
  String incoming;serializeJson(rows,incoming);
  String incomingRevision=parsed["schedule_revision"]|"";
  if(incomingRevision.length()!=0){if(incomingRevision.length()!=64)return false;for(unsigned i=0;i<incomingRevision.length();i++){char x=incomingRevision.charAt(i);if(!((x>='0'&&x<='9')||(x>='a'&&x<='f')))return false;}}
  // Persist and read back before acknowledgement. A failed ACK is not an actionable schedule.
  if(incoming!=snapshot||incomingRevision!=revision||ackId.isEmpty()) {
    if(prefs.putString("plan_v2",incoming)==0||prefs.getString("plan_v2","")!=incoming) {disarm("schedule storage failure");return false;}
    snapshot=incoming;revision=incomingRevision;ackId=uuid();ackAccepted=false;
  }
  if(!ackAccepted){if(!telemetry("schedule_synced",ackId,revision))return false;ackAccepted=true;}
  snapshotValid=true;lastSync=millis();snapshotTime=downloadedAt;
  Serial.printf("Schedule received, persisted and acknowledged (%u slots).\n",(unsigned)rows.size());
  return true;
}

// A schedule uses Sri Lanka calendar date and weekday, Sunday=0.
int slotAt(time_t instant,int& count) {
  struct tm local;localtime_r(&instant,&local);char day[11],hhmm[6];
  strftime(day,sizeof(day),"%Y-%m-%d",&local);strftime(hhmm,sizeof(hhmm),"%H:%M",&local);
  JsonDocument d;count=0;if(deserializeJson(d,snapshot))return 0;
  int selected=0;
  for(JsonObjectConst row:d.as<JsonArrayConst>()) {
    String at=row["scheduled_time"]|"",start=row["start_date"]|"",end=row["end_date"]|"";
    if(at.substring(0,5)!=String(hhmm)||String(day)<start||(!end.isEmpty()&&String(day)>end))continue;
    bool eligible=false;
    for(JsonVariantConst w:row["days_of_week"].as<JsonArrayConst>())if(w.as<int>()==local.tm_wday)eligible=true;
    if(eligible){selected=row["slot_number"].as<int>();count++;}
  }
  return selected;
}
int normalizeStep(int value) {if(stepsPerRev<=0)return 0;int n=value%stepsPerRev;return n<0?n+stepsPerRev:n;}
int slotTarget(int s) {return (int)llround((double)(s-1)*stepsPerRev/Config::SLOTS);}
bool claimOccurrence(uint32_t minute) {
  if(minute<=lastClaimedMinute)return false; // also blocks a backward clock jump.
  // Persist before switching any output. A power loss cannot replay a claimed minute.
  if(prefs.putULong("claim_min",minute)==0||prefs.getULong("claim_min",0)!=minute) {disarm("occurrence journal failed");return false;}
  lastClaimedMinute=minute;return true;
}
void beginMove(int slot) {
  if(!armed||fault||moving||slot<1||slot>Config::SLOTS)return;
  int delta=slotTarget(slot)-positionSteps;
  if(delta>stepsPerRev/2)delta-=stepsPerRev;
  if(delta<-stepsPerRev/2)delta+=stepsPerRev;
  if(delta==0){releaseMotor();Serial.printf("Slot %d already at estimated target; position not physically verified.\n",slot);return;}
  if(prefs.putBool("moving_v2",true)==0||!prefs.getBool("moving_v2",false)){disarm("motion journal failed");return;}
  targetSlot=slot;direction=delta>0?1:-1;remainingSteps=abs(delta);
  moving=true;moveStart=millis();lastStep=millis();
}
void serviceMotor() {
  if(!moving)return;
  if(WiFi.status()!=WL_CONNECTED||!armed||millis()-moveStart>Config::MOVE_TIMEOUT_MS) {disarm("motion interrupted; realign and inspect");return;}
  if(millis()-lastStep<Config::STEP_MS)return;
  lastStep=millis();phase=(phase+(direction*motorPolarity>0?1:7))%8;
  for(int i=0;i<4;i++)digitalWrite(pins[i],coils[phase][i]);
  positionSteps=normalizeStep(positionSteps+direction);remainingSteps--;
  if(remainingSteps<=0) {
    moving=false;releaseMotor();
    if(prefs.putBool("moving_v2",false)==0||prefs.getBool("moving_v2",true)){fault=true;disarm("failed completion journal");return;}
    Serial.printf("Motor command complete for slot %d; open-loop estimate only. No ingestion/dispense event sent.\n",targetSlot);
  }
}
void evaluateSchedule() {
  if(!armed||fault||moving||!snapshotValid||WiFi.status()!=WL_CONNECTED||millis()-lastSync>Config::FRESH_MS||!clockReady())return;
  time_t now=time(nullptr);uint32_t minute=(uint32_t)(now/60);
  // Pre-alarm checks tomorrow correctly when 5-minute lead crosses midnight.
  int nextCount=0;slotAt(now+300,nextCount);
  if(nextCount>0&&minute>lastAlarmMinute){lastAlarmMinute=minute;buzz(1500);}
  // Require a successful schedule download during the due minute, never execute offline/catch up.
  if(snapshotTime/60!=now/60||minute<=lastClaimedMinute)return;
  int count=0;int slot=slotAt(now,count);if(!count)return;
  if(!claimOccurrence(minute))return;
  if(count!=1){disarm("Multiple slots due in same minute; no movement");return;}
  buzz(3000);beginMove(slot);
}
void processSerial() {
  while(Serial.available()) {
    char c=(char)Serial.read();
    if(c=='\r')continue;
    if(c!='\n'){if(serialLine.length()<90)serialLine+=c;else serialLine="";continue;}
    serialLine.trim();
    if(serialLine=="DISARM"){disarm("local operator");}
    else if(serialLine.startsWith("COMMISSION_SLOT1 ")) {
      // Only qualified local service personnel: confirm wiring, physically align
      // slot 1, and enter measured half-steps per carousel revolution.
      String params=serialLine.substring(17);int split=params.indexOf(' ');
      int measured=split>0?params.substring(0,split).toInt():0;
      String rotation=split>0?params.substring(split+1):"";rotation.trim();
      if(moving||measured<Config::MIN_STEPS||measured>Config::MAX_STEPS||(rotation!="+"&&rotation!="-"))Serial.println("Commission refused: measure the actual travel and stop all movement first.");
      else {
        for(int p:pins){pinMode(p,OUTPUT);digitalWrite(p,LOW);}
        pinMode(Config::BUZZER,OUTPUT);digitalWrite(Config::BUZZER,LOW);outputsEnabled=true;
        stepsPerRev=measured;motorPolarity=rotation=="+"?1:-1;positionSteps=0;phase=0;releaseMotor();
        if(prefs.putBool("moving_v2",false)==0||prefs.getBool("moving_v2",true)||prefs.putBool("moving",false)==0){fault=true;disarm("could not clear motion journal");}
        else{fault=false;armed=true;Serial.println("Armed at local verified slot 1. Sensorless motion requires supervision; not a clinical verification.");}
      }
    }
    else if(serialLine=="STATUS"){Serial.printf("WiFi=%s, plan=%s, armed=%d, fault=%d, moving=%d\n",WiFi.status()==WL_CONNECTED?"connected":"offline",snapshotValid?"fresh":"unavailable",armed,fault,moving);}
    serialLine="";
  }
}
void setupPortal() {
  // Local password-protected setup, entered only on initial configuration or BOOT.
  WiFi.mode(WIFI_AP);char pass[9];snprintf(pass,sizeof(pass),"%08lX",(unsigned long)esp_random());
  String ssid="Medimate-Setup-"+String((uint32_t)(ESP.getEfuseMac()&0xFFFF),HEX);
  if(!WiFi.softAP(ssid.c_str(),pass)) {Serial.println("Setup AP failed.");while(true)delay(1000);}
  dns.start(53,"*",WiFi.softAPIP());
  portal.on("/",HTTP_GET,[](){portal.send(200,"text/html","<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><h1>Medi-Mate Setup</h1><form method=post action=/save>Wi-Fi SSID <input name=ssid required><p>Password <input name=pw type=password><p>Device ID <input name=id required><p>Device token <input name=token type=password required><p>API URL <input name=url placeholder='Use existing Medi-Mate endpoint'><p><button>Save</button></form>");});
  portal.on("/save",HTTP_POST,[](){
    String s=portal.arg("ssid"),p=portal.arg("pw"),id=portal.arg("id"),token=portal.arg("token"),url=portal.arg("url");if(url.isEmpty())url=Config::API;
    if(s.isEmpty()||s.length()>32||id.length()!=36||token.length()<32||!validEndpoint(url)){portal.send(400,"text/plain","Invalid setup fields.");return;}
    bool ok=prefs.putString("wifi_ssid",s)>0&&prefs.putString("device_id",id)>0&&prefs.putString("device_token",token)>0&&prefs.putString("api_url",url)>0;
    prefs.putString("wifi_pass",p);
    if(!ok||prefs.getString("wifi_pass","")!=p){portal.send(500,"text/plain","Settings could not be persisted.");return;}
    portal.send(200,"text/plain","Saved. ESP32 restarting.");delay(1000);ESP.restart();
  });
  portal.begin();Serial.printf("Connect to %s with locally displayed password %s, then browse http://%s\n",ssid.c_str(),pass,WiFi.softAPIP().toString().c_str());
  while(true){dns.processNextRequest();portal.handleClient();delay(5);}
}
void startWiFi() {WiFi.mode(WIFI_STA);WiFi.setAutoReconnect(true);WiFi.begin(wifiSsid.c_str(),wifiPass.c_str());configTzTime("IST-5:30","pool.ntp.org","time.google.com");}
void setup() {
  Serial.begin(115200);pinMode(Config::BOOT,INPUT_PULLUP);
  // Outputs remain unconfigured until local commissioning; no accidental motor movement at boot.
  if(!prefs.begin("medimate",false)){Serial.println("NVS unavailable; locked.");while(true)delay(1000);}
  lastClaimedMinute=prefs.getULong("claim_min",0);fault=prefs.getBool("moving_v2",false)||prefs.getBool("moving",false);
  wifiSsid=prefs.getString("wifi_ssid","");wifiPass=prefs.getString("wifi_pass","");
  deviceId=prefs.getString("device_id","");deviceToken=prefs.getString("device_token","");apiUrl=prefs.getString("api_url",Config::API);
  if(digitalRead(Config::BOOT)==LOW||wifiSsid.isEmpty()||deviceId.isEmpty()||deviceToken.isEmpty()||!validEndpoint(apiUrl))setupPortal();
  startWiFi();Serial.println("Medimate connected-schedule controller; awaiting valid schedule and physical commissioning.");
}
void loop() {
  processSerial();serviceMotor();
  if(buzzDuration&&millis()-buzzStart>=buzzDuration)stopBuzzer();
  if(moving){delay(1);return;} // no blocking network operations while coils are active.
  if(WiFi.status()!=WL_CONNECTED){
    if(onlineBefore){onlineBefore=false;snapshotValid=false;ackId="";ackAccepted=false;Serial.println("Wi-Fi lost; schedule invalid until fresh authenticated sync.");}
    delay(10);return;
  }
  if(!onlineBefore){onlineBefore=true;snapshotValid=false;ackId="";ackAccepted=false;lastAttempt=0;lastHeartbeat=0;configTzTime("IST-5:30","pool.ntp.org","time.google.com");}
  if(!clockReady()){delay(20);return;}
  uint32_t current=millis();
  bool dueMinuteChanged=snapshotValid&&snapshotTime/60!=time(nullptr)/60;
  bool needsSync=!snapshotValid||current-lastSync>=Config::POLL_MS||dueMinuteChanged;
  if(needsSync&&(lastAttempt==0||current-lastAttempt>=Config::RETRY_MS)){lastAttempt=current;refreshSchedule();}
  evaluateSchedule();
  if(!moving&&(lastHeartbeat==0||millis()-lastHeartbeat>=Config::HEARTBEAT_MS)){lastHeartbeat=millis();telemetry("heartbeat",uuid());}
  delay(5);
}
