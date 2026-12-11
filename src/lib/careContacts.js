// Contacts are derived from current care links, never message history.
export function contactsForPatient(data,patientId,userId){
 if(!patientId||!userId)return [];
 const patient=(data.patients||[]).find(p=>p.id===patientId);
 if(!patient)return [];
 const ids=new Map();
 if(patient.linked_user_id)ids.set(patient.linked_user_id,'patient');
 for(const link of data.guardianLinks||[])if(link.patient_id===patientId)ids.set(link.guardian_user_id,'guardian');
 for(const link of data.links||[])if(link.patient_id===patientId&&link.status==='active')ids.set(link.doctor_user_id,'doctor');
 return [...ids].flatMap(([id,role])=>{
  if(!id||id===userId)return [];
  const profile=(data.profiles||[]).find(p=>p.id===id&&p.role===role);
  if(!profile||(profile.account_status&&profile.account_status!=='active'))return [];
  return [{...profile,...(role==='patient'?{date_of_birth:patient.date_of_birth||profile.date_of_birth,gender:patient.gender||profile.gender,avatar_variant:patient.avatar_variant||profile.avatar_variant}:{}),full_name:profile.full_name||(role==='patient'?patient.full_name:null)||({doctor:'Connected doctor',guardian:'Connected guardian',patient:'Patient'}[role]),patientIds:[patientId]}];
 }).sort((a,b)=>({patient:0,guardian:1,doctor:2}[a.role]-({patient:0,guardian:1,doctor:2}[b.role]))||a.full_name.localeCompare(b.full_name));
}
export function threadMessages(messages,patientId,userId,contactId){
 if(!patientId||!userId||!contactId)return [];
 return (messages||[]).filter(m=>m.patient_id===patientId&&((m.sender_user_id===userId&&m.recipient_user_id===contactId)||(m.sender_user_id===contactId&&m.recipient_user_id===userId))).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
}
