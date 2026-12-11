import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { MEDIMATE_CONFIG } from './config.js';

const supabase = createClient(MEDIMATE_CONFIG.SUPABASE_URL, MEDIMATE_CONFIG.SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const app = $('#app');
const state = {
  mode: 'signin', role: 'guardian', demo: false, user: null, profile: null,
  menuOpen: false, page: 'dashboard', dataLoadErrors: [], patients: [], medicines: [], schedules: [], devices: [],
  slots: [], deviceEvents: [], prescriptions: [], logs: [], messages: [], notifications: [],
  profiles: [], doctorPatientLinks: [], doctorProfile: null, notificationPreferences: null, selectedPatient: '', search: '',
  chatOpen: false, chatContactId: '', chatNewConversation:false, quickHelpOpen:false, profileMenuOpen:false, messengerPosition:null, dragMoved:false, scheduleDraft: null, scheduleItems:[], demoData: null, passwordRecovery: false, allowExit: false
};

const ICON_PATHS={
dashboard:'<rect x="3" y="3" width="7" height="7" rx="1.3"/><rect x="14" y="3" width="7" height="7" rx="1.3"/><rect x="3" y="14" width="7" height="7" rx="1.3"/><rect x="14" y="14" width="7" height="7" rx="1.3"/>',
patients:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
medicines:'<path d="m10.5 20.5 10-10a5.66 5.66 0 0 0-8-8l-10 10a5.66 5.66 0 0 0 8 8ZM8.5 8.5l7 7"/>',
schedule:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 16h3"/>',
prescriptions:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
device:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M9 6h6M9 17h6"/><circle cx="12" cy="12" r="2"/>',
history:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
notifications:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
settings:'<path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/><circle cx="12" cy="12" r="4"/>',
logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
guardian:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
patient:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
doctor:'<path d="M6 3v5a6 6 0 0 0 12 0V3M4 3h4m8 0h4M12 14v3a4 4 0 0 0 8 0v-2"/><circle cx="20" cy="13" r="2"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"/>',
moon:'<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>'
};
function uiIcon(name,size=20){return '<svg class="ui-icon" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICON_PATHS[name]||ICON_PATHS.info)+'</svg>';}

const THEME_KEY='medimate-theme';
function themeButtonMarkup(){
  const dark=document.documentElement.dataset.theme==='dark';
  const label=dark?'Switch to light mode':'Switch to dark mode';
  return '<button class="btn-icon theme-toggle" type="button" data-action="toggle-theme" aria-label="'+label+'" title="'+label+'"><span aria-hidden="true">'+uiIcon(dark?'sun':'moon',19)+'</span></button>';
}
function applySavedTheme(){let theme='light';try{theme=localStorage.getItem(THEME_KEY)==='dark'?'dark':'light';}catch{}document.documentElement.dataset.theme=theme;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#111d29':'#073b70');}
function toggleTheme(){const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;try{localStorage.setItem(THEME_KEY,theme);}catch{}document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#111d29':'#073b70');document.querySelectorAll('.theme-toggle').forEach(button=>{const label=theme==='dark'?'Switch to light mode':'Switch to dark mode';button.innerHTML='<span aria-hidden="true">'+uiIcon(theme==='dark'?'sun':'moon',19)+'</span>';button.setAttribute('aria-label',label);button.title=label;});}
applySavedTheme();
let lastMedimateUrl=location.href;
function updateRoute(page,replace=false){
 const url=new URL(location.href);if(page==='dashboard')url.searchParams.delete('page');else url.searchParams.set('page',page);
 history[replace?'replaceState':'pushState']({medimate:true,page},'',url);lastMedimateUrl=url.href;
}
function ensureExitGuard(){lastMedimateUrl=location.href;if(!history.state?.medimateExitGuard)history.pushState({medimateExitGuard:true},'',location.href);}
function showExitConfirmation(){if($('#exit-confirm-modal'))return;app.insertAdjacentHTML('beforeend',`<div class="modal-backdrop" id="exit-confirm-modal"><div class="modal"><div class="modal-head"><h3>Leave Medimate?</h3></div><p>Are you sure you want to exit the app? Any unsaved form changes may be lost.</p><div class="form-actions"><button class="btn btn-outline" data-action="stay-in-app">Stay in app</button><button class="btn btn-danger" data-action="leave-app">Leave app</button></div></div></div>`);}
function restoreRouteForRole(role){const requested=new URL(location.href).searchParams.get('page');state.page=requested&&(navMap[role]||[]).some(item=>item[0]===requested)?requested:'dashboard';}
function navigateToPage(page){
  if(!(navMap[state.role]||[]).some(item=>item[0]===page)){
    toast('This section is not available for your account.','error');
    return false;
  }
  if(state.page!==page)updateRoute(page,false);
  state.page=page;
  state.menuOpen=false;
  state.quickHelpOpen=false;
  renderShell();
  return true;
}
const roleMeta = {
  guardian: { label: 'Guardian', emoji: 'guardian', description: 'Manage care, medicines and reminders' },
  patient: { label: 'Patient', emoji: 'patient', description: 'View your daily medicine plan' },
  doctor: { label: 'Doctor', emoji: 'doctor', description: 'Review connected patients and prescriptions' }
};
const navMap = {
  guardian: [
    ['dashboard','dashboard','Dashboard'],['patients','patients','My Patients'],['medicines','medicines','Medicines'],
    ['schedule','schedule','Medicine Schedule'],['prescriptions','prescriptions','Prescriptions'],['device','device','Device'],
    ['history','history','Medicine History'],['notifications','notifications','Notifications'],['info','info','Info & Guide'],['settings','settings','Settings']
  ],
  patient: [
    ['dashboard','dashboard','My Dashboard'],['medicines','medicines','My Medicines'],['schedule','schedule','My Schedule'],['prescriptions','prescriptions','Prescriptions'],['history','history','Medicine History'],
    ['notifications','notifications','Notifications'],['info','info','Info & Guide'],['settings','settings','Profile']
  ],
  doctor: [
    ['dashboard','dashboard','Dashboard'],['patients','patients','Connected Patients'],['medicines','medicines','Medicine Records'],['schedule','schedule','Patient Schedule'],['prescriptions','prescriptions','Prescriptions'],
    ['notifications','notifications','Notifications'],['info','info','Info & Guide'],['settings','settings','Profile']
  ]
};

const demoSeed = () => ({
  patients: [{id:'demo-patient-1',full_name:'Nimal Perera',date_of_birth:'1954-03-12',gender:'Male',phone:'+94 77 123 4567',email:'nimal.demo@example.com',address:'Kandy, Sri Lanka',emergency_contact_name:'Shavindya Perera',emergency_contact_phone:'+94 71 222 3344',link_code:'DEMO-21',created_by:'demo-user'}],
  medicines: [
    {id:'demo-med-1',patient_id:'demo-patient-1',name:'Metformin',strength:'500 mg',dosage_form:'Tablet',dose_amount:1,dose_unit:'tablet',route:'Oral',instructions:'After food',is_active:true},
    {id:'demo-med-2',patient_id:'demo-patient-1',name:'Vitamin D3',strength:'1000 IU',dosage_form:'Capsule',dose_amount:1,dose_unit:'capsule',route:'Oral',instructions:'As prescribed',is_active:true},
    {id:'demo-med-3',patient_id:'demo-patient-1',name:'Amlodipine',strength:'5 mg',dosage_form:'Tablet',dose_amount:1,dose_unit:'tablet',route:'Oral',instructions:'As prescribed',is_active:true}
  ],
  schedules: [
    {id:'demo-sch-1',patient_id:'demo-patient-1',medicine_id:'demo-med-1',device_id:'demo-device-1',slot_number:1,scheduled_time:'08:00:00',days_of_week:[0,1,2,3,4,5,6],dose_amount:1,dose_unit:'tablet',is_active:true},
    {id:'demo-sch-2',patient_id:'demo-patient-1',medicine_id:'demo-med-2',device_id:'demo-device-1',slot_number:2,scheduled_time:'13:00:00',days_of_week:[0,1,2,3,4,5,6],dose_amount:1,dose_unit:'capsule',is_active:true},
    {id:'demo-sch-3',patient_id:'demo-patient-1',medicine_id:'demo-med-3',device_id:'demo-device-1',slot_number:3,scheduled_time:'20:00:00',days_of_week:[0,1,2,3,4,5,6],dose_amount:1,dose_unit:'tablet',is_active:true}
  ],
  devices: [{id:'demo-device-1',patient_id:'demo-patient-1',device_code:'MD-DEMO-001',device_name:'Medimate Smart Dispenser',status:'online',battery_percent:86,battery_voltage:4.02,battery_capacity_mah:5000,average_current_ma:80,battery_estimated_minutes:3225,firmware_version:'demo-1.0',last_seen_at:new Date().toISOString()}],
  prescriptions: [{id:'demo-rx-1',patient_id:'demo-patient-1',doctor_name:'Dr. Nimal Perera',clinic_name:'Central Medical Centre',prescription_date:'2026-12-01',file_name:'Prescription_Dec_01.pdf',notes:'Regular medication review'}],
  logs: [
    {id:'demo-log-1',patient_id:'demo-patient-1',schedule_id:'demo-sch-1',medicine_id:'demo-med-1',device_id:'demo-device-1',slot_number:1,status:'taken',confirmation_source:'device_sensor',confirmed_at:new Date(new Date().setHours(8,5,0,0)).toISOString(),scheduled_for:new Date(new Date().setHours(8,0,0,0)).toISOString()},
    {id:'demo-log-2',patient_id:'demo-patient-1',schedule_id:'demo-sch-2',medicine_id:'demo-med-2',device_id:'demo-device-1',slot_number:2,status:'delayed',confirmation_source:'device_button',confirmed_at:new Date(new Date().setHours(13,20,0,0)).toISOString(),scheduled_for:new Date(new Date().setHours(13,0,0,0)).toISOString()},
    {id:'demo-log-3',patient_id:'demo-patient-1',schedule_id:'demo-sch-3',medicine_id:'demo-med-3',device_id:'demo-device-1',slot_number:3,status:'taken',confirmation_source:'device_button',confirmed_at:new Date(new Date().setHours(20,3,0,0)).toISOString(),scheduled_for:new Date(new Date().setHours(20,0,0,0)).toISOString()}
  ],
  messages: [{id:'demo-msg-1',patient_id:'demo-patient-1',sender_user_id:'demo-doctor',recipient_user_id:'demo-user',message_text:'Please continue the prescribed schedule and let me know if there are any side effects.',created_at:new Date(Date.now()-3600000).toISOString()}],
  notifications: [{id:'demo-notice-1',title:'Device connected',body:'Medimate Smart Dispenser is online.',category:'device',is_read:false,created_at:new Date().toISOString(),recipient_user_id:'demo-user'}],
  slots: Array.from({length:21},(_,i)=>({id:`demo-slot-${i+1}`,device_id:'demo-device-1',slot_number:i+1,slot_label:`Slot ${String(i+1).padStart(2,'0')}`,medicine_id:i<3?`demo-med-${i+1}`:null}))
});

function esc(value='') { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function fmtDate(value) { if(!value) return '—'; const d = new Date(value+'T00:00:00'); return Number.isNaN(d.getTime()) ? esc(value) : d.toLocaleDateString('en-LK',{day:'2-digit',month:'short',year:'numeric'}); }
function fmtTime(value) { if(!value) return '—'; const [h,m] = String(value).split(':'); const d=new Date(); d.setHours(Number(h),Number(m),0,0); return d.toLocaleTimeString('en-LK',{hour:'numeric',minute:'2-digit'}); }
function dateTime(value) { if(!value) return '—'; return new Date(value).toLocaleString('en-LK',{day:'2-digit',month:'short',hour:'numeric',minute:'2-digit'}); }
function colomboDateParts(value=new Date()) {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short'}).formatToParts(new Date(value));
  return Object.fromEntries(parts.filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
}
function colomboDateISO(value) {
  if(!value)return '';
  const date=new Date(value);
  if(Number.isNaN(date.getTime()))return '';
  const p=colomboDateParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}
function todayISO() { return colomboDateISO(new Date()); }
function todayWeekday() { return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(colomboDateParts(new Date()).weekday); }
function toast(message,type='') { const node=document.createElement('div'); node.className=`toast ${type}`; node.textContent=message; $('#toast-root').append(node); setTimeout(()=>node.remove(),3600); }
function statusBadge(status) { const s=String(status||'pending').toLowerCase(); const cls=['taken','online','verified','active'].includes(s)?'':(['pending','delayed'].includes(s)?'pending':(['missed','offline','rejected'].includes(s)?'missed':'neutral')); return `<span class="status ${cls}">${esc(s.replaceAll('_',' '))}</span>`; }
function noData(title,desc,icon='✦') { return `<div class="empty"><div class="empty-icon">${icon}</div><strong>${esc(title)}</strong><p>${esc(desc)}</p></div>`; }
function activePatient() { return state.patients.find(p=>p.id===state.selectedPatient) || state.patients[0] || null; }
function patientName(id) { return state.patients.find(p=>p.id===id)?.full_name || 'Patient'; }
function medicineName(id) { return state.medicines.find(m=>m.id===id)?.name || 'Medicine'; }
function deviceDisplayStatus(device) {
  if(!device)return 'not connected';
  const seen=new Date(device.last_seen_at||'').getTime();
  if(!Number.isFinite(seen)||seen<=0||Date.now()-seen>5*60*1000)return 'offline';
  return device.status==='online'?'online':(device.status||'offline');
}
async function refreshDeviceStatus(silent=false){
  if(state.demo||!state.user||state.role!=='guardian')return;
  const ids=state.patients.map(p=>p.id);if(!ids.length)return;
  const {data,error}=await supabase.from('devices').select('*').in('patient_id',ids);
  if(error){console.warn('Device status refresh failed:',error.message);if(!silent)toast('Could not refresh device status.','error');return false;}
  state.devices=data||[];
  const deviceIds=state.devices.map(device=>device.id);
  if(deviceIds.length){const events=await supabase.from('device_events').select('*').in('device_id',deviceIds).order('occurred_at',{ascending:false}).limit(30);if(!events.error)state.deviceEvents=events.data||[];else console.warn('Device event refresh failed:',events.error.message);}else state.deviceEvents=[];
  if(state.page==='device'||(state.page==='dashboard'&&!$('#modal-backdrop')&&!$('#device-token-modal')))renderShell();
  if(!silent)toast('Device status refreshed.','success');
  return true;
}
async function refreshNotifications(){
 if(!state.user||state.demo)return;
 const {data,error}=await supabase.from('notifications').select('*').order('created_at',{ascending:false}).limit(50);
 if(error){console.warn('Notification refresh:',error.message);return;}
 const oldUnread=state.notifications.filter(n=>!n.is_read).length;
 state.notifications=data||[];
 const newUnread=state.notifications.filter(n=>!n.is_read).length;
 if(newUnread!==oldUnread&&document.visibilityState==='visible'&&!$('#modal-backdrop'))renderShell();
}
function syncNotificationPolling(){
 if(window.medimateNotificationPoll)clearInterval(window.medimateNotificationPoll);
 if(state.user&&!state.demo)window.medimateNotificationPoll=setInterval(()=>{if(document.visibilityState==='visible')refreshNotifications();},25000);
}
function syncDevicePolling(){
  if(window.medimateDevicePoll)clearInterval(window.medimateDevicePoll);
  if(state.user&&!state.demo&&state.role==='guardian'&&['device','dashboard'].includes(state.page)){
    window.medimateDevicePoll=setInterval(()=>{if(document.visibilityState==='visible')refreshDeviceStatus(true);},30000);
  }
}
function todaySchedules(patientId) {
  const day=todayWeekday();
  return state.schedules.filter(s=>s.patient_id===patientId&&s.is_active&&(s.days_of_week||[]).includes(day)).sort((a,b)=>String(a.scheduled_time).localeCompare(String(b.scheduled_time)));
}
function scheduleTodayStatus(schedule) {
  const today=todayISO();
  const log=state.logs.find(l=>l.schedule_id===schedule.id && colomboDateISO(l.scheduled_for||l.confirmed_at)===today);
  return log?.status||'pending';
}
function isDemoId(id) { return String(id||'').startsWith('demo-'); }
function setDemo(role) {
  state.demo=true;state.role=role;state.user={id:'demo-user',email:'demo@medimate.lk'};
  state.profile={id:'demo-user',role,full_name:role==='doctor'?'Dr. Senuri Perera':role==='patient'?'Nimal Perera':'Shavindya Perera',account_status:'active'};
  state.demoData=demoSeed();state.deviceEvents=[];
  const patient={...state.demoData.patients[0],created_by:role==='guardian'?'demo-user':'demo-guardian',linked_user_id:role==='patient'?'demo-user':'demo-patient-user'};
  state.patients=[patient];
  state.medicines=state.demoData.medicines;state.schedules=state.demoData.schedules;state.scheduleItems=state.schedules.map((row,index)=>({id:'demo-dose-item-'+index,schedule_id:row.id,medicine_id:row.medicine_id,dose_amount:row.dose_amount||1,dose_unit:row.dose_unit||'tablet',position:1}));state.devices=state.demoData.devices;
  state.prescriptions=state.demoData.prescriptions;state.logs=state.demoData.logs;
  state.doctorPatientLinks=[{doctor_user_id:role==='doctor'?'demo-user':'demo-doctor',patient_id:patient.id,status:'active'}];
  const directory=[{id:'demo-guardian',role:'guardian',full_name:'Shavindya Perera',email:'guardian.demo@example.com'},{id:'demo-patient-user',role:'patient',full_name:'Nimal Perera',email:'patient.demo@example.com'},{id:'demo-doctor',role:'doctor',full_name:'Dr. Senuri Perera',email:'doctor.demo@example.com'}];
  state.profiles=[...directory,{id:'demo-user',role,full_name:state.profile.full_name,email:state.user.email}];
  const contactId=role==='doctor'?'demo-guardian':role==='patient'?'demo-guardian':'demo-doctor';
  state.chatContactId=contactId;state.chatOpen=false;
  state.messages=[{id:'demo-msg-1',patient_id:patient.id,sender_user_id:contactId,recipient_user_id:'demo-user',message_text:role==='doctor'?'Could you share the latest update about Nimal’s medicine routine?':'Please continue the prescribed schedule and let me know if there are any side effects.',created_at:new Date(Date.now()-3600000).toISOString()}];
  state.notifications=state.demoData.notifications;state.slots=state.demoData.slots;
  state.doctorProfile=role==='doctor'?{doctor_user_id:'demo-user',verification_status:'self_registered',specialization:'General Physician',workplace:'Central Medical Centre'}:null;
  state.selectedPatient=patient.id;state.page='dashboard';ensureExitGuard();renderShell();
}

function renderAuth(error='',notice='') {
  const selected=state.role;
  app.innerHTML=`
  <main class="auth-wrap">
    <section class="auth-brand">
      <img class="brand-logo" src="assets/medimate-logo.png" alt="Medimate — Your smart Medi Care Assistant">
      <div class="brand-copy">
        <div class="eyebrow" style="color:#9cebf0">SMART MEDICATION SUPPORT</div>
        <h1>Medication care,<br><em>beautifully connected.</em></h1>
        <p>Medimate helps patients follow their medicine schedule, gives guardians a clearer view of daily care, and keeps healthcare teams connected.</p>
        <div class="brand-points">
          <div class="brand-point"><span class="point-icon">${uiIcon('schedule',19)}</span> Clear daily medication schedules</div>
          <div class="brand-point"><span class="point-icon">${uiIcon('device',19)}</span> Smart dispenser status and records</div>
          <div class="brand-point"><span class="point-icon">${uiIcon('patients',19)}</span> Private care-team communication</div>
        </div>
      </div>
      <div class="auth-role-art" aria-live="polite">${authRoleArtworkMarkup(selected)}</div>
      <div class="brand-foot">© ${new Date().getFullYear()} Medimate LK · Your Smart Medi Care Assistant</div>
    </section>
    <section class="auth-panel">
      <div class="auth-card"><div class="auth-theme-row">${themeButtonMarkup()}</div>
        <div class="auth-heading"><div class="eyebrow">YOUR SECURE CARE WORKSPACE</div><h2>${state.mode==='signup'?'Create your account':state.mode==='recovery'?'Reset your password':'Sign in to continue'}</h2><p>${state.mode==='recovery'?'Enter your account email address and we will send a secure password-reset link.':'Choose how you use Medimate. The same secure sign-in works across all account types.'}</p></div>
        ${state.mode==='recovery'?'':`<div class="role-grid">${Object.entries(roleMeta).map(([key,r])=>`<button type="button" class="role-choice ${selected===key?'active':''}" data-action="select-role" data-role="${key}"><span class="role-emoji">${uiIcon(r.emoji,29)}</span><strong>${r.label}</strong></button>`).join('')}</div>`}
        ${notice?`<div class="alert alert-info">${esc(notice)}</div>`:''}
        ${error?`<div class="alert alert-danger">${esc(error)}</div>`:''}
        <form id="auth-form">
          ${state.mode==='signup'?`<div class="field"><label>Full name</label><input name="full_name" autocomplete="name" placeholder="Enter your full name" required></div>`:''}
          <div class="field"><label>Email address</label><input name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Enter your email address" required></div>
          ${state.mode==='recovery'?'':`<div class="field"><label>Password</label><input name="password" type="password" autocomplete="current-password" placeholder="Enter your password" minlength="8" required></div>`}
          ${state.mode==='signup'?`<div class="field"><small>By creating an account, you agree to use Medimate for medication organisation and communication. It is not an emergency or diagnostic service.</small></div>`:state.mode==='signin'?`<div style="display:flex;justify-content:flex-end;margin:-3px 0 12px"><button class="text-link" type="button" data-action="forgot-password">Forgot password?</button></div>`:`<div class="field"><small>The reset link expires for security. Check your spam folder too.</small></div>`}
          <div class="auth-actions"><button class="btn btn-primary" type="submit">${state.mode==='signup'?'Create account':state.mode==='recovery'?'Send reset link':'Sign in'} <span>→</span></button></div>
        </form>
        ${state.mode==='recovery'?'':`<div class="auth-separator">OR CONTINUE WITH</div><button class="btn btn-outline" style="width:100%" type="button" data-action="google-signin"><span class="google-mark">G</span> Continue with Google</button>`}
        <p class="auth-switch">${state.mode==='signup'?'Already have an account?':state.mode==='recovery'?'Remembered your password?':'New to Medimate?'} <button class="text-link" data-action="${state.mode==='recovery'?'back-to-signin':'toggle-auth'}" type="button">${state.mode==='signup'?'Sign in':state.mode==='recovery'?'Back to sign in':'Create account'}</button></p>
        
      </div>
    </section>
  </main>`;
}

function renderPasswordReset(error=''){
 app.innerHTML=`<main class="auth-wrap"><section class="auth-brand"><img class="brand-logo" src="assets/medimate-logo.png" alt="Medimate"><div class="brand-copy"><div class="eyebrow" style="color:#9cebf0">ACCOUNT SECURITY</div><h1>Set a new password.</h1><p>Choose a strong password you have not used on another site.</p></div></section><section class="auth-panel"><div class="auth-card"><div class="auth-theme-row">${themeButtonMarkup()}</div><div class="auth-heading"><div class="eyebrow">PASSWORD RECOVERY</div><h2>Create a new password</h2><p>Use at least 8 characters. Re-enter it to confirm.</p></div>${error?`<div class="alert alert-danger">${esc(error)}</div>`:''}<form id="password-reset-form"><div class="field"><label>New password</label><input type="password" name="password" autocomplete="new-password" minlength="8" required></div><div class="field"><label>Confirm new password</label><input type="password" name="confirm_password" autocomplete="new-password" minlength="8" required></div><div class="auth-actions"><button class="btn btn-primary" type="submit">Update password</button></div></form></div></section></main>`;
}
async function createOrLoadProfile(user, preferredRole) {
  let {data:profile,error}=await supabase.from('profiles').select('*').eq('id',user.id).maybeSingle();
  if(error && !String(error.message||'').includes('0 rows')) console.warn('Profile read:',error.message);
  if(!profile){
    const role=preferredRole||user.user_metadata?.desired_role||'guardian';
    const payload={id:user.id,role,full_name:user.user_metadata?.full_name||user.user_metadata?.name||user.email?.split('@')[0]||'',email:user.email,account_status:'active'};
    const {error:insertError}=await supabase.from('profiles').insert(payload);
    if(insertError && insertError.code!=='23505') throw insertError;
    const result=await supabase.from('profiles').select('*').eq('id',user.id).single();
    if(result.error) throw result.error;
    profile=result.data;
  }
  const meta=user.user_metadata||{};
  const googleIdentity=user.identities?.find(identity=>identity.provider==='google')?.identity_data||{};
  const providerName=String(meta.full_name||meta.name||[meta.given_name,meta.family_name].filter(Boolean).join(' ')||
    googleIdentity.full_name||googleIdentity.name||[googleIdentity.given_name,googleIdentity.family_name].filter(Boolean).join(' ')||'').trim();
  const emailFallback=String(user.email||'').split('@')[0];
  if(providerName&&(!profile.full_name||profile.full_name===emailFallback||profile.full_name===user.email)){
    const {data:updatedProfile,error:updateError}=await supabase.from('profiles').update({full_name:providerName,email:user.email||profile.email}).eq('id',user.id).select('*').single();
    if(!updateError&&updatedProfile)profile=updatedProfile;else if(updateError)console.warn('Provider name sync:',updateError.message);
  }else if(user.email&&profile.email!==user.email){
    const {data:updatedProfile,error:updateError}=await supabase.from('profiles').update({email:user.email}).eq('id',user.id).select('*').single();
    if(!updateError&&updatedProfile)profile=updatedProfile;
  }
  if(profile.role==='doctor'){
    const {data:dp,error:doctorProfileError}=await supabase.from('doctor_profiles').select('doctor_user_id').eq('doctor_user_id',user.id).maybeSingle();
    if(doctorProfileError)throw doctorProfileError;
    if(!dp){
      const {error:doctorInsertError}=await supabase.from('doctor_profiles').insert({doctor_user_id:user.id});
      if(doctorInsertError&&doctorInsertError.code!=='23505')throw doctorInsertError;
    }
  }
  return profile;
}

async function handleAuthSubmit(form) {
  const values=Object.fromEntries(new FormData(form).entries());
  const email=String(values.email||'').trim().toLowerCase(); const password=String(values.password||'');
  if(state.mode==='recovery'){
    const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname+'?recovery=1'});
    if(error)throw error;
    state.mode='signin';
    renderAuth('', 'If an account exists for that email, a password-reset link has been sent. Check your inbox and spam folder.');
    return;
  }
  if(state.mode==='signup'){
    const fullName=String(values.full_name||'').trim();
    if(!fullName){toast('Please enter your full name.','error');return;}
    const {data,error}=await supabase.auth.signUp({email,password,options:{data:{desired_role:state.role,full_name:fullName},emailRedirectTo:location.origin+location.pathname}});
    if(error) throw error;
    if(!data.session){renderAuth('',`A confirmation email has been sent to ${email}. Confirm your email, then sign in as ${roleMeta[state.role].label}.`);return;}
    state.user=data.user; state.profile=await createOrLoadProfile(data.user,state.role); state.role=state.profile.role; restoreRouteForRole(state.role); ensureExitGuard(); sessionStorage.removeItem('medimate_role'); await loadUserData(); renderShell();
  }else{
    const {data,error}=await supabase.auth.signInWithPassword({email,password});
    if(error) throw error;
    const profile=await createOrLoadProfile(data.user);
    // The authenticated profile is authoritative: the same credentials work from any browser/device.
    if(profile.account_status==='suspended'){await supabase.auth.signOut();throw new Error('This account is currently suspended. Please contact Medimate support.');}
    state.user=data.user;state.profile=profile;state.role=profile.role;restoreRouteForRole(state.role);ensureExitGuard();sessionStorage.removeItem('medimate_role');await loadUserData();renderShell();
  }
}

async function handleGoogle() {
  sessionStorage.setItem('medimate_role',state.role);
  const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});
  if(error) throw error;
}

async function init() {
  setTimeout(()=>$('#splash')?.classList.add('hide'),1400);
  try{
    const {data:{session}}=await supabase.auth.getSession();
    if(session?.user){
      if(new URL(location.href).searchParams.get('recovery')==='1'||/(?:^|[&#])type=recovery(?:&|$)/.test(location.hash)){
        state.user=session.user;state.passwordRecovery=true;renderPasswordReset();return;
      }
      const preferred=sessionStorage.getItem('medimate_role');
      let profile=await createOrLoadProfile(session.user,preferred);
      // Fresh Google OAuth users are created by Supabase without our role metadata.
      // Apply the role the user selected before redirect, but only while role_confirmed is false.
      if(preferred && profile.role_confirmed===false){
        const {error:roleError}=await supabase.rpc('complete_social_role',{p_role:preferred});
        if(roleError) throw roleError;
        profile=await createOrLoadProfile(session.user);
      }
      // Existing Google accounts always use their saved role. The picker is only for a new social account.
      state.user=session.user;state.profile=profile;state.role=profile.role;restoreRouteForRole(state.role);ensureExitGuard();
      if(state.profile.account_status==='suspended'){await supabase.auth.signOut();renderAuth('This account is suspended.');return;}
      sessionStorage.removeItem('medimate_role');await loadUserData();renderShell();return;
    }
  }catch(e){console.error(e);renderAuth(e.message||'Unable to load your account.');return;}
  renderAuth();
}

async function queryTable(table, columns='*', configure=q=>q) {
  try {
    let query=supabase.from(table).select(columns);
    if(typeof configure==='function'){
      const configured=configure(query);
      if(configured)query=configured;
    }
    const response=await query;
    if(!response||typeof response!=='object'){
      throw new Error('Supabase returned no response object.');
    }
    const {data,error}=response;
    if(error)throw error;
    if(data==null)return [];
    return Array.isArray(data)?data:[data];
  }catch(error){
    console.error('Medimate data load failed ['+table+']:',error);
    if(!state.dataLoadErrors.includes(table))state.dataLoadErrors.push(table);
    return null;
  }
}

async function loadUserData() {
  if(state.demo) return true;
  const uid=state.user.id;
  const snapshot={
    patients:state.patients,medicines:state.medicines,schedules:state.schedules,
    devices:state.devices,prescriptions:state.prescriptions,logs:state.logs,scheduleItems:state.scheduleItems,
    messages:state.messages,notifications:state.notifications,profiles:state.profiles,
    doctorProfile:state.doctorProfile,doctorPatientLinks:state.doctorPatientLinks,notificationPreferences:state.notificationPreferences,
    slots:state.slots,deviceEvents:state.deviceEvents,selectedPatient:state.selectedPatient
  };
  state.dataLoadErrors=[];
  try{
    const loadedPatients=await queryTable('patient_profiles','*',q=>q.order('created_at',{ascending:false}));
    if(loadedPatients!==null)state.patients=loadedPatients;
    if(state.role==='patient')state.patients=state.patients.filter(p=>p.linked_user_id===uid);

    const ids=state.patients.map(p=>p.id);
    const byPatient=q=>ids.length?q.in('patient_id',ids):q.eq('patient_id','00000000-0000-0000-0000-000000000000');
    const keys=['medicines','medicines','devices','prescriptions','logs','messages','notifications','profiles','doctorPatientLinks'];
    const loaded=await Promise.all([
      queryTable('medicines','*',byPatient),
      queryTable('medication_schedules','*',q=>byPatient(q).order('scheduled_time')),
      queryTable('devices','*',byPatient),
      queryTable('prescriptions','*',q=>byPatient(q).order('prescription_date',{ascending:false})),
      queryTable('medication_logs','*',q=>byPatient(q).order('confirmed_at',{ascending:false}).limit(100)),
      queryTable('messages','*',q=>q.or(`sender_user_id.eq.${uid},recipient_user_id.eq.${uid}`).order('created_at')),
      queryTable('notifications','*',q=>q.order('created_at',{ascending:false}).limit(50)),
      queryTable('profiles','id,role,full_name'),
      queryTable('doctor_patient_links','doctor_user_id,patient_id,status',q=>q.eq('status','active'))
    ]);
    loaded.forEach((rows,index)=>{if(rows!==null)state[keys[index]]=rows;});
    const scheduleIds=state.schedules.map(row=>row.id);
    if(scheduleIds.length){const itemRows=await queryTable('medication_schedule_items','*',q=>q.in('schedule_id',scheduleIds));if(itemRows!==null)state.scheduleItems=itemRows;}else state.scheduleItems=[];

    if(state.role==='doctor'){
      const doctorRows=await queryTable('doctor_profiles','*',q=>q.eq('doctor_user_id',uid));
      if(doctorRows!==null)state.doctorProfile=doctorRows[0]||null;
    }else state.doctorProfile=null;

    const preferences=await queryTable('notification_preferences','*',q=>q.eq('user_id',uid));
    if(preferences!==null)state.notificationPreferences=preferences[0]||null;

    state.medicines=await Promise.all(state.medicines.map(async m=>{
      if(!m.image_path)return m;
      try {
        const result=await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).createSignedUrl(m.image_path,300);
        if(result?.error)console.warn('Medicine image URL could not be refreshed:',result.error.message);
        return {...m,image_url:result?.data?.signedUrl||null};
      } catch(error) {
        console.warn('Medicine image URL could not be refreshed:',error);
        return {...m,image_url:null};
      }
    }));

    const devIds=state.devices.map(d=>d.id);
    if(devIds.length){
      const slots=await queryTable('device_slots','*',q=>q.in('device_id',devIds).order('slot_number'));
      if(slots!==null)state.slots=slots;
    }else state.slots=[];

    if(state.role==='guardian'&&devIds.length){
      const events=await queryTable('device_events','*',q=>q.in('device_id',devIds).order('occurred_at',{ascending:false}).limit(30));
      if(events!==null)state.deviceEvents=events;
    }else state.deviceEvents=[];

    state.selectedPatient=state.patients.some(p=>p.id===state.selectedPatient)?state.selectedPatient:(state.patients[0]?.id||'');
  }catch(error){
    console.error('Medimate data loading stopped unexpectedly:',error);
    Object.assign(state,snapshot);
    if(!state.dataLoadErrors.includes('data processing'))state.dataLoadErrors.push('data processing');
  }
  return state.dataLoadErrors.length===0;
}

async function finishSavedMutation(message){
  const refreshed=await loadUserData();
  renderShell();
  const notice=refreshed?message:`${message} Some sections could not refresh. Your saved change is still stored; use Retry loading when your connection is stable.`;
  toast(notice,'success');
  return refreshed;
}

function renderShell() {
  const role=state.role;const nav=navMap[role]||navMap.guardian;
  if(!nav.some(n=>n[0]===state.page)) state.page='dashboard';
  const current=nav.find(n=>n[0]===state.page)||nav[0];
  const initial=(state.profile?.full_name||state.user?.email||'M')[0].toUpperCase();
  const unreadCount=state.notifications.filter(n=>!n.is_read).length;
  const joined=state.user?.created_at?new Date(state.user.created_at).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):'Not available';
  app.innerHTML=`
  <div class="app-shell ${state.menuOpen?'menu-open':''}">
    <button class="nav-scrim" type="button" data-action="close-nav" aria-label="Close navigation"></button>
    <aside class="sidebar">
      <div class="sidebar-brand"><img src="assets/medimate-logo.png" alt="Medimate"></div>
      <div class="side-caption">${esc(roleMeta[role]?.label||role)} workspace</div>
      <nav class="nav-list" id="app-nav">${nav.map(([id,icon,label])=>`<button class="nav-item ${state.page===id?'active':''}" data-action="navigate" data-page="${id}" aria-current="${state.page===id?'page':'false'}"><span class="nav-ico">${uiIcon(id,19)}</span><span>${label}</span></button>`).join('')}</nav>
      <div class="sidebar-bottom"><div class="sidebar-note"><strong>Medimate Care</strong>Medication plans, communication and device information in one place.</div><button class="nav-item sidebar-signout" type="button" data-action="sign-out"><span class="nav-ico">${uiIcon("logout",19)}</span><span>Sign out</span></button></div>
    </aside>
    <section class="main-column">
      <header class="topbar">
        <div class="topbar-left"><button class="mobile-menu-button btn-icon" type="button" data-action="toggle-nav" aria-label="Toggle navigation" aria-expanded="${state.menuOpen?'true':'false'}" aria-controls="app-nav"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button><img class="mobile-brand" src="assets/medimate-logo.png" alt="Medimate"><div class="page-context"><strong>${esc(current[2])}</strong><span>${role==='guardian'?'Care management workspace':role==='doctor'?'Clinical care workspace':'Your personal medicine space'}</span></div></div>
        <div class="topbar-right">${themeButtonMarkup()}
          ${state.demo?'<span class="demo-label">DEMO MODE</span>':''}
          <button class="btn-icon notification-trigger" type="button" title="Notifications" data-action="navigate" data-page="notifications" aria-label="Notifications, ${unreadCount} unread">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
            ${unreadCount?'<span class="notification-count">'+(unreadCount>99?'99+':unreadCount)+'</span>':''}
          </button>
          <div class="profile-menu-wrap">
            <button class="profile-pill profile-trigger" type="button" data-action="toggle-profile-menu" aria-expanded="${state.profileMenuOpen?'true':'false'}">
              <div class="avatar">${esc(initial)}</div><div class="user-copy"><strong>${esc(state.profile?.full_name||roleMeta[role].label)}</strong><span>${esc(roleMeta[role].label)}</span></div><span class="profile-chevron">⌄</span>
            </button>
            ${state.profileMenuOpen?'<div class="profile-popover"><div class="profile-popover-head"><div class="avatar">'+esc(initial)+'</div><div><strong>'+esc(state.profile?.full_name||roleMeta[role].label)+'</strong></div></div><div class="profile-popover-meta"><span>Account type</span><strong>'+esc(roleMeta[role].label)+'</strong><span>Member since</span><strong>'+esc(joined)+'</strong></div><button type="button" data-action="navigate" data-page="settings">Account settings <span>→</span></button></div>':''}
          </div>
        </div>
      </header>
      ${state.dataLoadErrors.length?`<div class="data-load-warning" role="status"><strong>Some saved information could not be loaded.</strong><span>Unavailable sections: ${state.dataLoadErrors.map(esc).join(", ")}. Your saved records are not deleted. Retry after checking your connection.</span><button class="btn btn-outline btn-small" type="button" data-action="retry-data-load">↻ Retry loading</button></div>`:""}<main class="content" id="page-content">${renderCurrentPage()}</main>
    </section>
    ${renderChatWidget()}
    ${renderQuickHelpWidget()}
  </div>`;
  syncDevicePolling();syncNotificationPolling();
  const chatThread=$('#chat-thread');if(chatThread)chatThread.scrollTop=chatThread.scrollHeight;
}

function head(title,description,action='') { return `<div class="page-head"><div><h1>${title}</h1><p>${description}</p></div>${action?`<div class="page-actions">${action}</div>`:''}</div>`; }
function pageTitle() { const v=(navMap[state.role]||[]).find(x=>x[0]===state.page);return v?.[2]||'Dashboard'; }
function renderCurrentPage() {
  switch(state.page){
    case 'dashboard':return state.role==='doctor'?renderDoctorDashboard():state.role==='patient'?renderPatientDashboard():renderGuardianDashboard();
    case 'patients':return state.role==='doctor'?renderDoctorPatients():renderPatients();
    case 'medicines':return renderMedicines();
    case 'schedule':return renderSchedule();
    case 'prescriptions':return renderPrescriptions();
    case 'device':return renderDevices();
    case 'history':return renderHistory();
    case 'notifications':return renderNotifications();
    case 'info':return renderInfo();
    case 'settings':return renderSettings();
    default:return renderGuardianDashboard();
  }
}

function renderDoctorPending(){
  const d=state.doctorProfile||{};
  const detailsSaved=Boolean(String(d.registration_number||'').trim()&&String(d.specialization||'').trim()&&String(d.workplace||'').trim());
  return `${head('Doctor workspace setup','Complete your professional profile to create your secure Doctor connection code.')}
  <div class="card doctor-onboarding-card">
    <div class="guide-art">${doctorIllustrationMarkup()}${pillMascotMarkup()}</div>
    <h3 style="color:var(--navy)">${detailsSaved?'Your Doctor profile is ready':'Set up your Doctor profile'}</h3>
    <p class="metric-note">${detailsSaved?'Your self-registration is complete. Share your invite code with a Guardian. Each patient is connected only when that Guardian enters your code.':'Enter your professional details to activate your workspace and generate a unique Doctor invite code.'}</p>
    <form data-form="save-doctor-profile" class="form-grid" style="margin-top:18px">
      <div class="field full"><label>Medical registration number *</label><input name="registration_number" value="${esc(d.registration_number||'')}" placeholder="SLMC / professional registration number" required></div>
      <div class="field"><label>Specialisation *</label><input name="specialization" value="${esc(d.specialization||'')}" placeholder="General Physician" required></div>
      <div class="field"><label>Hospital / workplace *</label><input name="workplace" value="${esc(d.workplace||'')}" placeholder="Hospital / clinic" required></div>
      <div class="form-actions field full"><button class="btn btn-primary">${detailsSaved?'Update profile':'Save profile & generate code'}</button></div>
    </form>
    ${d.invite_code?`<div class="doctor-code-panel"><span>YOUR DOCTOR INVITE CODE</span><strong>${esc(d.invite_code)}</strong><button class="btn btn-outline btn-small" data-action="copy-code" data-code="${esc(d.invite_code)}">Copy code</button><p>Ask the Guardian to enter this code on the relevant patient profile → Connect doctor.</p></div>`:''}
    <div class="alert alert-warning">This prototype supports Doctor self-registration. Credentials entered here have not been independently verified. Use fictional patient data for demonstrations; production access requires a formal credential-verification process.</div>
  </div>`;
}
function renderDoctorVerificationRequired(section){
  return `${head(section,'Complete your Doctor profile before using this section.')}
  <div class="card"><div style="font-size:36px">🩺</div><h3 style="color:var(--navy)">Finish Doctor profile setup</h3><p class="metric-note">Save your professional details in Profile & settings to generate your invite code. A Guardian must enter that code to grant access to a specific patient.</p><button class="btn btn-primary" type="button" data-action="navigate" data-page="settings">Open profile settings</button></div>`;
}

function renderGuardianDashboard(){
  const patient=activePatient();const id=patient?.id;const meds=state.medicines.filter(m=>m.patient_id===id&&m.is_active);const schedules=todaySchedules(id);const device=state.devices.find(d=>d.patient_id===id);
  const scheduleStatuses=schedules.map(s=>scheduleTodayStatus(s));
  const taken=scheduleStatuses.filter(status=>['taken','delayed'].includes(status)).length;const progress=schedules.length?Math.min(100,Math.round(taken/schedules.length*100)):0;
  const patientSelect=`<select id="dashboard-patient" class="field" style="width:auto;min-width:170px;margin:0;padding:9px 11px" data-action="patient-filter">${state.patients.map(p=>`<option value="${esc(p.id)}" ${p.id===id?'selected':''}>${esc(p.full_name)}</option>`).join('')}</select>`;
  return `${head(`Good ${new Date().getHours()<12?'morning':new Date().getHours()<17?'afternoon':'evening'}, ${esc((state.profile?.full_name||'Guardian').split(' ')[0])}!`,'Your patients and medication activity at a glance.',state.patients.length?patientSelect:'')}
  ${state.demo?'<div class="alert alert-warning">You are viewing fictional demo data. Sign up to save real patient information.</div>':''}
  ${!patient?`${noData('No patients added yet','Add a patient profile to start organising medicines and schedules.','👥')}<div style="margin-top:12px"><button class="btn btn-primary" data-action="navigate" data-page="patients">＋ Add your first patient</button></div>`:`
  <div class="banner"><div><div class="eyebrow">TODAY AT A GLANCE</div><h2>Your care overview</h2><p>Monitor ${esc(patient.full_name)}'s medicine routine, check device status and keep care details in one place.</p><button class="btn btn-primary btn-small" data-action="navigate" data-page="schedule">View medicine plan →</button></div><div class="banner-art">${doctorIllustrationMarkup()}</div></div>
  <div class="grid grid-4">
    <div class="card dashboard-shortcut" role="button" tabindex="0" data-action="navigate" data-page="patients" aria-label="Open My Patients"><div class="metric"><div><div class="metric-label">My patients</div><div class="metric-value">${state.patients.length}</div><div class="metric-note">Profiles you manage</div></div><div class="metric-icon blue">${uiIcon("patients",23)}</div></div></div>
    <div class="card dashboard-shortcut" role="button" tabindex="0" data-action="navigate" data-page="medicines" aria-label="Open Active Medicines"><div class="metric"><div><div class="metric-label">Active medicines</div><div class="metric-value">${meds.length}</div><div class="metric-note">For ${esc(patient.full_name.split(' ')[0])}</div></div><div class="metric-icon">${uiIcon("medicines",23)}</div></div></div>
    <div class="card dashboard-shortcut" role="button" tabindex="0" data-action="navigate" data-page="history" aria-label="Open medicine history"><div class="metric"><div><div class="metric-label">Today's confirmations</div><div class="metric-value">${taken}</div><div class="metric-note">${schedules.length} scheduled doses</div></div><div class="metric-icon green">${uiIcon("history",23)}</div></div></div>
    <div class="card dashboard-shortcut" role="button" tabindex="0" data-action="navigate" data-page="device" aria-label="Open dispenser"><div class="metric"><div><div class="metric-label">Dispenser</div><div class="metric-value" style="font-size:20px;margin-top:13px">${deviceDisplayStatus(device)==='online'?'Online':device?'Offline':'Not set'}</div><div class="metric-note">${device?esc(device.device_code):'Connect a device'}</div></div><div class="metric-icon amber">${uiIcon("device",23)}</div></div></div>
  </div>
  <div class="grid grid-2" style="margin-top:16px">
    <div class="card"><div class="card-head"><div><h3>Today's medication progress · ${esc(patient.full_name)}</h3><p>${taken} of ${schedules.length} scheduled doses confirmed</p></div><strong style="font-size:20px;color:var(--teal-dark)">${progress}%</strong></div><div class="progress"><span style="width:${progress}%"></span></div><div style="display:flex;justify-content:space-between;margin-top:9px;color:var(--muted);font-size:10px"><span>Confirmed</span><span>${Math.max(0,schedules.length-taken)} remaining / unconfirmed</span></div><div class="section-title"><h2>Upcoming schedules</h2><span>Today</span></div>${schedules.length?`<div class="list-stack">${schedules.slice(0,4).map(s=>`<div class="list-row"><div class="row-icon">${uiIcon("medicines",19)}</div><div class="row-copy"><strong>${scheduleMedicineLabel(s)}</strong><small>${fmtTime(s.scheduled_time)} · Slot ${s.slot_number||'—'}</small></div><div class="row-end">${statusBadge(scheduleTodayStatus(s))}</div></div>`).join('')}</div>`:noData('No schedule yet','Create a medication schedule to see reminders here.','📅')}</div>
    <div class="card"><div class="card-head"><div><h3>Smart dispenser</h3><p>Device connection and battery</p></div>${device?statusBadge(deviceDisplayStatus(device)):statusBadge('not connected')}</div>${device?`<div class="device-top"><div><strong style="font-size:13px">${esc(device.device_name)}</strong><small style="display:block;color:var(--muted);font-size:10px;margin-top:4px">${esc(device.device_code)}</small></div><div class="battery"><strong>${device.battery_percent??'—'}%</strong><div class="battery-bar"><span style="width:${Number(device.battery_percent||0)}%"></span></div></div></div><div class="section-title"><h2>Estimated battery runtime</h2><span>Approximate</span></div><div class="metric-value" style="font-size:24px">${device.battery_estimated_minutes?Math.floor(device.battery_estimated_minutes/60)+'h '+device.battery_estimated_minutes%60+'m':'Not available'}</div><p class="metric-note">Based on configured battery capacity and average current draw.</p><button class="btn btn-outline btn-small" style="margin-top:14px" data-action="navigate" data-page="device">Manage device →</button>`:noData('No dispenser connected','Add your Medimate device to configure its 21 compartments.','📟')}<div class="section-title"><h2>Quick actions</h2></div><div class="page-actions"><button class="btn btn-secondary btn-small" data-action="navigate" data-page="medicines">＋ Medicine</button><button class="btn btn-outline btn-small" data-action="navigate" data-page="prescriptions">Upload prescription</button></div></div>
  </div><div class="card dashboard-faq"><div class="card-head"><div><h3>Quick help</h3><p>Answers to common care questions</p></div>${uiIcon('info',20)}</div><details><summary>How do I add or update a medicine?</summary><p>Open Medicines, select Add medicine, and enter the exact prescription details. Select Edit on an existing record to update it.</p></details><details><summary>How do I connect a Doctor?</summary><p>Open My Patients, choose the patient, select Connect doctor, and enter the Doctor invite code.</p></details><details><summary>What does a dose confirmation mean?</summary><p>A recorded dispenser event shows a compartment interaction. It does not independently prove that the medicine was swallowed.</p></details><button type="button" class="btn btn-outline btn-small" data-action="navigate" data-page="info">Open full guide</button></div></div>`}`;
}

function renderPatientDashboard(){
 const patient=state.patients[0];
 if(!patient)return `${head('Welcome to Medimate','Connect your patient account to the profile created by your guardian.')}<div class="card"><h3>Join your care profile</h3><p style="color:var(--muted);font-size:12px">Ask your guardian for the patient linking code and enter it below.</p><form data-form="link-patient" class="form-grid"><div class="field full"><label>Patient link code</label><input name="code" placeholder="e.g. 8AF32B10" required></div><div class="form-actions field full"><button class="btn btn-primary">Connect my profile</button></div></form></div>`;
 const meds=state.medicines.filter(m=>m.patient_id===patient.id&&m.is_active),schedules=todaySchedules(patient.id);
 return `${head(`Hello, ${esc((patient.full_name||'there').split(' ')[0])} 👋`,'Here is your medicine plan for today.')}<div class="banner"><div><div class="eyebrow">YOUR MEDICATION PLAN</div><h2>Today’s schedule</h2><p>Follow the medicine timings shared by your guardian. Your guardian can help if you need assistance.</p></div><div class="banner-art">${patientIllustrationMarkup()}${pillMascotMarkup()}</div></div>
 <div class="grid grid-2"><div class="card dashboard-shortcut" role="button" tabindex="0" data-action="navigate" data-page="medicines" aria-label="View active medicines"><div class="metric"><div><div class="metric-label">Active medicines</div><div class="metric-value">${meds.length}</div><div class="metric-note">In your medicine plan</div></div><div class="metric-icon">${uiIcon('medicines',23)}</div></div></div><div class="card dashboard-shortcut" role="button" tabindex="0" data-action="navigate" data-page="schedule" aria-label="View today reminders"><div class="metric"><div><div class="metric-label">Today's reminders</div><div class="metric-value">${schedules.length}</div><div class="metric-note">Scheduled doses</div></div><div class="metric-icon blue">${uiIcon("schedule",23)}</div></div></div></div>
 <div class="section-title"><h2>Today's medicine schedule</h2><span>Follow your prescribed instructions</span></div>
 ${schedules.length?`<div class="list-stack">${schedules.map(item=>`<div class="list-row"><div class="row-icon">${uiIcon("medicines",19)}</div><div class="row-copy"><strong>${scheduleMedicineLabel(item)}</strong><small>${fmtTime(item.scheduled_time)} · ${state.scheduleItems.filter(row=>row.schedule_id===item.id).length||1} medicine(s) in this dose</small></div>${statusBadge(scheduleTodayStatus(item))}</div>`).join('')}</div>`:noData('No medicine schedule yet','Your guardian will add your medicines and timings here.','📅')}
 <div class="alert alert-info" style="margin-top:16px">This view is read-only. Your guardian manages patient details, prescriptions, medicine schedules and the smart dispenser.</div>`;
}

function renderDoctorDashboard(){
  const doctorCode=state.doctorProfile?.invite_code||'';
  const accessPanel=doctorCode
    ? `<div class="doctor-code-panel"><span>YOUR DOCTOR INVITE CODE</span><strong>${esc(doctorCode)}</strong><button class="btn btn-outline btn-small" data-action="copy-code" data-code="${esc(doctorCode)}">Copy code</button><p>Share this with a Guardian. Their code entry links you only to the selected patient.</p></div>`
    : `<div class="doctor-code-panel"><span>DOCTOR CONNECTION</span><strong>Profile setup required</strong><p>Complete your professional profile in Settings to generate your invite code.</p><button class="btn btn-primary btn-small" data-action="navigate" data-page="settings">Complete profile</button></div>`;
  return `${head(`Welcome, ${esc(state.profile?.full_name||'Doctor')}`,'Your connected-care workspace. Patient information appears only after a Guardian shares access.')}
  <div class="banner"><div><div class="eyebrow">CLINICAL OVERVIEW</div><h2>Your connected patients</h2><p>Review the patients who have shared access with you, manage medicine records and communicate through private one-to-one conversations.</p><button class="btn btn-primary btn-small" data-action="navigate" data-page="patients">View connected patients →</button></div><div class="banner-art">${guardianIllustrationMarkup()}</div></div>
  ${accessPanel}
  <div class="grid grid-3"><div class="card"><div class="metric"><div><div class="metric-label">Connected patients</div><div class="metric-value">${state.patients.length}</div><div class="metric-note">Guardian-authorised access</div></div><div class="metric-icon blue">${uiIcon("patients",23)}</div></div></div><div class="card"><div class="metric"><div><div class="metric-label">Prescription records</div><div class="metric-value">${state.prescriptions.length}</div><div class="metric-note">Across linked patients</div></div><div class="metric-icon">${uiIcon("prescriptions",23)}</div></div></div><div class="card"><div class="metric"><div><div class="metric-label">Messages</div><div class="metric-value">${state.messages.length}</div><div class="metric-note">Private conversations</div></div><div class="metric-icon green">${uiIcon("notifications",23)}</div></div></div></div>
  <div class="section-title"><h2>Connected patients</h2><button class="btn btn-outline btn-small" data-action="navigate" data-page="patients">View all →</button></div>${state.patients.length?`<div class="grid grid-2">${state.patients.slice(0,4).map(p=>patientCard(p,true)).join('')}</div>`:noData('No patients connected','Share your Doctor invite code with the patient’s Guardian. The Guardian connects your account to each patient individually.','🩺')}`;


}
function renderDoctorPatients(){
  return `${head('Connected patients','Review records only for patients whose Guardians have entered your Doctor invite code.')}
  ${state.patients.length?`<div class="grid grid-2">${state.patients.map(p=>{
    const meds=state.medicines.filter(m=>m.patient_id===p.id&&m.is_active);
    const rxs=state.prescriptions.filter(r=>r.patient_id===p.id).sort((a,b)=>String(b.prescription_date||'').localeCompare(String(a.prescription_date||'')));
    return `<div class="card"><div class="patient-card"><div class="patient-avatar patient-avatar-premium">${patientAvatarEmoji(p)}</div><div class="patient-card-copy"><h3>${esc(p.full_name)}</h3><p>${p.date_of_birth?fmtDate(p.date_of_birth)+' · ':''}${esc(p.gender||'Patient')} · ${esc(p.phone||'No phone')}</p><div class="patient-meta"><span class="tag">${meds.length} active medicines</span></div></div></div><div class="section-title"><h2>Current medicines</h2><span>${meds.length} records</span></div>${meds.length?`<div class="list-stack">${meds.slice(0,4).map(m=>`<div class="list-row"><div class="row-icon">${uiIcon("medicines",19)}</div><div class="row-copy"><strong>${esc(m.name)} · ${esc(m.strength||'')}</strong><small>${esc(m.dose_amount)} ${esc(m.dose_unit)} · ${esc(m.route||'Oral')}</small></div><div><button class="btn btn-outline btn-small" data-action="edit-medicine" data-id="${esc(m.id)}">Update</button></div></div>`).join('')}</div>`:noData('No medicines recorded','No active medicine records have been shared.','💊')}<div class="section-title"><h2>Latest prescription</h2><span>${rxs.length?fmtDate(rxs[0].prescription_date):'No records'}</span></div>${rxs[0]?`<p class="metric-note">${esc(rxs[0].doctor_name||'Doctor not specified')} · ${esc(rxs[0].clinic_name||'')}</p><p class="metric-note">${esc(rxs[0].notes||rxs[0].file_name||'Prescription recorded')}</p>`:noData('No prescription history','Add a prescription record when required.','📋')}<div class="form-actions" style="justify-content:flex-start"><button class="btn btn-outline btn-small" data-action="select-patient" data-id="${esc(p.id)}" data-page="prescriptions">View prescriptions</button><button class="btn btn-secondary btn-small" data-action="open-modal" data-modal="medicine" data-patient="${esc(p.id)}">＋ Add medicine record</button></div></div>`;
  }).join('')}</div>`:noData('No patients connected','Ask the patient’s Guardian to connect your Doctor account with the invite code shown on your dashboard.','🩺')}
  <div class="alert alert-info">Doctor access is limited to patients individually authorised by their Guardian. Prescription updates must reflect the responsible clinician’s instructions; Medimate does not independently prescribe or calculate doses.</div>`;
}

function patientAvatarEmoji(p){const age=p.date_of_birth?Math.floor((Date.now()-new Date(p.date_of_birth).getTime())/31557600000):null;const female=String(p.gender||'').toLowerCase()==='female';if(age!==null&&age>=60)return female?'👵':'👴';if(age!==null&&age<18)return female?'👧':'👦';return female?'👩':'👨';}
function patientCard(p,doctor=false){const medCount=state.medicines.filter(m=>m.patient_id===p.id).length;return `<div class="card"><div class="patient-card"><div class="patient-avatar patient-avatar-premium">${patientAvatarEmoji(p)}</div><div class="patient-card-copy"><h3>${esc(p.full_name)}</h3><p>${p.date_of_birth?fmtDate(p.date_of_birth)+' · ':''}${esc(p.gender||'Patient')}</p><div class="patient-meta"><span class="tag">${medCount} medicines</span><span class="tag">${esc(p.phone||'No phone')}</span></div></div></div><div class="form-actions" style="justify-content:flex-start"><button class="btn btn-outline btn-small" data-action="select-patient" data-id="${esc(p.id)}" data-page="${doctor?'patients':'medicines'}">View details →</button></div></div>`;}

function patientOptions(selected=''){return state.patients.map(p=>`<option value="${esc(p.id)}" ${p.id===selected?'selected':''}>${esc(p.full_name)}</option>`).join('');}
function renderPatients(){
  if(state.role!=='guardian') return noData('Patient profiles are managed by Guardians','This account has read-only access to its own linked patient profile.','👥');
  const add=`<button class="btn btn-primary btn-small" data-action="open-modal" data-modal="patient">＋ Add patient</button>`;
  return `${head('My patients','Create patient profiles, organise medicines and connect the care team.',add)}
  ${state.patients.length?`<div class="grid grid-2">${state.patients.map(p=>{
    const linkedDoctors=state.doctorPatientLinks.filter(link=>link.patient_id===p.id&&link.status==='active');
    const doctorNames=linkedDoctors.map(link=>state.profiles.find(profile=>profile.id===link.doctor_user_id)?.full_name).filter(Boolean);
    return `${patientCard(p)}<div class="card patient-tools-card"><div class="card-head"><div><h3>Patient link code</h3><p>One-time code for the Patient account</p></div><button class="btn btn-outline btn-small" data-action="copy-code" data-code="${esc(p.link_code||'')}" ${p.link_code?'':'disabled'}>Copy</button></div><div class="code-display">${esc(p.link_code||'Already linked')}</div><div class="doctor-linked-summary">${doctorNames.length?'<strong>Connected Doctor(s)</strong><p>'+doctorNames.map(esc).join(', ')+'</p>':'<strong>No Doctor linked yet</strong><p>Enter the invite code shared by the Doctor to grant access to this patient.</p>'}</div><div class="form-actions" style="justify-content:flex-start"><button class="btn btn-outline btn-small" data-action="edit-patient" data-id="${esc(p.id)}">Edit details</button><button class="btn btn-secondary btn-small" data-action="link-doctor" data-id="${esc(p.id)}">＋ Connect doctor</button></div></div>`;
  }).join('')}</div>`:noData('No patient profiles yet','Add your first patient, then add each medicine and build its individual dispenser schedule.','👥')}
  <div class="alert alert-info" style="margin-top:15px">Patient link codes are single-use. A Doctor invite code can be reused for multiple patients, but each patient is linked only after the Guardian explicitly enters it.</div>`;
}

function renderMedicines(){
  const action=state.role==='guardian'?`<button class="btn btn-primary btn-small" data-action="open-modal" data-modal="medicine">＋ Add medicine</button>`:'';
  const chosen=state.selectedPatient||state.patients[0]?.id;
  const items=state.medicines.filter(m=>m.patient_id===chosen);
  return `${head(state.role==='doctor'?'Medicine Records':state.role==='patient'?'My Medicines':'Medicines',state.role==='guardian'?'Manage medicines and prescribed doses.':'Review the medicines shared by your Guardian.',action)}${state.patients.length>1?`<div class="field" style="max-width:280px"><label>Select patient</label><select id="medicine-patient" data-action="patient-filter">${patientOptions(chosen)}</select></div>`:''}
  ${items.length?`<div class="grid grid-2">${items.map(m=>`<div class="card"><div class="card-head"><div><h3>${m.image_url?`<img class="medicine-thumb" src="${esc(m.image_url)}" alt="" loading="lazy">`:uiIcon('medicines',20)} ${esc(m.name)}</h3><p>${esc(m.strength||'Strength not specified')} · ${esc(m.dosage_form||m.dose_unit||'Medicine')}</p></div>${statusBadge(m.is_active?'active':'inactive')}</div><div class="grid grid-2" style="gap:8px"><div class="tag">Dose: ${esc(m.dose_amount)} ${esc(m.dose_unit)}</div><div class="tag">Route: ${esc(m.route||'Oral')}</div><div class="tag">Start: ${fmtDate(m.start_date)}</div><div class="tag">End: ${fmtDate(m.end_date)}</div></div>${m.instructions?`<p style="font-size:10px;color:var(--muted);margin:12px 0 0">${esc(m.instructions)}</p>`:''}${state.role==='guardian'?`<div class="form-actions"><button class="btn btn-outline btn-small" data-action="edit-medicine" data-id="${esc(m.id)}">Edit</button><button class="btn btn-danger btn-small" data-action="delete-medicine" data-id="${esc(m.id)}">Remove</button></div>`:'<div class="metric-note" style="margin-top:12px">Read-only medication record. Contact the Guardian to request a change.</div>'}</div>`).join('')}</div>`:noData('No medicines added','Add a medicine from the latest prescription and then create its schedule.','💊')}`;
}

function scheduleMedicineLabel(schedule){
 const items=state.scheduleItems.filter(item=>item.schedule_id===schedule.id);
 if(!items.length)return esc(medicineName(schedule.medicine_id));
 return items.map(item=>{const medicine=state.medicines.find(m=>m.id===item.medicine_id);return '<span class="dose-summary-chip">'+esc(medicine?.name||'Medicine')+' <small>'+esc(item.dose_amount)+' '+esc(item.dose_unit)+'</small></span>';}).join('');
}
function renderSchedule(){
 const patient=activePatient(),guardian=state.role==='guardian';
 const schedules=state.schedules.filter(s=>!patient||s.patient_id===patient.id).sort((a,b)=>String(a.scheduled_time).localeCompare(String(b.scheduled_time)));
 const add=guardian?'<button class="btn btn-primary btn-small" data-action="open-modal" data-modal="schedule">＋ Add schedule</button>':'';
 const rows=schedules.map(item=>`<tr><td><strong>${fmtTime(item.scheduled_time)}</strong></td><td><div class="dose-summary-list">${scheduleMedicineLabel(item)}</div></td><td>${state.scheduleItems.some(row=>row.schedule_id===item.id)?state.scheduleItems.filter(row=>row.schedule_id===item.id).length+' medicine(s)':'1 medicine'}</td>${guardian?`<td>${item.slot_number||'—'}</td>`:''}<td>${(item.days_of_week||[]).map(day=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][day]).join(', ')}</td><td>${statusBadge(item.is_active?'active':'inactive')}</td>${guardian?`<td><div class="form-actions"><button class="btn btn-outline btn-small" data-action="edit-schedule" data-id="${esc(item.id)}">Edit</button><button class="btn btn-${item.is_active?'danger':'secondary'} btn-small" data-action="toggle-schedule" data-id="${esc(item.id)}" data-active="${item.is_active?'true':'false'}">${item.is_active?'Pause':'Activate'}</button></div></td>`:''}</tr>`).join('');
 return `${head(guardian?'Medication schedule':state.role==='doctor'?'Patient medicine schedule':'My medicine schedule',guardian?'Set medicine times and assign each weekly dose to a dispenser compartment.':state.role==='doctor'?'Review the schedule shared by the patient’s Guardian. Physical dispenser slots remain Guardian-managed.':'View the medicine timings shared by your guardian.',add)}
 ${(guardian||state.role==='doctor')&&state.patients.length>1?`<div class="field" style="max-width:280px"><label>Select patient</label><select id="schedule-patient" data-action="patient-filter">${patientOptions(patient?.id)}</select></div>`:''}
 ${schedules.length?`<div class="card"><div class="card-head"><div><h3>Weekly plan</h3><p>Each schedule has a weekday and time.</p></div><span class="tag">${schedules.length} schedules</span></div><div class="table-wrap"><table><thead><tr><th>Time</th><th>Medicine(s) in this dose</th><th>Items</th>${guardian?'<th>Slot</th>':''}<th>Day</th><th>Status</th>${guardian?'<th>Manage</th>':''}</tr></thead><tbody>${rows}</tbody></table></div></div>`:noData('No schedules created',guardian?'Add a schedule, choose a weekday and time, then assign a free slot if the dispenser is connected.':'Your guardian will add the medicine timings here.','📅')}
 ${guardian?`<div class="section-title"><h2>Dispenser compartment map</h2><span>21 physical slots · one weekly dose per slot</span></div>${renderSlotMap(patient?.id)}<div class="alert alert-warning">The 21-slot arrangement assumes one physical compartment represents one scheduled dose for one weekday. Confirm the mechanical loading/indexing convention before using real medicines.</div>`:''}`;
}

function renderSlotMap(patientId){const device=state.devices.find(d=>d.patient_id===patientId);if(!device)return noData('No device assigned','Add a dispenser in Device Management before assigning slots.','📟');const slots=state.slots.filter(s=>s.device_id===device.id).sort((a,b)=>a.slot_number-b.slot_number);return `<div class="card"><div class="card-head"><div><h3>${esc(device.device_name)}</h3><p>${esc(device.device_code)} · 21 compartments</p></div>${statusBadge(deviceDisplayStatus(device))}</div><div class="slot-grid">${Array.from({length:21},(_,i)=>{const n=i+1;const s=slots.find(x=>x.slot_number===n);const med=state.medicines.find(m=>m.id===s?.medicine_id);const scheduled=state.schedules.find(row=>row.id===s?.schedule_id);return `<div class="slot"><strong>${String(n).padStart(2,'0')}</strong><small>${scheduled?scheduleMedicineLabel(scheduled):esc(med?.name||'Empty')}</small></div>`}).join('')}</div></div>`;}

function renderPrescriptions(){
  const patient=activePatient();const rxs=state.prescriptions.filter(r=>!patient||r.patient_id===patient.id);
  const action=state.role==='guardian'?`<button class="btn btn-primary btn-small" data-action="open-modal" data-modal="prescription">＋ Add prescription</button>`:'';
  return `${head('Prescription records','Review patient prescription records and attached documents.',action+reportAction())}${state.patients.length>1?`<div class="field" style="max-width:280px"><label>Select patient</label><select data-action="patient-filter" id="rx-patient">${patientOptions(patient?.id)}</select></div>`:''}
  ${rxs.length?`<div class="list-stack">${rxs.map(r=>`<div class="list-row"><div class="row-icon">${uiIcon('prescriptions',20)}</div><div class="row-copy"><strong>${esc(r.doctor_name||'Doctor not specified')}</strong><small>${esc(r.clinic_name||'Clinic not specified')} · ${fmtDate(r.prescription_date)} · ${esc(r.file_name||'No file attached')}</small>${r.notes?`<small>${esc(r.notes)}</small>`:''}</div><div class="row-end">${r.file_path?`<button class="btn btn-outline btn-small" data-action="open-prescription" data-path="${esc(r.file_path)}">View</button>`:statusBadge('record')}${state.role==='guardian'?`<button class="btn btn-outline btn-small" data-action="edit-prescription" data-id="${esc(r.id)}">Edit</button><button class="btn btn-danger btn-small" data-action="delete-prescription" data-id="${esc(r.id)}">Delete</button>`:''}</div></div>`).join('')}</div>`:noData('No prescriptions uploaded','Upload a prescription photo or PDF. Verify the medicine and dose before adding it to the active schedule.','📋')}
  <div class="alert alert-info">Uploaded prescriptions are stored in a private bucket. Only linked patients, guardians and authorised doctors can access them.</div>`;
}

function renderDevices(){
  if(state.role!=='guardian')return noData('Device controls are available to guardians only','Ask the linked guardian to manage and connect the smart dispenser.','📟');
  const patient=activePatient();const devices=state.devices.filter(d=>!patient||d.patient_id===patient.id);
  const events=state.deviceEvents.filter(e=>devices.some(d=>d.id===e.device_id));
  const add='<button class="btn btn-primary btn-small" data-action="open-modal" data-modal="device">＋ Add device</button>';
  const eventRows=events.map(e=>`<tr><td>${dateTime(e.occurred_at)}</td><td>${esc(String(e.event_type||'event').replaceAll('_',' '))}</td><td>${e.slot_number||'—'}</td><td>${e.battery_percent!=null?esc(e.battery_percent)+'%':'—'}</td><td>${esc(e.payload?.wifi_rssi_dbm!=null?e.payload.wifi_rssi_dbm+' dBm':'—')}</td></tr>`).join('');
  return `${head('Smart dispenser','Connect the ESP32, map its 21 slots and monitor its connection and battery.',add)}
  ${state.patients.length>1?`<div class="field" style="max-width:280px"><label>Select patient</label><select data-action="patient-filter">${patientOptions(patient?.id)}</select></div>`:''}
  ${devices.length?`<div class="form-actions" style="justify-content:space-between;margin-bottom:12px"><span class="tag">Auto refresh every 30 seconds while this page is open</span><button class="btn btn-outline btn-small" data-action="refresh-devices">↻ Refresh now</button></div><div class="grid grid-2">${devices.map(d=>`<div class="card"><div class="card-head"><div><h3>▣ ${esc(d.device_name)}</h3><p>${esc(d.device_code)} · ${esc(patientName(d.patient_id))}</p></div>${statusBadge(deviceDisplayStatus(d))}</div><div class="device-top"><div><div class="metric-label">Battery level</div><div class="metric-value" style="font-size:26px">${d.battery_percent??'—'}%</div></div><div class="battery-bar" style="width:120px"><span style="width:${Math.max(0,Math.min(100,Number(d.battery_percent)||0))}%"></span></div></div><div class="grid grid-2" style="margin-top:14px;gap:8px"><div class="tag">Voltage: ${d.battery_voltage!=null?esc(d.battery_voltage)+' V':'—'}</div><div class="tag">Firmware: ${esc(d.firmware_version||'Not reported')}</div><div class="tag">Last heartbeat: ${dateTime(d.last_seen_at)}</div><div class="tag">Last schedule sync: ${dateTime(d.last_sync_at)}</div><div class="tag">Schedule status: ${state.schedules.some(item=>item.device_id===d.id&&new Date(item.updated_at||item.created_at||0).getTime()>new Date(d.last_sync_at||0).getTime())?'Pending device sync':d.last_sync_at?'Synced':'Waiting for first sync'}</div><div class="tag">Estimated battery: ${d.battery_estimated_minutes!=null?`${Math.floor(d.battery_estimated_minutes/60)}h ${d.battery_estimated_minutes%60}m`:'Not calculated'}</div></div><p class="metric-note">Online means an authenticated heartbeat or schedule request was received within 5 minutes. A stale device is shown as offline. Battery runtime is an estimate.</p><div class="form-actions"><button class="btn btn-primary btn-small" data-action="provision-device" data-id="${esc(d.id)}">Set up / replace ESP32 key</button><button class="btn btn-secondary btn-small" data-action="configure-slots" data-id="${esc(d.id)}">View 21 slots</button></div></div>`).join('')}</div>`:noData('No dispenser registered','Register a dispenser for this patient. Medimate will automatically create its 21 empty slot records.','📟')}
  <div class="section-title"><h2>Connect your ESP32</h2><span>Wi-Fi + outbound HTTPS</span></div><div class="card"><div class="card-head"><h3>Simple setup</h3><a href="https://github.com/medimateLK/Medimate-LK/blob/main/firmware/README_ESP32_SETUP.md" target="_blank" rel="noopener">Open setup guide ↗</a></div><ol class="device-steps"><li>Register the dispenser using the unique device code printed on its label.</li><li>Tap <strong>Set up / replace ESP32 key</strong> and copy the generated setup details. The secret is shown once.</li><li>Connect your phone to the ESP32 setup Wi-Fi. Open the local setup page and enter home Wi-Fi plus the copied device details.</li><li>Keep the ESP32 powered. A valid schedule response or heartbeat should change the status to Online.</li></ol><p class="metric-note">No fixed local IP address or router port forwarding is required. The ESP32 makes an outbound HTTPS connection to Medimate. The local setup Wi-Fi is only for commissioning.</p></div>
  <div class="section-title"><h2>Recent device events</h2><span>Latest 30 records</span></div><div class="card">${eventRows?`<div class="table-wrap"><table><thead><tr><th>Time</th><th>Event</th><th>Slot</th><th>Battery</th><th>Wi-Fi</th></tr></thead><tbody>${eventRows}</tbody></table></div>`:`<div class="empty"><div class="empty-icon">▣</div><strong>No device events yet</strong><p>Heartbeat, schedule sync, button press, compartment sensor and fault events will appear here when the ESP32 sends them.</p></div>`}<p class="metric-note">A button press is only an action request. Medication history is updated only after the device reports a sensor-confirmed compartment opening. Neither event proves that medicine was swallowed.</p></div>`;
}


function reportAction(){return state.role==='guardian'||state.role==='doctor'?'<button type="button" class="btn btn-outline btn-small" data-action="download-report">'+uiIcon('prescriptions',16)+' Download PDF report</button>':'';}
async function downloadCareReport(){
 if(!['guardian','doctor'].includes(state.role))throw new Error('Reports are available to Guardians and Doctors.');
 const patient=activePatient();if(!patient)throw new Error('Select a connected patient before generating a report.');
 if(!state.demo){const fresh=await loadUserData();if(!fresh)throw new Error('Report data could not be fully refreshed. Retry when your connection is stable.');}
 const {jsPDF}=await import('https://cdn.jsdelivr.net/npm/jspdf@2.5.2/+esm');
 const doc=new jsPDF({unit:'mm',format:'a4'}),pageW=210;
 let y=21;const left=18,right=192;
 const line=(txt,size=10,bold=false,color=[35,65,79])=>{
  doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color);
  const lines=doc.splitTextToSize(String(txt||'—'),right-left);for(const piece of lines){if(y>271){doc.addPage();y=20;}doc.text(piece,left,y);y+=size*.47+2;}};
 const section=(name)=>{y+=5;if(y>265){doc.addPage();y=20;}doc.setDrawColor(215,230,232);doc.line(left,y-4,right,y-4);line(name,12,true,[12,110,115]);y+=2;};
 doc.setFillColor(16,84,100);doc.rect(0,0,pageW,11,'F');
 line('MEDIMATE  |  PATIENT CARE REPORT',17,true,[15,75,88]);y+=1;
 line('Patient: '+patient.full_name,11,true);
 line('Prepared for: '+(state.profile?.full_name||state.role)+' ('+state.role+')');
 line('Generated: '+new Date().toLocaleString());line('Source: Medimate saved records. Not a clinical diagnosis or proof of ingestion.',9,false,[99,117,129]);
 section('ACTIVE MEDICATIONS');
 const medicines=state.medicines.filter(m=>m.patient_id===patient.id&&m.is_active!==false);
 if(!medicines.length)line('No active medicine records found.');
 medicines.forEach((m,i)=>{line((i+1)+'. '+m.name+'  '+(m.strength||''),10,true);line('Dose: '+(m.dose_amount??'Not recorded')+' '+(m.dose_unit||'')+'  |  Route: '+(m.route||'Not recorded'),9);if(m.instructions)line('Instructions: '+m.instructions,9);});
 section('SCHEDULES');
 const schedules=state.schedules.filter(x=>x.patient_id===patient.id&&x.is_active!==false);
 if(!schedules.length)line('No active schedules found.');
 schedules.forEach((sc,i)=>line((i+1)+'. '+(state.medicines.find(m=>m.id===sc.medicine_id)?.name||'Medicine record')+' | '+(sc.scheduled_time||'Time not recorded')+' | '+(sc.days_of_week||[]).map(d=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d]).join(', '),9));
 section('RECORDED DOSE HISTORY');
 const logs=state.logs.filter(l=>l.patient_id===patient.id).sort((a,b)=>new Date(b.confirmed_at||b.created_at)-new Date(a.confirmed_at||a.created_at));
 const confirmed=logs.filter(l=>['taken','delayed'].includes(l.status)).length;
 const missed=logs.filter(l=>l.status==='missed').length;
 line('Recorded events: '+logs.length+'  |  Confirmed: '+confirmed+'  |  Marked missed: '+missed,10,true);
 if(!logs.length)line('No recorded dose events. No adherence rate can be determined.');
 logs.slice(0,100).forEach(l=>line((l.scheduled_for||l.confirmed_at||l.created_at||'Unknown time')+'  |  '+(l.status||'unknown')+'  |  '+(l.confirmation_source||'source unknown'),8));
 section('IMPORTANT NOTES');
 line('This report includes saved records only. Missing records do not establish that a dose was missed. A dispenser sensor event does not verify that medication was swallowed.',9);
 const pages=doc.getNumberOfPages();for(let p=1;p<=pages;p++){doc.setPage(p);doc.setFontSize(8);doc.setTextColor(130,143,151);doc.text('Medimate LK  |  Page '+p+' of '+pages,192,289,{align:'right'});}
 const filename='medimate-report-'+String(patient.full_name||'patient').toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-'+new Date().toISOString().slice(0,10)+'.pdf';
 doc.save(filename);
}

