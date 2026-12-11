import React,{useState,useEffect,useRef} from 'react';
import {Link2} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {supabase} from '../lib/supabase';
import {linkPatient} from '../lib/device';
import {useCare} from '../context/CareContext';
export default function LinkPatientCard({compact=false}){
 const {refresh}=useCare();const {user}=useAuth();const attempted=useRef(false);const [code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function own(){if(busy)return;setBusy(true);setError('');try{const {error}=await supabase.rpc('create_own_patient_profile');if(error)throw error;await refresh();setNotice('Your care profile is ready.')}catch(e){setError(e.message)}finally{setBusy(false)}}
 useEffect(()=>{if(!compact&&user?.user_metadata?.patient_setup==='own'&&!attempted.current){attempted.current=true;own()}},[user?.id,compact]);
 async function submit(e){e.preventDefault();setBusy(true);setError('');setNotice('');
  try{await linkPatient(code);await refresh();setCode('');setNotice('Your patient profile is linked successfully.')}
  catch(e){setError(e.message||'Unable to link patient profile.')}
  finally{setBusy(false)}
 }
 return <section className="panel max-w-xl w-full"><div className="flex items-center gap-3"><span className="rounded-xl bg-teal-100 dark:bg-teal-900/40 p-3 text-teal-700 dark:text-teal-200"><Link2 size={22}/></span><div><h2 className="font-bold text-lg">Link Your Patient Profile</h2><p className="text-sm text-slate-600 dark:text-slate-300">Enter the private link code from your guardian. If they recorded your email, use the same confirmed email for your account.</p></div></div>
 <form onSubmit={submit} className="mt-4 flex flex-col sm:flex-row gap-2"><label className="flex-1 text-sm font-semibold">Patient invite code<input className="field w-full mt-1" value={code} onChange={e=>setCode(e.target.value)} placeholder="Enter patient link code" autoComplete="off" required maxLength={100}/></label><button type="submit" disabled={busy||!code.trim()} className="primary-btn self-stretch sm:self-end justify-center">{busy?'Linking…':'Link Account'}</button></form>
 {error&&<p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}{notice&&<p role="status" className="mt-3 text-sm text-teal-700 dark:text-teal-300">{notice}</p>}
 {!compact&&<div className="mt-4 border-t pt-4"><p className="text-sm mb-2">No existing care profile? Create one using the details from your registered account. If your guardian has already made a profile, use their code instead.</p><button className="secondary-btn" disabled={busy} onClick={own}>Create my patient profile</button></div>}
 {!compact&&<p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Your guardian creates the care profile first. You create your own login, confirm your email, then link the existing profile here. This keeps your medicines and care team together.</p>}
 </section>
}