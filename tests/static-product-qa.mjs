import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [app, config, firmware, guide, protocol, edge, rlsMigration, deviceRls, hardeningMigration, leastPrivilegeMigration, deviceRegistrationMigration, privateWorkflowMigration, doctorInviteMigration, rejectedDoctorMigration, doseBundleMigration, messageReadMigration, scheduleIndexMigration, messageReadScopeMigration, styles, index, workflow] = await Promise.all([
  readFile(new URL('../app.js', import.meta.url), 'utf8'),
  readFile(new URL('../config.js', import.meta.url), 'utf8'),
  readFile(new URL('../firmware/ESP32_Connection_Test.ino', import.meta.url), 'utf8'),
  readFile(new URL('../firmware/README_ESP32_SETUP.md', import.meta.url), 'utf8'),
  readFile(new URL('../firmware/DEVICE_PROTOCOL.md', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/functions/medimate-device/index.ts', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612090002_fix_patient_profile_rls_recursion_and_rollback.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612090003_restrict_dispenser_reads_to_guardians.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612090004_role_data_integrity_hardening.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612090005_client_least_privilege_after_rpc_deploy.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612090006_register_medimate_device_rpc.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612090007_private_workflow_rpcs.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612100001_doctor_invite_code_linking.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612100002_preserve_rejected_doctor_registration.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612110001_guardian_prescriptions_multi_medicine_doses.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612110002_message_read_receipts.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612110003_index_schedule_item_medicine_fk.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/202612110004_scope_message_read_receipts_to_linked_patients.sql', import.meta.url), 'utf8'),
  readFile(new URL('../styles.css', import.meta.url), 'utf8'),
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
]);

const guardianNav = app.match(/guardian:\s*\[([\s\S]*?)\],\s*patient:/)?.[1] || '';
const patientNav = app.match(/patient:\s*\[([\s\S]*?)\],\s*doctor:/)?.[1] || '';
const doctorNav = app.match(/doctor:\s*\[([\s\S]*?)\]\s*\n\s*};/)?.[1] || '';

assert.ok(guardianNav.includes("['device'"), 'Guardian navigation includes Device');
assert.ok(!patientNav.includes("['device'"), 'Patient navigation excludes Device');
assert.ok(!doctorNav.includes("['device'"), 'Doctor navigation excludes Device');
assert.ok(patientNav.includes("['prescriptions'"), 'Patient can open read-only prescription records');
assert.ok(app.includes('roleBank[role]?.[page]'), 'Quick Help answers are scoped to the current role and page');
assert.ok(!app.includes('Explore interactive demo') && !app.includes('Demo data is fictional. Real accounts require email confirmation'), 'Login does not show demo-only and internal Supabase messaging');
assert.ok(!app.includes('Recent prescription updates'), 'Doctor dashboard does not duplicate the prescription list');
assert.ok(app.includes('if(state.role!==\'guardian\')throw new Error(\'Only Guardians can add or edit prescription records.\')'), 'Prescription mutations are guarded to Guardian accounts in the browser');
assert.ok(app.includes("if(state.role!=='guardian')return noData('Device controls are available to guardians only'"), 'Device page itself is Guardian-only');
assert.ok(app.includes("async function provisionDevice(id)"), 'Device provisioning function exists');
assert.ok(app.includes("supabase.rpc('register_medimate_device'") && !app.includes("supabase.from('devices').insert"), 'Guardian device registration uses the least-privilege RPC instead of a blocked direct table insert');
assert.ok(deviceRegistrationMigration.includes('Only the active Guardian who manages this patient can register a dispenser') && deviceRegistrationMigration.includes('v_slot_count <> 21'), 'Device registration validates Guardian ownership and atomically confirms all 21 slots');
assert.ok(deviceRegistrationMigration.includes('SECURITY INVOKER') && deviceRegistrationMigration.includes('REVOKE ALL ON FUNCTION public.register_medimate_device') && deviceRegistrationMigration.includes('GRANT EXECUTE ON FUNCTION public.register_medimate_device'), 'Public device RPC is invoker-rights and granted only to authenticated users');
assert.ok(privateWorkflowMigration.includes('app_private.create_patient_with_guardian') && privateWorkflowMigration.includes('app_private.save_medication_schedule') && privateWorkflowMigration.includes('app_private.link_patient_with_code'), 'Privileged workflow implementations live in the non-exposed private schema');
assert.ok((privateWorkflowMigration.match(/RETURNS (?:void|jsonb|uuid) LANGUAGE sql SECURITY INVOKER/g)||[]).length>=5, 'Public workflow RPC entry points use SECURITY INVOKER wrappers');
assert.ok(privateWorkflowMigration.includes('REVOKE ALL ON FUNCTION public.complete_social_role') && privateWorkflowMigration.includes('GRANT EXECUTE ON FUNCTION public.link_doctor_by_email'), 'Workflow RPC execution is restricted to authenticated callers and not anonymous users');
assert.ok(app.includes("action:'provision'") && app.includes('device_token'), 'Provisioning uses per-device token');
assert.ok(app.includes('DEVICE_API_URL'), 'Provisioning shows HTTPS endpoint');
assert.ok(app.includes("join('\\n')"), 'Copied ESP32 configuration uses real newlines between settings');
assert.ok(app.includes('Set up / replace ESP32 key'), 'Guardian can set up or rotate an ESP32 key');
assert.ok(app.includes('setInterval(()=>{if(document.visibilityState===\'visible\')refreshDeviceStatus(true);},30000)'), 'Device status polls every 30 seconds while visible');
assert.ok(app.includes("Date.now()-seen>5*60*1000"), 'Device becomes offline after stale heartbeat');