function renderHistory(){
  const patient=activePatient();const rows=state.logs.filter(l=>!patient||l.patient_id===patient.id).sort((a,b)=>new Date(b.confirmed_at||b.created_at)-new Date(a.confirmed_at||a.created_at));
  return `${head('Medicine history','Review confirmed doses, missed doses and device activity.',reportAction())}${rows.length?`<div class="card"><div class="card-head"><div><h3>Recent medication activity</h3><p>Compartment sensor confirmations and guardian records</p></div><span class="tag">${rows.length} records</span></div><div class="table-wrap"><table><thead><tr><th>Medicine</th><th>Date & time</th><th>Slot</th><th>Status</th><th>Confirmation</th></tr></thead><tbody>${rows.map(l=>`<tr><td>${l.schedule_id?scheduleMedicineLabel(state.schedules.find(row=>row.id===l.schedule_id)||{id:l.schedule_id,medicine_id:l.medicine_id}):esc(medicineName(l.medicine_id))}</td><td>${dateTime(l.confirmed_at||l.created_at)}</td><td>${l.slot_number||'—'}</td><td>${statusBadge(l.status)}</td><td>${esc((l.confirmation_source||'manual').replaceAll('_',' '))}</td></tr>`).join('')}</tbody></table></div><p class="metric-note">A device-sensor confirmation records that the compartment-open sensor detected access. It cannot verify swallowing.</p></div>`:noData('No medication history yet','Once a compartment sensor confirms an opening or a guardian records a dose, it will appear here.','🕘')}`;
}

