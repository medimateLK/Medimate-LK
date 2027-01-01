import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveReminder,nextReminder,matchingNoticeIds,reminderFailure} from '../src/lib/reminderState.js';
import {getScheduleSyncStatus,patientDevices} from '../src/lib/deviceStatus.js';
import {subscribeToCare} from '../src/lib/careUpdates.js';

const due='2027-01-01T18:35:00.000Z'; // Saturday 00:05 in Colombo
const now=Date.parse(due)+90000;
function sample() {
  const row={id:'n1',recipient_user_id:'guardian',category:'medication',patient_id:'p',
    created_at:due,is_read:false,metadata:{schedule_id:'s',slot_number:7,
      scheduled_for:due,action:'medication_confirmation'}};
  const schedule={id:'s',patient_id:'p',medicine_id:'m',slot_number:7,days_of_week:[6],
    scheduled_time:'00:05:00',is_active:true,start_date:'2027-01-02'};
  const med={id:'m',patient_id:'p',name:'Example',is_active:true};
  return {row,schedule,med,data:{profile:{id:'guardian',role:'guardian',account_status:'active'},
    patients:[{id:'p'}],medicines:[med],notifications:[row],schedules:[schedule],logs:[],scheduleItems:[]}};
}

test('a current notice resolves to the exact Sri Lanka occurrence, including midnight',()=>{
  const {row,data}=sample();
  assert.equal(resolveReminder(row,data,now).dose.scheduledFor,due);
  assert.equal(resolveReminder(row,data,Date.parse(due)-1),null);
  assert.equal(resolveReminder(row,data,Date.parse(due)+48*3600000),null);
  assert.equal(nextReminder(data,new Set(),now+600000),null);
});
test('expired, mismatched, inactive, edited and malformed alerts have no action',()=>{
  for(const patch of [{is_active:false},{days_of_week:[5]},{end_date:'2027-01-01'},
      {scheduled_time:'00:07'},{patient_id:'elsewhere'},{slot_number:8},{updated_at:new Date(now).toISOString()}]){
    const {row,schedule,data}=sample();
    Object.assign(schedule,patch);
    assert.equal(resolveReminder(row,data,now),null);
  }
  const {row,med,data}=sample();
  assert.equal(resolveReminder({...row,metadata:{...row.metadata,scheduled_for:'invalid'}},data,now),null);
  med.is_active=false;
  assert.equal(resolveReminder(row,data,now),null);
  assert.equal(resolveReminder(undefined,data,now),null);
});
test('only current active patients and guardians can act on their own notification',()=>{
  const {row,data}=sample();
  for(const bad of [{recipient_user_id:'another'},{is_read:true},{patient_id:'other'}])
    assert.equal(resolveReminder({...row,...bad},data,now),null);
  data.profile.role='doctor';
  assert.equal(resolveReminder(row,data,now),null);
  data.profile.role='patient';
  assert.ok(resolveReminder(row,data,now).dose);
  data.profile.account_status='suspended';
  assert.equal(resolveReminder(row,data,now),null);
});
test('taken, delayed and skipped notices are suppressed, device events never confirm intake',()=>{
  const {row,data}=sample();
  const log={medicine_id:'m',schedule_id:'s',status:'taken',confirmation_source:'manual',scheduled_for:due};
  for(const status of ['taken','delayed','skipped']){
    data.logs=[{...log,status}];
    assert.equal(resolveReminder(row,data,now),null);
  }
  data.logs=[{...log,confirmation_source:'device'}];
  assert.ok(resolveReminder(row,data,now).dose);
});
test('simultaneous alerts are handled one occurrence at a time and the queue advances',()=>{
  const {row,data}=sample();
  data.notifications.push({...row,id:'duplicate'}, {...row,category:'device',id:'next',metadata:{}});
  const first=nextReminder(data,new Set(),now);
  assert.deepEqual(matchingNoticeIds(data,first),['n1','duplicate']);
  const next=nextReminder(data,new Set(matchingNoticeIds(data,first)),now);
  assert.equal(next.row.id,'next');
  assert.equal(next.dose,undefined);
  assert.match(reminderFailure(new Error('Confirmation outside allowed window')),/expired/);
  assert.match(reminderFailure(new Error('Not a scheduled active occurrence')),/schedule has changed/);
});
test('dispenser selection stays patient scoped and distinguishes cloud save from sync',()=>{
  const old={id:'old',patient_id:'p',last_seen_at:'2026-12-01',status:'offline'};
  const fresh={...old,id:'fresh',status:'online',last_seen_at:due};
  const schedule={device_id:'fresh',updated_at:due,is_active:true};
  assert.deepEqual(patientDevices([old,{...fresh,id:'not-mine',patient_id:'p2'},fresh],'p',now),[fresh,old]);
  assert.equal(getScheduleSyncStatus(schedule,fresh,now).state,'pending');
  assert.equal(getScheduleSyncStatus(schedule,{...fresh,last_sync_at:due},now).state,'acknowledged');
  assert.equal(getScheduleSyncStatus(schedule,fresh,now+600000).state,'offline');
});
test('Realtime waits for authentication, scopes notices and releases listeners',async t=>{
  const events=[],handlers=[];
  const win=new EventTarget(),doc=new EventTarget();
  globalThis.window=win;globalThis.document=doc;
  t.after(()=>{delete globalThis.window;delete globalThis.document});
  const ch={on(type,opts,cb){handlers.push({opts,cb});},subscribe(){events.push('subscribe')}};
  const client={realtime:{async setAuth(){events.push('auth')}},channel:()=>ch,removeChannel(){events.push('removed')}};
  let calls=0;
  const stop=subscribeToCare(client,'me','fake',()=>calls++);
  await Promise.resolve();
  assert.deepEqual(events,['auth','subscribe']);
  const listener=handlers.find(h=>h.opts.table==='notifications');
  assert.ok(listener&&!('filter' in listener.opts));
  listener.cb({new:{recipient_user_id:'other'}});
  await new Promise(r=>setTimeout(r,300));
  assert.equal(calls,0);
  listener.cb({new:{recipient_user_id:'me'}});
  win.dispatchEvent(new Event('focus'));
  await new Promise(r=>setTimeout(r,300));
  assert.equal(calls,1);
  stop();
  assert.equal(events.at(-1),'removed');
});
test('developer attribution remains in the login page, guide and HTML, with no demo dashboard',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
  assert.match(read('src/pages/Login.jsx'),/Developed by <strong>DESMEN Solutions/);
  assert.match(read('src/components/PageHelp.jsx'),/id="development-contact-title">DESMEN Solutions/);
  assert.match(read('index.html'),/name="author" content="DESMEN Solutions"/);
  assert.doesNotMatch(read('public/dashboard-preview.html'),/Demo patient|patient-age/);
});