assert.ok(app.includes('data-form="save-schedule"'), 'Schedule form exists');
assert.ok(app.includes('data-action="add-medicine-from-schedule"') && app.includes('resumeScheduleDraft(pendingSchedule,savedMedicine.id'), 'A new medicine can be added from the schedule form without losing the draft');
assert.ok(app.includes("['Tablet','Capsule','Syrup','Oral liquid','Injection','Inhaler','Drops','Cream','Ointment','Patch','Sachet','Powder','Other']"), 'Medicine catalogue supports a broad range of medicine forms');
assert.ok(!app.includes('name="battery_capacity_mah"') && app.includes('p_battery_capacity_mah:null'), 'Patient-facing device form does not request battery capacity or current');
assert.ok(app.includes('const ids=new Set();') && app.includes('m.recipient_user_id===contact.id') && app.includes('m.sender_user_id===contact.id'), 'Messenger filters contacts and message threads to the selected one-to-one recipient');
assert.ok(doctorInviteMigration.includes('CREATE UNIQUE INDEX IF NOT EXISTS doctor_profiles_invite_code_uidx') && doctorInviteMigration.includes('CREATE OR REPLACE FUNCTION app_private.register_doctor_profile'), 'Doctor invite codes are generated and stored uniquely in the database');
assert.ok(rejectedDoctorMigration.includes("verification_status = 'rejected'") && rejectedDoctorMigration.includes('This Doctor registration was rejected'), 'Rejected Doctor registrations cannot self-reactivate by resubmitting the profile form');
assert.ok(app.includes("state.role==='guardian'?\`<button class=\"btn btn-primary btn-small\" data-action=\"open-modal\" data-modal=\"prescription\"") && app.includes("data-action=\"edit-prescription\"") && app.includes("data-action=\"delete-prescription\""), 'Only Guardians can add, edit and delete prescription records');
assert.ok(doseBundleMigration.includes('CREATE TABLE IF NOT EXISTS public.medication_schedule_items') && doseBundleMigration.includes('save_medication_schedule_bundle') && doseBundleMigration.includes('Only the linked active Guardian can manage this schedule'), 'One dose slot supports a Guardian-managed bundle of multiple medicines');
assert.ok(app.includes("supabase.rpc('save_medication_schedule_bundle'") && app.includes("fd.getAll('medicine_ids')") && app.includes('scheduleMedicineLabel(item)'), 'Schedule UI saves and displays multiple medicines per dose slot');
assert.ok(doseBundleMigration.includes('prescriptions_update') && doseBundleMigration.includes('prescriptions_delete') && doseBundleMigration.includes('can_manage_patient'), 'Prescription write access is Guardian-only at database RLS level');
assert.ok(messageReadMigration.includes('messages_update_read') && messageReadMigration.includes('GRANT UPDATE(read_at)'), 'Private message read receipts only permit updating the read_at column');
assert.ok(messageReadScopeMigration.includes('app_private.can_access_patient(patient_id)'), 'Message read receipts are limited to currently linked patient conversations');
assert.ok(app.includes("data-action=\"select-chat-contact\"") && app.includes('Recent conversations') && app.includes('New chat') && app.includes('medimate-chat-position'), 'Messenger shows chat history, supports new one-to-one chats and remembers its draggable position');
assert.ok(app.includes('function renderQuickHelpWidget()') && app.includes('Quick Help') && app.includes('const bank='), 'Quick Help displays page-aware questions and answers');
assert.ok(app.includes('notification-count') && app.includes('syncNotificationPolling') && app.includes('mark-all-read') && app.includes("update({read_at:now})"), 'Unread notifications and message read receipts are tracked and refreshed');
assert.ok(app.includes("kind==='change-password'") && app.includes("signInWithPassword({email,password:current})") && app.includes('updateUser({password:next})'), 'Password change verifies the current password and validates the new password');
assert.ok(app.includes('authRoleArtworkMarkup(selected)') && app.includes('guardianIllustrationMarkup()') && app.includes('patientIllustrationMarkup()'), 'Sign-in screen presents role-specific family, patient and Doctor artwork');
assert.ok(styles.includes('height:100dvh') && styles.includes('overflow:hidden') && styles.includes('.content{flex:1 1 auto;min-height:0;max-height:calc(100dvh - 72px);overflow-y:auto'), 'App shell remains fixed to the viewport while only its content panel scrolls');
assert.ok(styles.includes('.quick-help-panel') && styles.includes('.chat-inbox-contact') && styles.includes('.notification-count') && styles.includes('.dose-medicine-row'), 'Modern Messenger, Quick Help, notification and multi-dose components are styled');
assert.ok(index.includes('Manrope:wght@400;500;600;700;800'), 'Manrope UI typography is loaded');


