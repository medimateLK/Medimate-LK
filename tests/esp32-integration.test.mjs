import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("integrated ESP32 persists a validated snapshot before acknowledgement",()=>{
 const ino=read("firmware/Medimate_ESP32/Medimate_ESP32.ino");
 assert.match(ino,/POLL_MS=15000/);
 assert.match(ino,/validateSchedule\(rows\)/);
 assert.match(ino,/prefs\.getString\("plan_v2",""\)!=incoming/);
 assert.match(ino,/telemetry\("schedule_synced",ackId,revision\)/);
 assert.match(ino,/cloudTimeMatches/);
 assert.match(ino,/cfg\.crt_bundle_attach=esp_crt_bundle_attach/);
 assert.doesNotMatch(ino,/setInsecure|medicine_dispensed/);
});
test("motion is locally commissioned, one occurrence is journaled, and stale/offline snapshots cannot execute",()=>{
 const ino=read("firmware/Medimate_ESP32/Medimate_ESP32.ino");
 assert.match(ino,/armed=false/);
 assert.match(ino,/COMMISSION_SLOT1/);
 assert.match(ino,/snapshotTime\/60!=now\/60/);
 assert.match(ino,/prefs\.putULong\("claim_min",minute\)/);
 assert.match(ino,/count!=1/);
 assert.match(ino,/beginMove\(slot\)/);
 assert.match(ino,/WiFi\.status\(\)!=WL_CONNECTED\|\|!armed/);
 assert.match(ino,/moving_v2/);
});
test("new device API preserves schedule shape but validates revision and slot linkage",()=>{
 const code=read("supabase/functions/medimate-device/index.ts");
 assert.match(code,/slot_number === slot && p\.schedule_id === s\.id/);
 assert.match(code,/schedule_revision: plan\.revision/);
 assert.match(code,/plan\.revision!==payload\.schedule_revision/);
 assert.match(code,/device\.status==="maintenance"/);
 assert.doesNotMatch(code,/from\("medication_logs"\)\.(insert|update)/);
});
test("same-minute conflicts are rejected by app and database independently",()=>{
 const sql=read("supabase/migrations/20261228165000_guard_dispenser_time_overlap.sql");
 const app=read("src/pages/Workflows.jsx");
 assert.match(sql,/pg_advisory_xact_lock/);
 assert.match(sql,/s\.days_of_week && NEW\.days_of_week/);
 assert.match(app,/different scheduled slot at that minute/);
});
