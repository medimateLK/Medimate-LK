import {reminderFailure} from '../lib/reminderState';
import React,{useState,useEffect} from 'react';
import { buildMedicinePayload } from '../lib/medicinePayload';import PushNotificationsCard from '../components/PushNotificationsCard';import {Pill,CalendarDays,HardDrive,Activity,ChevronRight,FileText,CheckCircle2,AlertTriangle,Download,HelpCircle,Users,Clock,ShieldCheck} from 'lucide-react';import {jsPDF} from 'jspdf';import CareAvatar,{CareCharacter} from '../components/CareAvatar';import {ActivePatientBanner} from '../components/ActivePatientBanner';import {workspaceAvatarProfile} from '../lib/ageAvatar';import LinkPatientCard from '../components/LinkPatientCard';import ProfileEditor from '../components/ProfileEditor';import IllustratedEmpty from '../components/IllustratedEmpty';import {useCare} from '../context/CareContext';import {useAuth} from '../context/AuthContext';import {supabase} from '../lib/supabase';
import {getDeviceStatus,patientDevices} from '../lib/deviceStatus';import {relativeTime,formatTime,medicineName} from '../lib/data';
import {eligibleOccurrences,adherenceSummary} from '../lib/adherence';
const Card=({children,className=''})=><section className={'panel '+className}>{children}</section>;const Empty=({text})=><p className="text-xs text-slate-600 dark:text-slate-300 py-5">{text}</p>;const Title=({children,action})=><div className="section-heading"><h2>{children}</h2>{action}</div>;const Badge=({children})=><span className="inline-flex rounded-full bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200 px-2 py-1 text-[10px] font-semibold capitalize">{children}</span>;
export function Dashboard({setPage}){const {role,data,patient,patientId,refresh,busy,error:loadError}=useCare();
const [confirming,setConfirming]=useState(false);
async function confirmTaken(occ){
  if(confirming||busy||loadError)return;
  setConfirming(true);
  try{
    const {error}=await supabase.rpc('confirm_medication_dose',{p_schedule_id:occ.scheduleId,p_scheduled_for:occ.scheduledFor});
    if(error)throw error;
  }catch(e){window.alert(reminderFailure(e))}
  finally{await refresh();setConfirming(false)}
}
const meds=data.medicines.filter(m=>m.patient_id===patientId&&m.is_active!==false),sch=data.schedules.filter(s=>s.patient_id===patientId&&s.is_active!==false),logs=data.logs.filter(l=>l.patient_id===patientId),device=patientDevices(data.devices,patientId)[0],deviceEvents=(data.events||[]).filter(event=>event.device_id===device?.id),lastLidEvent=deviceEvents.find(event=>['lid_opened','lid_closed'].includes(event.event_type));const occurrences=eligibleOccurrences({schedules:sch,items:data.scheduleItems||[],medicines:meds,logs,patientId}),summary=adherenceSummary(occurrences),confirmed=summary.confirmed,missed=summary.missed;const hour=new Date().getHours(),greeting=hour<12?'Good morning':hour<17?'Good afternoon':'Good evening';const portrait=workspaceAvatarProfile(role,data.profile,patient);const name=data.profile?.full_name?.split(' ')[0]||'there';return <div className="page-stack dashboard-layout"><div className="dashboard-top"><section className="dashboard-welcome"><div className="dashboard-welcome-copy"><span className="dashboard-welcome-kicker">MEDIMATE CARE</span><h2>{greeting}, {name}!</h2><p>{role==='doctor'?'Review your patient’s care plan.':role==='guardian'?'Keep your patient’s everyday care on track.':'Manage your medicines and stay connected to your care team.'}</p><button className="primary-btn" onClick={()=>setPage(patientId?'schedule':'patients')}>{patientId?'View medicine plan':'Connect a patient'} <ChevronRight size={17}/></button></div>{role==='doctor'?<img className="dashboard-character dashboard-doctor-character" src={import.meta.env.BASE_URL+'doctor-mascot.webp'} alt="" aria-hidden="true" decoding="async"/>:<CareCharacter className="dashboard-character" role={role} gender={portrait.gender} date_of_birth={portrait.date_of_birth} avatar_variant={portrait.avatar_variant}/>}</section><ActivePatientBanner onManage={()=>setPage('patients')}/></div>{!patientId&&role!=='patient'?<Card><p className="text-sm">Connect a patient to view their medicines, schedule and care records.</p></Card>:<><div className="dashboard-stats grid grid-cols-2 lg:grid-cols-4 gap-3"><button onClick={()=>setPage('medicines')} className="panel  text-left hover:border-cyan-500"><Pill className="text-teal-700 dark:text-teal-300" size={24}/><p className="text-3xl font-bold mt-2">{meds.length}</p><p className="text-sm font-medium">Active Medicines <ChevronRight size={14} className="inline"/></p></button><button onClick={()=>setPage('schedule')} className="panel  text-left hover:border-teal-500"><CalendarDays size={24} className="text-teal-700 dark:text-teal-300"/><p className="text-3xl font-bold mt-2">{summary.scheduled}</p><p className="text-sm font-medium">Scheduled doses</p></button><Card className=""><Activity size={24} className="text-teal-700 dark:text-teal-300"/><p className="text-3xl font-bold mt-2">{confirmed}</p><p className="text-sm font-medium">Recorded confirmations</p></Card><Card className=""><AlertTriangle size={24} className="text-amber-800 dark:text-amber-200"/><p className="text-3xl font-bold mt-2">{missed}</p><p className="text-sm font-medium">Recorded missed doses</p></Card></div><div className="dashboard-details grid grid-cols-1 lg:grid-cols-2 gap-3 items-start"><Card className=""><Title>Today's Medication Progress & Reminders</Title><div className="flex gap-4 items-center mb-3"><div className="w-20 h-20 shrink-0 rounded-full border-[9px] border-teal-200 dark:border-teal-700 grid place-items-center font-bold text-xl">{summary.percent===null?'—':summary.percent+'%'}</div><div className="text-sm space-y-1"><p><CheckCircle2 size={16} className="inline text-emerald-600"/> {confirmed} confirmed records</p><p><AlertTriangle size={16} className="inline text-amber-500"/> {missed} marked missed</p><p className="text-xs text-slate-600 dark:text-slate-300">Recorded events do not prove medicine ingestion.</p></div></div><div className="max-h-64 overflow-y-auto">{occurrences.map(occ=><div key={occ.id} className="flex items-center justify-between gap-3 border-t border-sky-200/60 dark:border-slate-700 py-3"><span className="flex items-center gap-2 min-w-0"><Pill size={17} className="text-cyan-600 shrink-0"/><span className="text-sm font-semibold">{occ.items.map(i=>medicineName(i.medicine)).join(' + ')}<small className="block font-normal text-slate-600 dark:text-slate-300">{occ.time} · {occ.items.length} medicine(s)</small></span></span><span className="flex items-center gap-2"><span className="text-xs font-semibold">{occ.status}</span>{['Due','Overdue','Missed'].includes(occ.status)&&['patient','guardian'].includes(role)&&!occ.logs.some(l=>l.status==='skipped')&&occ.items.every(i=>i.medicine?.is_active)&&<button className="secondary-btn text-xs" disabled={confirming||busy||!!loadError} onClick={()=>confirmTaken(occ)}>Confirm taken</button>}</span></div>)}{!occurrences.length&&<Empty text="No eligible reminders for today."/>}</div></Card>{['guardian','patient'].includes(role)?<Card className=""><Title>Smart Dispenser Status</Title><div className="flex items-center justify-between gap-3"><strong className="text-lg">{device?.device_name||'No dispenser connected'}</strong><Badge>{getDeviceStatus(device).label}</Badge></div><div className="mt-4 grid grid-cols-2 gap-3 text-sm"><p>Connection<strong className="block text-sm">{getDeviceStatus(device).label}</strong></p><p>Last seen<strong className="block text-sm">{formatTime(device?.last_seen_at)}</strong></p><p>Battery<strong className="block text-sm">{device?.battery_percent==null?'Not reported':device.battery_percent+'%'}</strong></p><p>Lid status<strong className="block text-sm">{device?.lid_status==='open'?'Open':device?.lid_status==='closed'?'Closed':'Unknown · no sensor report'}</strong></p><p className="col-span-2">Last lid opened<strong className="block text-sm">{formatTime(device?.last_lid_open_at)}</strong></p><p className="col-span-2">Last lid sensor event<strong className="block text-sm">{lastLidEvent?lastLidEvent.event_type.replaceAll('_',' ')+' · '+formatTime(lastLidEvent.occurred_at):'No sensor telemetry received'}</strong></p><p className="col-span-2">Last dispensing time<strong className="block text-sm">{formatTime(device?.last_dispensed_at)}</strong></p><p className="col-span-2 text-xs text-slate-600 dark:text-slate-300">A lid-open or dispensing event reports device activity only. Neither confirms that medicine was swallowed.</p></div><div className="flex flex-wrap gap-2 mt-5">{role==='guardian'&&<button className="primary-btn" onClick={()=>setPage('device')}>Manage dispenser <ChevronRight size={16}/></button>}<button className="secondary-btn" onClick={()=>setPage('schedule')}>Medication schedule</button></div></Card>:<Card><Title>Care quick actions</Title><div className="flex flex-wrap gap-2"><button className="secondary-btn" onClick={()=>setPage('schedule')}>Medication schedule</button><button className="secondary-btn" onClick={()=>setPage('history')}>Medicine history</button></div></Card>}</div></>}</div>}
export function Patients(){const {data,role}=useCare();return <div className="page-stack"><Title>{role==='doctor'?'Connected Patients':'Patient profiles'}</Title><div className="grid sm:grid-cols-2 gap-3">{data.patients.map(p=><Card key={p.id}><div className="flex items-center gap-3"><CareAvatar role="patient" name={p.full_name} gender={p.gender} date_of_birth={p.date_of_birth} avatar_variant={p.avatar_variant} size={52}/><div><h3 className="font-bold text-sm">{p.full_name}</h3><p className="text-xs text-slate-600 dark:text-slate-300">{p.gender||'Patient'} · {p.date_of_birth||'DOB not provided'}</p></div></div><div className="grid grid-cols-2 gap-2 text-xs mt-4"><span>Phone</span><span>{p.phone||'Not provided'}</span><span>Emergency contact</span><span>{p.emergency_contact_name||'Not provided'}</span></div></Card>)}{!data.patients.length&&<Empty text="No linked patient records are available."/>}</div></div>}
export function Medicines(){
  const {data,patientId,role,refresh}=useCare();
  const [edit,setEdit]=useState(null);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');
  const [fieldErrors,setFieldErrors]=useState({});
  const [saving,setSaving]=useState(false);
  const items=data.medicines.filter(m=>m.patient_id===patientId);

  function openAdd(){
    setError('');
    setSuccess('');
    setFieldErrors({});
    setEdit({});
  }

  async function save(e){
    e.preventDefault();
    if(saving)return;
    setError('');
    setSuccess('');
    const values=Object.fromEntries(new FormData(e.currentTarget).entries());
    const result=buildMedicinePayload({
      patientId,
      medicineId:edit?.id||null,
      formValues:values,
      isActive:edit?.is_active??true,
    });
    setFieldErrors(result.errors);
    if(!result.payload)return;

    setSaving(true);
    try{
      const {data:savedId,error:saveError}=await supabase.rpc('save_patient_medicine',result.payload);
      if(saveError)throw new Error([saveError.message,saveError.details,saveError.hint].filter(Boolean).join(' · '));
      if(!savedId)throw new Error('The database did not return a saved medicine ID. Refresh and check the medicine list before trying again.');
      setEdit(null);
      await refresh();
      setSuccess(edit?.id
        ? 'Medicine updated successfully.'
        : 'Medicine saved successfully. Create a schedule next to assign a dispenser slot and time.');
    }catch(err){
      setError(err?.message||'Medicine could not be saved. Check your connection and try again.');
    }finally{
      setSaving(false);
    }
  }

  async function removeMedicine(m){
    if(role!=='guardian'||saving)return;
    if(!window.confirm('Deactivate '+medicineName(m)+'? This will preserve the medication history.'))return;
    setError('');
    setSuccess('');
    setSaving(true);
    try{
      const result=buildMedicinePayload({
        patientId,
        medicineId:m.id,
        isActive:false,
        formValues:{
          name:m.name,
          strength:m.strength,
          dosage_form:m.dosage_form,
          dose_amount:m.dose_amount,
          dose_unit:m.dose_unit,
          route:m.route,
          instructions:m.instructions,
        },
      });
      if(!result.payload)throw new Error('This stored medicine has invalid details and cannot be deactivated.');
      const {error:saveError}=await supabase.rpc('save_patient_medicine',result.payload);
      if(saveError)throw new Error(saveError.message);
      await refresh();
      setSuccess('Medicine deactivated. Existing history has been preserved.');
    }catch(err){
      setError(err?.message||'Medicine could not be deactivated.');
    }finally{
      setSaving(false);
    }
  }

  function field(name,label,type='text',required=false,step){
    const message=fieldErrors[name];
    return <label key={name} className="block min-w-0 text-xs">
      {label}{required?' *':''}
      <input
        className={`field block w-full min-w-0 box-border mt-1 ${message?'border-rose-500':''}`}
        name={name}
        type={type}
        step={step}
        min={name==='dose_amount'?'0.01':undefined}
        defaultValue={edit?.[name]??(name==='dose_amount'?1:name==='dose_unit'?'tablet':name==='route'?'Oral':'')}
        required={required}
        aria-invalid={!!message}
        aria-describedby={message?'medicine-error-'+name:undefined}
        disabled={saving}
      />
      {message&&<span id={'medicine-error-'+name} className="block text-rose-600 dark:text-rose-300 mt-1" role="alert">{message}</span>}
    </label>;
  }

  return <div className="page-stack">
    <Title action={role==='guardian'?<button type="button" className="primary-btn" onClick={openAdd} disabled={!patientId||saving} title={!patientId?'Select a patient before adding a medicine':'Add a medicine record'}>+ Add medicine</button>:null}>
      {role==='doctor'?'Medicine Records':'Medicines'}
    </Title>
    {role==='doctor'&&<p className="text-sm text-slate-600 dark:text-slate-300">Review and propose medication updates. A Guardian must approve a proposal before it changes an active medicine record.</p>}{role==='guardian'&&!patientId&&<p className="text-sm text-amber-700 dark:text-amber-300" role="status">Select or connect a patient before adding a medicine. The Add medicine button is disabled until a patient is selected.</p>}
    {error&&<p className="text-rose-700 dark:text-rose-200 text-sm" role="alert">{error}</p>}
    {success&&<p className="text-teal-700 dark:text-teal-300 text-sm" role="status">{success}</p>}
    <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
      {items.map(m=><Card key={m.id}>
        <div className="flex justify-between gap-2">
          <div className="flex gap-2">
            <Pill className="text-teal-700 dark:text-teal-300 shrink-0" size={20}/>
            <div><h3 className="font-bold text-sm">{medicineName(m)}</h3><p className="text-xs text-slate-600 dark:text-slate-300">{m.strength||'Strength not recorded'}</p></div>
          </div>
          <Badge>{m.is_active?'Active':'Inactive'}</Badge>
        </div>
        <div className="mt-3 text-sm space-y-1.5">
          <p>Dose: {m.dose_amount} {m.dose_unit}</p>
          <p>Route: {m.route||'Not recorded'}</p>
          <p>Instructions: {m.instructions||'None recorded'}</p>
          <p className="text-slate-600 dark:text-slate-300">Updated {relativeTime(m.updated_at||m.created_at)}</p>
        </div>
        {role==='guardian'&&<div className="flex flex-wrap gap-2 mt-4">
          <button type="button" className="secondary-btn" onClick={()=>{setError('');setSuccess('');setFieldErrors({});setEdit(m)}} disabled={saving}>Edit</button>
          {m.is_active&&<button type="button" className="danger-btn" onClick={()=>removeMedicine(m)} disabled={saving}>{saving?'Saving…':'Deactivate'}</button>}
        </div>}
      </Card>)}
      {!items.length&&<IllustratedEmpty title="No medicines recorded" description="Medicine records for this patient will appear here." action={role==='guardian'?'Add medicine':undefined} onAction={openAdd}/>}
    </div>
    {edit&&<div className="fixed inset-0 z-50 bg-slate-950/50 grid place-items-center p-3">
      <form onSubmit={save} aria-busy={saving} className="panel modal-scroll w-full max-w-md max-h-[90dvh] overflow-y-auto space-y-3 min-w-0">
        <div className="flex justify-between items-center gap-3">
          <h2 className="font-bold">{edit.id?'Edit medicine':'Add medicine'}</h2>
          <button type="button" className="secondary-btn" onClick={()=>{if(!saving)setEdit(null)}} disabled={saving}>Close</button>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">Save the medicine record first. Assign its dispenser slot, time and days in Medicine Schedule.</p>{fieldErrors.patientId&&<p className="text-rose-700 dark:text-rose-200 text-sm" role="alert">{fieldErrors.patientId}</p>}
        <div className="space-y-3">
          {field('name','Medicine name','text',true)}
          {field('strength','Strength')}
          {field('dosage_form','Dosage form')}
          {field('dose_amount','Dose amount','number',true,'any')}
          {field('dose_unit','Dose unit','text',true)}
          {field('route','Route')}
          {field('instructions','Instructions')}
        </div>
        {error&&<p className="text-rose-700 dark:text-rose-200 text-sm" role="alert">{error}</p>}
        <button type="submit" className="primary-btn modal-submit w-full justify-center disabled:opacity-60" disabled={saving}>
          {saving?'Saving medicine…':edit.id?'Update medicine':'Save medicine'}
        </button>
      </form>
    </div>}
  </div>;
}
export function Schedule(){const {data,patientId}=useCare();const rows=data.schedules.filter(s=>s.patient_id===patientId);const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];return <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pb-24"><Card><Title>Weekly plan</Title><div className="grid grid-cols-7 gap-1 mb-3">{days.map(d=><div key={d} className="bg-care-50 dark:bg-slate-800 rounded-lg text-center py-2 text-[10px] font-bold">{d}</div>)}</div>{rows.map(s=><div key={s.id} className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 py-3 text-xs"><span>{data.medicines.find(m=>m.id===s.medicine_id&&m.patient_id===patientId)?medicineName(data.medicines.find(m=>m.id===s.medicine_id)):'Medicine'}<small className="block text-slate-600 dark:text-slate-300">{(s.days_of_week||[]).map(d=>days[d]).join(', ')}</small></span><strong>{s.scheduled_time?.slice(0,5)||'—'}</strong></div>)}{!rows.length&&<Empty text="No active schedules recorded."/>}</Card><Card><Title>21-slot dispenser map</Title><div className="grid grid-cols-7 gap-2">{Array.from({length:21},(_,i)=>{const active=rows.some(s=>s.slot_number===i+1);return <div key={i} className={`aspect-square rounded-xl border grid place-items-center text-xs font-bold ${active?'bg-teal-100 text-teal-900 dark:text-teal-100 border-teal-300 dark:border-teal-600 dark:bg-teal-900':'bg-slate-100 border-slate-200 text-slate-700 dark:bg-slate-800 dark:border-slate-600 dark:text-slate-200'}`}>{i+1}</div>})}</div><p className="text-[11px] text-slate-600 dark:text-slate-300 mt-3">Slots reflect stored schedule assignments, not physical compartment contents.</p></Card></div>}
export function Prescriptions(){const {data,patientId,role}=useCare();return <div className="page-stack"><Title>Prescription Records</Title>{role==='doctor'&&<p className="text-xs text-amber-700 dark:text-amber-300">Doctor proposals require a secure Guardian approval workflow. Direct prescription changes are disabled until that workflow is deployed.</p>}<div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{data.prescriptions.filter(p=>p.patient_id===patientId).map(p=><Card key={p.id}><FileText size={20} className="text-teal-700 dark:text-teal-300"/><h3 className="font-bold text-sm mt-2">{p.file_name||'Prescription record'}</h3><p className="text-xs mt-2">{p.doctor_name||'Clinician not recorded'}</p><p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{p.prescription_date||'Date not recorded'}</p><p className="text-xs text-slate-600 dark:text-slate-300 mt-2">Added {relativeTime(p.created_at)}</p></Card>)}</div>{!data.prescriptions.some(p=>p.patient_id===patientId)&&<IllustratedEmpty title="No prescriptions yet" description="Prescriptions uploaded by the care team will appear here."/>}</div>}
export function Device(){const {data,patientId}=useCare();const d=patientDevices(data.devices,patientId)[0],events=data.events.filter(e=>e.device_id===d?.id);return <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pb-24"><Card><Title>Smart Dispenser Status</Title>{!d&&<IllustratedEmpty title="No connected dispenser" description="A Guardian can register an ESP32 dispenser from the Device page."/>}<HardDrive className="text-teal-700 dark:text-teal-300" size={28}/><h3 className="font-bold mt-3">{d?.device_name||'No connected device'}</h3><p className="text-xs mt-3">Device code: {d?.device_code||'Not available'}</p><p className="text-xs mt-3">Last heartbeat: {formatTime(d?.last_seen_at)} · {getDeviceStatus(d).label}</p><p className="text-xs mt-3">Battery: {d?.battery_percent??'Not reported'}{d?.battery_percent!=null?'%':''}</p><p className="text-xs text-slate-600 dark:text-slate-300 mt-4">Hardware status comes from saved telemetry, not simulated device confirmations.</p></Card><Card><Title>ESP32 events</Title>{events.slice(0,20).map(e=><div key={e.id} className="py-2 border-b border-slate-100 dark:border-slate-800 flex justify-between gap-3 text-xs"><span>{e.event_type}</span><time className="text-slate-600 dark:text-slate-300">{formatTime(e.occurred_at)}</time></div>)}{!events.length&&<IllustratedEmpty title="No device events" description="Device events will appear after a connected dispenser reports activity."/>}</Card></div>}
export function History(){const {data,patientId,patient,role}=useCare();const logs=data.logs.filter(l=>l.patient_id===patientId).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));const occurrences=eligibleOccurrences({schedules:data.schedules.filter(s=>s.patient_id===patientId),items:data.scheduleItems||[],medicines:data.medicines.filter(m=>m.patient_id===patientId),logs,patientId});function download(){const pdf=new jsPDF();let y=20;pdf.setFontSize(16);pdf.text('Medimate | Medication History',15,y);y+=10;pdf.setFontSize(10);pdf.text('Patient: '+(patient?.full_name||'Not selected'),15,y);y+=7;pdf.text('Generated: '+new Date().toLocaleString(),15,y);y+=10;logs.forEach(l=>{if(y>275){pdf.addPage();y=20}pdf.text((l.status||'unknown')+' | '+(l.scheduled_for||'No scheduled time').slice(0,19)+' | '+(l.confirmation_source||'Unknown source'),15,y);y+=6});pdf.text('Recorded events do not prove medicine ingestion.',15,Math.min(y+8,285));pdf.save('medimate-history.pdf')}return <div className="page-stack"><Title action={['guardian','doctor'].includes(role)?<button className="primary-btn" onClick={download}><Download size={15}/> Export PDF</button>:null}>Medication history</Title><Card><div className="text-xs mb-3">Today's scheduled doses: {occurrences.map(o=>o.time+' '+o.status).join(' · ')||'None'}. Device compartment events are not proof of ingestion.</div>{logs.map(l=><div key={l.id} className="flex flex-wrap justify-between gap-2 py-3 border-b border-slate-100 dark:border-slate-800 text-xs"><span><Badge>{l.status}</Badge> {data.medicines.find(m=>m.id===l.medicine_id&&m.patient_id===patientId)?medicineName(data.medicines.find(m=>m.id===l.medicine_id)):'Medicine'}</span><span>{formatTime(l.scheduled_for)}</span><span className="text-slate-600 dark:text-slate-300">{l.confirmation_source||'Source not recorded'}</span></div>)}{!logs.length&&<IllustratedEmpty title="No medication history" description="Recorded dose events will appear here after the first scheduled dose. No adherence percentage can be inferred yet."/>}</Card></div>}
export function Notifications(){const {data,refresh}=useCare();const [error,setError]=useState(''),[pending,setPending]=useState(null);async function read(id){if(pending)return;setError('');setPending(id);try{const {error}=await supabase.from('notifications').update({is_read:true}).eq('id',id);if(error)throw error;await refresh()}catch(e){setError(e.message||'Unable to mark this notification as read.')}finally{setPending(null)}}return <div className="page-stack"><Title>Notifications</Title>{error&&<p role="alert" className="text-sm text-rose-700 dark:text-rose-200">{error}</p>}<Card>{data.notifications.map(n=><button disabled={pending!==null||n.is_read} onClick={()=>read(n.id)} key={n.id} className="w-full text-left py-3 border-b border-slate-100 dark:border-slate-800"><div className="flex justify-between gap-3"><strong className="text-xs">{n.title}</strong>{!n.is_read&&<span className="w-2 h-2 bg-care-600 rounded-full"/>}</div><p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{n.body}</p><time className="text-[10px] text-slate-600 dark:text-slate-400">{relativeTime(n.created_at)}</time></button>)}{!data.notifications.length&&<IllustratedEmpty title="You are all caught up" description="Care reminders and messages will appear here when new notifications arrive."/>}</Card></div>}
export function Info(){const steps=[['Create patient profile','Guardian creates a patient record and checks the contact details.'],['Link patient account','Share the one-time patient code securely with the patient.'],['Connect Doctor','Guardian enters the Doctor invite code for the correct patient.'],['Record medicines','Enter medication details exactly as prescribed; never guess a dose.'],['Set dose schedules','Assign times, days and slots according to the care plan.'],['Connect dispenser','Register the physical device using the existing device setup workflow.'],['Review dose history','Check recorded events and their confirmation sources.'],['Communicate safely','Message linked care contacts; use emergency services for emergencies.']];return <div className="page-stack"><div className="rounded-xl bg-gradient-to-r from-[#071E3D] via-[#0F3460] to-[#0D7377] p-6 text-white"><h2 className="font-bold">Care routines, made easier</h2><p className="text-xs opacity-80 mt-1">Eight steps for safe, connected medication management.</p></div><div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">{steps.map(([title,body],i)=><Card key={title}><span className="text-teal-700 dark:text-teal-300 text-xs font-bold">{String(i+1).padStart(2,'0')}</span><h3 className="text-base font-bold mt-2">{title}</h3><p className="text-xs text-slate-600 dark:text-slate-300 mt-2">{body}</p></Card>)}</div></div>}
export function SettingsPage(){const {data,role,refresh}=useCare(),{user}=useAuth();const [error,setError]=useState(''),[success,setSuccess]=useState(''),[doctor,setDoctor]=useState(null),[prefs,setPrefs]=useState(null),[loading,setLoading]=useState(true);useEffect(()=>{let active=true;if(!user)return;setLoading(true);Promise.all([role==='doctor'?supabase.from('doctor_profiles').select('doctor_user_id,invite_code,registration_number,specialization,workplace,verification_status').eq('doctor_user_id',user.id).maybeSingle():Promise.resolve({data:null}),supabase.from('notification_preferences').select('*').eq('user_id',user.id).maybeSingle()]).then(([d,p])=>{if(!active)return;if(d.error)setError(d.error.message);if(p.error)setError(p.error.message);setDoctor(d.data);setPrefs(p.data)}).catch(e=>active&&setError(e.message)).finally(()=>active&&setLoading(false));return()=>{active=false}},[user?.id,role]);async function password(e){e.preventDefault();const form=e.currentTarget;setError('');setSuccess('');const f=new FormData(form),pw=String(f.get('password')),confirm=String(f.get('confirm'));if(pw.length<8||pw!==confirm){setError('Passwords must match and contain at least 8 characters.');return}const {error:err}=await supabase.auth.updateUser({password:pw});if(err)setError(err.message);else{setSuccess('Password updated successfully.');form.reset()}}async function saveDoctor(e){e.preventDefault();setError('');setSuccess('');const f=new FormData(e.currentTarget);const payload={doctor_user_id:user.id,registration_number:String(f.get('registration_number')||'').trim(),specialization:String(f.get('specialization')||'').trim(),workplace:String(f.get('workplace')||'').trim()};const {data:saved,error:err}=await supabase.rpc('register_doctor_profile',{p_registration_number:payload.registration_number,p_specialization:payload.specialization,p_workplace:payload.workplace});if(err)setError(err.message);else{setDoctor(saved||{...doctor,...payload});setSuccess('Professional profile saved.');await refresh()}}async function savePrefs(e){e.preventDefault();setError('');setSuccess('');const f=new FormData(e.currentTarget);const payload={user_id:user.id,in_app_enabled:f.has('in_app_enabled'),email_enabled:f.has('email_enabled'),sms_enabled:f.has('sms_enabled'),whatsapp_enabled:f.has('whatsapp_enabled')};const {error:err}=await supabase.from('notification_preferences').upsert(payload,{onConflict:'user_id'});if(err)setError(err.message);else{setPrefs(prev=>({...prev,...payload}));setSuccess('Reminder preferences saved.')}}return <div className="page-stack pb-28">{role==='patient'&&!data.patients.length&&<LinkPatientCard compact/>}<ProfileEditor/><PushNotificationsCard/><div className="border-b border-slate-200 dark:border-slate-700 pb-2"><h2 className="text-lg font-bold">My Account Preferences &amp; Security</h2><p className="text-xs text-slate-600 dark:text-slate-300">Doctor credentials, notification preferences and password belong to your signed-in account, not to the selected patient.</p></div><div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">{role==='doctor'&&<Card><Title>Professional profile</Title>{loading?<p className="text-sm">Loading professional details…</p>:<><p className="text-sm mb-3">Doctor Invite Code: <strong className="font-mono break-all">{doctor?.invite_code||'Not assigned'}</strong>{doctor?.invite_code&&<button type="button" className="secondary-btn mt-2 sm:mt-0 sm:ml-2" onClick={()=>navigator.clipboard.writeText(doctor.invite_code)}>Copy</button>}</p><form onSubmit={saveDoctor} className="space-y-3">{[['registration_number','SLMC Registration Number'],['specialization','Specialization'],['workplace','Workplace']].map(([k,label])=><label key={k} className="block text-sm font-medium">{label}<input name={k} className="field block w-full mt-1" defaultValue={doctor?.[k]||''} required/></label>)}<p className="text-sm text-slate-600 dark:text-slate-300">Verification: {doctor?.verification_status==='verified'?'Verified':doctor?.verification_status==='self_registered'?'Self-reported, not independently verified':'Not verified'}</p><a href="https://slmc.gov.lk/en" target="_blank" rel="noopener noreferrer" className="auth-link block">Check official SLMC register</a><button className="primary-btn">Save professional profile</button></form></>}</Card>}<Card><Title>Reminder Preferences</Title>{loading?<p className="text-sm">Loading preferences…</p>:<form onSubmit={savePrefs} className="space-y-3">{[['in_app_enabled','In-app notifications'],['email_enabled','Email reminders'],['sms_enabled','SMS reminders'],['whatsapp_enabled','WhatsApp reminders']].map(([key,label])=><label key={key} className="flex items-center gap-3 text-sm"><input type="checkbox" name={key} defaultChecked={prefs?.[key]??(key==="in_app_enabled"||key==="email_enabled")}/>{label}</label>)}<p className="text-xs text-slate-600 dark:text-slate-300">Use Phone notifications above for browser alerts. Email, SMS and WhatsApp preferences are saved, but reminder delivery on these channels is not connected.</p><button className="primary-btn">Save preferences</button></form>}</Card><Card><Title>Set or change password</Title><form onSubmit={password} className="space-y-3"><label className="block text-sm">New Password<input type="password" name="password" autoComplete="new-password" minLength={8} className="field block w-full mt-1" required/></label><label className="block text-sm">Confirm New Password<input type="password" name="confirm" autoComplete="new-password" minLength={8} className="field block w-full mt-1" required/></label><button className="primary-btn">Update password</button></form></Card></div>{error&&<p className="text-rose-600 text-sm" role="alert">{error}</p>}{success&&<p className="text-teal-600 text-sm" role="status">{success}</p>}</div>}