function contactOptions(patientId){
  const ids=new Set();
  if(!patientId)return [];
  const patient=state.patients.find(p=>p.id===patientId);
  const linkedDoctors=state.doctorPatientLinks.filter(link=>link.patient_id===patientId&&link.status==='active').map(link=>link.doctor_user_id);
  linkedDoctors.forEach(id=>ids.add(id));
  if(state.role==='guardian'){if(patient?.linked_user_id)ids.add(patient.linked_user_id);}
  else if(state.role==='patient'){if(patient?.created_by)ids.add(patient.created_by);}
  else{if(patient?.created_by)ids.add(patient.created_by);if(patient?.linked_user_id)ids.add(patient.linked_user_id);}
  return state.profiles.filter(p=>ids.has(p.id)&&p.id!==state.user?.id);
}
function renderMessages(){
  const patient=activePatient();
  const contacts=contactOptions(patient?.id);
  const contact=contacts.find(p=>p.id===state.chatContactId)||contacts[0]||null;
  state.chatContactId=contact?.id||'';
  const rows=state.messages.filter(m=>m.patient_id===patient?.id&&contact&&
    ((m.sender_user_id===state.user?.id&&m.recipient_user_id===contact.id)||
     (m.sender_user_id===contact.id&&m.recipient_user_id===state.user?.id)))
    .sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  return `${head('Messages','Private one-to-one conversations with linked care contacts.')}
  ${!patient?noData('No patient context','Add or link a patient before sending care messages.','✉'):`<div class="card"><div class="card-head"><div><h3>${contact?'Chat with '+esc(contact.full_name||contact.role):'Care conversation'}</h3><p>${esc(patient.full_name)} · private one-to-one chat</p></div><span class="tag">🔒 Private</span></div>
  ${rows.length?`<div class="message-list">${rows.map(m=>`<div class="message ${m.sender_user_id===state.user?.id||state.demo&&m.sender_user_id==='demo-user'?'mine':''}">${esc(m.message_text)}<small>${esc(state.profiles.find(p=>p.id===m.sender_user_id)?.full_name||(m.sender_user_id===state.user?.id?'You':'Care team'))} · ${dateTime(m.created_at)}</small></div>`).join('')}</div>`:noData('No messages yet','Start a private conversation with the selected linked contact.','✉')}
  <form data-form="send-message" class="message-form"><input type="hidden" name="patient_id" value="${esc(patient.id)}"><input name="message_text" maxlength="5000" placeholder="Write a message…" required><select name="recipient_user_id" data-action="chat-contact-change" style="max-width:190px;border:1px solid var(--line);border-radius:10px;padding:8px;font-size:10px" required>${contacts.map(p=>`<option value="${esc(p.id)}" ${p.id===contact?.id?'selected':''}>${esc(p.full_name||p.role)} · ${esc(p.role)}</option>`).join('')}</select><button class="btn btn-primary btn-small" ${contacts.length?'':'disabled'}>Send</button></form>${!contacts.length?'<div class="alert alert-warning">No linked contacts are available. Connect a Doctor or link the Patient account first.</div>':''}</div>`}`;
}