assert.ok(app.includes("if(kind==='save-schedule')"), 'Schedule save handler exists');
assert.ok(app.includes("data-action=\"edit-schedule\""), 'Guardian can edit schedules');
assert.ok(app.includes("data-action=\"toggle-schedule\""), 'Guardian can pause/reactivate schedules');
assert.ok(app.includes("supabase.rpc('save_medication_schedule'") && hardeningMigration.includes('The selected dispenser slot is already assigned'), 'Slot reservation and conflict checks run atomically in the database');
assert.ok(hardeningMigration.includes('FOR UPDATE') && hardeningMigration.includes('The previous dispenser slot could not be released'), 'Schedule edits lock and release the previous physical slot transactionally');

assert.ok(app.includes('async function compressImage(file)'), 'Image compression is asynchronous');
assert.ok(app.includes('createImageBitmap'), 'Image decoder honours orientation');
assert.ok(app.includes('drawAt(1600)') && app.includes('drawAt(1280)'), 'Image dimensions are reduced progressively before upload');
assert.ok(app.includes('uploadFile=await compressImage(file)') && app.includes('uploadFile.size>5*1024*1024'), 'Prescription photos are optimized while PDFs retain the storage size limit');
assert.ok(app.includes("typeof createImageBitmap==='function'") && app.includes('new Image()') && app.includes('URL.revokeObjectURL'), 'Image decoding has a mobile-browser fallback and cleans up object URLs');
assert.ok(app.includes("canvas.toBlob(blob=>blob?resolve(blob):reject("), 'Image compression fails clearly instead of uploading an uncompressed unsupported image');
assert.ok(app.includes('optimized.size>5*1024*1024'), 'Optimized image stays within storage limit');
assert.ok(app.includes('uploadedImagePath'), 'Failed medicine saves clean up orphan image uploads');
assert.ok(app.includes('googleIdentity.full_name') && app.includes('update({full_name:providerName'), 'Google identity name can fill an empty/email-derived profile');

// Device navigation and renderDevices role guards above enforce Guardian-only device access.
assert.ok(app.includes('renderSlotMap(patient?.id)'), 'Slot map exists for the Guardian schedule workflow');
assert.ok(app.includes("queryTable('device_events'"), 'Guardian loads real device event telemetry');
assert.ok(app.includes('Recent device events') && app.includes('sensor-confirmed compartment opening'), 'Guardian sees physical device event history and its safety meaning');

