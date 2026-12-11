import {supabase} from './supabase';
export const tables={patients:'patient_profiles',medicines:'medicines',schedules:'medication_schedules',devices:'devices',slots:'device_slots',events:'device_events',prescriptions:'prescriptions',logs:'medication_logs',messages:'messages',notifications:'notifications',profiles:'profiles',links:'doctor_patient_links',approvals:'care_change_requests'};
const unwrap=(result,name)=>{if(result.error)throw new Error(name+': '+result.error.message);return result.data||[]};
export async function loadCareData(user,role){
 const profile=unwrap(await supabase.from('profiles').select('*').eq('id',user.id),'profile')[0]||{id:user.id,role};
 let patients=[];
 if(role==='guardian'){const owned=unwrap(await supabase.from('patient_profiles').select('*').eq('created_by',user.id),'patients');const linked=unwrap(await supabase.from('guardian_patient_links').select('patient_id').eq('guardian_user_id',user.id),'guardian links');const extra=linked.length?unwrap(await supabase.from('patient_profiles').select('*').in('id',linked.map(l=>l.patient_id)),'linked patients'):[];patients=[...new Map([...owned,...extra].map(p=>[p.id,p])).values()];}
 else if(role==='patient')patients=unwrap(await supabase.from('patient_profiles').select('*').eq('linked_user_id',user.id),'patients');
 else {const links=unwrap(await supabase.from('doctor_patient_links').select('*').eq('doctor_user_id',user.id).eq('status','active'),'doctor links');if(links.length)patients=unwrap(await supabase.from('patient_profiles').select('*').in('id',links.map(l=>l.patient_id)),'patients');}
 const ids=patients.map(p=>p.id),out={profile,patients,medicines:[],schedules:[],scheduleItems:[],devices:[],prescriptions:[],logs:[],messages:[],notifications:[],links:[],approvals:[],profiles:[],guardianLinks:[],events:[],slots:[]};
 out.notifications=unwrap(await supabase.from('notifications').select('*').eq('recipient_user_id',user.id).order('created_at',{ascending:false}).limit(100),'notifications');
 if(!ids.length)return out;
 const byPatient=async(name,table)=>{out[name]=unwrap(await supabase.from(table).select('*').in('patient_id',ids),'load '+name)};
 await Promise.all([byPatient('approvals','care_change_requests'),byPatient('medicines','medicines'),byPatient('schedules','medication_schedules'),...(role==='guardian'?[byPatient('devices','devices')]:[]),byPatient('prescriptions','prescriptions'),byPatient('logs','medication_logs'),byPatient('messages','messages'),byPatient('links','doctor_patient_links')]);
 if(out.schedules.length)out.scheduleItems=unwrap(await supabase.from('medication_schedule_items').select('*').in('schedule_id',out.schedules.map(s=>s.id)),'schedule items');
 const userIds=new Set([user.id]);patients.forEach(p=>{if(p.created_by)userIds.add(p.created_by);if(p.linked_user_id)userIds.add(p.linked_user_id)});out.links.filter(l=>l.status==='active').forEach(l=>userIds.add(l.doctor_user_id));const guardianLinks=unwrap(await supabase.from('guardian_patient_links').select('guardian_user_id,patient_id').in('patient_id',ids),'guardian links');guardianLinks.forEach(l=>userIds.add(l.guardian_user_id));out.guardianLinks=guardianLinks;
 out.profiles=unwrap(await supabase.from('profiles').select('id,role,full_name,avatar_url,gender,avatar_variant').in('id',[...userIds]),'care contacts');
 const deviceIds=out.devices.map(d=>d.id);if(role==='guardian'&&deviceIds.length){const [events,slots]=await Promise.all([supabase.from('device_events').select('*').in('device_id',deviceIds).order('occurred_at',{ascending:false}).limit(100),supabase.from('device_slots').select('*').in('device_id',deviceIds)]);out.events=unwrap(events,'device events');out.slots=unwrap(slots,'device slots')}
 return out;
}
export function contactContexts(data,userId){
 const byId=new Map();
 for(const patient of data.patients||[]){
  const members=new Set([patient.created_by,patient.linked_user_id,
   ...(data.guardianLinks||[]).filter(l=>l.patient_id===patient.id).map(l=>l.guardian_user_id),
   ...(data.links||[]).filter(l=>l.patient_id===patient.id&&l.status==='active').map(l=>l.doctor_user_id)]);
  for(const id of members){if(!id||id===userId)continue;
   const profile=(data.profiles||[]).find(p=>p.id===id);
   if(!profile)continue;
   if(!byId.has(id))byId.set(id,{...profile,patientIds:[]});
   byId.get(id).patientIds.push(patient.id);
  }
 }
 return [...byId.values()].sort((a,b)=>(a.role||'').localeCompare(b.role||'')||(a.full_name||'').localeCompare(b.full_name||''));
}
export function contactsFor(data,patient,userId){return contactContexts(data,userId)}
export const medicineName=med=>med?.medicine_name||med?.name||'Unnamed medicine';
export const formatTime=value=>value?new Date(value).toLocaleString('en-LK',{dateStyle:'medium',timeStyle:'short'}):'Not recorded';
export function relativeTime(value){if(!value)return 'Not recorded';const sec=Math.max(0,(Date.now()-new Date(value).getTime())/1000);if(sec<60)return 'Just now';if(sec<3600)return Math.floor(sec/60)+' min ago';if(sec<86400)return Math.floor(sec/3600)+' hours ago';if(sec<604800)return Math.floor(sec/86400)+' days ago';return new Date(value).toLocaleDateString('en-LK')}
