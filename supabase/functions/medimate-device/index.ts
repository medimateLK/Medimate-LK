import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function parseTimestamp(value: unknown): Date | null {
  if (typeof value !== "string" || !/(Z|[+-]\d{2}:\d{2})$/i.test(value)) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
function colomboParts(value: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo", weekday: "short", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(value);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const weekdays: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, day: weekdays[p.weekday] };
}
function validOccurrence(schedule: any, scheduledFor: Date, occurredAt: Date): string | null {
  const local = colomboParts(scheduledFor);
  const scheduleTime = String(schedule.scheduled_time || "").slice(0, 5);
  const days = Array.isArray(schedule.days_of_week) ? schedule.days_of_week.map(Number) : [];
  if (local.time !== scheduleTime) return "scheduled_for does not match the configured medication time in Sri Lanka.";
  if (!days.includes(local.day)) return "scheduled_for is not on an active weekday for this schedule.";
  if (local.date < String(schedule.start_date || "0000-01-01")) return "This schedule has not started on the requested date.";
  if (schedule.end_date && local.date > String(schedule.end_date)) return "This schedule has expired on the requested date.";
  if (occurredAt.getTime() < scheduledFor.getTime()) return "The device cannot confirm or release a dose before its scheduled time.";
  const eventLocal = colomboParts(occurredAt);
  if (eventLocal.date !== local.date) return "The dose confirmation is outside the scheduled Sri Lanka calendar day.";
  return null;
}


/** A single authoritative device snapshot. Existing firmware still receives the
 * original fields; modern firmware also verifies the exact revision. */
async function loadDeviceSnapshot(admin: any, device: any) {
  const {data: rows,error} = await admin.from("medication_schedules")
    .select("id,patient_id,slot_number,scheduled_time,days_of_week,reminder_minutes,dose_amount,dose_unit,start_date,end_date,updated_at,medicines(name,strength,patient_id,is_active)")
    .eq("device_id",device.id).eq("is_active",true).order("scheduled_time",{ascending:true}).order("id",{ascending:true});
  if(error) throw new Error("Could not retrieve device schedule");
  const {data: slots,error: slotError} = await admin.from("device_slots")
    .select("slot_number,schedule_id").eq("device_id",device.id);
  if(slotError) throw new Error("Could not read device slot assignments");
  const used = new Set<number>();
  const schedules = (rows || []).map((s: any) => {
    const slot = Number(s.slot_number);
    const medicine = Array.isArray(s.medicines) ? s.medicines[0] : s.medicines;
    if (s.patient_id !== device.patient_id || medicine?.patient_id !== device.patient_id ||
        medicine?.is_active !== true || !Number.isInteger(slot) || slot < 1 || slot > 21 ||
        used.has(slot) || !(slots || []).some((p: any) => p.slot_number === slot && p.schedule_id === s.id) ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(String(s.scheduled_time)) ||
        !Array.isArray(s.days_of_week) || s.days_of_week.length === 0 ||
        s.days_of_week.some((x: any) => !Number.isInteger(x) || x < 0 || x > 6)) {
      throw new Error("Inconsistent patient/medicine/slot schedule. Guardian must review assignments.");
    }
    used.add(slot);
    // Never introduce patient identifiers into returned schedule rows.
    const {patient_id,medicines, ...rest} = s;
    return {...rest,medicines:{name:medicine.name,strength:medicine.strength}};
  });
  // One physical carousel cannot serve overlapping slots at the same instant.
  for(let i=0;i<schedules.length;i++) for(let j=i+1;j<schedules.length;j++){
    const a=schedules[i],b=schedules[j];
    if(String(a.scheduled_time).slice(0,5)===String(b.scheduled_time).slice(0,5) &&
      a.days_of_week.some((day:number)=>b.days_of_week.includes(day)) &&
      (!a.end_date||a.end_date>=b.start_date)&&(!b.end_date||b.end_date>=a.start_date)){
      throw new Error("Multiple slots have an overlapping scheduled minute. Review the schedule.");
    }
  }
  const revision=await sha256(JSON.stringify(schedules));
  return {schedules,revision};
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Server environment is not configured" }, 500);
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "A JSON object is required" }, 400);
    const action = String(body.action || "telemetry");

    if (action === "provision") {
      const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!jwt) return json({ error: "Sign in as the guardian first" }, 401);
      const { data: authData, error: authError } = await admin.auth.getUser(jwt);
      if (authError || !authData.user) return json({ error: "Invalid user session" }, 401);
      const userId = authData.user.id;
      const { data: profile } = await admin.from("profiles").select("role,account_status").eq("id", userId).maybeSingle();
      if (!profile || profile.role !== "guardian" || profile.account_status !== "active") {
        return json({ error: "Only an active Guardian account can provision a dispenser" }, 403);
      }
      const deviceId = String(body.device_id || "");
      if (!deviceId) return json({ error: "device_id is required" }, 400);
      const { data: device, error: deviceError } = await admin.from("devices")
        .select("id,patient_id,device_code").eq("id", deviceId).maybeSingle();
      if (deviceError || !device) return json({ error: "Device not found" }, 404);
      const { data: link } = await admin.from("guardian_patient_links").select("patient_id")
        .eq("guardian_user_id", userId).eq("patient_id", device.patient_id).maybeSingle();
      if (!link) return json({ error: "Only the linked guardian can provision this device" }, 403);
      const token = randomToken();
      const { error: saveError } = await admin.from("device_credentials").upsert({
        device_id: deviceId, secret_hash: await sha256(token), is_active: true, rotated_at: new Date().toISOString(),
      });
      if (saveError) return json({ error: "Could not provision device credentials" }, 500);
      return json({ success: true, device_code: device.device_code, device_id: deviceId, device_token: token,
        api_url: `${supabaseUrl}/functions/v1/medimate-device`,
        warning: "Copy this token now. It is shown once and must be stored securely in the ESP32." });
    }

    const deviceId = String(body.device_id || "");
    const deviceToken = String(body.device_token || "");
    if (!deviceId || !deviceToken) return json({ error: "device_id and device_token are required" }, 400);
    const { data: credential, error: credentialError } = await admin.from("device_credentials")
      .select("secret_hash,is_active").eq("device_id", deviceId).maybeSingle();
    if (credentialError || !credential || !credential.is_active) return json({ error: "Device is not provisioned" }, 401);
    if (await sha256(deviceToken) !== credential.secret_hash) return json({ error: "Invalid device token" }, 401);
    const { data: device, error: deviceError } = await admin.from("devices")
      .select("id,patient_id,battery_capacity_mah,average_current_ma,last_low_battery_alert_at,status,last_seen_at,last_lid_event_at,last_dispensed_at")
      .eq("id", deviceId).maybeSingle();
    if (deviceError || !device) return json({ error: "Device not found" }, 404);

    if (action === "get_schedule") {
      if(device.status==="maintenance")return json({error:"Dispenser is in maintenance"},409);
      let plan;
      try { plan = await loadDeviceSnapshot(admin, device); }
      catch(error) { console.error("Invalid/unavailable device schedule", error instanceof Error ? error.message : "unknown"); return json({error:"Device schedule is unavailable or has inconsistent assignments"},409); }
      const now = new Date().toISOString();
      const { data: onlineDevice, error: updateError } = await admin.from("devices")
        .update({ status: "online", last_seen_at: now, updated_at: now }).eq("id", deviceId).neq("status","maintenance").select("id").maybeSingle();
      if (updateError || !onlineDevice) return json({ error: "Schedule was read but device was unavailable or entered maintenance" }, 409);
      return json({ success: true, device_id: deviceId, timezone: "Asia/Colombo", server_time: now, schedules: plan.schedules,
        schedule_revision: plan.revision, refresh_after_seconds: 15 });
    }

    if (action !== "telemetry") return json({ error: "Unsupported action" }, 400);
    const allowedEvents = ["heartbeat", "button_pressed", "compartment_opened", "door_closed", "lid_opened", "lid_closed", "medicine_dispensed", "low_battery", "fault", "schedule_synced"];
    const eventType = String(body.event_type || "heartbeat");
    if (!allowedEvents.includes(eventType)) return json({ error: "Unsupported event_type" }, 400);
    const eventId = String(body.event_id || "");
    if (eventId.length < 8 || eventId.length > 80) return json({ error: "A stable unique event_id (8–80 characters) is required for retry-safe telemetry" }, 400);
    const slotNumber = body.slot_number == null ? null : Number(body.slot_number);
    if (slotNumber !== null && (!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > 21)) return json({ error: "slot_number must be between 1 and 21" }, 400);
    const batteryPercent = body.battery_percent == null ? null : Number(body.battery_percent);
    const batteryVoltage = body.battery_voltage == null ? null : Number(body.battery_voltage);
    if (batteryPercent !== null && (!Number.isFinite(batteryPercent) || batteryPercent < 0 || batteryPercent > 100)) return json({ error: "battery_percent must be between 0 and 100" }, 400);
    if (batteryVoltage !== null && (!Number.isFinite(batteryVoltage) || batteryVoltage < 0 || batteryVoltage > 20)) return json({ error: "battery_voltage must be between 0 and 20 V" }, 400);
    const occurredAt = body.occurred_at == null ? new Date() : parseTimestamp(body.occurred_at);
    if (!occurredAt) return json({ error: "occurred_at must be a timezone-aware ISO-8601 timestamp" }, 400);
    if (occurredAt.getTime() > Date.now() + 5 * 60 * 1000) return json({ error: "Device timestamp is more than five minutes in the future. Check ESP32 time synchronisation." }, 400);
    const payload = body.payload && typeof body.payload === "object" && !Array.isArray(body.payload) ? body.payload : {};

    // New firmware reports its persisted revision. Never acknowledge an obsolete
    // snapshot as current. Legacy firmware can still send its original event.
    if(eventType==="schedule_synced" && payload.schedule_revision != null){
      if(typeof payload.schedule_revision!=="string" || !/^[a-f0-9]{64}$/.test(payload.schedule_revision))
        return json({error:"Invalid schedule revision"},400);
      if(device.status==="maintenance")return json({error:"Dispenser is in maintenance"},409);
      try {
        const plan=await loadDeviceSnapshot(admin,device);
        if(plan.revision!==payload.schedule_revision)return json({error:"Schedule changed; fetch the latest version before acknowledging"},409);
      } catch(_error){return json({error:"Schedule cannot be acknowledged"},409);}
    }

    let matchedSchedule: any = null;
    let scheduledFor: Date | null = null;
    if (eventType === "button_pressed" || eventType === "compartment_opened" || eventType === "medicine_dispensed") {
      if (slotNumber === null) return json({ error: `${eventType} requires slot_number` }, 400);
      scheduledFor = parseTimestamp(payload.scheduled_for);
      if (!scheduledFor) return json({ error: `${eventType} requires payload.scheduled_for as a timezone-aware ISO-8601 timestamp` }, 400);
      const { data: schedule, error: scheduleError } = await admin.from("medication_schedules")
        .select("id,patient_id,medicine_id,scheduled_time,days_of_week,start_date,end_date")
        .eq("device_id", deviceId).eq("slot_number", slotNumber).eq("is_active", true).maybeSingle();
      if (scheduleError || !schedule) return json({ error: "No single active schedule is assigned to this slot" }, 409);
      const occurrenceError = validOccurrence(schedule, scheduledFor, occurredAt);
      if (occurrenceError) return json({ error: occurrenceError }, 409);
      matchedSchedule = schedule;
      if (eventType === "compartment_opened" && payload.sensor_confirmed !== true) {
        return json({ error: "compartment_opened requires sensor_confirmed=true from the physical compartment sensor" }, 400);
      }
      if (eventType === "medicine_dispensed" && payload.actuator_confirmed !== true) {
        return json({ error: "medicine_dispensed requires actuator_confirmed=true from the physical dispenser controller" }, 400);
      }
    }
    if (eventType === "lid_opened" || eventType === "lid_closed") {
      if (payload.sensor_confirmed !== true) {
        return json({ error: eventType + " requires sensor_confirmed=true from a physical lid sensor" }, 400);
      }
    }

    const now = new Date().toISOString();
    const { data: savedEvent, error: eventError } = await admin.from("device_events").upsert({
      device_id: deviceId, event_id: eventId, event_type: eventType, slot_number: slotNumber,
      occurred_at: occurredAt.toISOString(), battery_percent: batteryPercent, battery_voltage: batteryVoltage, payload,
    }, { onConflict: "device_id,event_id", ignoreDuplicates: true }).select("id").maybeSingle();
    if (eventError) return json({ error: "Could not store device event" }, 500);
    if (!savedEvent) {
      return json({ success: true, received: eventType, duplicate: true, medication_log_created: false });
    }

    const medicationLogCreated = false;

    const deviceUpdate: Record<string, unknown> = { status: device.status === "maintenance" ? "maintenance" : "online", last_seen_at: now, updated_at: now };
    if (batteryPercent !== null) deviceUpdate.battery_percent = batteryPercent;
    if (batteryVoltage !== null) deviceUpdate.battery_voltage = batteryVoltage;
    if (body.firmware_version) deviceUpdate.firmware_version = String(body.firmware_version).slice(0, 40);
    const averageCurrent = Number(device.average_current_ma || 0), capacity = Number(device.battery_capacity_mah || 0);
    const remainingMinutes = batteryPercent !== null && capacity > 0 && averageCurrent > 0
      ? Math.max(0, Math.round((capacity * batteryPercent / 100 / averageCurrent) * 60)) : null;
    if (remainingMinutes !== null) deviceUpdate.battery_estimated_minutes = remainingMinutes;
    if (eventType === "schedule_synced") deviceUpdate.last_sync_at = now;

    const incomingEventMs = occurredAt.getTime();
    const previousLidEventMs = device.last_lid_event_at ? new Date(device.last_lid_event_at).getTime() : 0;
    if (incomingEventMs >= previousLidEventMs) {
      if (eventType === "lid_opened") {
        deviceUpdate.lid_status = "open";
        deviceUpdate.last_lid_event_at = occurredAt.toISOString();
        deviceUpdate.last_lid_open_at = occurredAt.toISOString();
      } else if ((eventType === "lid_closed" || eventType === "door_closed") && payload.sensor_confirmed === true) {
        deviceUpdate.lid_status = "closed";
        deviceUpdate.last_lid_event_at = occurredAt.toISOString();
      }
    }
    const previousDispenseMs = device.last_dispensed_at ? new Date(device.last_dispensed_at).getTime() : 0;
    if (eventType === "medicine_dispensed" && incomingEventMs >= previousDispenseMs) {
      deviceUpdate.last_dispensed_at = occurredAt.toISOString();
    }

    const lastSeenMs = device.last_seen_at ? new Date(device.last_seen_at).getTime() : 0;
    const wasOffline = device.status !== "online" || !lastSeenMs || Date.now() - lastSeenMs >= 5 * 60 * 1000;
    const { error: updateError } = await admin.from("devices").update(deviceUpdate).eq("id", deviceId).eq("status",device.status);
    if (updateError) return json({ error: "Could not update device telemetry" }, 500);

    const notifyCare = async (dedupeSuffix: string, title: string, message: string, category = "device") => {
      const [{ data: guardianRows }, { data: patientRow }] = await Promise.all([
        admin.from("guardian_patient_links").select("guardian_user_id").eq("patient_id", device.patient_id),
        admin.from("patient_profiles").select("linked_user_id").eq("id", device.patient_id).maybeSingle(),
      ]);
      const recipientIds = new Set<string>((guardianRows || []).map((row: any) => row.guardian_user_id));
      if (patientRow?.linked_user_id) recipientIds.add(patientRow.linked_user_id);
      const records = Array.from(recipientIds).map((userId) => ({
        recipient_user_id: userId,
        patient_id: device.patient_id,
        title,
        body: message,
        category,
        channel: "in_app",
        dedupe_key: "device-event:" + deviceId + ":" + dedupeSuffix + ":" + userId,
      }));
      if (records.length) {
        const { error: notificationError } = await admin.from("notifications").insert(records);
        if (notificationError) console.error("Device event notification insert failed", notificationError);
      }
    };

    if (eventType === "lid_opened") {
      await notifyCare(eventId, "Dispenser lid opened", "A physical lid sensor reported that the dispenser lid is open.");
    } else if (eventType === "lid_closed" || (eventType === "door_closed" && payload.sensor_confirmed === true)) {
      await notifyCare(eventId, "Dispenser lid closed", "A physical lid sensor reported that the dispenser lid is closed.");
    } else if (eventType === "compartment_opened") {
      await notifyCare(eventId, "Dispenser compartment opened", "A physical compartment sensor reported access to the scheduled dose. Intake still requires Patient or Guardian confirmation.", "medication");
    } else if (eventType === "medicine_dispensed") {
      await notifyCare(eventId, "Medicine dispensed", "The dispenser controller reported completion of a dispensing action. This does not confirm swallowing.", "medication");
    } else if (eventType === "fault") {
      await notifyCare(eventId, "Dispenser malfunction reported", "The connected dispenser reported a fault. Please check the device and its event history.");
    }
    if (wasOffline) {
      await notifyCare("reconnected:" + eventId, "Dispenser reconnected", "Your linked Medi-Mate dispenser has sent a new connection heartbeat.");
    }

    if (batteryPercent !== null && batteryPercent <= 20) {
      const lastAlert = device.last_low_battery_alert_at ? new Date(device.last_low_battery_alert_at).getTime() : 0;
      if (!lastAlert || Date.now() - lastAlert > 12 * 60 * 60 * 1000) {
        await notifyCare(eventId, "Low dispenser battery", "The connected dispenser reported a low battery level. Open Medi-Mate to review device status.");
        await admin.from("devices").update({ last_low_battery_alert_at: now }).eq("id", deviceId);
      }
    }
    return json({ success: true, received: eventType, duplicate: !savedEvent, medication_log_created: medicationLogCreated,
      battery_percent: batteryPercent, estimated_remaining_minutes: remainingMinutes });
  } catch (error) {
    console.error("medimate-device error", error);
    return json({ error: "Unexpected device API error" }, 500);
  }
});
