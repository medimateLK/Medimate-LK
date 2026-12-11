import React from 'react';
import {ChevronDown,ChevronRight} from 'lucide-react';
import {useCare} from '../context/CareContext';
import CareAvatar,{exactAge} from './CareAvatar';

// One shared patient context: dashboard card or compact clinical header.
export function ActivePatientBanner({compact=false,onManage}={}){
 const {role,data,patient,patientId,setPatientId}=useCare();
 const self=role==='patient';
 if(compact&&(self||!data.patients.length))return null;
 const age=exactAge(patient?.date_of_birth);
 const ageLabel=patient?(age===null?'Age not provided':'Age '+age):null;
 return <section className={compact?'app-patient-select patient-switcher':'panel dashboard-patient-card'} aria-label={self?'My patient profile':'Active patient context'}>
  <div className="patient-switcher-main">
   {patient&&<CareAvatar role="patient" name={patient.full_name} gender={patient.gender} date_of_birth={patient.date_of_birth} avatar_variant={patient.avatar_variant} size={compact?32:44}/>}
   {self?<div className="patient-switcher-copy"><small>My patient profile</small><strong>{patient?.full_name||'No linked patient'}</strong></div>:data.patients.length?<label className="patient-switcher-copy"><span className="patient-select-label">Viewing patient</span><span className="patient-select-control"><select aria-label="Select active patient" value={patientId||''} onChange={e=>setPatientId(e.target.value)}><option value="" disabled>Select patient</option>{data.patients.map(p=><option key={p.id} value={p.id}>{p.full_name||'Unnamed patient'}</option>)}</select><ChevronDown className="patient-select-chevron" size={18} aria-hidden="true"/></span></label>:<div className="patient-switcher-copy"><small>Active patient</small><strong>No linked patient</strong></div>}
   {ageLabel&&<span className="patient-age" aria-live="polite">{ageLabel}</span>}
  </div>
  {!compact&&!self&&<button type="button" className="secondary-btn dashboard-manage-patients" onClick={onManage}>{role==='guardian'?'Manage patients':'Connected patients'} <ChevronRight size={16}/></button>}
 </section>;
}