function renderNotifications(){
 const unread=state.notifications.filter(n=>!n.is_read).length;
 const action=unread?'<button class="btn btn-outline btn-small" data-action="mark-all-read">Mark all as read</button>':'';
 return `${head('Notifications','Medication reminders, patient updates and dispenser alerts.',action)}
 ${state.notifications.length?`<div class="card notification-list">${state.notifications.map(n=>`<div class="notice-item ${n.is_read?'is-read':'is-unread'}"><div class="notice-icon">${n.category==='device'?'📟':n.category==='medication'?'💊':'♢'}</div><div class="notice-copy"><strong>${esc(n.title)}</strong><p>${esc(n.body)}</p><small>${dateTime(n.created_at)}</small></div>${n.is_read?'<span class="read-state">Read</span>':`<button class="btn btn-outline btn-small" data-action="mark-read" data-id="${esc(n.id)}">Mark read</button>`}</div>`).join('')}</div>`:noData('You are all caught up','New reminders and device updates will appear here.','♢')}`;
}

function authRoleArtworkMarkup(role){
 const title=role==='doctor'?'Your care team':role==='patient'?'Your medicine companion':'Your family care team';
 const people=role==='doctor'?doctorIllustrationMarkup():role==='patient'?patientIllustrationMarkup():guardianIllustrationMarkup();
 return '<div class="auth-role-caption"><span>WELCOME TO MEDIMATE</span><strong>'+title+'</strong></div><div class="auth-role-figure">'+people+'</div>';
}
function patientIllustrationMarkup(){
 return '<svg class="patient-illustration" viewBox="0 0 230 190" role="img" aria-label="Friendly patient illustration"><circle cx="115" cy="90" r="79" fill="#d8f6f1"/><ellipse cx="115" cy="180" rx="72" ry="8" fill="#073b70" opacity=".13"/><path d="M49 184c5-48 25-67 66-67s62 19 66 67" fill="#fff"/><path d="M78 72c-3-32 13-51 39-51 29 0 45 21 39 53l-12 18H91z" fill="#513c36"/><ellipse cx="117" cy="78" rx="34" ry="41" fill="#d99b78"/><path d="M84 72c3-35 22-53 48-48 17 3 28 16 29 37-18-4-33-15-43-27-7 18-18 30-34 38" fill="#513c36"/><path d="M102 91c8 6 17 6 25 0" fill="none" stroke="#965e55" stroke-width="3" stroke-linecap="round"/><path d="M91 126l26 27 26-27 16 13-8 45H83l-8-45z" fill="#d8eff4"/><path d="M106 126l11 27 12-27" fill="none" stroke="#0b8e9e" stroke-width="4"/><circle cx="104" cy="77" r="2.5" fill="#263e50"/><circle cx="132" cy="77" r="2.5" fill="#263e50"/></svg>';
}
function guardianIllustrationMarkup(){
 return '<svg class="guardian-illustration" viewBox="0 0 280 200" role="img" aria-label="Family caregiver with older relative and child"><ellipse cx="140" cy="190" rx="118" ry="8" fill="#073b70" opacity=".13"/><circle cx="64" cy="80" r="39" fill="#d7f4ef"/><circle cx="140" cy="68" r="48" fill="#dceeff"/><circle cx="220" cy="82" r="39" fill="#fcebdc"/><path d="M25 184c2-40 15-60 39-60s38 20 40 60" fill="#fff"/><path d="M91 184c3-53 20-79 49-79s47 26 50 79" fill="#e8f5fa"/><path d="M182 184c2-42 15-61 38-61s36 19 39 61" fill="#fff"/><circle cx="64" cy="77" r="23" fill="#d7a17f"/><path d="M41 72c4-25 42-30 47 0-10-4-17-12-21-20-7 10-15 17-26 20" fill="#d5d0c8"/><circle cx="140" cy="64" r="28" fill="#d99e7d"/><path d="M111 61c0-28 19-42 40-37 18 4 25 18 23 36-12-4-23-12-30-22-8 12-19 19-33 23" fill="#493a36"/><circle cx="220" cy="81" r="22" fill="#e8b18b"/><path d="M198 76c3-25 40-29 46 0-10-4-17-10-22-18-5 9-13 15-24 18" fill="#493a36"/><path d="M54 82h1m18 0h1M130 69h1m18 0h1M212 84h1m16 0h1" stroke="#263e50" stroke-width="3" stroke-linecap="round"/><path d="M59 94c4 4 8 4 12 0m61-9c5 5 10 5 15 0m67 13c4 4 8 4 12 0" fill="none" stroke="#965e55" stroke-width="2.5" stroke-linecap="round"/><path d="M129 124l11 14 12-14" fill="none" stroke="#0b8e9e" stroke-width="4"/></svg>';
}
function doctorIllustrationMarkup(){
 return '<svg class="doctor-illustration" viewBox="0 0 220 180" role="img" aria-label="Friendly doctor illustration"><ellipse cx="112" cy="166" rx="68" ry="9" fill="#0c4d70" opacity=".10"/><circle cx="116" cy="84" r="76" fill="#d9f4f4"/><path d="M61 174c2-37 18-58 51-61 36-4 58 20 61 61" fill="#fff"/><path d="M80 75c-6-34 10-55 39-56 32-1 47 19 42 56l-10 18H87z" fill="#173d67"/><ellipse cx="119" cy="68" rx="34" ry="39" fill="#e9b997"/><path d="M84 62c1-35 17-50 42-48 23 2 37 20 34 44-8-7-16-16-20-26-11 14-31 23-56 30" fill="#173d67"/><path d="M87 106c8 11 19 16 32 16 14 0 25-5 34-16l21 17 14 51H51l12-51z" fill="#fff"/><path d="M105 116l14 19 14-19" fill="none" stroke="#11aab7" stroke-width="5" stroke-linecap="round"/><path d="M91 115c-3 27 10 42 28 42 19 0 31-15 28-42" fill="none" stroke="#0c7894" stroke-width="4" stroke-linecap="round"/><path d="M119 157v9m0-9c-8 0-12-5-12-12" fill="none" stroke="#0c7894" stroke-width="4" stroke-linecap="round"/><path d="M53 145l-12 18m134-18 12 18" stroke="#e3eff5" stroke-width="13" stroke-linecap="round"/><rect x="140" y="131" width="24" height="31" rx="5" fill="#d7f3ef" stroke="#6abfbd" stroke-width="2"/><path d="M152 138v17m-8-8h16" stroke="#0b8999" stroke-width="3" stroke-linecap="round"/><path d="M105 64h1m25 0h1" stroke="#173d67" stroke-width="5" stroke-linecap="round"/><path d="M110 82c6 5 12 5 18 0" stroke="#a45c5b" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';
}
function pillMascotMarkup(){
 return '<svg class="pill-mascot" viewBox="0 0 110 110" role="img" aria-label="Friendly medicine capsule illustration"><ellipse cx="55" cy="99" rx="31" ry="5" fill="#0c4d70" opacity=".10"/><g transform="rotate(-34 55 53)"><rect x="31" y="20" width="48" height="66" rx="24" fill="#16b9be"/><path d="M31 53h48v10c0 13-10 23-24 23S31 76 31 63z" fill="#e7fbfa"/><path d="M55 20c13 0 24 11 24 24v9H31v-9c0-13 11-24 24-24" fill="#0a6b91"/><circle cx="46" cy="47" r="2.5" fill="#173d67"/><circle cx="63" cy="47" r="2.5" fill="#173d67"/><path d="M48 55c4 4 9 4 13 0" fill="none" stroke="#173d67" stroke-width="2.5" stroke-linecap="round"/></g><path d="M28 70l-10 9m63-10 9 8M43 87l-4 9m28-9 4 9" stroke="#0c7894" stroke-width="4" stroke-linecap="round"/></svg>';
}
function renderInfo(){
 const guides={
  guardian:[
   ['👥','Create patient profiles','Add each person you care for. Share the one-time Patient link code only with that person.'],
   ['💊','Build the medicine list','Add each medicine as a separate record with its strength, form, route and instructions. Edit or deactivate a medicine when the prescription changes.'],
   ['📅','Build a complete dose','Add a schedule for a dose time, select two or more medicines if they must be taken together, then enter each medicine’s individual amount and unit.'],
   ['📟','Assign one physical compartment','A slot represents one complete dose bundle, not one medicine record. Select one free slot for the group of medicines taken together. The dispenser must be physically loaded to match this bundle.'],
   ['🩺','Connect a Doctor','Ask the Doctor for their MEDDOC invite code. Enter it on the relevant patient card. Each link grants access to that patient only.'],
   ['📄','Manage prescription records','Add, edit, replace attachments or delete prescription records. Doctors and Patients can view them but cannot change them.'],
   ['✉','Use private messages','Open the floating message icon. Choose a previous one-to-one conversation or select New chat to start with a linked person.'],
   ['♢','Track notifications','Use the bell and unread counter. Open a notification or mark all as read.']
  ],
  patient:[
   ['👥','Connect your profile','Enter the one-time Patient link code supplied by your Guardian.'],
   ['📅','Review your daily dose bundles','Check the time and all medicine items listed in each dose. The slot contains the complete group of medicines for that time.'],
   ['📄','View prescriptions','Open Prescription records to view the records shared by your Guardian. Changes must be made by the Guardian.'],
   ['✉','Contact your care team','Open the floating message icon, choose an existing conversation or select New chat. Messages are private to the selected linked contact.'],
   ['♢','Check reminders','The bell displays unread notifications. Open the notification page to review reminders and updates.'],
   ['📖','Get help at any time','Use the Quick Help button for questions about the current page, or open this guide for the full workflow.']
  ],
  doctor:[
   ['🩺','Register your Doctor account','Sign in as Doctor and submit your professional registration number, specialisation and workplace.'],
   ['🔗','Share your invite code','Copy your unique MEDDOC invite code from the dashboard and share it with the relevant Guardian.'],
   ['👥','Wait for patient-specific linking','A patient appears only after their Guardian enters your invite code on that patient’s card. One link does not grant access to every patient.'],
   ['💊','Review and update medicine records','Open Medicine Records to review the shared list and add or update a clinical medicine record where appropriate.'],
   ['📄','View prescription records','Prescription records are read-only for Doctors in this prototype. Ask the Guardian to add or update the stored prescription document.'],
   ['📅','Review the patient schedule','The schedule is read-only. Physical compartment and dose-slot assignments remain under Guardian control.'],
   ['✉','Communicate privately','Use the floating Messenger to select a linked patient or Guardian and continue a one-to-one conversation.']
  ]
 };
 const steps=guides[state.role]||guides.guardian;
 const art=state.role==='doctor'?doctorIllustrationMarkup():state.role==='patient'?patientIllustrationMarkup():guardianIllustrationMarkup();
 return head('Info & Guide','Step-by-step instructions for your Medimate workspace.')+
  '<div class="guide-hero"><div><div class="eyebrow">GETTING STARTED</div><h2>Care routines, made easier.</h2><p>Follow these steps to use your '+esc(roleMeta[state.role].label)+' workspace confidently. Use Quick Help for short answers while working.</p></div><div class="guide-art">'+art+pillMascotMarkup()+'</div></div>'+
  '<div class="guide-grid">'+steps.map((step,index)=>'<article class="guide-step"><div class="guide-step-icon">'+step[0]+'</div><div><span>STEP '+(index+1)+'</span><h3>'+step[1]+'</h3><p>'+step[2]+'</p></div></article>').join('')+'</div>'+
  '<div class="alert alert-info guide-note"><strong>Important:</strong> Medimate supports medication organisation and care communication. It does not diagnose, prescribe, independently verify Doctor credentials, or confirm that medicine was swallowed. Use synthetic records during this prototype demonstration. Do not use this demo with real patient records.</div>';
}
function renderQuickHelpWidget(){
 if(!state.user&&!state.demo)return '';
 const page=state.page,role=state.role;
 const bank={
  dashboard:[['What can I do from this dashboard?','This dashboard summarises the selected patient and your care activity. Use the navigation or the dashboard shortcuts to open the relevant section.'],['Where do I see alerts?','Select the bell icon in the top bar or open Notifications from the side navigation.']],
  patients:[['How do I add a patient?','Select + Add patient, complete the required patient details and save. A one-time Patient link code appears on the patient card.'],['How do I connect a Doctor?','Open the relevant patient card, select Connect doctor, enter the Doctor invite code and confirm. The connection applies only to that patient.'],['How do I edit patient details?','Select Edit details on the patient card, update the required fields and save your changes.'],['Where can I view a patient’s details?','Use the patient card to review the profile, connected Doctors and linked care information. Select the relevant record action when you need medicines or prescriptions.'],['How many patients can I add?','Your account can manage the patient profiles permitted by the current Medimate account and database policies. If the app displays a limit message, contact Medimate support rather than creating duplicate profiles.']],
  medicines:[['How do I add a medicine?','Select + Add medicine, choose the correct patient and enter the medicine name, strength, dosage form, dose amount, unit, route and instructions. Save the record.'],['How do I edit a medicine?','Find the medicine under the selected patient and choose Edit. Update the medicine details and save.'],['What details should I enter?','Enter the medicine name and strength exactly as shown on the clinician’s instructions, then complete dosage form, dose amount, unit, route, start/end dates and any instructions. Do not guess a dose.'],['Can one dose contain multiple medicines?','Yes. Add each medicine as its own medicine record, then select the required medicines together when creating one dose schedule.']],
  schedule:[['How do I create a medicine schedule?','Select Add schedule, choose the patient, choose the medicine or medicines for the dose, set the time and days, then assign an available dispenser slot if a device is connected.'],['Can I edit a schedule?','Choose Edit on the relevant schedule, update the time, days, medicines or slot as appropriate, and save. Check that the physical dispenser contents match the saved dose.'],['Can one slot contain more than one medicine?','Yes. A slot represents one complete dose bundle and can contain multiple medicine items with their individual amounts and units.']],
  prescriptions:[['How do I add a prescription record?','Select Add prescription, choose the correct patient, enter the clinician and prescription date, add the notes and attach the prescription file.'],['How do I edit a prescription?','Open the relevant record and choose Edit to update its details or replace the attachment. Guardian accounts manage prescription records; Doctor and Patient accounts have view-only access.'],['How do I find the correct patient’s prescription?','Check the patient name and date shown on each record before opening or sharing an attachment.']],
  device:[['How do I register the dispenser?','Open Device, choose Register device and enter the device details/code requested by the form. The system provisions the 21 compartment records.'],['What if the device is offline?','Check its power, network connection and last-seen time. Refresh device status. Hardware and firmware behaviour must be validated with the physical ESP32 dispenser.']],
  history:[['How do I review medicine history?','Open Medicine History and check the patient, scheduled time, confirmation status and source recorded for each dose. A record is not proof that medicine was swallowed.']],
  notifications:[['What does the unread count mean?','The number on the bell indicates unread in-app notifications. Open Notifications to review them or use Mark all as read.']],
  info:[['Where can I find the full workflow?','Open this Info & Guide page for the detailed instructions for your account role. Quick Help gives short instructions for the page you are currently using.']],
  settings:[['How do I update my profile?','Open Profile & settings, update the available personal or professional details and select Save changes.'],['How do I change my password?','Use the Change password section. Email/password accounts must verify their current password. Google-only accounts can set their first password without a current-password field.'],['How do I sign out?','Use Sign out at the bottom of the left navigation panel.']]
 };
 const general=[
  ['How do I start a new chat?','Open the floating Messages button, select + New chat, choose one of your connected care contacts and select Open conversation. You can then write and send a private message.'],
  ['Who can I message?','Only contacts linked to the selected patient are listed. Guardians can message the linked Doctor or Patient; Patients can message their linked Guardian and Doctor; Doctors can message the linked Guardian or Patient.'],
  ['Is Medimate an emergency service?','No. Medimate supports medication organisation and care communication. It does not diagnose, prescribe or replace a clinician or emergency service.']
 ];
 const roleBank={
  guardian:{
   patients:[['How do I add a patient?','Select + Add patient, complete the patient profile and save. Copy the one-time Patient link code from that patient card if the Patient will create their own account.'],['How do I connect a Doctor?','On the relevant patient card select Connect doctor, enter the Doctor’s invite code and confirm. Check Connected Doctor(s) on that same card to verify the link.'],['How do I edit patient details?','Select Edit details on the relevant patient card, update the information and save.'],['How do I view patient details?','Review the patient profile card, medicine count, Patient link code and Connected Doctor(s). Use the Medicines, Schedule and Prescriptions sections for the patient’s related records.'],['How many patients can I add?','Add patient profiles individually. The app does not display a fixed universal number here; any account-specific limit will be shown by the application if one applies.']],
   medicines:[['How do I add a medicine?','Select + Add medicine, select the patient and enter the medicine name, strength, form, dose amount, unit, route and instructions. Save the record.'],['How do I edit medicine details?','Find the medicine in the selected patient’s list, select Edit, update the fields and save.'],['What information is needed when adding a medicine?','Use the medicine details exactly as prescribed: name, strength, dosage form, dose amount and unit, route, start/end dates and instructions. Never estimate a missing dose.']],
   schedule:[['How do I create a schedule?','Select Add schedule, choose the patient, select the medicine items for that dose, choose the time and days, and assign a free slot if the dispenser is registered.'],['Can I combine medicines in one dose?','Yes. Select all medicines that must be taken together and set each item’s own dose amount and unit.']],
   prescriptions:[['How do I add a prescription?','Select Add prescription, choose the correct patient, enter the clinician/date and attach the prescription document.'],['Can I edit or replace a prescription?','Yes. Guardians manage prescription details and attachments. Open the relevant record and choose Edit.']],
   device:[['How do I register a dispenser?','Open Device and select Register device. Enter the requested device code and details, then complete the on-screen steps.']],
   history:[['How do I check a patient’s medicine history?','Open Medicine History and make sure the selected patient is the one you want to review. Check each dose status and timestamp.']]
  },
  patient:{
   dashboard:[['Where can I see today’s medicines?','Open My Schedule to view today’s dose times and the medicines included in each dose.'],['Can I change my medicines or prescription?','No. Your Guardian manages medicine plans and prescription records. Contact your Guardian if something looks incorrect.']],
   schedule:[['How do I read my schedule?','Check the scheduled time and the medicine items grouped under each dose. A dispenser slot may contain more than one medicine.'],['Can I edit my schedule?','No. Your Guardian manages the schedule. Contact them if a dose or time needs review.']],
   prescriptions:[['How do I view a prescription?','Open Prescriptions and select the record to view its details or attached file. Your Guardian manages additions and changes.']],
   history:[['How do I check a dose confirmation?','Open Medicine History and review the status, time and confirmation source. A device confirmation does not independently prove that medicine was swallowed.']],
   settings:[['How do I update my profile?','Open Profile, edit the available details and save your changes.']]
  },
  doctor:{
   dashboard:[['How do I connect to a patient?','Complete your professional profile, copy your Doctor invite code and share it with the patient’s Guardian. The Guardian enters it on the correct patient card.'],['Why can’t I see a patient?','A patient appears only after their Guardian links your Doctor account to that specific patient.']],
   patients:[['How do I view a patient?','Open Connected Patients and select the patient card. Review the profile and current medicines, then use the record actions for the schedule or prescription history.'],['Can I add a patient directly?','No. The patient’s Guardian creates the patient profile and grants your account access using your Doctor invite code.'],['Can I edit a prescription record?','No. Doctor accounts can view prescription records only. The Guardian manages the stored prescription details and files.']],
   medicines:[['How do I add a medicine record?','Open Medicine Records, choose the patient and select Add medicine record. Enter only clinically confirmed details and save.'],['How do I edit a medicine record?','Select Update on the relevant medicine and review the fields before saving. Do not change a prescribed dose without the responsible clinician’s instruction.']],
   schedule:[['Can I change a patient’s schedule?','The Guardian controls dispenser scheduling. Review the shared schedule and contact the Guardian if a correction is needed.']],
   prescriptions:[['How do I find a patient’s prescription?','Open Prescriptions and confirm the patient name and prescription date before opening a record. Doctor accounts have view-only access.']],
   settings:[['How do I generate my Doctor invite code?','Complete your professional profile with the registration number, specialisation and workplace, then save. Copy the generated code and share it with the relevant Guardian.']]
  }
 };
 const items=[...(roleBank[role]?.[page]||bank[page]||bank.dashboard),...general];
 const panel=state.quickHelpOpen?'<section class="quick-help-panel" role="dialog" aria-label="Medimate Quick Help"><header><div class="quick-help-mark">?</div><div><strong>Quick Help</strong><small>'+esc(roleMeta[role]?.label||role)+' · '+esc(pageTitle())+'</small></div><button type="button" class="quick-help-close" data-action="toggle-quick-help" aria-label="Close Quick Help">×</button></header><p class="quick-help-intro">Help for this page</p><div class="quick-help-questions">'+items.map((item,index)=>'<details '+(index===0?'open':'')+'><summary>'+esc(item[0])+'</summary><p>'+esc(item[1])+'</p></details>').join('')+'</div><button type="button" class="btn btn-outline quick-help-guide" data-action="navigate" data-page="info">Open full Info &amp; Guide <span>→</span></button></section>':'';
 return '<div class="quick-help-root">'+panel+'<button class="quick-help-launcher" type="button" data-action="toggle-quick-help" aria-label="Open Quick Help" title="Quick Help"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9.7 9a2.4 2.4 0 1 1 4.2 1.6c-1.2 1.1-1.9 1.4-1.9 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M12 17.3h.01" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg></button></div>';
}
function renderChatWidget(){
 if(!state.user&&!state.demo)return '';
 const patient=activePatient();
 let contacts=contactOptions(patient?.id);
 const priority=state.role==='doctor'?['guardian','patient']:state.role==='patient'?['doctor','guardian']:['doctor','patient'];
 contacts=contacts.sort((a,b)=>priority.indexOf(a.role)-priority.indexOf(b.role));
 const unread=state.messages.filter(message=>message.recipient_user_id===state.user?.id&&!message.read_at).length;
 const contact=contacts.find(person=>person.id===state.chatContactId)||null;
 const rows=contact&&patient?state.messages.filter(message=>message.patient_id===patient.id&&((message.sender_user_id===state.user?.id&&message.recipient_user_id===contact.id)||(message.sender_user_id===contact.id&&message.recipient_user_id===state.user?.id))).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)):[];
 const messages=rows.length?rows.map(message=>{const mine=message.sender_user_id===state.user?.id;const sender=state.profiles.find(profile=>profile.id===message.sender_user_id);return '<div class="chat-bubble '+(mine?'mine':'')+'">'+esc(message.message_text)+'<small>'+(mine?'You':esc(sender?.full_name||'Care team'))+' · '+dateTime(message.created_at)+'</small></div>';}).join(''):'<div class="chat-empty"><div class="chat-empty-icon">♡</div><strong>Start a private conversation</strong><p>Only you and the selected linked contact can see this conversation.</p></div>';
 const quick=[['Request appointment',"I would like to request an appointment. Please let me know the available times."],['Next doctor visit',"Could you confirm the date and time of the next doctor visit?"],['Share care update',"I would like to share an update about the patient’s care."]];
 const latestFor=person=>state.messages.filter(m=>m.patient_id===patient?.id&&((m.sender_user_id===state.user?.id&&m.recipient_user_id===person.id)||(m.sender_user_id===person.id&&m.recipient_user_id===state.user?.id))).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))[0];
 let pos=state.messengerPosition;try{if(!pos)pos=JSON.parse(localStorage.getItem('medimate-chat-position')||'null');}catch{}
 const posStyle=pos?'left:'+Math.max(8,Math.min(innerWidth-78,pos.x))+'px;top:'+Math.max(8,Math.min(innerHeight-78,pos.y))+'px;right:auto;bottom:auto;':'';
 let html='<div class="chat-widget-root" style="'+posStyle+'"><button class="chat-launcher" type="button" data-action="toggle-chat" aria-label="Open private messages" aria-expanded="'+(state.chatOpen?'true':'false')+'" title="Messages"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7.5 10.5h9M7.5 14h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg><span class="chat-drag-hint">Drag</span>'+(unread?'<i class="chat-unread">'+(unread>9?'9+':unread)+'</i>':'')+'</button>';
 if(state.chatOpen){
  html+='<section class="chat-window" aria-label="Private messages"><header class="chat-window-head"><div class="chat-bot-avatar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></div><div class="chat-window-title"><strong>Messages</strong><small>Private one-to-one conversations</small></div><button type="button" class="chat-window-action" data-action="close-chat" aria-label="Close chat">×</button></header><div class="chat-window-body">';
  if(!patient||!contacts.length){html+='<div class="chat-empty"><div class="chat-empty-icon">♡</div><strong>No linked care contacts yet</strong><p>'+(state.role==='guardian'?'Connect a Doctor or link the Patient account to start a conversation.':'A Guardian must link the care team before a private conversation can start.')+'</p></div>';}
  else{
   html+='<div class="chat-inbox-head"><strong>Recent conversations</strong><button type="button" class="btn btn-primary btn-small" data-action="new-chat">＋ New chat</button></div>';
   html+='<div class="chat-inbox-list">'+contacts.map(person=>{const last=latestFor(person);const active=contact?.id===person.id&&!state.chatNewConversation;const unreadCount=state.messages.filter(m=>m.sender_user_id===person.id&&m.recipient_user_id===state.user?.id&&!m.read_at&&m.patient_id===patient.id).length;return '<button type="button" class="chat-inbox-contact '+(active?'active':'')+'" data-action="select-chat-contact" data-id="'+esc(person.id)+'"><span class="chat-contact-avatar role-'+esc(person.role)+'" title="'+esc(person.role)+'">'+uiIcon(person.role,19)+'</span><span class="chat-inbox-copy"><strong>'+esc(person.full_name||person.role)+'</strong><small class="chat-role-label">'+esc(person.role)+'</small><small>'+(last?esc(last.message_text.slice(0,48)):'Start a new conversation')+'</small></span><span class="chat-inbox-meta">'+(last?'<small>'+esc(new Date(last.created_at).toLocaleDateString())+'</small>':'')+(unreadCount?'<i>'+unreadCount+'</i>':'')+'</span></button>';}).join('')+'</div>';
   if(state.chatNewConversation){
    html+='<div class="chat-new-thread"><label for="chat-new-contact">Start a conversation with</label><select id="chat-new-contact">'+contacts.map(person=>'<option value="'+esc(person.id)+'">'+esc(person.full_name||person.role)+' · '+esc(person.role)+'</option>').join('')+'</select><button type="button" class="btn btn-primary btn-small" data-action="open-new-chat">Open conversation</button></div>';
   }else if(contact){
    html+='<div class="chat-active-title"><span class="chat-contact-avatar role-'+esc(contact.role)+'">'+uiIcon(contact.role,19)+'</span><div><strong>'+esc(contact.full_name||contact.role)+'</strong><small>'+esc(contact.role)+' · Private chat</small></div></div><div class="chat-thread" id="chat-thread" aria-live="polite">'+messages+'</div><div class="chat-quick-actions"><span>Quick messages</span>'+quick.map(item=>'<button type="button" data-action="chat-quick" data-message="'+esc(item[1])+'">'+item[0]+'</button>').join('')+'</div><form data-form="send-message" class="chat-compose"><input type="hidden" name="patient_id" value="'+esc(patient.id)+'"><input type="hidden" name="recipient_user_id" value="'+esc(contact.id)+'"><input id="chat-message-input" name="message_text" maxlength="5000" placeholder="Write a message…" autocomplete="off" required><button class="chat-send-button" type="submit" aria-label="Send message">➤</button></form><div class="chat-privacy-note">🔒 Only you and '+esc(contact.full_name||contact.role)+' can see this conversation.</div>';
   }
  }
  html+='</div></section>';
 }
 html+='</div>';return html;
}
function renderDoctorProfileSettings(){
 const d=state.doctorProfile||{};
 const codePanel=d.invite_code
   ? '<div class="doctor-code-panel"><span>DOCTOR INVITE CODE</span><strong>'+esc(d.invite_code)+'</strong><button class="btn btn-outline btn-small" data-action="copy-code" data-code="'+esc(d.invite_code)+'">Copy code</button><p>Share this code with a Guardian. The Guardian chooses which patient to connect.</p></div>'
   : '<div class="alert alert-info">Save your professional details to generate your Doctor invite code.</div>';
 return '<section class="card doctor-profile-settings"><div class="card-head"><div><h3>Professional profile</h3><p>Details shown to Guardians and linked patients.</p></div><span class="status">'+esc(d.verification_status||'pending').replaceAll('_',' ')+'</span></div>'+codePanel+'<form data-form="save-doctor-profile" class="form-grid"><div class="field full"><label>Medical registration number *</label><input name="registration_number" value="'+esc(d.registration_number||'')+'" required placeholder="SLMC / professional registration number"></div><div class="field"><label>Specialisation *</label><input name="specialization" value="'+esc(d.specialization||'')+'" required placeholder="General Physician"></div><div class="field"><label>Hospital / workplace *</label><input name="workplace" value="'+esc(d.workplace||'')+'" required placeholder="Hospital / clinic"></div><div class="form-actions field full"><button class="btn btn-primary">Save profile & generate code</button></div></form><p class="metric-note">Self-registration enables the prototype workflow, but the credentials entered here have not been independently verified. Keep demo records fictional. Formal credential verification is required before public clinical deployment.</p></section>';
}