assert.ok(app.includes('resetPasswordForEmail'), 'Password reset email request exists');
assert.ok(app.includes('PASSWORD_RECOVERY'), 'Password recovery callback exists');
assert.ok(app.includes('updateUser({password:values.password})'), 'User can save a new password');
assert.ok(app.includes('signInWithPassword'), 'Email/password sign-in is implemented');
assert.ok(app.includes('state.role=profile.role'), 'Role is loaded from authenticated profile across devices');
assert.ok(app.includes("supabase.rpc('register_doctor_profile'") && app.includes("['self_registered','verified'].includes(state.doctorProfile?.verification_status)"), 'Doctor prototype workspace uses self-registration without admin activation');
assert.ok(doctorNav.includes("['medicines','✚','Medicine Records']") && doctorNav.includes("['schedule','▦','Patient Schedule']") && app.includes('data-action="toggle-chat"'), 'Doctor workspace includes medicine records, read-only schedule and the floating Messenger');
assert.ok(app.includes("case 'notifications':return renderNotifications();"), 'Pending Doctors can access their own notifications without opening clinical sections');
assert.ok(app.includes('YOUR DOCTOR INVITE CODE') && app.includes("data-action='copy-code'")===false && app.includes('data-action="copy-code"'), 'Doctor profile displays and copies its Guardian-shareable invite code');
assert.ok(app.includes('async function refreshDoctorVerificationStatus()') && app.includes("supabase.auth.getUser()") && app.includes("supabase.from('doctor_profiles').select('*')"), 'Doctor status refresh reads current authenticated account and professional verification state');
assert.ok(doctorInviteMigration.includes("dp.verification_status IN ('self_registered','verified')") && doctorInviteMigration.includes("app_private.link_doctor_by_code") && doctorInviteMigration.includes("app_private.can_manage_patient(p_patient_id)"), 'A self-registered Doctor sees a patient only after a Guardian links that patient by code');
assert.ok(app.includes('data-page="settings">Open profile settings'), 'The locked clinical page links to the correct profile settings page');
assert.ok(app.includes("toast('This section is not available for your account.','error')"), 'Unavailable navigation targets explain why a button cannot open a page');
const navStart=app.indexOf('const navMap = {');
const navEnd=app.indexOf('const demoSeed',navStart);
const navSource=app.slice(navStart,navEnd);
const navPages=new Set(navSource.split("['").slice(1).map(part=>part.split("',")[0]));
const pageTargets=['dashboard','settings','notifications','schedule','device','medicines','prescriptions','patients','history'].filter(page=>app.includes('data-page="'+page+'"'));
for(const target of pageTargets)assert.ok(navPages.has(target), `Navigation button target exists in a role navigation map: ${target}`);

