import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("Medi-Mate uses one role-independent sign-in and open self-registration", () => {
  const login = read("src/pages/Login.jsx");
  const auth = read("src/context/AuthContext.jsx");
  assert.match(login, /mode==='signup'&&<fieldset className="auth-roles"/);
  assert.match(login, /desired_role:role/);
  assert.match(login, /await signIn\(email,password\)/);
  assert.match(login, /mode==='signin'\?'Sign in'/);
  assert.doesNotMatch(login, /signInWithRole|Sign in as /);
  assert.match(auth, /signIn=async\(email,password\)/);
  assert.match(auth, /select\('id,role,account_status,role_confirmed'\)/);
  assert.doesNotMatch(auth, /expectedRole/);
  assert.match(login, /supabase\.auth\.signUp/);
});

test("Web Push asks permission from an explicit user action and stores an account-scoped subscription", () => {
  const client = read("src/lib/pushNotifications.js");
  const card = read("src/components/PushNotificationsCard.jsx");
  assert.match(client, /Notification\.requestPermission\(\)/);
  assert.match(client, /user_id:\s*user\.id/);
  assert.match(client, /from\("push_subscriptions"\)/);
  assert.match(client, /VITE_MEDIMATE_VAPID_PUBLIC_KEY/);
  assert.doesNotMatch(client, /VAPID_PRIVATE_KEY|SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(card, /onClick=\{enable\}/);
});

test("service worker displays a generic private notification and handles taps", () => {
  const worker = read("public/service-worker.js");
  assert.match(worker, /addEventListener\("push"/);
  assert.match(worker, /Medi-Mate care update/);
  assert.match(worker, /Open Medi-Mate to review a new care notification/);
  assert.match(worker, /addEventListener\("notificationclick"/);
  assert.match(worker, /mark-taken/);
  assert.match(worker, /snooze/);
  assert.match(worker, /notificationId/);
  assert.doesNotMatch(worker, /medicine_name|prescription|diagnosis|dose_amount/i);
});

test("device intake is never inferred from a compartment or lid sensor event", () => {
  const edge = read("supabase/functions/medimate-device/index.ts");
  assert.match(edge, /eventType === "compartment_opened" && payload\.sensor_confirmed !== true/);
  assert.match(edge, /eventType === "medicine_dispensed" && payload\.actuator_confirmed !== true/);
  assert.match(edge, /eventType === "lid_opened" \|\| eventType === "lid_closed"/);
  assert.doesNotMatch(edge, /from\("medication_logs"\)\.(insert|update)/);
  assert.match(edge, /Intake still requires Patient or Guardian confirmation/);
});

test("patients receive read-only access to their own dispenser status, not slot administration", () => {
  const migration = read("supabase/migrations/20261228120000_device_status_patient_access_and_web_push.sql");
  assert.match(migration, /CREATE POLICY devices_select_linked_patient/);
  assert.match(migration, /CREATE POLICY device_events_select_linked_patient/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.push_subscriptions/);
  assert.match(migration, /ALTER TABLE public\.push_subscriptions ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.push_delivery_jobs/);
  assert.match(migration, /process_medimate_device_status/);
  assert.doesNotMatch(migration, /DISABLE ROW LEVEL SECURITY/i);
});

test("push snooze action is backed by an authenticated server-side reminder queue", () => {
  const migration = read("supabase/migrations/20261228140000_medication_reminder_snooze_actions.sql");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.medication_reminder_snoozes/);
  assert.match(migration, /snooze_medication_reminder/);
  assert.match(migration, /medimate-minute-snoozed-reminders/);
  const app = read("src/App.jsx");
  assert.match(app, /snooze_medication_reminder/);
  assert.match(app, /confirm_medication_dose/);
});

test("push dispatcher uses a dedicated secret header and generic notification preview", () => {
  const edge = read("supabase/functions/medimate-push/index.ts");
  assert.match(edge, /get_medimate_push_config/);
  assert.match(edge, /x-medimate-dispatch-token/);
  assert.match(edge, /pushConfig\.vapid_private_key/);
  assert.match(edge, /Medi-Mate care update/);
  assert.match(edge, /statusCode === 404 \|\| statusCode === 410/);
  assert.match(edge, /next_attempt_at/);
  assert.match(edge, /notification_id/);
  assert.match(edge, /mark-taken/);
  assert.match(edge, /snooze/);
  assert.doesNotMatch(edge, /medicine_name|prescription|diagnosis|dose_amount/i);
});

test("the app asks for push permission through an explicit action and provides foreground alarm actions", () => {
  const runtime = read("src/components/NotificationRuntime.jsx");
  const app = read("src/App.jsx");
  assert.match(runtime, /onClick=\{enablePush\}/);
  assert.match(runtime, /onClick=\{enableSound\}/);
  assert.match(runtime, /new AudioContextClass/);
  assert.match(runtime, /navigator\.vibrate/);
  assert.match(runtime, /confirm_medication_dose/);
  assert.match(runtime, /Snooze 5 min/);
  assert.doesNotMatch(runtime, /medimate_push_action|medimate_notification_id/);
  assert.match(runtime, /Enable phone notifications/);
  assert.match(app, /NotificationRuntime onNavigate=\{setPage\}/);
  assert.match(app, /medimate_push_action/);
  assert.match(app, /medimate_notification_id/);
  assert.match(app, /eq\('recipient_user_id',user\.id\)/);
  assert.match(app, /maybeSingle\(\)/);
  assert.match(app, /snooze_medication_reminder/);
  assert.match(app, /confirm_medication_dose/);
});