function renderSettings(){
 const p=state.profile||{},pref=state.notificationPreferences||{};
 return `${head('Account settings','Manage your personal details, reminders and account security.')}
 <div class="grid grid-2 settings-grid">
  <section class="card"><div class="card-head"><div><h3>Personal information</h3><p>Your Medimate account details</p></div><span class="avatar settings-avatar">${esc((p.full_name||'M')[0].toUpperCase())}</span></div>
   <form data-form="save-profile" class="form-grid"><div class="field full"><label>Full name</label><input name="full_name" value="${esc(p.full_name||'')}" required></div><div class="field full"><label>Email address</label><input value="${esc(state.user?.email||'Demo account')}" disabled></div><div class="field full"><label>Phone number</label><input name="phone" value="${esc(p.phone||'')}" placeholder="+94"></div><div class="form-actions field full"><button class="btn btn-primary">Save changes</button></div></form>
  </section>
  <section class="card"><div class="card-head"><div><h3>Reminder preferences</h3><p>Choose when care reminders should appear</p></div><span class="settings-card-icon">♧</span></div>
   <form data-form="save-preferences"><div class="field"><label>Notify Guardian before dose</label><select name="guardian_lead_minutes"><option value="15" ${Number(pref.guardian_lead_minutes??15)===15?'selected':''}>15 minutes</option><option value="10" ${Number(pref.guardian_lead_minutes??15)===10?'selected':''}>10 minutes</option><option value="5" ${Number(pref.guardian_lead_minutes??15)===5?'selected':''}>5 minutes</option></select></div><div class="field"><label>Notify Patient before dose</label><select name="patient_lead_minutes"><option value="5" ${Number(pref.patient_lead_minutes??5)===5?'selected':''}>5 minutes</option><option value="2" ${Number(pref.patient_lead_minutes??5)===2?'selected':''}>2 minutes</option><option value="10" ${Number(pref.patient_lead_minutes??5)===10?'selected':''}>10 minutes</option></select></div><div class="field"><label>Missed-dose grace period</label><select name="missed_dose_grace_minutes"><option value="15" ${Number(pref.missed_dose_grace_minutes??30)===15?'selected':''}>15 minutes</option><option value="30" ${Number(pref.missed_dose_grace_minutes??30)===30?'selected':''}>30 minutes</option><option value="45" ${Number(pref.missed_dose_grace_minutes??30)===45?'selected':''}>45 minutes</option><option value="60" ${Number(pref.missed_dose_grace_minutes??30)===60?'selected':''}>60 minutes</option></select></div><label class="settings-check"><input type="checkbox" name="missed_dose_alert" ${pref.missed_dose_alert===false?'':'checked'}> Send missed-dose alerts</label><div class="form-actions"><button class="btn btn-primary">Save preferences</button></div></form>
  </section>
  <section class="card"><div class="card-head"><div><h3>Change password</h3><p>Confirm your current password before saving a new one</p></div><span class="settings-card-icon">⌑</span></div>
   <form data-form="change-password" class="form-grid">${state.user?.identities?.some(identity=>identity.provider==="email")||state.user?.app_metadata?.providers?.includes("email")?`<div class="field full"><label>Current password</label><input name="current_password" type="password" autocomplete="current-password" required></div>`:'' }<div class="field full"><label>New password</label><input name="new_password" type="password" minlength="8" autocomplete="new-password" required></div><div class="field full"><label>Confirm new password</label><input name="confirm_password" type="password" minlength="8" autocomplete="new-password" required></div><div class="form-actions field full"><button class="btn btn-primary">Update password</button></div></form>
  </section>
  <section class="card account-actions-card"><div class="card-head"><div><h3>Account &amp; help</h3><p>Member since ${esc(state.user?.created_at?new Date(state.user.created_at).toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'}):'Demo mode')}</p></div><span class="settings-card-icon">♡</span></div><div class="account-action-row"><span><strong>Quick Help</strong><small>Context-aware guidance for the current page</small></span><button class="btn btn-outline btn-small" data-action="toggle-quick-help">Open help</button></div><div class="account-action-row"><span><strong>Info &amp; Guide</strong><small>Full instructions for your account type</small></span><button class="btn btn-outline btn-small" data-action="navigate" data-page="info">Open guide</button></div><div class="account-action-row"><span><strong>Sign out</strong><small>Securely end this session on this device</small></span><button class="btn btn-danger btn-small" data-action="logout">Sign out</button></div></section>
 </div>
 ${state.role==='doctor'?renderDoctorProfileSettings():''}
 <div class="alert alert-info">Medimate supports medication organisation and care communication. It is not an emergency or diagnostic service. Google sign-in and email confirmation are managed by Supabase Auth.</div>`;
}


