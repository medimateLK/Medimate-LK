// Medication occurrence calculations use the Sri Lankan care timezone (UTC+05:30).
// Recorded confirmations are not independent evidence of ingestion.
export const CARE_TIME_ZONE='Asia/Colombo';
const parts=(date)=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:CARE_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
export function careDate(date=new Date()){const p=parts(date);return p.year+'-'+p.month+'-'+p.day}
export function occurrenceAt(day,time){return new Date(day+'T'+String(time||'00:00').slice(0,5)+':00+05:30')}
export function eligibleOccurrences({schedules=[],items=[],medicines=[],logs=[],day=careDate(),now=new Date(),patientId=null,graceMinutes=30,missedMinutes=1440}={}){
 const weekday=new Date(day+'T12:00:00+05:30').getUTCDay(); // Sri Lanka noon and UTC noon share weekday.
 return schedules.filter(s=>(!patientId||s.patient_id===patientId)&&s.is_active!==false&&(!s.start_date||s.start_date<=day)&&(!s.end_date||s.end_date>=day)&&(s.days_of_week||[]).map(Number).includes(weekday)).map(s=>{
 const scheduledFor=occurrenceAt(day,s.scheduled_time);
 const selected=items.filter(i=>i.schedule_id===s.id);
 const doseItems=selected.length?selected:[{medicine_id:s.medicine_id,dose_amount:s.dose_amount,dose_unit:s.dose_unit}];
 const related=logs.filter(l=>l.schedule_id===s.id&&l.scheduled_for&&Math.abs(new Date(l.scheduled_for)-scheduledFor)<60000);
 const confirmed=related.filter(l=>['taken','delayed'].includes(l.status)&&!['device','dispenser','slot_open','device_button','device_sensor'].includes(l.confirmation_source)).sort((a,b)=>new Date(b.confirmed_at||b.created_at)-new Date(a.confirmed_at||a.created_at));
 const verifiedIds=new Set(confirmed.map(l=>l.medicine_id));
 const allConfirmed=doseItems.every(i=>verifiedIds.has(i.medicine_id));
 const elapsed=(now-scheduledFor)/60000;
 const explicitMissed=related.some(l=>l.status==='missed');
 const status=allConfirmed?(confirmed.some(l=>l.status==='delayed'||new Date(l.confirmed_at||l.created_at)>new Date(scheduledFor.getTime()+graceMinutes*60000))?'Delayed':'Taken'):explicitMissed||elapsed>missedMinutes?'Missed':elapsed>graceMinutes?'Overdue':elapsed>=0?'Due':'Upcoming';
 return {id:s.id+'|'+day,scheduleId:s.id,patientId:s.patient_id,scheduledFor:scheduledFor.toISOString(),time:String(s.scheduled_time||'').slice(0,5),items:doseItems.map(i=>({...i,medicine:medicines.find(m=>m.id===i.medicine_id)})),logs:related,status,confirmed:allConfirmed,eligible:elapsed>=0,deviceEvents:related.filter(l=>['device','dispenser','slot_open','device_button','device_sensor'].includes(l.confirmation_source))};
 }).sort((a,b)=>a.scheduledFor.localeCompare(b.scheduledFor));
}
export function adherenceSummary(occurrences){const eligible=occurrences.filter(o=>o.eligible);const confirmed=eligible.filter(o=>o.confirmed).length;return {scheduled:occurrences.length,eligible:eligible.length,confirmed,missed:eligible.filter(o=>o.status==='Missed').length,overdue:eligible.filter(o=>o.status==='Overdue').length,percent:eligible.length?Math.round(100*confirmed/eligible.length):null}}
