// DOB is the source of age. The last visual band includes everyone aged 90 and over.
export function exactAge(dob,now=new Date()){if(!dob)return null;const match=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(dob));if(!match)return null;const [y,m,d]=match.slice(1).map(Number);const check=new Date(Date.UTC(y,m-1,d));if(check.getUTCFullYear()!==y||check.getUTCMonth()+1!==m||check.getUTCDate()!==d)return null;const age=now.getFullYear()-y-(now.getMonth()+1<m||(now.getMonth()+1===m&&now.getDate()<d)?1:0);return age>=0&&age<150?age:null}
export function ageDecade(dob,now){const age=exactAge(dob,now);return age===null?null:Math.min(90,Math.floor(age/10)*10)}
export function ageRange(dob,now){const band=ageDecade(dob,now);return band===null?'Age not recorded':band===90?'90+ years':band+' to '+(band+9)+' years'}
export function patientMalePortrait(dob,variant,now){const groups={child:0,young:20,adult:50,senior:70};const group=/^patient_(child|young|adult|senior)_male$/.exec(variant||'')?.[1]||patientAgeGroup(dob,now)||'adult';const band=groups[group];return 'characters/age/age-patient-male-'+String(band).padStart(2,'0')+'.webp'}

export const avatarOptions=[['auto','Automatic (age + gender)'],['doctor_male','Doctor · Male'],['doctor_female','Doctor · Female'],['guardian_male','Guardian · Male'],['guardian_female','Guardian · Female'],['patient_child_male','Child · Boy'],['patient_child_female','Child · Girl'],['patient_young_male','Young · Male'],['patient_young_female','Young · Female'],['patient_adult_male','Adult · Male'],['patient_adult_female','Adult · Female'],['patient_senior_male','Senior · Male'],['patient_senior_female','Senior · Female'],['neutral','Neutral']];
export function patientAgeGroup(dob,now){const age=exactAge(dob,now);return age===null?null:age<=12?'child':age<=25?'young':age<=59?'adult':'senior'}
export function avatarVariant({role='patient',gender,date_of_birth,avatar_variant}={},now){
 const g=String(gender||'').trim().toLowerCase();
 // Patients always use the clinical date of birth and gender; legacy manual values cannot override age.
 if(role==='patient'){const group=patientAgeGroup(date_of_birth,now);return group&&['male','female'].includes(g)?'patient_'+group+'_'+g:'neutral'}
 if(avatar_variant&&avatar_variant!=='auto'&&avatarOptions.some(([v])=>v===avatar_variant))return avatar_variant;
 return ['male','female'].includes(g)?role+'_'+g:'neutral';
}
export function avatarAsset(props={},now){
 const v=avatarVariant(props,now);
 if(v==='doctor_female')return 'doctor-mascot.webp';
 if(v.startsWith('patient_')&&v.endsWith('_male'))return patientMalePortrait(props.date_of_birth,v,now);
 if(v.startsWith('patient_')&&v.endsWith('_female'))return 'characters/portraits-v2/'+v+'.webp';
 return 'characters/'+v+'.webp';
}
export function avatarChoices(role,selected){if(role==='patient')return avatarOptions.filter(([v])=>v==='auto');const prefix=role==='doctor'?'doctor_':'guardian_';return avatarOptions.filter(([v])=>v==='auto'||v==='neutral'||v.startsWith(prefix)||v===selected)}

// A linked patient's clinical profile is the single portrait source, not the login account.
// Never mix gender or DOB from the two records.
export function workspaceAvatarProfile(role,account,patient){return role==='patient'&&patient?patient:account||{}}