function renderModal(type,id=''){
  const existing=type==='patient'?state.patients.find(p=>p.id===id):type==='medicine'?state.medicines.find(m=>m.id===id):type==='schedule'?state.schedules.find(s=>s.id===id):type==='prescription'?state.prescriptions.find(p=>p.id===id):null;
  const title={patient:existing?'Edit patient':'Add a patient',medicine:existing?'Edit medicine':'Add a medicine',schedule:existing?'Edit medicine schedule':'Create medicine schedule',prescription:existing?'Edit prescription':'Add prescription',device:'Register smart dispenser','doctor-link':'Connect a Doctor'}[type]||'Details';
  let fields='';
  if(type==='doctor-link') fields=`<form data-form="link-doctor" class="form-grid"><input type="hidden" name="patient_id" value="${esc(id)}"><div class="field full"><label>Doctor invite code *</label><input name="doctor_code" placeholder="MEDDOC-XXXXXXXXXX" autocomplete="off" autocapitalize="characters" required><small>Ask the Doctor to copy this code from their Medimate dashboard. The code can be reused, but each patient must be authorised separately.</small></div><div class="alert alert-info field full">Only the selected patient will be shared with this Doctor. Other patients and unrelated private conversations remain inaccessible.</div><div class="form-actions field full"><button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button><button class="btn btn-primary">Connect Doctor</button></div></form>`;
  if(type==='patient') fields=`<form data-form="save-patient" data-id="${esc(id)}" class="form-grid"><div class="field full"><label>Full name *</label><input name="full_name" value="${esc(existing?.full_name||'')}" required></div><div class="field"><label>Date of birth</label><input type="date" name="date_of_birth" value="${esc(existing?.date_of_birth||'')}"></div><div class="field"><label>Gender</label><select name="gender"><option value="">Select</option>${['Male','Female','Other'].map(v=>`<option ${existing?.gender===v?'selected':''}>${v}</option>`).join('')}</select></div><div class="field"><label>Phone</label><input name="phone" value="${esc(existing?.phone||'')}" placeholder="+94"></div><div class="field"><label>Email</label><input name="email" type="email" value="${esc(existing?.email||'')}"></div><div class="field full"><label>Address</label><input name="address" value="${esc(existing?.address||'')}"></div><div class="field"><label>Emergency contact name</label><input name="emergency_contact_name" value="${esc(existing?.emergency_contact_name||'')}"></div><div class="field"><label>Emergency contact phone</label><input name="emergency_contact_phone" value="${esc(existing?.emergency_contact_phone||'')}"></div><div class="field full"><label>Medical notes</label><textarea name="medical_notes">${esc(existing?.medical_notes||'')}</textarea></div><div class="form-actions field full"><button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button><button class="btn btn-primary">Save patient</button></div></form>`;
  if(type==='medicine') fields=`<form data-form="save-medicine" data-id="${esc(id)}" class="form-grid">${existing?`<input type="hidden" name="patient_id" value="${esc(existing.patient_id)}"><div class="field full"><label>Patient</label><select disabled>${patientOptions(existing.patient_id)}</select><small>To prevent breaking existing prescription/photo access, a saved medicine stays with its patient.</small></div>`:`<div class="field full"><label>Patient</label><select name="patient_id" required>${patientOptions(activePatient()?.id)}</select></div>`}<div class="field"><label>Medicine name *</label><input name="name" value="${esc(existing?.name||'')}" required></div><div class="field"><label>Strength</label><input name="strength" value="${esc(existing?.strength||'')}" placeholder="500 mg"></div><div class="field"><label>Dosage form</label><select name="dosage_form">${['Tablet','Capsule','Syrup','Oral liquid','Injection','Inhaler','Drops','Cream','Ointment','Patch','Sachet','Powder','Other'].map(x=>`<option ${(existing?.dosage_form||'Tablet')===x?'selected':''}>${x}</option>`).join('')}</select></div><div class="field"><label>Amount per dose</label><input type="number" name="dose_amount" min="0.1" step="0.1" value="${esc(existing?.dose_amount||1)}" required></div><div class="field"><label>Dose unit</label><select name="dose_unit">${['tablet','capsule','ml','drops','puff','patch','sachet','mg','g','application','unit'].map(x=>`<option ${(existing?.dose_unit||'tablet')===x?'selected':''}>${x}</option>`).join('')}</select></div><div class="field"><label>Route</label><select name="route">${['Oral','Topical','Inhalation','Other'].map(x=>`<option ${(existing?.route||'Oral')===x?'selected':''}>${x}</option>`).join('')}</select></div><div class="field full"><label>Medicine photo (optional)</label><input name="image" type="file" accept="image/jpeg,image/png,image/webp"><small>JPG / PNG / WebP · up to 15 MB before upload. Images are resized to max 1600 px and JPEG optimized before saving (5 MB storage limit).</small></div><div class="field"><label>Start date</label><input type="date" name="start_date" value="${esc(existing?.start_date||todayISO())}"></div><div class="field"><label>End date</label><input type="date" name="end_date" value="${esc(existing?.end_date||'')}"></div><div class="field full"><label>Instructions</label><textarea name="instructions" placeholder="Use only the directions on the prescription">${esc(existing?.instructions||'')}</textarea></div><div class="form-actions field full"><button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button><button class="btn btn-primary">Save medicine</button></div></form>`;
  if(type==='schedule') {
    const pref=state.notificationPreferences||{};
    const patient=state.patients.find(x=>x.id===existing?.patient_id)||activePatient();
    const medicines=state.medicines.filter(m=>m.patient_id===patient?.id&&m.is_active!==false);
    const currentItems=state.scheduleItems.filter(item=>item.schedule_id===existing?.id);
    const selectedIds=currentItems.length?currentItems.map(item=>item.medicine_id):[existing?.medicine_id||medicines[0]?.id].filter(Boolean);
    const devices=state.devices.filter(d=>d.patient_id===patient?.id);
    const selectedDevice=existing?.device_id||devices[0]?.id||'';
    const slotOptions=Array.from({length:21},(_,i)=>{
      const n=i+1,slot=state.slots.find(x=>x.device_id===selectedDevice&&x.slot_number===n);
      const occupied=slot?.schedule_id&&slot.schedule_id!==existing?.id;
      return `<option value="${n}" ${Number(existing?.slot_number)===n?'selected':''} ${occupied?'disabled':''}>Slot ${String(n).padStart(2,'0')}${occupied?' · Assigned':' · Available'}</option>`;
    }).join('');
    const medicineRows=medicines.map(m=>{
      const item=currentItems.find(x=>x.medicine_id===m.id);
      const checked=selectedIds.includes(m.id);
      return '<label class="dose-medicine-row"><input type="checkbox" name="medicine_ids" value="'+esc(m.id)+'" '+(checked?'checked':'')+'><span class="dose-medicine-info"><strong>'+esc(m.name)+'</strong><small>'+esc(m.strength||m.dosage_form||'Medicine')+'</small></span><span class="dose-item-amount"><input aria-label="Dose amount for '+esc(m.name)+'" type="number" min="0.1" step="0.1" name="item_dose_'+esc(m.id)+'" value="'+esc(item?.dose_amount??m.dose_amount??1)+'"><select aria-label="Dose unit for '+esc(m.name)+'" name="item_unit_'+esc(m.id)+'">'+['tablet','capsule','ml','drops','puff','patch','sachet','mg','g','application','unit'].map(unit=>'<option '+((item?.dose_unit||m.dose_unit||'tablet')===unit?'selected':'')+'>'+unit+'</option>').join('')+'</select></span></label>';
    }).join('');
    fields=`<form data-form="save-schedule" data-id="${esc(id)}" class="form-grid">
      ${patient?`<input type="hidden" name="patient_id" value="${esc(patient.id)}"><div class="field full"><label>Patient</label><select disabled>${patientOptions(patient.id)}</select></div>`:''}
      <input type="hidden" name="medicine_id" value="${esc(selectedIds[0]||'')}">
      <div class="field full"><label>Medicines in this dose *</label><div class="dose-medicine-list">${medicineRows||'<p>No active medicines. Add a medicine first.</p>'}</div><small>Select every medicine that belongs in this single dose and compartment. Set the dose amount and unit for each medicine.</small></div>
      <div class="field full schedule-add-medicine-row"><button type="button" class="btn btn-outline btn-small" data-action="add-medicine-from-schedule">＋ Add new medicine</button><small>New medicine will be added to this dose after saving.</small></div>
      <div class="field"><label>Time *</label><input name="scheduled_time" type="time" value="${esc(String(existing?.scheduled_time||'').slice(0,5))}" required></div>
      <div class="field"><label>Weekday *</label><select name="day_of_week" required>${['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map((d,i)=>`<option value="${i}" ${Number(existing?.days_of_week?.[0]??todayWeekday())===i?'selected':''}>${d}</option>`).join('')}</select></div>
      <div class="field"><label>Device</label><select name="device_id"><option value="">No device assigned</option>${devices.map(d=>`<option value="${esc(d.id)}" ${d.id===selectedDevice?'selected':''}>${esc(d.device_code)} · ${esc(d.device_name)}</option>`).join('')}</select></div>
      <div class="field"><label>Physical slot (1–21)</label><select name="slot_number"><option value="">No slot assigned</option>${slotOptions}</select><small>One slot represents one complete dose bundle.</small></div>
      <div class="field"><label>Start date</label><input type="date" name="start_date" value="${esc(existing?.start_date||todayISO())}"></div>
      <div class="field"><label>End date (optional)</label><input type="date" name="end_date" value="${esc(existing?.end_date||'')}"></div>
      <div class="field"><label>Guardian reminder</label><select name="guardian_reminder"><option value="15" ${Number(existing?.reminder_minutes?.[0]??pref.guardian_lead_minutes??15)===15?'selected':''}>15 minutes</option><option value="10" ${Number(existing?.reminder_minutes?.[0]??pref.guardian_lead_minutes??15)===10?'selected':''}>10 minutes</option><option value="5" ${Number(existing?.reminder_minutes?.[0]??pref.guardian_lead_minutes??15)===5?'selected':''}>5 minutes</option></select></div>
      <div class="field"><label>Patient reminder</label><select name="patient_reminder"><option value="5" ${Number(existing?.reminder_minutes?.[1]??pref.patient_lead_minutes??5)===5?'selected':''}>5 minutes</option><option value="2" ${Number(existing?.reminder_minutes?.[1]??pref.patient_lead_minutes??5)===2?'selected':''}>2 minutes</option><option value="10" ${Number(existing?.reminder_minutes?.[1]??pref.patient_lead_minutes??5)===10?'selected':''}>10 minutes</option></select></div>
      <div class="form-actions field full"><button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button><button class="btn btn-primary" ${medicines.length?'':'disabled'}>Save dose schedule</button></div>
    </form>`;
  }
  if(type==='prescription'){fields=`<form data-form="save-prescription" data-id="${esc(id)}" class="form-grid"><div class="field full"><label>Patient *</label><select name="patient_id" required>${patientOptions(existing?.patient_id||$('#modal-backdrop')?.dataset?.patient||activePatient()?.id)}</select></div><div class="field"><label>Doctor name</label><input name="doctor_name" value="${esc(existing?.doctor_name||'')}" placeholder="Dr. ..."></div><div class="field"><label>Hospital / clinic</label><input name="clinic_name" value="${esc(existing?.clinic_name||'')}" placeholder="Clinic name"></div><div class="field"><label>Prescription date</label><input type="date" name="prescription_date" value="${esc(existing?.prescription_date||todayISO())}"></div><div class="field"><label>Prescription file (PDF / JPG / PNG)</label><input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"><small>${existing?.file_name?'Current file: '+esc(existing.file_name)+'. Select a new file to replace it.':'Optional attachment.'}</small></div><div class="field full"><label>Notes</label><textarea name="notes" placeholder="Add context from the appointment">${esc(existing?.notes||'')}</textarea></div><div class="alert alert-info field full">The uploaded prescription is stored privately. Confirm the written dose and timing before creating medicine schedules.</div><div class="form-actions field full"><button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button><button class="btn btn-primary">${existing?'Update prescription':'Save prescription'}</button></div></form>`;}
  if(type==='device'){fields=`<form data-form="save-device" class="form-grid"><div class="field full"><label>Patient *</label><select name="patient_id" required>${patientOptions(activePatient()?.id)}</select></div><div class="field"><label>Device name</label><input name="device_name" value="Medimate Smart Dispenser"></div><div class="field"><label>Device code *</label><input name="device_code" placeholder="MD-001" required></div><div class="field full"><small>Battery information is read from the connected dispenser. You do not need to measure or enter electrical current. The 21 empty slot records are created automatically.</small></div><div class="form-actions field full"><button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button><button class="btn btn-primary">Register device</button></div></form>`;}
  app.insertAdjacentHTML('beforeend',`<div class="modal-backdrop" id="modal-backdrop" data-patient="${esc(document.activeElement?.dataset?.patient||'')}"><div class="modal"><div class="modal-head"><h3>${title}</h3><button class="close-modal" data-action="close-modal">×</button></div>${fields}</div></div>`);
}

// Form submissions
async function compressImage(file){
  if(!file||!file.type?.startsWith('image/'))return file;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Choose a JPG, PNG or WebP image.');
  let source=null,cleanup=()=>{};
  if(typeof createImageBitmap==='function'){
    try{source=await createImageBitmap(file,{imageOrientation:'from-image'});}
    catch{try{source=await createImageBitmap(file);}catch{source=null;}}
  }
  if(!source){
    const objectUrl=URL.createObjectURL(file);
    try{
      source=await new Promise((resolve,reject)=>{
        const image=new Image();
        image.onload=()=>resolve(image);
        image.onerror=()=>reject(new Error('This image could not be decoded on this device. Try a JPG or PNG photo.'));
        image.src=objectUrl;
      });
      cleanup=()=>URL.revokeObjectURL(objectUrl);
    }catch(error){URL.revokeObjectURL(objectUrl);throw error;}
  }
  try{
    const sourceWidth=source.width||source.naturalWidth,sourceHeight=source.height||source.naturalHeight;
    if(!sourceWidth||!sourceHeight)throw new Error('The selected image has invalid dimensions.');
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)throw new Error('This browser cannot prepare the selected image for upload.');
    const drawAt=maxEdge=>{
      const scale=Math.min(1,maxEdge/Math.max(sourceWidth,sourceHeight));
      canvas.width=Math.max(1,Math.round(sourceWidth*scale));
      canvas.height=Math.max(1,Math.round(sourceHeight*scale));
      ctx.fillStyle='#ffffff';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(source,0,0,canvas.width,canvas.height);
    };
    const encode=quality=>new Promise((resolve,reject)=>{
      canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Image compression failed. Try another photo.')),'image/jpeg',quality);
    });
    drawAt(1600);
    let blob=await encode(0.86);
    if(blob.size>4.8*1024*1024)blob=await encode(0.72);
    if(blob.size>4.8*1024*1024){drawAt(1280);blob=await encode(0.68);}
    if(blob.size>5*1024*1024)throw new Error('This photo is still larger than 5 MB after compression. Choose a smaller image.');
    const name=(file.name.replace(/\.[^.]+$/,'')||'medimate-photo')+'.jpg';
    return new File([blob],name,{type:'image/jpeg',lastModified:Date.now()});
  }finally{
    source.close?.();
    cleanup();
  }
}

