import React,{useEffect,useMemo,useRef,useState} from 'react';
import {X,Search,Send,ArrowLeft,MessageCircle,RefreshCw,AlertCircle} from 'lucide-react';
import {useCare} from '../context/CareContext';
import {useAuth} from '../context/AuthContext';
import {contactsForPatient,threadMessages} from '../lib/careContacts';
import {relativeTime} from '../lib/data';
import {supabase} from '../lib/supabase';
import CareAvatar from './CareAvatar';

export function ChatDrawer({open,onClose,fullPage=false,target=null}){
 const {patientId,patient,data,role,setPatientId,refresh,busy}=useCare();
 const consumed=useRef(null);
 const current=target&&target.nonce!==consumed.current?target:null;
 useEffect(()=>{
   if(!open&&!fullPage)consumed.current=null;
   else if(current?.patientId===patientId)consumed.current=current.nonce;
 },[open,fullPage,current,patientId]);
 if(!open&&!fullPage)return null;
 return <Conversation key={patientId||'no-patient'} {...{patientId,patient,data,role,setPatientId,refresh,busy,onClose,fullPage,target:current}}/>;
}
function Conversation({patientId,patient,data,role,setPatientId,refresh,busy,onClose,fullPage,target}){
 const {user}=useAuth(),uid=user?.id;
 const contacts=useMemo(()=>contactsForPatient(data,patientId,uid),[data,patientId,uid]);
 const [selected,setSelected]=useState(()=>target?.patientId===patientId?target.contactId||'':'');
 const [search,setSearch]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(''),[sending,setSending]=useState(false);
 const feed=useRef(null),request=useRef(false);useEffect(()=>{if(!uid)return;refresh();const interval=setInterval(()=>{if(!document.hidden&&!request.current)refresh()},25000);return()=>clearInterval(interval)},[uid,refresh]);
 const active=contacts.find(c=>c.id===selected)||null;
 const messages=useMemo(()=>threadMessages(data.messages,patientId,uid,active?.id),[data.messages,patientId,uid,active?.id]);
 useEffect(()=>{if(target?.patientId===patientId&&target.contactId&&contacts.some(c=>c.id===target.contactId))setSelected(target.contactId)},[target?.nonce,patientId,contacts.length]);
 useEffect(()=>{setMessage('');setError('');if(feed.current)feed.current.scrollTop=feed.current.scrollHeight},[active?.id]);
 useEffect(()=>{if(feed.current)feed.current.scrollTop=feed.current.scrollHeight},[messages.length]);
 const unreadIds=messages.filter(m=>m.recipient_user_id===uid&&!m.read_at).map(m=>m.id);
 const unreadKey=unreadIds.join(',');
 useEffect(()=>{if(!active||!unreadIds.length)return;let cancelled=false;supabase.from('messages').update({read_at:new Date().toISOString()}).eq('patient_id',patientId).eq('sender_user_id',active.id).eq('recipient_user_id',uid).in('id',unreadIds).then(({error})=>{if(!error&&!cancelled)refresh()});return()=>{cancelled=true}},[patientId,active?.id,uid,unreadKey]);
 useEffect(()=>{if(fullPage)return;const handler=e=>{if(e.key==='Escape')onClose?.()};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)},[onClose,fullPage]);
 async function send(e){e.preventDefault();const text=message.trim();if(request.current||!text||!active||!patientId||!uid)return;request.current=true;setSending(true);setError('');try{const {error}=await supabase.from('messages').insert({patient_id:patientId,sender_user_id:uid,recipient_user_id:active.id,message_text:text});if(error)throw error;setMessage('');await refresh()}catch(e){setError(e.message||'Message could not be sent. Try again.')}finally{request.current=false;setSending(false)}}
 const filtered=contacts.filter(c=>(c.full_name+' '+c.role).toLowerCase().includes(search.toLowerCase()));
 const missingPatient=role!=='patient'&&patient&&!patient.linked_user_id;
 return <div className={fullPage?'care-chat-page':'care-chat-overlay'} onClick={e=>{if(e.target===e.currentTarget&&!fullPage)onClose?.()}}><section className="care-chat" role={fullPage?undefined:'dialog'} aria-modal={fullPage?undefined:true} aria-label="Care messages">
 <header className="care-chat-header"><MessageCircle size={21}/><div className="min-w-0 flex-1"><h2>Care messages</h2><p>Private conversations within your care team</p></div><button className="icon-btn" disabled={busy} onClick={refresh} aria-label="Refresh contacts"><RefreshCw size={18} className={busy?'animate-spin':''}/></button>{!fullPage&&<button className="icon-btn" aria-label="Close chat" onClick={onClose}><X size={22}/></button>}</header>
 <div className="care-chat-context"><label><span>Patient</span>{role==='patient'?<strong>{patient?.full_name||'Link your patient profile first'}</strong>:<select aria-label="Chat patient" value={patientId||''} disabled={sending} onChange={e=>setPatientId(e.target.value)}><option value="" disabled>Choose a patient</option>{data.patients.map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}</select>}</label><span className="care-chat-count">{contacts.length} connected {contacts.length===1?'contact':'contacts'}</span></div>
 <div className={'care-chat-body '+(active?'has-thread':'')}>
 <aside className="care-chat-list"><label className="care-chat-search"><Search size={16}/><input placeholder="Find a contact" aria-label="Search care contacts" value={search} onChange={e=>setSearch(e.target.value)}/></label><p className="care-chat-list-title">Your care team</p><div className="care-contact-scroll">
 {missingPatient&&<div className="care-contact-disabled"><CareAvatar role="patient" gender={patient.gender} date_of_birth={patient.date_of_birth} name={patient.full_name} size={42}/><div><strong>{patient.full_name}</strong><small>Account not linked</small><p>Ask the patient to sign in and enter their patient link code.</p></div></div>}
 {filtered.map(c=>{const thread=threadMessages(data.messages,patientId,uid,c.id),last=thread.at(-1),unread=thread.filter(m=>m.recipient_user_id===uid&&!m.read_at).length;return <button key={c.id} type="button" className="care-contact" aria-pressed={active?.id===c.id} disabled={sending} onClick={()=>setSelected(c.id)}><CareAvatar role={c.role} name={c.full_name} gender={c.gender} date_of_birth={c.date_of_birth} avatar_variant={c.avatar_variant} size={44}/><span className="min-w-0 flex-1"><strong>{c.full_name}</strong><small className="capitalize">{c.role}</small><span className="care-contact-preview">{last?.message_text||'Start a conversation'}</span></span>{unread>0&&<b className="care-unread">{unread}</b>}</button>})}
 {!filtered.length&&<p className="care-chat-empty-copy">{search?'No matching contacts.':patient?'No connected contacts yet. Link a patient account or connect a doctor from My Patients.':'Select or link a patient to view the care team.'}</p>}
 </div></aside>
 <div className="care-thread">{active?<><header className="care-thread-header"><button className="icon-btn care-back" disabled={sending} aria-label="Back to contacts" onClick={()=>setSelected('')}><ArrowLeft size={21}/></button><CareAvatar role={active.role} gender={active.gender} date_of_birth={active.date_of_birth} avatar_variant={active.avatar_variant} name={active.full_name} size={40}/><div className="min-w-0"><strong className="block truncate">{active.full_name}</strong><small className="capitalize">{active.role}</small></div></header><div className="care-thread-feed" ref={feed}>{messages.map(m=><div key={m.id} className={'care-bubble '+(m.sender_user_id===uid?'mine':'')+(m.message_text.startsWith('SOS:')?' urgent':'')}><p>{m.message_text}</p><time>{relativeTime(m.created_at)}</time></div>)}{!messages.length&&<div className="care-chat-placeholder"><MessageCircle size={30}/><h3>Start your conversation</h3><p>Send a message to {active.full_name}. This conversation is only for {patient?.full_name||'this patient'}.</p></div>}</div>{active.role==='doctor'&&<div className="care-chat-prompts">{['Request an appointment','Discuss a medicine','Review a prescription'].map(p=><button key={p} type="button" onClick={()=>setMessage(p)} disabled={sending}>{p}</button>)}</div>}{error&&<p className="care-chat-error" role="alert">{error}</p>}<form className="care-composer" onSubmit={send}><input className="field" aria-label="Write a message" placeholder="Write a message" value={message} onChange={e=>setMessage(e.target.value)} maxLength={5000} disabled={sending}/><button className="primary-btn" aria-label="Send message" disabled={sending||!message.trim()}><Send size={18}/></button></form></>:<div className="care-chat-placeholder"><MessageCircle size={34}/><h3>Choose a care contact</h3><p>Everyone linked to this patient appears here, even before your first message.</p></div>}</div>
 </div></section></div>;
}
