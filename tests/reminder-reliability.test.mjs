import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getScheduleSyncStatus } from "../src/lib/deviceStatus.js";
const read = path => readFileSync(new URL("../"+path,import.meta.url),"utf8");
const now=Date.parse("2026-12-28T10:00:00Z");
const schedule={is_active:true,device_id:"d",updated_at:"2026-12-28T09:59:00Z"};
const online={id:"d",status:"online",last_seen_at:"2026-12-28T09:59:30Z"};
test("cloud save is not misrepresented as hardware sync",()=>{
  assert.equal(getScheduleSyncStatus(schedule,online,now).state,"pending");
  assert.equal(getScheduleSyncStatus(schedule,{...online,last_sync_at:"2026-12-28T09:58:00Z"},now).state,"pending");
  assert.equal(getScheduleSyncStatus(schedule,{...online,last_sync_at:"2026-12-28T09:59:30Z"},now).state,"acknowledged");
  assert.equal(getScheduleSyncStatus(schedule,{...online,last_seen_at:"2026-12-28T09:00:00Z"},now).state,"offline");
  assert.equal(getScheduleSyncStatus(schedule,null,now).state,"unassigned");
  assert.equal(getScheduleSyncStatus({...schedule,is_active:false},online,now).state,"paused");
});
test("push registration checks server ownership, not browser subscription alone",()=>{
 const client=read("src/lib/pushNotifications.js");
 assert.match(client,/eq\("user_id", user.id\)\.eq\("endpoint", subscription.endpoint\)/);
 assert.match(client,/await subscription.unsubscribe\(\)/);
 assert.match(client,/Notification.requestPermission\(\)/);
 assert.match(client,/12000/);
});
test("reminders use Colombo occurrences, five minute lead, and no synthetic intake logs",()=>{
 const sql=read("supabase/migrations/20261228153000_reliable_reminder_delivery.sql");
 assert.match(sql,/v_date - 1.*v_date.*v_date \+ 1/);
 assert.match(sql,/AT TIME ZONE 'Asia\/Colombo'/);
 assert.match(sql,/v_now >= r.due - interval '5 minutes'/);
 assert.match(sql,/UNIQUE \(schedule_id, guardian_user_id, scheduled_for, kind\)/);
 assert.match(sql,/email_confirmed_at IS NOT NULL/);
 assert.match(sql,/FOR UPDATE SKIP LOCKED/);
 assert.doesNotMatch(sql,/INSERT INTO public\.medication_logs/i);
});
test("email dispatcher uses server credential and idempotent generic messages",()=>{
 const edge=read("supabase/functions/medimate-push/index.ts");
 assert.match(edge,/claim_medimate_reminder_email_jobs/);
 assert.match(edge,/RESEND_API_KEY/);
 assert.match(edge,/Idempotency-Key/);
 assert.match(edge,/Date\.parse\(job\.expires_at\) > Date\.now\(\)/);
 const runtime=read("src/components/NotificationRuntime.jsx");
 assert.match(runtime,/snooze_medication_reminder/);
 assert.match(runtime,/Date\.parse\(metadata\.scheduled_for\) > Date\.now\(\)/);
});

test("bench ESP32 firmware does not actuate and forces a fresh sync on reconnect",()=>{
 const sketch=read("firmware/ESP32_Connection_Test.ino");
 assert.match(sketch,/SCHEDULE_REFRESH_MS = 30000/);
 assert.match(sketch,/configTzTime\("IST-5:30"/);
 assert.match(sketch,/BENCH ONLY: occurrence due/);
 assert.match(sketch,/wasConnected = false/);
 assert.doesNotMatch(sketch,/digitalWrite|medicine_dispensed|motorWrite/);
});