async function submitForm(form){
  const kind=form.dataset.form;const fd=new FormData(form);const v=Object.fromEntries(fd.entries());
  const patientId=v.patient_id||activePatient()?.id;
  if(kind==='link-patient'){
    if(state.demo){toast('Demo mode: patient linking is simulated.','success');return;}
    const {data:linkedPatientId,error}=await supabase.rpc('link_patient_with_code',{p_code:v.code});
    if(error)throw error;
    if(!linkedPatientId)throw new Error('The patient link was not confirmed by the database.');
    const linkedRows=await queryTable('patient_profiles','*',q=>q.eq('id',linkedPatientId));
    if(linkedRows!==null&&linkedRows[0]){
      state.patients=[...state.patients.filter(p=>p.id!==linkedPatientId),linkedRows[0]];
      state.selectedPatient=linkedPatientId;
    }
    await finishSavedMutation('Your patient profile is connected.');
    return;
  }
  if(kind==='link-doctor'){
    if(state.role!=='guardian')throw new Error('Only the Guardian can connect a Doctor to this patient.');
    if(state.demo){closeModal();toast('Demo mode: use a real Doctor invite code to test Guardian-authorised linking.','');return;}
    const code=String(v.doctor_code||'').trim().toUpperCase();
    if(!/^MEDDOC-[A-F0-9]{10}$/.test(code))throw new Error('Enter the complete Doctor invite code in the MEDDOC-XXXXXXXXXX format.');
    const {data,error}=await supabase.rpc('link_doctor_by_code',{p_patient_id:patientId,p_doctor_code:code});
    if(error)throw error;if(!data)throw new Error('Doctor link was not confirmed by the database.');
    closeModal();await finishSavedMutation('Doctor connected to this patient.');return;
  }
  if(kind==='save-patient'){
    if(state.demo){const id=form.dataset.id||`demo-patient-${Date.now()}`;const row={id,...v,created_by:'demo-user',link_code:form.dataset.id?state.patients.find(p=>p.id===id)?.link_code:'DEMO-'+Math.floor(Math.random()*9999)};state.patients=form.dataset.id?state.patients.map(p=>p.id===id?row:p):[...state.patients,row];closeModal();renderShell();toast('Demo patient saved.','success');return;}
    const patientPayload={...v,date_of_birth:v.date_of_birth||null};
    let savedPatient;
    if(form.dataset.id){
      const {data,error}=await supabase.from('patient_profiles').update(patientPayload).eq('id',form.dataset.id).select().single();
      if(error)throw error;
      savedPatient=data;
    }else{
      const {data,error}=await supabase.rpc('create_patient_with_guardian',{
        p_full_name:patientPayload.full_name,
        p_date_of_birth:patientPayload.date_of_birth,
        p_gender:patientPayload.gender||null,
        p_phone:patientPayload.phone||null,
        p_email:patientPayload.email||null,
        p_address:patientPayload.address||null,
        p_emergency_contact_name:patientPayload.emergency_contact_name||null,
        p_emergency_contact_phone:patientPayload.emergency_contact_phone||null,
        p_medical_notes:patientPayload.medical_notes||null
      });
      if(error)throw error;
      savedPatient=Array.isArray(data)?data[0]:data;
    }
    if(!savedPatient)throw new Error('Patient details were not saved. No database record was returned.');
    state.patients=form.dataset.id?state.patients.map(p=>p.id===savedPatient.id?savedPatient:p):[savedPatient,...state.patients];
    state.selectedPatient=savedPatient.id;
    closeModal();await finishSavedMutation('Patient details saved.');return;
  }
  if(kind==='save-medicine'){
    if(state.role!=='guardian')throw new Error('Medicine changes require Guardian approval. Doctor proposals are not yet available; no active record was changed.');
    
    const current=form.dataset.id?state.medicines.find(m=>m.id===form.dataset.id):null;
    const image=fd.get('image');
    let imagePath=current?.image_path||null;
    if(state.demo){
      const imageUrl=image&&image.size?URL.createObjectURL(image):current?.image_url||null;
      const payload={patient_id:patientId,created_by:'demo-user',name:v.name,strength:v.strength,dosage_form:v.dosage_form,dose_amount:Number(v.dose_amount),dose_unit:v.dose_unit,route:v.route,start_date:v.start_date||null,end_date:v.end_date||null,instructions:v.instructions,is_active:true,image_url:imageUrl};
      const id=form.dataset.id||`demo-med-${Date.now()}`;state.medicines=form.dataset.id?state.medicines.map(m=>m.id===id?{...m,...payload}:m):[...state.medicines,{...payload,id}];const draft=state.scheduleDraft;state.scheduleDraft=null;closeModal();if(draft)resumeScheduleDraft(draft,id);else renderShell();toast('Demo medicine saved.','success');return;
    }
    let uploadedImagePath=null;
    if(image&&image.size){
      if(image.size>15*1024*1024)throw new Error('Original medicine photo must be 15 MB or smaller.');
      const optimized=await compressImage(image);
      if(optimized.size>5*1024*1024)throw new Error('The optimized photo is still larger than 5 MB. Choose a smaller image.');
      const path=`${patientId}/medicines/${crypto.randomUUID()}.jpg`;
      const {error:uploadError}=await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).upload(path,optimized,{contentType:'image/jpeg',upsert:false});
      if(uploadError)throw uploadError;imagePath=path;uploadedImagePath=path;
    }
    const payload={name:v.name,strength:v.strength,dosage_form:v.dosage_form,dose_amount:Number(v.dose_amount),dose_unit:v.dose_unit,route:v.route,start_date:v.start_date||null,end_date:v.end_date||null,instructions:v.instructions,is_active:current?.is_active??true,image_path:imagePath};
    if(!current){payload.patient_id=patientId;payload.created_by=state.user.id;}
    const q=current?supabase.from('medicines').update(payload).eq('id',current.id):supabase.from('medicines').insert(payload);
    const {data:savedMedicine,error}=await q.select().single();
    if(error){if(uploadedImagePath)await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).remove([uploadedImagePath]);throw error;}
    if(!savedMedicine){if(uploadedImagePath)await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).remove([uploadedImagePath]);throw new Error('Medicine was not saved. No database row was returned.');}
    if(uploadedImagePath&&current?.image_path)await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).remove([current.image_path]);
    state.medicines=current?state.medicines.map(m=>m.id===savedMedicine.id?savedMedicine:m):[savedMedicine,...state.medicines];
    const pendingSchedule=state.scheduleDraft;state.scheduleDraft=null;
    closeModal();await finishSavedMutation('Medicine saved.');if(pendingSchedule)resumeScheduleDraft(pendingSchedule,savedMedicine.id);return;
  }
  if(kind==='save-device'){
    const payload={patient_id:patientId,device_name:v.device_name||'Medimate Smart Dispenser',device_code:v.device_code.trim(),battery_capacity_mah:null,average_current_ma:null};
    if(state.demo){const id=`demo-device-${Date.now()}`;state.devices.push({id,...payload,battery_percent:null});for(let n=1;n<=21;n++)state.slots.push({id:`${id}-${n}`,device_id:id,slot_number:n,slot_label:`Slot ${String(n).padStart(2,'0')}`});closeModal();renderShell();toast('Demo device and 21 slots created.','success');return;}
    const {data:savedDevice,error}=await supabase.rpc('register_medimate_device',{
      p_patient_id:patientId,
      p_device_name:payload.device_name,
      p_device_code:payload.device_code,
      p_battery_capacity_mah:null,
      p_average_current_ma:null
    });
    if(error)throw error;
    if(!savedDevice?.id)throw new Error('Device was not saved. No database record was returned.');
    state.devices=[savedDevice,...state.devices];
    closeModal();await finishSavedMutation('Device registered with 21 empty slots.');return;
  }
  if(kind==='save-schedule'){
    if(state.role!=='guardian')throw new Error('Only the Guardian can create or edit medicine schedules.');
    const current=form.dataset.id?state.schedules.find(s=>s.id===form.dataset.id):null;
    const day=Number(v.day_of_week);
    if(!Number.isInteger(day)||day<0||day>6)throw new Error('Choose a weekday.');
    const selectedIds=[...new Set(fd.getAll('medicine_ids').map(String).filter(Boolean))];
    if(!selectedIds.length)throw new Error('Select at least one medicine for this dose.');
    if(selectedIds.length>10)throw new Error('A single dose can contain up to 10 medicine types.');
    const medicineItems=selectedIds.map((medicineId,index)=>{
      const medicine=state.medicines.find(m=>m.id===medicineId&&m.patient_id===v.patient_id&&m.is_active!==false);
      const amount=Number(v['item_dose_'+medicineId]||medicine?.dose_amount||1);
      const unit=String(v['item_unit_'+medicineId]||medicine?.dose_unit||'tablet');
      if(!medicine||!Number.isFinite(amount)||amount<=0||!unit)throw new Error('Check the medicine and dose details for every selected medicine.');
      return {medicine_id:medicineId,dose_amount:amount,dose_unit:unit};
    });
    const primary=medicineItems[0];
    const deviceId=v.device_id||null,slot=deviceId&&v.slot_number?Number(v.slot_number):null;
    if(deviceId&&!slot)throw new Error('Choose a physical slot for this device.');
    if(slot&&(!Number.isInteger(slot)||slot<1||slot>21))throw new Error('Slot number must be between 1 and 21.');
    const device=deviceId?state.devices.find(d=>d.id===deviceId&&d.patient_id===v.patient_id):null;
    if(deviceId&&!device)throw new Error('Choose a dispenser assigned to the selected patient.');
    const startDate=v.start_date||todayISO(),endDate=v.end_date||null;
    if(endDate&&endDate<startDate)throw new Error('End date must be on or after the start date.');
    const targetSlot=deviceId&&slot?state.slots.find(x=>x.device_id===deviceId&&Number(x.slot_number)===slot):null;
    if(deviceId&&slot&&!targetSlot)throw new Error('That dispenser slot was not found. Refresh device status and reopen this form.');
    if(targetSlot?.schedule_id&&targetSlot.schedule_id!==current?.id)throw new Error('That slot is already assigned. Choose a free slot.');
    const payload={medicine_id:primary.medicine_id,device_id:deviceId,slot_number:slot,days_of_week:[day],scheduled_time:v.scheduled_time,dose_amount:primary.dose_amount,dose_unit:primary.dose_unit,reminder_minutes:[Number(v.guardian_reminder||15),Number(v.patient_reminder||5)],start_date:startDate,end_date:endDate,is_active:current?.is_active??true};
    if(!current)payload.patient_id=v.patient_id;
    if(state.demo){
      const scheduleId=current?.id||'demo-sch-'+Date.now();
      const saved={id:scheduleId,...payload};
      state.schedules=current?state.schedules.map(row=>row.id===current.id?saved:row):[saved,...state.schedules];
      state.scheduleItems=state.scheduleItems.filter(item=>item.schedule_id!==scheduleId).concat(medicineItems.map((item,index)=>({id:'demo-schedule-item-'+scheduleId+'-'+index,schedule_id:scheduleId,...item,position:index+1})));
      const previous=state.slots.find(x=>x.device_id===current?.device_id&&Number(x.slot_number)===Number(current?.slot_number));
      if(previous&&(current.device_id!==deviceId||Number(current.slot_number)!==Number(slot))){previous.schedule_id=null;previous.medicine_id=null;}
      if(deviceId&&slot){const target=state.slots.find(x=>x.device_id===deviceId&&Number(x.slot_number)===slot);if(target){target.schedule_id=scheduleId;target.medicine_id=primary.medicine_id;}}
      closeModal();renderShell();toast('Demo dose schedule saved.','success');return;
    }
    const {data:savedSchedule,error}=await supabase.rpc('save_medication_schedule_bundle',{
      p_schedule_id:current?.id||null,p_patient_id:v.patient_id,p_medicine_id:primary.medicine_id,
      p_device_id:deviceId,p_slot_number:slot,p_days_of_week:[day],p_scheduled_time:v.scheduled_time,
      p_dose_amount:primary.dose_amount,p_dose_unit:primary.dose_unit,
      p_reminder_minutes:[Number(v.guardian_reminder||15),Number(v.patient_reminder||5)],
      p_start_date:startDate,p_end_date:endDate,p_is_active:current?.is_active??true,p_items:medicineItems
    });
    if(error)throw error;
    const savedRow=Array.isArray(savedSchedule)?savedSchedule[0]:savedSchedule;
    if(!savedRow?.id)throw new Error('The schedule and medicine bundle were not saved.');
    state.schedules=current?state.schedules.map(row=>row.id===savedRow.id?savedRow:row):[savedRow,...state.schedules];
    state.scheduleItems=state.scheduleItems.filter(item=>item.schedule_id!==savedRow.id).concat(savedRow.items||[]);
    if(current?.device_id&&current?.slot_number&&(current.device_id!==deviceId||Number(current.slot_number)!==Number(slot))){const oldSlot=state.slots.find(x=>x.device_id===current.device_id&&Number(x.slot_number)===Number(current.slot_number));if(oldSlot){oldSlot.schedule_id=null;oldSlot.medicine_id=null;}}
    if(deviceId&&slot){let target=state.slots.find(x=>x.device_id===deviceId&&Number(x.slot_number)===Number(slot));if(!target){target={id:'local-slot-'+deviceId+'-'+slot,device_id:deviceId,slot_number:slot,slot_label:'Slot '+String(slot).padStart(2,'0')};state.slots.push(target);}target.schedule_id=savedRow.id;target.medicine_id=primary.medicine_id;}
    closeModal();await finishSavedMutation(current?'Dose schedule updated.':'Dose schedule saved.');return;
  }
  if(kind==='save-prescription'){
    if(state.role!=='guardian')throw new Error('Only the Guardian can add or edit prescription records.');
    if(state.role!=='guardian')throw new Error('Only Guardians can add or edit prescription records.');
    const existing=form.dataset.id?state.prescriptions.find(row=>row.id===form.dataset.id):null;
    let filePath=existing?.file_path||null,fileName=existing?.file_name||null;const file=fd.get('file');
    if(state.demo){
      fileName=file?.name||fileName;
      const row={id:existing?.id||'demo-rx-'+Date.now(),patient_id:patientId,doctor_name:v.doctor_name,clinic_name:v.clinic_name,prescription_date:v.prescription_date,file_name:fileName,notes:v.notes};
      state.prescriptions=existing?state.prescriptions.map(item=>item.id===existing.id?{...item,...row}:item):[row,...state.prescriptions];
      closeModal();renderShell();toast(existing?'Demo prescription updated.':'Demo prescription saved.','success');return;
    }
    let uploadedNewPath=null;
    if(file&&file.size){
      fileName=file.name;let uploadFile=file;
      if(file.type.startsWith('image/')){if(file.size>15*1024*1024)throw new Error('Original prescription image must be 15 MB or smaller.');uploadFile=await compressImage(file);}
      if(uploadFile.size>5*1024*1024)throw new Error('Uploaded file must be 5 MB or smaller after image optimization. PDF files are not compressed.');
      const ext=uploadFile.type==='image/jpeg'?'jpg':file.name.split('.').pop().toLowerCase();
      uploadedNewPath=patientId+'/'+crypto.randomUUID()+'.'+ext;
      const {error}=await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).upload(uploadedNewPath,uploadFile,{contentType:uploadFile.type||file.type,upsert:false});
      if(error)throw error;filePath=uploadedNewPath;
    }
    const payload={patient_id:patientId,uploaded_by:state.user.id,doctor_name:v.doctor_name||null,clinic_name:v.clinic_name||null,prescription_date:v.prescription_date||todayISO(),file_path:filePath,file_name:fileName,notes:v.notes||null};
    const query=existing?supabase.from('prescriptions').update(payload).eq('id',existing.id):supabase.from('prescriptions').insert(payload);
    const {data:savedPrescription,error}=await query.select().single();
    if(error){if(uploadedNewPath)await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).remove([uploadedNewPath]);throw error;}
    if(!savedPrescription){if(uploadedNewPath)await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).remove([uploadedNewPath]);throw new Error('Prescription record was not saved.');}
    if(existing?.file_path&&uploadedNewPath&&existing.file_path!==uploadedNewPath){const {error:cleanupError}=await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).remove([existing.file_path]);if(cleanupError)console.warn('Old prescription file cleanup:',cleanupError.message);}
    state.prescriptions=existing?state.prescriptions.map(row=>row.id===savedPrescription.id?savedPrescription:row):[savedPrescription,...state.prescriptions];
    closeModal();await finishSavedMutation(existing?'Prescription record updated.':'Prescription record saved.');return;
  }
  if(kind==='send-message'){
    const recipient=contactOptions(patientId).find(person=>person.id===v.recipient_user_id);if(!recipient)throw new Error('This person is not a linked contact for the selected patient.');const messageText=String(v.message_text||'').trim();if(!messageText)throw new Error('Write a message before sending.');const payload={patient_id:patientId,sender_user_id:state.user?.id,recipient_user_id:v.recipient_user_id,message_text:messageText};
    if(state.demo){state.messages.push({id:`demo-msg-${Date.now()}`,...payload,created_at:new Date().toISOString()});state.chatOpen=true;renderShell();toast('Demo message sent.','success');return;}
    const {data:savedMessage,error}=await supabase.from('messages').insert(payload).select().single();if(error)throw error;if(!savedMessage)throw new Error('Message was not saved.');
    state.messages=[...state.messages,savedMessage];state.chatOpen=true;
    await finishSavedMutation('Private message sent.');return;
  }
  if(kind==='save-doctor-profile'){
    const payload={
      doctor_user_id:state.user.id,
      registration_number:String(v.registration_number||'').trim(),
      specialization:String(v.specialization||'').trim(),
      workplace:String(v.workplace||'').trim()
    };
    
    if(state.demo){state.doctorProfile={...state.doctorProfile,...payload,verification_status:'self_registered',invite_code:state.doctorProfile?.invite_code||'MEDDOC-DEMO01'};renderShell();toast('Demo Doctor profile saved. Invite code generated.','success');return;}
    const {data:savedDoctor,error}=await supabase.rpc('register_doctor_profile',{p_registration_number:payload.registration_number,p_specialization:payload.specialization,p_workplace:payload.workplace});
    if(error)throw error;
    if(!savedDoctor)throw new Error('Professional details were not saved. No database record was returned.');
    state.doctorProfile=savedDoctor;
    renderShell();
    toast('Professional details saved. Your account is self-registered; credentials have not been independently verified.','success');
    return;
  }
  if(kind==='change-password'){
    if(!state.user)throw new Error('Please sign in again before changing your password.');
    if(state.demo){toast('Password changes are unavailable in demo mode.','');return;}
    const current=String(v.current_password||''),next=String(v.new_password||''),confirm=String(v.confirm_password||'');
    const hasPassword=Boolean(state.user?.identities?.some(identity=>identity.provider==='email')||state.user?.app_metadata?.providers?.includes('email'));
    if((hasPassword&&!current)||next.length<8)throw new Error(hasPassword?'Enter your current password and a new password of at least 8 characters.':'Enter a new password of at least 8 characters.');
    if(next!==confirm)throw new Error('The new passwords do not match.');
    if(hasPassword&&next===current)throw new Error('Choose a password different from your current password.');
    if(hasPassword){const email=state.user?.email;if(!email)throw new Error('This account has no email address for password verification.');const {error:reauthError}=await supabase.auth.signInWithPassword({email,password:current});if(reauthError)throw new Error('Current password is incorrect. Please check it and try again.');}
    const {error:updateError}=await supabase.auth.updateUser({password:next});
    if(updateError)throw updateError;
    form.reset();toast('Password updated successfully.','success');return;
  }
  if(kind==='save-profile'){
    const payload={full_name:v.full_name,phone:v.phone};if(state.demo){state.profile={...state.profile,...payload};renderShell();toast('Demo profile updated.','success');return;}
    const {data:savedProfile,error}=await supabase.from('profiles').update(payload).eq('id',state.user.id).select().single();if(error)throw error;if(!savedProfile)throw new Error('Profile changes were not saved.');state.profile={...state.profile,...savedProfile};renderShell();toast('Profile updated.','success');return;
  }
  if(kind==='save-preferences'){
    const payload={user_id:state.user?.id||'demo-user',guardian_lead_minutes:Number(v.guardian_lead_minutes),patient_lead_minutes:Number(v.patient_lead_minutes),missed_dose_grace_minutes:Number(v.missed_dose_grace_minutes||30),missed_dose_alert:fd.has('missed_dose_alert')};
    if(state.demo){toast('Demo reminder preferences saved.','success');return;}
    const {data:savedPreferences,error}=await supabase.from('notification_preferences').upsert(payload,{onConflict:'user_id'}).select().single();if(error)throw error;if(!savedPreferences)throw new Error('Reminder preferences were not saved.');state.notificationPreferences=savedPreferences;renderShell();toast('Reminder preferences saved.','success');return;
  }
}