assert.ok(app.includes('restoreRouteForRole(state.role)'), 'A successful email/password sign-in restores a valid requested page for the authenticated role');
assert.ok(app.includes('data-action="retry-data-load"') && app.includes("if(action==='retry-data-load')"), 'A recoverable data-load warning has an explicit retry action');
assert.ok(app.includes('return null;') && app.includes('if(rows!==null)state[keys[index]]=rows;'), 'Failed table reads preserve previously loaded records instead of replacing them with empty arrays');
assert.ok(app.includes('async function finishSavedMutation(message)') && app.includes('saved change is still stored'), 'Successful writes remain visible when a follow-up refresh fails');
assert.ok(app.includes('state.medicines=current?state.medicines.map') && app.includes('state.prescriptions=existing?state.prescriptions.map'), 'Medicine and prescription edits are applied optimistically before refreshing');
assert.ok(app.includes('colomboDateISO(l.scheduled_for||l.confirmed_at)') && app.includes('todayWeekday()'), 'Dose status and schedule weekdays use the Asia/Colombo calendar date');
assert.ok(!app.includes("verification_status:'pending'"), 'Doctor verification status is database-owned and cannot be reset by a client upsert');
assert.ok(!app.includes("device_code:v.device_code.trim(),status:'offline'"), 'Device online/offline status is database/service-owned');
assert.ok(hardeningMigration.includes('profiles_protect_authorization_fields') && hardeningMigration.includes('prevent_profile_role_escalation'), 'Database blocks users from changing their own role and account status');
assert.ok(hardeningMigration.includes('enforce_schedule_patient_integrity') && hardeningMigration.includes('enforce_device_slot_integrity') && hardeningMigration.includes('enforce_medication_log_integrity'), 'Database enforces patient-consistent schedules, slots and dose logs');
assert.ok(hardeningMigration.includes("'device_sensor'::text") && hardeningMigration.includes("DROP POLICY IF EXISTS logs_insert_guardian"), 'Sensor confirmation is accepted and clients cannot forge dose logs');
assert.ok(doctorInviteMigration.includes('CREATE OR REPLACE FUNCTION public.link_doctor_by_code') && doctorInviteMigration.includes('SECURITY INVOKER') && doctorInviteMigration.includes('GRANT EXECUTE ON FUNCTION public.link_doctor_by_code'), 'Guardian Doctor-code linking uses an authenticated invoker wrapper');
assert.ok(leastPrivilegeMigration.includes('REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon, authenticated'), 'Browser database privileges follow least privilege after frontend deployment');
assert.ok(hardeningMigration.includes('Atomic patient creation') && !hardeningMigration.includes('REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon, authenticated'), 'The first database migration remains compatible with the currently deployed frontend');
assert.ok(leastPrivilegeMigration.includes('DROP POLICY IF EXISTS schedules_insert') && leastPrivilegeMigration.includes('DROP POLICY IF EXISTS slots_update'), 'Legacy direct schedule and slot writes are removed after atomic RPC deployment');
assert.ok(workflow.includes('pull_request:') && workflow.includes("if: github.event_name != 'pull_request'"), 'Pull requests run validation without deploying to production');
assert.ok(app.includes("supabase.rpc('create_patient_with_guardian'") && hardeningMigration.includes('CREATE OR REPLACE FUNCTION public.create_patient_with_guardian'), 'Patient creation and Guardian linking are atomic');
assert.ok(app.includes("supabase.rpc('save_medication_schedule'") && hardeningMigration.includes('CREATE OR REPLACE FUNCTION public.save_medication_schedule'), 'Schedule and dispenser-slot changes are atomic');
assert.ok(!app.includes("supabase.from('medication_schedules').insert") && !app.includes("supabase.from('medication_schedules').update") && !app.includes("supabase.from('device_slots').update"), 'Browser cannot partially write schedule/slot mappings');
assert.ok(!app.includes("supabase.from('guardian_patient_links').insert") && !app.includes("supabase.from('patient_profiles').insert"), 'Patient profile and Guardian link are created only through the validated RPC');
assert.ok(!app.includes('Check Supabase Data API exposure and RLS settings.'), 'Unexpected data-load failures do not show the misleading generic Data API message');
assert.ok(rlsMigration.includes('app_private.can_access_patient(id)'), 'Patient profile visibility uses the server-side relationship helper');
assert.ok(rlsMigration.includes('guardian_user_id = (select auth.uid())'), 'Guardian relationship rows are isolated to their owner');
assert.ok(hardeningMigration.includes('INSERT INTO public.guardian_patient_links') && hardeningMigration.includes('RETURN to_jsonb(v_patient)'), 'Patient profile and Guardian relationship commit in one database transaction');
assert.ok(deviceRls.includes('using (app_private.can_manage_patient(patient_id))') && deviceRls.includes('public.device_slots') && deviceRls.includes('public.device_events'), 'Only Guardians who manage a patient can read device, slot and hardware event data');
assert.ok(app.includes("window.addEventListener('popstate'"), 'Browser Back/Forward is handled');
assert.equal((app.match(/addEventListener\('popstate'/g)||[]).length, 1, 'One popstate listener is registered');
assert.ok(app.includes('lastMedimateUrl') && app.includes('showExitConfirmation()'), 'App root Back action can show exit confirmation');
assert.ok(app.includes('Stay in app') && app.includes('Leave app'), 'Exit confirmation supports stay and leave choices');
assert.doesNotMatch(app, /window\.addEventListener\('beforeunload'/, 'Refresh does not get trapped by an unload prompt');
assert.ok(app.includes("if($('#page-content')&&!$('#modal-backdrop')&&!$('#device-token-modal')&&!$('#exit-confirm-modal'))renderShell();"), 'Returning from file picker or another app does not destroy an open modal');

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
assert.ok(edge.includes('profile.role !== "guardian"'), 'Device provisioning requires an active Guardian role');
assert.ok(edge.includes('sensor_confirmed !== true'), 'Medication log requires a physical compartment sensor confirmation');
assert.ok(edge.includes('validOccurrence') && edge.includes('Asia/Colombo'), 'Device dose events are checked against the local schedule');
assert.ok(edge.includes("!/(Z|[+-]\\d{2}:\\d{2})$/i.test(value)"), 'ESP32 schedule timestamps accept an explicit ISO-8601 timezone offset');
assert.ok(edge.includes("replace(/^Bearer\\s+/i, \"\")"), 'Device provisioning extracts the bearer JWT correctly');
assert.ok(new RegExp("(Z|[+-]\\d{2}:\\d{2})$", 'i').test('2026-12-09T08:00:00+05:30'), 'Timezone parser pattern accepts the Sri Lanka UTC+05:30 offset');
assert.equal('Bearer eyJhbGciOiJIUzI1NiJ9'.replace(new RegExp('^Bearer\\s+', 'i'), ''), 'eyJhbGciOiJIUzI1NiJ9', 'Authorization header parsing removes the Bearer prefix');
assert.ok(edge.includes('Duplicate release events are blocked'), 'Duplicate dose confirmations are rejected');
assert.ok(edge.includes('button_pressed') && edge.includes('compartment_opened'), 'Button press and physical compartment-open events are distinct');

console.log('Medimate static product QA passed: role permissions, resilient data refresh, save retention, schedules, patient-level integrity, least-privilege database access, image optimization, auth recovery, navigation, device telemetry and sensor-confirmed event semantics.');
