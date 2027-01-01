import React,{useState} from 'react';import {Plus,Link2,HardDrive,KeyRound,CalendarDays,FileUp,Trash2,Eye,Pause,Play} from 'lucide-react';import {useCare} from '../context/CareContext';import {useAuth} from '../context/AuthContext';import {supabase,STORAGE_BUCKET,DEVICE_FUNCTION} from '../lib/supabase';import {relativeTime,formatTime,medicineName} from '../lib/data';import CareAvatar,{genderOptions,exactAge} from '../components/CareAvatar';import PatientDetailsForm,{PatientHistory} from '../components/PatientDetailsForm';import IllustratedEmpty from '../components/IllustratedEmpty';import {contactsFor} from '../lib/data';
import {getDeviceStatus,getScheduleSyncStatus,patientDevices} from '../lib/deviceStatus';
import {getSlotAvailability,colomboDate,formatScheduleSaveError} from '../lib/scheduleSlots';
const Box=({children})=><section className="panel">{children}</section>;
function Modal({title,onClose,children}){return <div className="fixed inset-0 z-50 bg-slate-950/60 grid place-items-center p-3"><section role="dialog" aria-modal="true" aria-label={title} className="panel modal-scroll w-full max-w-lg max-h-[90dvh] overflow-y-auto"><header className="flex justify-between items-center mb-4"><strong>{title}</strong><button type="button" className="secondary-btn" onClick={onClose}>Close</button></header>{children}</section></div>}
function Form({fields,onSubmit,submit='Save',children}){return <form onSubmit={onSubmit} className="grid grid-cols-2 gap-3">{fields.map(f=><label key={f.name} className={`text-xs ${f.wide?'col-span-2':''}`}>{f.label}{f.name==='gender'?<select className="field block w-full mt-1" name={f.name} defaultValue={f.value??''}>{genderOptions.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>:<input className="field block w-full mt-1" name={f.name} type={f.type||'text'} defaultValue={f.value??''} required={!!f.required} min={f.min} max={f.max} step={f.step} placeholder={f.placeholder}/>}</label>)}{children}<button className="primary-btn modal-submit col-span-2 justify-center">{submit}</button></form>}
function useAction(){const {refresh}=useCare();const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);async function run(fn){if(busy)return;setBusy(true);setError('');setNotice('');try{await fn();await refresh();setNotice('Saved successfully.')}catch(e){setError(e?.message||'The operation could not be completed.')}finally{setBusy(false)}}return {run,error,notice,busy}}
function Feedback({error,notice}){return <>{error&&<p className="text-rose-600 text-xs my-2" role="alert">{error}</p>}{notice&&<p className="text-teal-700 dark:text-teal-300 text-xs my-2" role="status">{notice}</p>}</>}
export function PatientManagement({onNavigate,onMessage}){const {data,role,patientId,setPatientId}=useCare(),{user}=useAuth(),[modal,setModal]=useState(''),{run,error,notice}=useAction();const [editPatient,setEditPatient]=useState(null);const [patientFeedback,setPatientFeedback]=useState('');async function connectPatient(e){e.preventDefault();const f=new FormData(e.currentTarget);await run(async()=>{const {data,error}=await supabase.rpc('connect_guardian_by_patient_code',{p_code:String(f.get('patient_code')||'').trim()});if(error)throw error;if(data)setPatientId(data);setModal('')})}async function link(e){e.preventDefault();const f=new FormData(e.currentTarget);await run(async()=>{const {error}=await supabase.rpc('link_doctor_by_code',{p_patient_id:patientId,p_doctor_code:String(f.get('doctor_code')).trim().toUpperCase()});if(error)throw error;setModal('')})}return <div className="page-stack"><div className="section-heading"><h2 className="font-bold text-sm">Patient profiles</h2>{role==='guardian'&&<div className="flex flex-wrap gap-2"><button className="secondary-btn" onClick={()=>setModal('connectPatient')}><Link2 size={15}/> Connect patient</button><button className="secondary-btn" disabled={!patientId} title={!patientId?'Select a patient before linking a doctor':'Connect a doctor to the active patient'} onClick={()=>setModal('link')}><Link2 size={15}/> Connect Doctor</button><button className="primary-btn" onClick={()=>setModal('add')}><Plus size={15}/> Add Patient</button></div>}</div><Feedback error={error} notice={notice}/>{patientFeedback&&<p className="text-sm text-teal-700 dark:text-teal-300" role="status">{patientFeedback}</p>}<div className="grid md:grid-cols-2 gap-3">{data.patients.map(p=><Box key={p.id}><div className="flex items-center gap-3"><CareAvatar role="patient" name={p.full_name} gender={p.gender} date_of_birth={p.date_of_birth} avatar_variant={p.avatar_variant} size={64}/><h3 className="font-bold text-base">{p.full_name}</h3></div><p className="text-xs text-slate-600 dark:text-slate-300 mt-2">Age: {exactAge(p.date_of_birth)??'Not recorded'} · {p.gender?.replaceAll('_',' ')||'Gender not recorded'} · DOB: {p.date_of_birth||'Not recorded'}</p><p className="text-xs mt-2">Phone: {p.phone||'Not recorded'}</p><p className="text-sm mt-2">Active medicines: {data.medicines.filter(m=>m.patient_id===p.id&&m.is_active!==false).length}</p><PatientHistory patient={p}/><div className="mt-3 flex flex-wrap gap-2">{role==='guardian'&&<button className="secondary-btn" onClick={()=>{setEditPatient({...p});setModal('edit');setPatientFeedback('')}}>Edit details</button>}<button className="secondary-btn" onClick={()=>{setPatientId(p.id);onNavigate?.('medicines')}}>View Plan</button><button className="secondary-btn" onClick={()=>{setPatientId(p.id);onNavigate?.('schedule')}}>Schedule</button><button className="secondary-btn" disabled={!contactsFor(data,p,user?.id).some(member=>member.patientIds?.includes(p.id))} title={!contactsFor(data,p,user?.id).some(member=>member.patientIds?.includes(p.id))?'No linked care-team contact yet':'Message linked care team'} onClick={()=>{setPatientId(p.id);const team=contactsFor(data,p,user?.id).filter(member=>member.patientIds?.includes(p.id));const contact=team.find(member=>member.id===p.linked_user_id)||team.find(member=>member.role==='guardian')||team.find(member=>member.role==='doctor')||team[0];onMessage?.(p.id,contact?.id||null)}}>Message</button></div>{role==='guardian'&&<div className="patient-link-status mt-3"><strong>{p.linked_user_id?'Account linked':'Awaiting patient account'}</strong>{p.email&&<p className="break-all">Contact email: {p.email}</p>}{!p.linked_user_id&&p.link_code&&<><p>Private link code</p><code className="break-all">{p.link_code}</code><button className="secondary-btn mt-2" type="button" onClick={()=>{navigator.clipboard.writeText(p.link_code).catch(()=>{})}}>Copy link code</button><p>Share only with the patient or their authorized representative.</p></>}</div>}</Box>)}{!data.patients.length&&<IllustratedEmpty title="No linked patients" description="Create a patient profile or link your account to get started." action={role==='guardian'?'Add Patient':undefined} onAction={()=>setModal('add')}/>}</div>{modal==='add'&&<Modal title="Add Patient" onClose={()=>setModal('')}><p className="text-sm mb-4 text-slate-600 dark:text-slate-300">Create a care profile and share the private code with your patient. If they already have a care profile, use Connect patient instead.</p><PatientDetailsForm create onClose={()=>setModal('')} onSaved={m=>{setPatientFeedback(m);setModal('')}}/></Modal>}{modal==='edit'&&editPatient&&<Modal title="Edit patient details" onClose={()=>setModal('')}><PatientDetailsForm patient={editPatient} onClose={()=>setModal('')} onSaved={m=>{setPatientFeedback(m);setModal('')}}/></Modal>}{modal==='connectPatient'&&<Modal title="Connect patient" onClose={()=>setModal('')}><p className="text-sm mb-3">Ask the patient for the private guardian invitation code from their profile.</p><Form onSubmit={connectPatient} fields={[{name:'patient_code',label:'Guardian invitation code',required:true,wide:true}]}/></Modal>}{modal==='link'&&<Modal title="Connect Doctor" onClose={()=>setModal('')}><p className="text-xs mb-3">Connect a Doctor to <strong>{data.patients.find(p=>p.id===patientId)?.full_name||'the selected patient'}</strong> using their invite code.</p><Form onSubmit={link} fields={[{name:'doctor_code',label:'Doctor Invite Code',placeholder:'MEDDOC-XXXXXXXXXX',required:true,wide:true}]}/></Modal>}</div>}
function PairingDialog({pairing,onClose}) {
  const [feedback,setFeedback]=useState('');
  const [manual,setManual]=useState(false);
  async function copy(value,label) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(label+' copied.');
    } catch {
      setManual(true);
      setFeedback('Clipboard is unavailable. Press and hold a value below to copy it.');
    }
  }
  return <Modal title="Pair dispenser" onClose={onClose}>
    <p className="text-sm">Copy the code on the phone you’ll use to set up the dispenser.</p>
    <button type="button" className="primary-btn mt-3 w-full justify-center text-base"
      onClick={()=>copy(pairing.deviceId+'\n'+pairing.token,'Pairing code')}>Copy pairing code</button>
    <p className="mt-3 text-sm">Join the dispenser’s Wi-Fi. Open <strong>192.168.4.1</strong> and paste into <strong>Paste Medimate setup code</strong>. Leave the manual fields empty.</p>
    <p role="status" className="mt-2 text-sm">{feedback}</p>
    <details open={manual} onToggle={e=>setManual(e.currentTarget.open)} className="mt-3">
      <summary className="cursor-pointer text-sm">Manual setup for older firmware</summary>
      <div className="mt-2 space-y-3">
        <label className="block text-sm">Device ID<input className="field block w-full" readOnly value={pairing.deviceId}/></label>
        <button type="button" className="secondary-btn" onClick={()=>copy(pairing.deviceId,'Device ID')}>Copy device ID</button>
        <label className="block text-sm">Device token<input className="field block w-full" readOnly value={pairing.token}/></label>
        <button type="button" className="secondary-btn" onClick={()=>copy(pairing.token,'Device token')}>Copy device token</button>
      </div>
    </details>
  </Modal>
}
export function DeviceManagement(){const {data,patientId,role,refresh,busy:refreshing}=useCare(),[modal,setModal]=useState(''),[pairing,setPairing]=useState(null),[slotDraft,setSlotDraft]=useState(null),[chosen,setChosen]=useState(''),{run,error,notice,busy}=useAction();
const devices=patientDevices(data.devices,patientId);
const d=devices.find(item=>item.id===(pairing?.deviceId||slotDraft?.device_id||chosen))||devices[0];
const traySlots=d?data.slots.filter(slot=>slot.device_id===d.id):[];const assignedCount=traySlots.filter(slot=>slot.schedule_id||slot.medicine_id).length;async function register(e){e.preventDefault();const f=new FormData(e.currentTarget);await run(async()=>{const {data:created,error}=await supabase.rpc('register_medimate_device',{p_patient_id:patientId,p_device_name:f.get('device_name'),p_device_code:f.get('device_code'),p_battery_capacity_mah:null,p_average_current_ma:null});if(error)throw error;if(created?.id)setChosen(created.id);setModal('')})}async function provision(){
 if(!d||busy)return;
 if(d.last_seen_at&&!window.confirm('Pairing again replaces the current device token. The dispenser must be set up again. Continue?'))return;
 setChosen(d.id);
 await run(async()=>{const {data:response,error}=await supabase.functions.invoke(DEVICE_FUNCTION,{body:{action:'provision',device_id:d.id}});if(error)throw error;const secret=response?.device_token||response?.device_key||response?.api_key||response?.secret||response?.key;if(!secret)throw Error('Provisioning returned no key. Check the device setup response.');setPairing({deviceId:d.id,token:secret});setModal('key')})}if(slotDraft&&d&&slotDraft.patientId===patientId&&slotDraft.device_id===d.id)return <ScheduleManagement key={d.id+':'+slotDraft.slot_number} draft={slotDraft} onCloseDraft={()=>setSlotDraft(null)}/>;return <div className="page-stack"><div className="section-heading"><h2 className="text-sm font-bold">Smart Dispenser</h2>{role==='guardian'&&<button className="primary-btn" onClick={()=>setModal('add')}><Plus size={15}/> Add Device</button>}</div><Feedback error={error} notice={notice}/><div className="grid lg:grid-cols-2 gap-3"><Box><h3 className="font-bold text-sm">Dispenser status</h3>
 {devices.length>1&&<label className="block text-xs mt-3">Selected dispenser
   <select disabled={busy} className="field w-full mt-1" value={d.id} onChange={e=>setChosen(e.target.value)}>
     {devices.map(item=><option value={item.id} key={item.id}>{item.device_name} · {item.device_code} · {getDeviceStatus(item).label}</option>)}
   </select>
 </label>}{!d&&<IllustratedEmpty title="No dispenser connected" description="Register a dispenser, then pair it with the device using its Wi-Fi setup screen." action={role==='guardian'?'Add Device':undefined} onAction={()=>setModal('add')}/>}<p className="text-xs mt-3">{d?.device_name||'No registered device'}</p><p className="text-xs mt-2">Code: {d?.device_code||'—'}</p><p className="text-xs mt-2">Last heartbeat: {formatTime(d?.last_seen_at)} · <strong>{getDeviceStatus(d).label}</strong></p><p className="text-xs mt-2">Battery: {d?.battery_percent==null?'Not reported':d.battery_percent+'%'}</p><p className="text-xs mt-2">Last schedule acknowledgement: {d?.last_sync_at?formatTime(d.last_sync_at):'Not reported by device'}</p><p className="text-xs mt-2 text-slate-600 dark:text-slate-300">Refresh checks the latest status reported by the dispenser. A schedule sync alone does not confirm that the dispenser moved or released medicine.</p><div className="flex flex-wrap gap-2 mt-4">{role==='guardian'&&d&&<button disabled={busy} onClick={provision} className="secondary-btn"><KeyRound size={15}/> Pair dispenser</button>}<button type="button" className="secondary-btn" onClick={()=>refresh()} disabled={refreshing}>{refreshing?'Refreshing status…':'Refresh cloud status'}</button></div></Box><Box><h3 className="font-bold text-sm">21 dispenser compartments</h3><p className="mt-2 text-sm">{d?`${assignedCount} of 21 assigned`:"Register a dispenser to assign slots."}</p>{d&&role==='guardian'&&<p className="mt-1 text-sm">Select a free slot to add a schedule, or an assigned slot to edit it.</p>}<div className="grid grid-cols-7 gap-2 mt-4">{Array.from({length:21},(_,i)=>{const slot=data.slots.find(s=>s.device_id===d?.id&&s.slot_number===i+1);const assigned=(slot?.schedule_id?data.schedules.find(s=>s.id===slot.schedule_id):null)||data.schedules.find(s=>s.device_id===d?.id&&s.slot_number===i+1&&s.is_active)||(slot?.medicine_id?{medicine_id:slot.medicine_id,device_id:d?.id,slot_number:i+1,is_active:true}:null);const latestEvent=data.events.filter(event=>event.device_id===d?.id&&event.slot_number===i+1).sort((a,b)=>new Date(b.occurred_at)-new Date(a.occurred_at))[0];const state=latestEvent?.event_type==='fault'?'failed':latestEvent?.event_type==='medicine_dispensed'?'dispensed':latestEvent?.event_type==='compartment_opened'?'opened':latestEvent?.event_type==='button_pressed'?'requested':assigned?'scheduled':'empty';const label=state==='failed'?'Failed':state==='dispensed'?'Dispensed':state==='opened'?'Opened':state==='requested'?'Request sent':state==='scheduled'?'Scheduled':'Empty';const colour=state==='failed'?'bg-rose-100 text-rose-900 ring-rose-300 dark:bg-rose-950 dark:text-rose-100':state==='dispensed'?'bg-sky-100 text-sky-900 ring-sky-300 dark:bg-sky-950 dark:text-sky-100':state==='opened'?'bg-amber-100 text-amber-900 ring-amber-300 dark:bg-amber-950 dark:text-amber-100':state==='requested'?'bg-violet-100 text-violet-900 ring-violet-300 dark:bg-violet-950 dark:text-violet-100':state==='scheduled'?'bg-teal-100 text-teal-900 ring-teal-300 dark:bg-teal-900 dark:text-teal-100':'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-200';return <button type="button" disabled={!d||role!=='guardian'} onClick={()=>setSlotDraft({...assigned,patientId,device_id:d.id,slot_number:i+1})} aria-label={'Compartment '+(i+1)+(assigned?', assigned':', free')} title={'Slot '+(i+1)+' · '+label} key={i} className={`aspect-square rounded-lg grid place-items-center text-xs font-bold ring-1 ${colour}`}>{String(i+1).padStart(2,'0')}</button>})}</div><div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300"><span><i className="inline-block h-3 w-3 rounded-sm bg-teal-100 border border-teal-400 dark:bg-teal-900 mr-1"/>Assigned</span><span><i className="inline-block h-3 w-3 rounded-sm bg-slate-100 border border-slate-400 dark:bg-slate-800 mr-1"/>Unassigned</span></div></Box></div><Box><h3 className="font-bold text-sm mb-3">Device events</h3>{!data.events.some(e=>e.device_id===d?.id)&&<IllustratedEmpty title="No device events" description="Hardware activity will appear after the dispenser connects and sends events."/>}{data.events.filter(e=>e.device_id===d?.id).slice(0,15).map(e=><p className="text-xs py-2 border-b border-slate-100 dark:border-slate-800" key={e.id}>{e.event_type} · {formatTime(e.occurred_at)}</p>)}</Box>{modal==='add'&&<Modal title="Register Dispenser" onClose={()=>setModal('')}><Form onSubmit={register} fields={[{name:'device_name',label:'Device Name',required:true,wide:true},{name:'device_code',label:'Device Code',required:true,wide:true}]}/></Modal>}{modal==='key'&&pairing?.deviceId===d?.id&&<PairingDialog pairing={pairing} onClose={()=>{setPairing(null);setModal('')}}/>}</div>}
export function ScheduleManagement({draft=null,onCloseDraft}={}) {
  const {data,patientId,role}=useCare();
  const [edit,setEdit]=useState(draft);
  const [extraCount,setExtraCount]=useState(()=>data.scheduleItems.filter(i=>i.schedule_id===draft?.id&&i.medicine_id!==draft?.medicine_id).length);
  const [selectedDeviceId,setSelectedDeviceId]=useState(draft?.device_id||'');
  const [selectedSlot,setSelectedSlot]=useState(draft?.slot_number?String(draft.slot_number):'');
  const {run,error,notice,busy}=useAction();
  const schedules=data.schedules.filter(s=>s.patient_id===patientId);
  const existingExtra=(data.scheduleItems||[]).filter(i=>i.schedule_id===edit?.id&&i.medicine_id!==edit?.medicine_id);
  const meds=data.medicines.filter(m=>m.patient_id===patientId&&m.is_active);
  const devices=patientDevices(data.devices,patientId);
  const [mapDevice,setMapDevice]=useState('');
  const mappedDevice=devices.find(d=>d.id===mapDevice)||devices[0];
  const slotOptions=getSlotAvailability(data.slots||[],selectedDeviceId,edit?.id,21,edit?.medicine_id);
  const availableForNew=slotOptions.filter(o=>o.available&&!o.occupied).length;

  function openAdd() {
    setExtraCount(0);
    const preferredDevice=devices.find(device=>getDeviceStatus(device).online)||devices[0];
    setSelectedDeviceId(preferredDevice?.id||'');
    setSelectedSlot('');
    setEdit({});
  }
  function openEdit(schedule) {
    setExtraCount((data.scheduleItems||[]).filter(i=>i.schedule_id===schedule.id&&i.medicine_id!==schedule.medicine_id).length);
    setSelectedDeviceId(schedule.device_id||'');
    setSelectedSlot(schedule.slot_number?String(schedule.slot_number):'');
    setEdit(schedule);
  }
  function closeEditor() {
    setEdit(null);
    onCloseDraft?.();
  }

  async function save(e) {
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    await run(async()=>{
      const med=meds.find(m=>m.id===f.get('medicine_id'));
      if(!med) throw Error('Choose an active medicine for this patient.');
      const deviceId=String(f.get('device_id')||'')||null;
      const slot=deviceId?Number(f.get('slot_number')):null;
      const days=f.getAll('days').map(Number);
      const selectedIds=Array.from({length:extraCount},(_,i)=>({
        medicine_id:f.get('extra_medicine_'+i),
        dose_amount:Number(f.get('extra_dose_'+i)),
        dose_unit:f.get('extra_unit_'+i)
      })).filter(item=>item.medicine_id);
      const allItems=[
        {medicine_id:med.id,dose_amount:Number(f.get('dose_amount')),dose_unit:f.get('dose_unit')},
        ...selectedIds
      ];
      if(new Set(allItems.map(item=>item.medicine_id)).size!==allItems.length) {
        throw Error('Each medicine can only appear once in the same dose.');
      }
      if(allItems.some(item=>!meds.some(m=>m.id===item.medicine_id)||!Number.isFinite(item.dose_amount)||item.dose_amount<=0||!String(item.dose_unit||'').trim())) {
        throw Error('Select valid medicines and positive dose amounts for every row.');
      }
      if(!days.length) throw Error('Select at least one day.');
      if(deviceId && selectedIds.length) {
        throw Error('The existing ESP32 schedule contract supports one medicine per physical slot. Remove additional medicines from this dose and assign each medicine to its own free slot.');
      }
      if(deviceId) {
        if(!Number.isInteger(slot)||slot<1||slot>21) throw Error('Choose a valid dispenser compartment.');
        const slotOption=slotOptions.find(option=>option.slotNumber===slot);
        if(!slotOption?.configured) throw Error('This slot is not registered for the selected dispenser. Refresh the page or contact support.');
        if(!slotOption.available) {
          throw Error('Slot '+slot+' is already assigned to another schedule. Choose a free slot or edit the schedule assigned to this compartment.');
        }
      }
      const amount=Number(f.get('dose_amount'));
      if(!Number.isFinite(amount)||amount<=0) throw Error('Dose must be a positive number.');
      const payload={
        p_schedule_id:edit?.id||null,
        p_patient_id:patientId,
        p_medicine_id:med.id,
        p_device_id:deviceId,
        p_slot_number:slot,
        p_days_of_week:days,
        p_scheduled_time:f.get('scheduled_time'),
        p_dose_amount:amount,
        p_dose_unit:String(f.get('dose_unit')||'').trim(),
        p_reminder_minutes:edit?.reminder_minutes??[15,5],
        p_start_date:edit?.start_date||colomboDate(),
        p_end_date:edit?.end_date||null,
        p_is_active:edit?.is_active??true,
        p_items:allItems
      };
      const {error:saveError}=await supabase.rpc('save_medication_schedule_bundle',payload);
      if(saveError) throw Error(formatScheduleSaveError(saveError,slot));
      closeEditor();
    });
  }

  async function pause(schedule) {
    await run(async()=>{
      const {error:pauseError}=await supabase.rpc('toggle_medication_schedule',{p_schedule_id:schedule.id});
      if(pauseError) throw pauseError;
    });
  }

  return <div className="page-stack">
    <div className="section-heading">
      <h2 className="font-bold text-sm">Medicine Schedule</h2>
      {role==='guardian'&&<button className="primary-btn" type="button" onClick={openAdd}><Plus size={15}/> Add Schedule</button>}
    </div>
    <Feedback error={error} notice={notice}/>
    <div className="grid lg:grid-cols-2 gap-3">
      <Box>
        <h3 className="font-bold text-sm mb-3">Weekly Plan</h3>
        <p className="text-xs mb-2">All schedule times use Sri Lanka time.</p>
        {schedules.map(schedule=><div key={schedule.id} className="border-b border-slate-100 dark:border-slate-800 py-2 flex items-center justify-between gap-2 text-xs">
          <div>
            <strong>{medicineName(meds.find(m=>m.id===schedule.medicine_id))}</strong>
            <p className="text-slate-600 dark:text-slate-300 mt-1">{schedule.scheduled_time?.slice(0,5)} · {(schedule.days_of_week||[]).map(day=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][day]).join(', ')} · {schedule.is_active?'Active':'Paused'} · Slot {schedule.slot_number??'not assigned'}</p>
            {role!=='doctor'&&schedule.device_id&&<p className="text-xs mt-1">{devices.find(d=>d.id===schedule.device_id)?.device_code} · {getScheduleSyncStatus(schedule,devices.find(d=>d.id===schedule.device_id)).label}</p>}
          </div>
          {role==='guardian'&&<div className="flex gap-1">
            <button type="button" className="secondary-btn" onClick={()=>openEdit(schedule)}>Edit</button>
            <button type="button" className="secondary-btn" aria-label={(schedule.is_active?'Pause ':'Resume ')+medicineName(meds.find(m=>m.id===schedule.medicine_id))} disabled={busy} onClick={()=>pause(schedule)}>{schedule.is_active?<Pause size={14}/>:<Play size={14}/>}</button>
          </div>}
        </div>)}
        {!schedules.length&&<IllustratedEmpty title="No medicine schedules" description="Schedules will appear after a Guardian adds a medicine plan." action={role==='guardian'?'Add Schedule':undefined} onAction={openAdd}/>}
      </Box>
      <Box>
        <h3 className="font-bold text-sm mb-3">21-Slot Map</h3>
        {devices.length>1&&<select aria-label="Dispenser for slot map" className="field w-full mb-2" value={mappedDevice.id} onChange={e=>setMapDevice(e.target.value)}>
          {devices.map(d=><option value={d.id} key={d.id}>{d.device_name} · {d.device_code}</option>)}
        </select>}
        <div className="grid grid-cols-7 gap-2">
          {Array.from({length:21},(_,i)=>{
            const schedule=schedules.find(item=>item.slot_number===i+1&&(!mappedDevice||item.device_id===mappedDevice.id));
            return <div key={i} title={schedule?'Assigned schedule':'Available'} className={`aspect-square rounded-lg grid place-items-center text-xs ${schedule?'bg-teal-100 text-teal-900 dark:bg-teal-900 dark:text-teal-100':'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>{String(i+1).padStart(2,'0')}</div>;
          })}
        </div>
      </Box>
    </div>
    {edit&&<Modal title={edit.id?'Edit Schedule':'Add Schedule'} onClose={closeEditor}>
      <form onSubmit={save} aria-busy={busy} className="space-y-3 text-xs min-w-0">
        <label className="block min-w-0">Medicine
          <select name="medicine_id" defaultValue={edit.medicine_id||''} className="field block w-full min-w-0 box-border mt-1" required>
            <option value="">Choose medicine</option>
            {meds.map(m=><option key={m.id} value={m.id}>{medicineName(m)}</option>)}
          </select>
        </label>
        <div className="rounded-xl border border-teal-200 dark:border-teal-800 p-3 space-y-3 min-w-0">
          <p className="font-semibold">Additional medicines for a non-device care-plan dose</p>
          <p className="text-slate-600 dark:text-slate-300">The current ESP32 schedule response contains one primary medicine per physical slot. For a dispenser-linked schedule, use one medicine per slot so the physical firmware receives the complete medicine record.</p>
          {extraCount>0&&<button type="button" className="secondary-btn" onClick={()=>setExtraCount(n=>Math.max(0,n-1))}>Remove last additional medicine</button>}
          {Array.from({length:extraCount},(_,i)=><div key={i} className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl bg-teal-50/70 dark:bg-slate-800 p-2 min-w-0">
            <label className="col-span-full min-w-0">Medicine
              <select required name={'extra_medicine_'+i} defaultValue={existingExtra[i]?.medicine_id||''} className="field block w-full min-w-0 box-border mt-1">
                <option value="">Choose another medicine</option>
                {meds.map(m=><option key={m.id} value={m.id}>{medicineName(m)}</option>)}
              </select>
            </label>
            <label className="block min-w-0">Amount
              <input required type="number" min="0.01" step="any" name={'extra_dose_'+i} defaultValue={existingExtra[i]?.dose_amount||1} className="field block w-full min-w-0 box-border mt-1"/>
            </label>
            <label className="block min-w-0">Unit
              <input required name={'extra_unit_'+i} defaultValue={existingExtra[i]?.dose_unit||'tablet'} className="field block w-full min-w-0 box-border mt-1"/>
            </label>
          </div>)}
          <button type="button" disabled={Boolean(selectedDeviceId)||extraCount>=Math.max(0,meds.length-1)} title={selectedDeviceId?'The current ESP32 payload supports one medicine per slot':'Add an extra medicine to a non-device care-plan dose'} onClick={()=>setExtraCount(n=>n+1)} className="secondary-btn"><Plus size={15}/> Add another medicine</button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
          <label className="block min-w-0">Time
            <input type="time" name="scheduled_time" defaultValue={edit.scheduled_time?.slice(0,5)||'08:00'} className="field block w-full min-w-0 box-border mt-1" required/>
          </label>
          <label className="block min-w-0">Dose
            <input type="number" step="any" min="0.01" name="dose_amount" defaultValue={edit.dose_amount||1} className="field block w-full min-w-0 box-border mt-1" required/>
          </label>
        </div>
        <label className="block min-w-0">Dose unit
          <input name="dose_unit" defaultValue={edit.dose_unit||'tablet'} className="field block w-full min-w-0 box-border mt-1" required/>
        </label>
        <div>
          <p className="font-semibold mb-2">Days</p>
          <div className="flex flex-wrap gap-2">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day,index)=><label key={day} className="flex items-center gap-1"><input type="checkbox" name="days" value={index} defaultChecked={!edit.id||(edit.days_of_week||[]).includes(index)}/>{day}</label>)}</div>
        </div>
        <label className="block min-w-0">Dispenser
          <select name="device_id" required={!!draft} value={selectedDeviceId} onChange={event=>{setSelectedDeviceId(event.target.value);setSelectedSlot('')}} className="field block w-full min-w-0 box-border mt-1">
            <option value="">No dispenser</option>
            {devices.filter(device=>!draft||device.id===draft.device_id).map(device=><option value={device.id} key={device.id}>{device.device_name} · ID {device.device_code||device.id.slice(0,8)} · {getDeviceStatus(device).label}</option>)}
          </select>
        </label>
        <label className="block min-w-0">Slot (01–21)
          <select name="slot_number" value={selectedSlot} onChange={event=>setSelectedSlot(event.target.value)} required={!!selectedDeviceId} disabled={!selectedDeviceId} className="field block w-full min-w-0 box-border mt-1">
            <option value="">{selectedDeviceId?'Choose a free slot':'Select a dispenser first'}</option>
            {slotOptions.map(option=>{
              const current=Boolean(option.isCurrent);
              const label=current?' — Current schedule':option.available?' — Available':option.configured?' — Already assigned':' — Not configured';
              return <option key={option.slotNumber} value={option.slotNumber} disabled={!option.available}>Slot {String(option.slotNumber).padStart(2,'0')}{label}</option>;
            })}
          </select>
          {selectedDeviceId&&<p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">{availableForNew} free slot(s) available. Select a free slot for each dispenser-linked medicine.</p>}
        </label>
        {error&&<p role="alert" className="text-rose-600 text-xs">{error}</p>}
        <button type="submit" disabled={busy} className="primary-btn modal-submit disabled:opacity-60">{busy?'Saving schedule…':'Save Schedule'}</button>
      </form>
    </Modal>}
  </div>;
}
export function PrescriptionManagement(){const {data,patientId,role}=useCare(),{user}=useAuth(),[modal,setModal]=useState(null),{run,error,notice}=useAction();const records=data.prescriptions.filter(p=>p.patient_id===patientId).sort((a,b)=>String(b.prescription_date||b.created_at||'').localeCompare(String(a.prescription_date||a.created_at||'')));async function save(e){e.preventDefault();const f=new FormData(e.currentTarget);await run(async()=>{if(role!=='guardian')throw Error('Doctor prescription proposals require Guardian approval and cannot directly modify active records');const file=f.get('file');let path=modal?.file_path||null,name=modal?.file_name||null,newPath=null;if(file?.size){if(file.size>5*1024*1024)throw Error('Maximum upload size is 5 MB');if(!['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Choose PDF or image');const ext=file.name.split('.').pop().toLowerCase();newPath=patientId+'/'+crypto.randomUUID()+'.'+ext;const {error}=await supabase.storage.from(STORAGE_BUCKET).upload(newPath,file,{contentType:file.type,upsert:false});if(error)throw error;path=newPath;name=file.name}const payload={patient_id:patientId,uploaded_by:modal?.uploaded_by||user.id,doctor_name:f.get('doctor_name')||null,clinic_name:f.get('clinic_name')||null,prescription_date:f.get('prescription_date')||new Date().toISOString().slice(0,10),file_path:path,file_name:name,notes:f.get('notes')||null};const {error}=await (modal?.id?supabase.from('prescriptions').update(payload).eq('id',modal.id):supabase.from('prescriptions').insert(payload));if(error){if(newPath)await supabase.storage.from(STORAGE_BUCKET).remove([newPath]);throw error}if(newPath&&modal?.file_path&&modal.file_path!==newPath){const {error:cleanupError}=await supabase.storage.from(STORAGE_BUCKET).remove([modal.file_path]);if(cleanupError)console.warn('Old prescription file cleanup failed',cleanupError.message)}setModal(null)})}async function view(p){await run(async()=>{if(!p.file_path)throw Error('No attached file');const {data:res,error}=await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(p.file_path,120);if(error)throw error;window.open(res.signedUrl,'_blank','noopener,noreferrer')})}async function remove(p){if(!window.confirm('Delete this prescription record?'))return;await run(async()=>{const {error}=await supabase.from('prescriptions').delete().eq('id',p.id);if(error)throw error;if(p.file_path)await supabase.storage.from(STORAGE_BUCKET).remove([p.file_path])})}return <div className="page-stack"><div className="section-heading"><h2 className="font-bold text-sm">Prescription Records</h2>{role==='guardian'&&<button className="primary-btn" onClick={()=>setModal({})}><FileUp size={15}/> Add Prescription</button>}</div>{role==='doctor'&&<p className="text-xs text-amber-800 dark:text-amber-200">Doctor proposals require secure approval before active records change.</p>}<Feedback error={error} notice={notice}/><div className="prescription-grid">{records.map(p=><Box key={p.id}><div className="prescription-heading"><span className="prescription-icon"><FileUp size={23}/></span><div className="min-w-0"><h3 className="font-bold break-words">{p.file_name||'Prescription record'}</h3><p className="text-sm text-slate-600 dark:text-slate-300">{p.doctor_name||'Doctor not specified'}</p></div></div><div className="prescription-meta"><span>Prescription date</span><strong>{p.prescription_date||'Not recorded'}</strong><span>Clinic</span><strong>{p.clinic_name||'Not recorded'}</strong></div>{p.notes&&<p className="text-sm break-words mt-3">{p.notes}</p>}<div className="flex flex-wrap gap-2 mt-4">{p.file_path&&<button className="secondary-btn" onClick={()=>view(p)}><Eye size={14}/> View</button>}{role==='guardian'&&<><button className="secondary-btn" onClick={()=>setModal(p)}>Edit</button><button className="danger-btn" onClick={()=>remove(p)}><Trash2 size={14}/> Delete</button></>}</div></Box>)}</div>{!records.length&&<IllustratedEmpty title="No prescriptions yet" description="Prescription records will appear when a Guardian uploads them." action={role==='guardian'?'Add Prescription':undefined} onAction={()=>setModal({})}/>}{modal&&<Modal title="Prescription Details" onClose={()=>setModal(null)}><form onSubmit={save} className="space-y-3 text-xs">{[['doctor_name','Doctor Name'],['clinic_name','Clinic'],['prescription_date','Prescription Date'],['notes','Notes']].map(([k,label])=><label key={k} className="block">{label}<input className="field w-full mt-1" type={k==='prescription_date'?'date':'text'} name={k} defaultValue={modal[k]||''}/></label>)}<label className="block">Prescription image / PDF<input className="field w-full mt-1" type="file" name="file" accept=".pdf,image/png,image/jpeg,image/webp"/></label><div className="modal-action-row"><button type="button" className="secondary-btn" onClick={()=>setModal(null)}>Cancel</button><button className="primary-btn">Save Prescription</button></div></form></Modal>}</div>}