function closeModal(){ $('#modal-backdrop')?.remove(); }
function resumeScheduleDraft(draft,medicineId=''){
  if(!draft)return;
  state.selectedPatient=draft.patient_id||state.selectedPatient;
  const selectedIds=[...(Array.isArray(draft.medicine_ids)?draft.medicine_ids:[])];
  if(draft.medicine_id&&!selectedIds.includes(draft.medicine_id))selectedIds.push(draft.medicine_id);
  if(medicineId&&!selectedIds.includes(medicineId))selectedIds.push(medicineId);
  renderModal('schedule');
  const form=$('#modal-backdrop form[data-form="save-schedule"]');
  if(!form)return;
  Object.entries(draft).filter(([name])=>name!=='medicine_ids'&&name!=='medicine_id').forEach(([name,value])=>{
    const control=form.elements.namedItem(name);
    if(control&&typeof value!=='undefined')control.value=value;
  });
  form.querySelectorAll('input[name="medicine_ids"]').forEach(control=>{control.checked=selectedIds.includes(control.value);});
  const primary=form.elements.namedItem('medicine_id');if(primary)primary.value=selectedIds[0]||'';
  const device=form.elements.namedItem('device_id');
  if(device)device.dispatchEvent(new Event('change',{bubbles:true}));
  if(draft.slot_number&&form.elements.namedItem('slot_number'))form.elements.namedItem('slot_number').value=draft.slot_number;
}
function closeModalAndRestoreSchedule(){
  const draft=state.scheduleDraft;state.scheduleDraft=null;closeModal();if(draft)resumeScheduleDraft(draft);
}
const DEVICE_API_URL=MEDIMATE_CONFIG.SUPABASE_URL.replace(/\/$/,'')+'/functions/v1/'+MEDIMATE_CONFIG.DEVICE_FUNCTION;
async function provisionDevice(id){
  if(state.role!=='guardian')throw new Error('Only the linked guardian can provision a dispenser.');
  if(state.demo){toast('Device setup is only simulated in demo mode.','success');return;}
  if(!confirm('Generate a new device key? This replaces the previous key. An ESP32 using the old key will go offline until reconfigured.'))return;
  const {data,error}=await supabase.functions.invoke(MEDIMATE_CONFIG.DEVICE_FUNCTION,{body:{action:'provision',device_id:id}});
  if(error)throw error;
  const token=data?.device_token;if(!token)throw new Error(data?.error||'No device token returned.');
  const config=[`DEVICE_ID=${data.device_id||id}`,`DEVICE_TOKEN=${token}`,`DEVICE_API_URL=${DEVICE_API_URL}`].join('\n');
  app.insertAdjacentHTML('beforeend',`<div class="modal-backdrop" id="device-token-modal"><div class="modal"><div class="modal-head"><h3>ESP32 setup details</h3><button class="close-modal" data-action="close-device-token">×</button></div><div class="alert alert-warning">This is a secret key shown only once. It replaces any previous key for this dispenser. Never publish it or share it in screenshots.</div><div class="field"><label>Device ID</label><div class="code-display">${esc(data.device_id||id)}</div></div><div class="field"><label>Device token</label><div class="code-display" id="device-token-value">${esc(token)}</div></div><div class="field"><label>HTTPS API endpoint</label><div class="code-display">${esc(DEVICE_API_URL)}</div></div><div class="field"><label>Copy-ready device configuration</label><pre class="device-config-copy" id="device-config-value">${esc(config)}</pre></div><p class="metric-note">Enter these values in the ESP32 local setup page together with your home Wi-Fi credentials. Follow the dedicated ESP32 guide.</p><div class="form-actions"><button class="btn btn-outline" data-action="close-device-token">Close</button><button class="btn btn-primary" data-action="copy-device-config">Copy setup details</button></div></div></div>`);
}
async function openPrescription(path){
  const result=await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).createSignedUrl(path,300);
  if(!result||result.error)throw result?.error||new Error('The prescription file could not be opened.');
  const signedUrl=result.data?.signedUrl;
  if(!signedUrl)throw new Error('No secure file link was returned. Retry loading and try again.');
  window.open(signedUrl,'_blank','noopener');
}
async function linkDoctor(patientId){
  state.selectedPatient=patientId;renderModal('doctor-link',patientId);
}

async function refreshDoctorVerificationStatus(){
  if(state.demo){
    toast('Demo account status is simulated.','');
    return;
  }
  if(!state.user)throw new Error('Please sign in again to check your Doctor account status.');

  const {data:authData,error:authError}=await supabase.auth.getUser();
  if(authError)throw authError;
  if(!authData?.user)throw new Error('Your session has expired. Please sign in again.');

  const [profileResult,doctorResult]=await Promise.all([
    supabase.from('profiles').select('*').eq('id',authData.user.id).single(),
    supabase.from('doctor_profiles').select('*').eq('doctor_user_id',authData.user.id).maybeSingle()
  ]);
  if(profileResult.error)throw profileResult.error;
  if(doctorResult.error)throw doctorResult.error;
  if(profileResult.data?.role!=='doctor')throw new Error('This account is not registered as a Doctor.');

  state.user=authData.user;
  state.profile=profileResult.data;
  state.role='doctor';
  state.doctorProfile=doctorResult.data;

  const doctorEnabled=state.profile.account_status==='active'&&['self_registered','verified'].includes(state.doctorProfile?.verification_status);
  if(doctorEnabled)await loadUserData();
  renderShell();
  toast(
    doctorEnabled
      ?'Doctor workspace ready. Patients appear after a Guardian links your account.'
      :'This Doctor account is not active. Please contact Medimate support.',
    doctorEnabled?'success':'error'
  );
}

// Global actions
app.addEventListener('pointerdown',e=>{
 const launcher=e.target.closest('.chat-launcher');if(!launcher||e.button!==0)return;
 const root=launcher.closest('.chat-widget-root');if(!root)return;
 state.dragState={pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,originX:root.getBoundingClientRect().left,originY:root.getBoundingClientRect().top,moved:false};
});
document.addEventListener('pointermove',e=>{
 const drag=state.dragState;if(!drag||e.pointerId!==drag.pointerId)return;
 const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY;
 if(Math.abs(dx)+Math.abs(dy)>7){drag.moved=true;state.dragMoved=true;}
 if(!drag.moved)return;
 const x=Math.max(8,Math.min(innerWidth-72,drag.originX+dx)),y=Math.max(8,Math.min(innerHeight-72,drag.originY+dy));
 const root=$('.chat-widget-root');if(root){root.style.left=x+'px';root.style.top=y+'px';root.style.right='auto';root.style.bottom='auto';}
});
document.addEventListener('pointerup',e=>{
 const drag=state.dragState;if(!drag||e.pointerId!==drag.pointerId)return;
 if(drag.moved){const root=$('.chat-widget-root');if(root){const rect=root.getBoundingClientRect();state.messengerPosition={x:rect.left,y:rect.top};try{localStorage.setItem('medimate-chat-position',JSON.stringify(state.messengerPosition));}catch{}}}
 state.dragState=null;
});

app.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-action]');if(!btn)return;const action=btn.dataset.action;
  try{
    if(action==='toggle-theme'){toggleTheme();return;}
    if(action==='download-report'){await downloadCareReport();toast('PDF report generated from available records.','success');return;}
    if(action==='stay-in-app'){$('#exit-confirm-modal')?.remove();return;}
    if(action==='leave-app'){$('#exit-confirm-modal')?.remove();state.allowExit=true;history.go(-2);return;}
    if(action==='toggle-nav'){state.menuOpen=!state.menuOpen;renderShell();return;}
    if(action==='toggle-chat'){if(state.dragMoved){state.dragMoved=false;return;}state.chatOpen=!state.chatOpen;state.quickHelpOpen=false;renderShell();return;}
    if(action==='toggle-quick-help'){state.quickHelpOpen=!state.quickHelpOpen;state.chatOpen=false;renderShell();return;}
    if(action==='toggle-profile-menu'){state.profileMenuOpen=!state.profileMenuOpen;renderShell();return;}
    if(action==='select-chat-contact'){
      state.chatContactId=btn.dataset.id;state.chatNewConversation=false;
      const patient=activePatient(),now=new Date().toISOString();
      if(state.demo){state.messages=state.messages.map(m=>m.patient_id===patient?.id&&m.sender_user_id===btn.dataset.id&&m.recipient_user_id===state.user?.id&&!m.read_at?{...m,read_at:now}:m);}
      else if(patient){const {data:readRows,error}=await supabase.from('messages').update({read_at:now}).eq('patient_id',patient.id).eq('sender_user_id',btn.dataset.id).eq('recipient_user_id',state.user.id).is('read_at',null).select('id');if(error)console.warn('Message read receipt:',error.message);else{const ids=new Set((readRows||[]).map(row=>row.id));state.messages=state.messages.map(m=>ids.has(m.id)?{...m,read_at:now}:m);}}
      renderShell();return;
    }
    if(action==='new-chat'){state.chatNewConversation=true;state.chatContactId='';renderShell();return;}
    if(action==='open-new-chat'){const selected=$('#chat-new-contact')?.value;if(!selected)throw new Error('Choose a linked contact first.');state.chatContactId=selected;state.chatNewConversation=false;renderShell();return;}
    if(action==='close-chat'||action==='minimize-chat'){state.chatOpen=false;renderShell();return;}
    if(action==='chat-quick'){const input=$('#chat-message-input');if(input){input.value=btn.dataset.message||'';input.focus();}return;}
    if(action==='refresh-devices'){await refreshDeviceStatus();return;}
    if(action==='copy-device-config'){await navigator.clipboard.writeText($('#device-config-value')?.textContent||'');toast('ESP32 setup details copied.','success');return;}
    if(action==='close-nav'){state.menuOpen=false;renderShell();return;}
    if(action==='select-role'){state.role=btn.dataset.role;renderAuth();}
    if(action==='back-to-signin'){state.mode='signin';renderAuth();return;}
    if(action==='toggle-auth'){state.mode=state.mode==='signup'?'signin':'signup';renderAuth();}
    if(action==='demo'){setDemo(state.role);}
    if(action==='google-signin'){await handleGoogle();}
    if(action==='navigate'){state.menuOpen=false;state.profileMenuOpen=false;state.quickHelpOpen=false;navigateToPage(btn.dataset.page);return;}
    if(action==='check-doctor-status'){await refreshDoctorVerificationStatus();return;}
    if(action==='retry-data-load'){await loadUserData();renderShell();if(!state.dataLoadErrors.length)toast('Saved information refreshed.','success');else toast('Some sections are still unavailable. Please try again later.','error');return;}
    if(action==='edit-schedule'){if(state.role!=='guardian')throw new Error('Only guardians can edit schedules.');renderModal('schedule',btn.dataset.id);return;}
    if(action==='toggle-schedule'){
      if(state.role!=='guardian')throw new Error('Only guardians can manage schedules.');
      const next=btn.dataset.active!=='true';
      if(!confirm(next?'Activate this schedule?':'Pause this schedule? The dispenser will no longer receive this dose until reactivated.'))return;
      if(state.demo){state.schedules=state.schedules.map(s=>s.id===btn.dataset.id?{...s,is_active:next}:s);renderShell();return;}
      const current=state.schedules.find(s=>s.id===btn.dataset.id);
      if(!current)throw new Error('The schedule could not be found. Refresh and try again.');
      const {data,error}=await supabase.rpc('save_medication_schedule',{
        p_schedule_id:current.id,p_patient_id:current.patient_id,p_medicine_id:current.medicine_id,
        p_device_id:current.device_id||null,p_slot_number:current.slot_number??null,
        p_days_of_week:current.days_of_week,p_scheduled_time:current.scheduled_time,
        p_dose_amount:Number(current.dose_amount),p_dose_unit:current.dose_unit,
        p_reminder_minutes:current.reminder_minutes,p_start_date:current.start_date,
        p_end_date:current.end_date||null,p_is_active:next
      });
      if(error)throw error;
      const saved=Array.isArray(data)?data[0]:data;
      if(!saved?.id)throw new Error('Schedule status was not updated.');
      state.schedules=state.schedules.map(s=>s.id===saved.id?saved:s);
      await finishSavedMutation(next?'Schedule activated.':'Schedule paused.');return;
    }
    if(action==='logout'||action==='sign-out'){if(!state.demo)await supabase.auth.signOut();Object.assign(state,{mode:'signin',role:'guardian',demo:false,user:null,profile:null,menuOpen:false,chatOpen:false,chatContactId:'',scheduleDraft:null,page:'dashboard',dataLoadErrors:[],patients:[],medicines:[],schedules:[],devices:[],deviceEvents:[],prescriptions:[],logs:[],messages:[],notifications:[],profiles:[],doctorPatientLinks:[],doctorProfile:null,notificationPreferences:null,selectedPatient:'',demoData:null,passwordRecovery:false});updateRoute('dashboard',true);renderAuth();}
    if(action==='open-modal'){if(btn.dataset.modal==='patient'&&state.role!=='guardian')throw new Error('Only a guardian can create or manage patient profiles.');if(btn.dataset.patient)state.selectedPatient=btn.dataset.patient;renderModal(btn.dataset.modal);}
    if(action==='close-modal'){closeModalAndRestoreSchedule();return;}
    if(action==='edit-patient'){renderModal('patient',btn.dataset.id);}
    if(action==='edit-medicine'){renderModal('medicine',btn.dataset.id);}
    if(action==='add-medicine-from-schedule'){
      const form=$('#modal-backdrop form[data-form="save-schedule"]');if(!form)throw new Error('The schedule form is no longer open.');
      state.scheduleDraft=Object.fromEntries(new FormData(form).entries());state.scheduleDraft.medicine_ids=new FormData(form).getAll('medicine_ids');state.selectedPatient=state.scheduleDraft.patient_id||state.selectedPatient;
      closeModal();renderModal('medicine');return;
    }
    if(action==='delete-medicine'){
      if(!confirm('Remove this medicine? Existing history records will be retained where possible.'))return;
      if(state.demo){state.medicines=state.medicines.filter(m=>m.id!==btn.dataset.id);state.schedules=state.schedules.filter(s=>s.medicine_id!==btn.dataset.id);renderShell();toast('Demo medicine removed.','success');return;}
      const {data:updatedMedicine,error}=await supabase.from('medicines').update({is_active:false}).eq('id',btn.dataset.id).select('id').single();if(error)throw error;if(!updatedMedicine)throw new Error('Medicine was not deactivated.');
      state.medicines=state.medicines.map(m=>m.id===updatedMedicine.id?{...m,is_active:false}:m);
      await finishSavedMutation('Medicine deactivated.');
    }
    if(action==='copy-code'){await navigator.clipboard.writeText(btn.dataset.code);toast('Patient link code copied.','success');}
    if(action==='link-doctor'){state.selectedPatient=btn.dataset.id;renderModal('doctor-link',btn.dataset.id);return;}
    if(action==='select-patient'){state.selectedPatient=btn.dataset.id;navigateToPage(btn.dataset.page||'dashboard');}
    if(action==='simulate-dose'){
      if(!state.demo){throw new Error('Device events must come from the ESP32 hardware in a live account.');}
      const device=state.devices.find(d=>d.id===btn.dataset.id);
      const schedule=state.schedules.find(s=>s.device_id===btn.dataset.id&&s.is_active);
      if(!device||!schedule)throw new Error('Add an active schedule to this demo device first.');
      const now=new Date();const scheduled=new Date(now);const [hh,mm]=String(schedule.scheduled_time).split(':');scheduled.setHours(Number(hh),Number(mm),0,0);
      const eventId=`demo-event-${Date.now()}`;
      state.logs.unshift({id:eventId,patient_id:device.patient_id,schedule_id:schedule.id,medicine_id:schedule.medicine_id,device_id:device.id,slot_number:schedule.slot_number,status:'taken',confirmation_source:'device_button',scheduled_for:scheduled.toISOString(),confirmed_at:now.toISOString(),notes:'Demo-only simulated compartment sensor confirmation'});
      state.notifications.unshift({id:`demo-notice-${Date.now()}`,recipient_user_id:state.user.id,patient_id:device.patient_id,title:'Compartment sensor confirmation',body:`Demo compartment sensor confirmation received for slot ${schedule.slot_number}.`,category:'medication',is_read:false,created_at:now.toISOString()});
      renderShell();toast('Demo compartment sensor event recorded.','success');return;
    }
    if(action==='provision-device'){await provisionDevice(btn.dataset.id);}
    if(action==='configure-slots'){state.selectedPatient=state.devices.find(d=>d.id===btn.dataset.id)?.patient_id||state.selectedPatient;navigateToPage('schedule');}
    if(action==='copy-device-token'){await navigator.clipboard.writeText($('#device-token-value')?.textContent||'');toast('Device key copied.','success');}
    if(action==='close-device-token'){$('#device-token-modal')?.remove();}
    if(action==='open-prescription'){await openPrescription(btn.dataset.path);}
    if(action==='edit-prescription'){if(state.role!=='guardian')throw new Error('Only Guardians can edit prescription records.');renderModal('prescription',btn.dataset.id);return;}
    if(action==='delete-prescription'){
      if(state.role!=='guardian')throw new Error('Only Guardians can delete prescription records.');
      if(!confirm('Delete this prescription record and its attached file?'))return;
      const rx=state.prescriptions.find(row=>row.id===btn.dataset.id);if(!rx)throw new Error('Prescription record not found.');
      if(state.demo){state.prescriptions=state.prescriptions.filter(row=>row.id!==rx.id);renderShell();return;}
      const {error}=await supabase.from('prescriptions').delete().eq('id',rx.id);if(error)throw error;
      if(rx.file_path){const {error:storageError}=await supabase.storage.from(MEDIMATE_CONFIG.STORAGE_BUCKET).remove([rx.file_path]);if(storageError)console.warn('Prescription file cleanup:',storageError.message);}
      state.prescriptions=state.prescriptions.filter(row=>row.id!==rx.id);renderShell();toast('Prescription deleted.','success');return;
    }
    if(action==='mark-all-read'){
      const unread=state.notifications.filter(n=>!n.is_read);
      if(state.demo){state.notifications=state.notifications.map(n=>({...n,is_read:true}));renderShell();return;}
      if(unread.length){const {data:rows,error}=await supabase.from('notifications').update({is_read:true}).eq('recipient_user_id',state.user.id).eq('is_read',false).select('id');if(error)throw error;const ids=new Set((rows||[]).map(row=>row.id));state.notifications=state.notifications.map(n=>ids.has(n.id)?{...n,is_read:true}:n);}
      renderShell();toast('All notifications marked as read.','success');return;
    }
    if(action==='mark-read'){
      if(state.demo){state.notifications=state.notifications.map(n=>n.id===btn.dataset.id?{...n,is_read:true}:n);renderShell();return;}
      const {data:updatedNotice,error}=await supabase.from('notifications').update({is_read:true}).eq('id',btn.dataset.id).select('id').single();if(error)throw error;if(!updatedNotice)throw new Error('Notification could not be marked as read.');
      state.notifications=state.notifications.map(n=>n.id===updatedNotice.id?{...n,is_read:true}:n);
      await finishSavedMutation('Notification marked as read.');
    }
    if(action==='forgot-password'){state.mode='recovery';renderAuth();return;}
  }catch(err){console.error(err);toast(err.message||'Action could not be completed.','error');}
});

app.addEventListener('change',e=>{
  const field=e.target;
  if(field.matches('select[data-action="chat-contact-change"]')||field.matches('select[name="recipient_user_id"]')){state.chatContactId=field.value;renderShell();return;}
  if(field.matches('select[data-action="patient-filter"]')){
    state.selectedPatient=field.value;state.chatContactId='';renderShell();return;
  }
  if(field.matches('select[name="device_id"]')){
    const form=field.closest('form[data-form="save-schedule"]');if(!form)return;
    const slots=form.querySelector('select[name="slot_number"]');if(!slots)return;
    const scheduleId=form.dataset.id||'';
    const selectedDevice=field.value;
    const current=state.schedules.find(s=>s.id===scheduleId);
    const selectedSlot=current?.device_id===selectedDevice?Number(current.slot_number):0;
    slots.innerHTML='<option value="">No slot assigned</option>'+Array.from({length:21},(_,i)=>{
      const n=i+1,slot=state.slots.find(x=>x.device_id===selectedDevice&&Number(x.slot_number)===n);
      const occupied=slot?.schedule_id&&slot.schedule_id!==scheduleId;
      return `<option value="${n}" ${selectedSlot===n?'selected':''} ${occupied?'disabled':''}>Slot ${String(n).padStart(2,'0')}${occupied?' · Assigned':' · Available'}</option>`;
    }).join('');
  }
});

app.addEventListener('submit',async e=>{
  const form=e.target.closest('form');if(!form)return;
  if(form.id==='password-reset-form'){
    e.preventDefault();const values=Object.fromEntries(new FormData(form).entries());
    if(values.password!==values.confirm_password){toast('The passwords do not match.','error');return;}
    if(String(values.password||'').length<8){toast('Use at least 8 characters.','error');return;}
    const submit=$('button[type="submit"]',form);if(submit){submit.disabled=true;submit.textContent='Updating…';}
    try{
      const {error}=await supabase.auth.updateUser({password:values.password});if(error)throw error;
      await supabase.auth.signOut({scope:'local'});state.passwordRecovery=false;state.user=null;state.profile=null;state.mode='signin';
      const cleanUrl=new URL(location.href);cleanUrl.searchParams.delete('recovery');cleanUrl.searchParams.delete('page');history.replaceState(null,'',cleanUrl);
      renderAuth('', 'Your password has been updated. Sign in with your new password on any device.');
    }catch(err){console.error(err);toast(err.message||'Password could not be updated.','error');if(submit){submit.disabled=false;submit.textContent='Update password';}}
    return;
  }
  if(form.id==='auth-form'){
    e.preventDefault();const submit=$('button[type="submit"]',form);submit.disabled=true;submit.textContent='Please wait…';
    try{await handleAuthSubmit(form);}catch(err){console.error(err);const raw=String(err?.message||'Sign-in failed.');const friendly=/email rate limit exceeded|over_email_send_rate_limit/i.test(raw)?'Email sending is limited by Supabase. Its built-in provider allows only 2 emails per hour; a verified custom SMTP provider is required for reliable sign-up and password reset.':raw;renderAuth(friendly);}finally{if(submit.isConnected){submit.disabled=false;}}
    return;
  }
  if(!form.dataset.form)return;e.preventDefault();const submit=$('button[type="submit"]',form);if(submit){submit.disabled=true;submit.textContent='Saving…';}
  try{await submitForm(form);}catch(err){console.error(err);toast(err.message||'Could not save details.','error');if(submit?.isConnected){submit.disabled=false;submit.textContent='Save';}}
});

window.addEventListener('popstate',event=>{
 if(!(state.user||state.demo))return;
 const allowed=(navMap[state.role]||[]).map(item=>item[0]);
 if(event.state?.medimate&&allowed.includes(event.state.page)){
  state.page=event.state.page;lastMedimateUrl=location.href;state.menuOpen=false;renderShell();return;
 }
 if(event.state?.medimateExitGuard){
  const requested=new URL(location.href).searchParams.get('page')||'dashboard';
  state.page=allowed.includes(requested)?requested:'dashboard';lastMedimateUrl=location.href;state.menuOpen=false;renderShell();return;
 }
 history.pushState({medimateExitGuard:true},'',lastMedimateUrl||location.href);
 showExitConfirmation();
});
supabase.auth.onAuthStateChange((event,session)=>{if(event==='PASSWORD_RECOVERY'&&session?.user){state.user=session.user;state.passwordRecovery=true;renderPasswordReset();}});
// Patient/Doctor view updates. Data is read again when user navigates back to the app.
window.addEventListener('focus',()=>{if(state.user&&!state.demo)loadUserData().then(()=>{if($('#page-content')&&!$('#modal-backdrop')&&!$('#device-token-modal')&&!$('#exit-confirm-modal'))renderShell();});});
init();
