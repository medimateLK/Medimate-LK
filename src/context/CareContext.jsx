import {subscribeToCare} from '../lib/careUpdates';
import React,{createContext,useContext,useEffect,useState,useCallback,useRef} from 'react';
import {useAuth} from './AuthContext';import {loadCareData} from '../lib/data';import {supabase} from '../lib/supabase';
const CareContext=createContext(null);
const initial={patients:[],medicines:[],schedules:[],scheduleItems:[],devices:[],prescriptions:[],logs:[],messages:[],notifications:[],profiles:[],links:[],guardianLinks:[],approvals:[],events:[],slots:[]};
export function CareProvider({children}){const {user,session,signOut}=useAuth();return <CareSession token={session?.access_token} signOut={signOut} key={user?.id||'signed-out'} user={user}>{children}</CareSession>}
function CareSession({user,token,signOut,children}){const [role,setRole]=useState(null),[data,setData]=useState(initial),[patientId,setPatientId]=useState(()=>user?.id?sessionStorage.getItem('medimate-active-patient:'+user.id)||'':''),[busy,setBusy]=useState(false),[error,setError]=useState('');const generation=useRef(0),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++}},[]);
 const refresh=useCallback(async()=>{if(!user)return;const request=++generation.current;setBusy(true);setError('');try{const {data:profile,error:profileError}=await supabase.from('profiles').select('*').eq('id',user.id).maybeSingle();if(profileError)throw profileError;
 if(!mounted.current||request!==generation.current)return;
 if(!profile){
   // Discard a cached session only after Auth confirms that it no longer exists.
   const {error:authError}=await supabase.auth.getUser();
   if(!mounted.current||request!==generation.current)return;
   if(authError&&(['user_not_found','session_not_found'].includes(authError.code)||[401,403,404].includes(authError.status))){
     await signOut('local');
     return;
   }
   setData(initial);setRole(null);
   throw Error('This account has no available care profile. Sign out and sign in again, or contact Medi-Mate support.');
 }
 const nextRole=profile?.role;if(!['guardian','patient','doctor'].includes(nextRole))throw Error('Your account profile is not ready. Please sign in again or contact support.');let professional=null;if(nextRole==='doctor'&&profile.role_confirmed!==false){const {data:doc,error:docError}=await supabase.from('doctor_profiles').select('registration_number,verification_status').eq('doctor_user_id',user.id).maybeSingle();if(docError)throw docError;professional=doc;}const needsDoctorSetup=nextRole==='doctor'&&(profile.account_status==='pending'||!professional?.registration_number);const result=profile.role_confirmed===false||needsDoctorSetup||profile.account_status==='suspended'?{...initial,profile,needsDoctorSetup}:await loadCareData(user,nextRole);if(!mounted.current||request!==generation.current)return;setRole(nextRole);setData(result);setPatientId(old=>result.patients.some(p=>p.id===old)?old:result.patients[0]?.id||'')}catch(e){if(mounted.current&&request===generation.current)setError(e.message)}finally{if(mounted.current&&request===generation.current)setBusy(false)}},[user,signOut]);
 useEffect(()=>{if(user)refresh()},[user,refresh]);
 useEffect(()=>{if(user?.id&&data.profile?.id===user.id&&data.patients.some(p=>p.id===patientId))sessionStorage.setItem('medimate-active-patient:'+user.id,patientId)},[user?.id,data.profile?.id,data.patients,patientId]);
 useEffect(()=>{
   if(user?.id && token && role && data.profile?.id===user.id && data.profile.account_status==='active')
     return subscribeToCare(supabase,user.id,token,refresh);
 },[user?.id,token,role,data.profile?.id,data.profile?.account_status,refresh]);
 return <CareContext.Provider value={{role,data,patientId,setPatientId,patient:data.patients.find(p=>p.id===patientId)||null,refresh,busy,error}}>{children}</CareContext.Provider>}
export const useCare=()=>useContext(CareContext);
