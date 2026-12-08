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

assert.ok(guardianNav.includes("['device'"), 'Guardian navigation includes Device');
assert.ok(!patientNav.includes("['device'"), 'Patient navigation excludes Device');
assert.ok(!doctorNav.includes("['device'"), 'Doctor navigation excludes Device');
assert.ok(app.includes("if(state.role!=='guardian')return noData('Device controls are available to guardians only'"), 'Device page itself is Guardian-only');
assert.ok(app.includes("async function provisionDevice(id)"), 'Device provisioning function exists');
assert.ok(app.includes("action:'provision'") && app.includes('device_token'), 'Provisioning uses per-device token');
assert.ok(app.includes('DEVICE_API_URL'), 'Provisioning shows HTTPS endpoint');
assert.ok(app.includes('Set up / replace ESP32 key'), 'Guardian can set up or rotate an ESP32 key');
assert.ok(app.includes('setInterval(()=>{if(document.visibilityState===\'visible\')refreshDeviceStatus(true);},30000)'), 'Device status polls every 30 seconds while visible');
assert.ok(app.includes("Date.now()-seen>5*60*1000"), 'Device becomes offline after stale heartbeat');

assert.ok(app.includes('data-form="save-schedule"'), 'Schedule form exists');
assert.ok(app.includes("if(kind==='save-schedule')"), 'Schedule save handler exists');
assert.ok(app.includes("data-action=\"edit-schedule\""), 'Guardian can edit schedules');
assert.ok(app.includes("data-action=\"toggle-schedule\""), 'Guardian can pause/reactivate schedules');
assert.ok(app.includes('slotQuery.or(') && app.includes("slotQuery.is('schedule_id',null)"), 'Slot reservation checks current assignment and unassigned slot');
assert.ok(app.includes('The slot could not be reserved'), 'Slot conflicts get explicit feedback');

assert.ok(app.includes('async function compressImage(file)'), 'Image compression is asynchronous');
assert.ok(app.includes('createImageBitmap'), 'Image decoder honours orientation');
assert.ok(app.includes('1600/Math.max(bitmap.width,bitmap.height)'), 'Image longest edge is limited');
assert.ok(app.includes('optimized.size>5*1024*1024'), 'Optimized image stays within storage limit');
assert.ok(app.includes('uploadedImagePath'), 'Failed medicine saves clean up orphan image uploads');
assert.ok(app.includes('googleIdentity.full_name') && app.includes('update({full_name:providerName'), 'Google identity name can fill an empty/email-derived profile');

const patientStart = app.indexOf('function renderPatientDashboard(){');
const patientEnd = app.indexOf('function renderDoctorDashboard(){', patientStart);
const doctorStart = app.indexOf('function renderDoctorPatients(){');
const doctorEnd = app.indexOf('function renderDoctorPrescriptions(){', doctorStart);
const patientDashboard = patientStart >= 0 && patientEnd > patientStart ? app.slice(patientStart, patientEnd) : '';
const doctorPatients = doctorStart >= 0 && doctorEnd > doctorStart ? app.slice(doctorStart, doctorEnd) : '';
assert.ok(patientDashboard.length>0 && doctorPatients.length>0, 'Patient and Doctor role views exist');
assert.doesNotMatch(patientDashboard, /state\.devices|deviceDisplayStatus|battery_percent|device_code/, 'Patient dashboard does not expose device telemetry');
assert.doesNotMatch(doctorPatients, /state\.devices|deviceDisplayStatus|battery_percent|device_code/, 'Doctor patient view does not expose Guardian device telemetry');
assert.ok(app.includes('renderSlotMap(patient?.id)'), 'Slot map exists for the Guardian schedule workflow');

assert.ok(app.includes('resetPasswordForEmail'), 'Password reset email request exists');
assert.ok(app.includes('PASSWORD_RECOVERY'), 'Password recovery callback exists');
assert.ok(app.includes('updateUser({password:values.password})'), 'User can save a new password');
assert.ok(app.includes('signInWithPassword'), 'Email/password sign-in is implemented');
assert.ok(app.includes('state.role=profile.role'), 'Role is loaded from authenticated profile across devices');
assert.ok(app.includes("window.addEventListener('popstate'"), 'Browser Back/Forward is handled');
assert.equal((app.match(/addEventListener\('popstate'/g)||[]).length, 1, 'One popstate listener is registered');
assert.ok(app.includes('lastMedimateUrl') && app.includes('showExitConfirmation()'), 'App root Back action can show exit confirmation');
assert.ok(app.includes('Stay in app') && app.includes('Leave app'), 'Exit confirmation supports stay and leave choices');
assert.doesNotMatch(app, /window\.addEventListener\('beforeunload'/, 'Refresh does not get trapped by an unload prompt');

assert.ok(config.includes('SUPABASE_PUBLISHABLE_KEY'), 'Browser app uses a publishable key');
assert.doesNotMatch(config+'\n'+app, /SUPABASE_SERVICE_ROLE_KEY|sb_secret_[A-Za-z0-9_]+/, 'No privileged Supabase key is in browser files');

assert.ok(firmware.includes('startSetupPortal()') && firmware.includes('WiFi.softAP'), 'ESP32 provides a local Wi-Fi setup portal');
assert.ok(firmware.includes('Preferences'), 'ESP32 setup credentials persist in NVS');
assert.ok(firmware.includes('useBuiltinCACertBundle()'), 'ESP32 verifies the HTTPS certificate');
assert.doesNotMatch(firmware, /\.setInsecure\s*\(/, 'ESP32 never disables HTTPS certificate verification');
assert.ok(firmware.includes('"get_schedule"') && firmware.includes('"heartbeat"'), 'ESP32 downloads schedules and sends heartbeat');
assert.ok(guide.toLowerCase().includes('device token'), 'Setup guide explains the one-time device token');
assert.ok(guide.includes('functions/v1/medimate-device'), 'Setup guide documents deployed endpoint');
assert.ok(guide.includes('does **not** drive a servo'), 'Guide marks firmware as connection-test only');
assert.ok(protocol.includes('scheduled_for'), 'Protocol documents mandatory dose event timestamp');

console.log('Medimate static product QA passed: role permissions, schedules, slot reservation, image optimization, auth recovery, browser navigation, device onboarding, HTTPS and setup documentation.');
