import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [app, config, firmware, guide, protocol] = await Promise.all([
  readFile(new URL('../app.js', import.meta.url), 'utf8'),
  readFile(new URL('../config.js', import.meta.url), 'utf8'),
  readFile(new URL('../firmware/ESP32_Connection_Test.ino', import.meta.url), 'utf8'),
  readFile(new URL('../firmware/README_ESP32_SETUP.md', import.meta.url), 'utf8'),
  readFile(new URL('../firmware/DEVICE_PROTOCOL.md', import.meta.url), 'utf8')
]);

const guardianNav = app.match(/guardian:\s*\[([\s\S]*?)\],\s*patient:/)?.[1] || '';
const patientNav = app.match(/patient:\s*\[([\s\S]*?)\],\s*doctor:/)?.[1] || '';
const doctorNav = app.match(/doctor:\s*\[([\s\S]*?)\]\s*\n\s*};/)?.[1] || '';

assert.ok(guardianNav.includes("['device'"), 'Guardian navigation must include Device');
assert.ok(!patientNav.includes("['device'"), 'Patient navigation must not include Device');
assert.ok(!doctorNav.includes("['device'"), 'Doctor navigation must not include Device');
assert.match(app, /function renderDevices\(\)\s*\{\s*if\(state\.role!=='guardian'\)/, 'Device page must reject non-Guardian roles');
assert.match(app, /async function provisionDevice/, 'Guardian device provisioning function is present');
assert.match(app, /device_token/, 'App must pass a per-device token');
assert.match(app, /DEVICE_API_URL/, 'App must display the Edge Function URL');
assert.match(app, /Set up \/ replace ESP32 key/, 'Guardian can provision or replace device key');
assert.match(app, /setInterval\(\(\)=>\{if\(document\.visibilityState==='visible'\)refreshDeviceStatus\((?:true)?\);\},30000\)/, 'Device status polling is configured');
assert.match(app, /Date\.now\(\)-seen>5\*60\*1000/, 'Stale heartbeat becomes offline after five minutes');

assert.match(app, /data-form="save-schedule"/, 'Schedule form is present');
assert.match(app, /if\(kind==='save-schedule'\)/, 'Schedule persistence handler is present');
assert.match(app, /edit-schedule/, 'Schedule edit action is present');
assert.match(app, /toggle-schedule/, 'Schedule activate/pause action is present');
assert.match(app, /slotQuery\.or\(/, 'Existing schedule slot claim checks current assignment');
assert.match(app, /slotQuery\.is\('schedule_id',null\)/, 'New schedule slot claim requires an unassigned slot');
assert.match(app, /The slot could not be reserved/, 'Slot conflict gives a clear error');

assert.match(app, /async function compressImage\(file\)/, 'Image compression must be async');
assert.match(app, /createImageBitmap/, 'Image orientation/decoding path is present');
assert.match(app, /1600\/Math\.max\(bitmap\.width,bitmap\.height\)/, 'Image longest edge is limited to 1600 px');
assert.match(app, /optimized\.size>5\*1024\*1024/, 'Optimized image is checked against storage limit');
assert.match(app, /uploadedImagePath/, 'Failed medicine writes clean up uploaded image');
assert.match(app, /update\(\{full_name:providerName/, 'Google profile metadata can fill a missing name');
assert.match(app, /user\.identities\?\.find\(identity=>identity\.provider==='google'\)/, 'Google identity profile name is used as a fallback');
const patientDashboard = app.match(/function renderPatientDashboard\(\)\s*\{([\s\S]*?)\nfunction renderDoctorDashboard/)?.[1] || '';
const doctorPatients = app.match(/function renderDoctorPatients\(\)\s*\{([\s\S]*?)\nfunction renderDoctorPrescriptions/)?.[1] || '';
assert.doesNotMatch(patientDashboard, /state\.devices|deviceDisplayStatus|battery_percent|device_code/, 'Patient dashboard must not expose device telemetry');
assert.doesNotMatch(doctorPatients, /state\.devices|deviceDisplayStatus|battery_percent|device_code/, 'Doctor workspace must not expose Guardian device controls or telemetry');
const scheduleView = app.match(/function renderSchedule\(\)\s*\{([\s\S]*?)\nfunction renderSlotMap/)?.[1] || '';
assert.match(scheduleView, /guardian\?[^;]*slot_number/s, 'Slot column is Guardian-only');
assert.match(scheduleView, /guardian\?\s*.*renderSlotMap\(patient\?\.id\)/s, 'Compartment map is Guardian-only');

assert.match(app, /resetPasswordForEmail/, 'Password reset email request exists');
assert.match(app, /PASSWORD_RECOVERY/, 'Password recovery session is detected');
assert.match(app, /updateUser\(\{password:values\.password\}\)/, 'Password is updated after recovery');
assert.match(app, /signInWithPassword/, 'Email/password sign-in is supported on every device');
assert.match(app, /profile\.role;ensureExitGuard\(\)/, 'Role is derived from the authenticated profile');
assert.match(app, /window\.addEventListener\('popstate'/, 'Browser Back/Forward is handled');
assert.equal((app.match(/addEventListener\('popstate'/g)||[]).length, 1, 'Only one popstate listener should be registered');
assert.match(app, /showExitConfirmation\(\)/, 'Back from the app root asks before exit');
assert.doesNotMatch(app, /window\.addEventListener\('beforeunload'/, 'Refreshing the current page must not trigger an exit confirmation');
assert.match(app, /Stay in app/, 'Exit confirmation lets the user remain in the app');
assert.match(app, /Leave app/, 'Exit confirmation offers an explicit leave action');

assert.match(config, /SUPABASE_PUBLISHABLE_KEY/, 'Browser config contains a publishable key');
assert.doesNotMatch(config+'\n'+app, /SUPABASE_SERVICE_ROLE_KEY|sb_secret_[A-Za-z0-9_]+/, 'Privileged Supabase keys must never be in browser files');

assert.match(firmware, /startSetupPortal\(\)/, 'ESP32 provides local first-time configuration portal');
assert.match(firmware, /WiFi\.softAP/, 'ESP32 creates its setup access point');
assert.match(firmware, /Preferences/, 'ESP32 persists setup settings');
assert.match(firmware, /useBuiltinCACertBundle\(\)/, 'ESP32 verifies HTTPS using built-in CA bundle');
assert.doesNotMatch(firmware, /\.setInsecure\s*\(/, 'ESP32 must not disable HTTPS certificate verification');
assert.match(firmware, /"get_schedule"/, 'ESP32 downloads active schedules');
assert.match(firmware, /"heartbeat"/, 'ESP32 reports online heartbeat');
assert.match(firmware, /ESP32_Connection_Test|Connection Test/, 'Firmware clearly identifies itself as a connection test');
assert.match(guide, /Device Token/, 'Setup guide documents token retrieval');
assert.match(guide, /functions\/v1\/medimate-device/, 'Setup guide contains the correct deployed endpoint');
assert.match(guide, /does \*\*not\*\* drive a servo/, 'Setup guide distinguishes connection test from dispensing firmware');
assert.match(protocol, /scheduled_for/, 'Device protocol documents mandatory button event timestamp');

assert.match(app, /lastMedimateUrl/, 'Last internal route is retained for the app exit guard');
assert.match(app, /history\.pushState\(\{medimateExitGuard:true\}/, 'In-app exit guard is available');

console.log('Medimate static product QA passed: role separation, schedules, slot claims, image optimization, auth recovery, routing, device onboarding, HTTPS and documentation.');
