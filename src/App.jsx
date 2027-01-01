import React,{useEffect,useState} from 'react';import {useAuth} from './context/AuthContext';import {useCare} from './context/CareContext';import {AppLayout} from './components/AppLayout';import {ChatDrawer} from './components/ChatDrawer';import LinkPatientCard from './components/LinkPatientCard';import Login from './pages/Login';
import {useWorkspaceNavigation,useWorkspaceScroll} from './hooks/useWorkspaceNavigation';
import {CareGuide} from './components/PageHelp';
import DoctorSetup from './components/DoctorSetup';
import MedimateLogo from './components/MedimateLogo';
import NotificationRuntime from './components/NotificationRuntime';
import AccountRoleSetup from './components/AccountRoleSetup';
import PasswordRecovery from './pages/PasswordRecovery';
import {ApprovalPanel} from './components/ApprovalPanel';import {PatientManagement,DeviceManagement,ScheduleManagement,PrescriptionManagement} from './pages/Workflows';import {Dashboard,Medicines,History,Notifications,SettingsPage} from './pages/Pages';
export default function App(){const {user,loading,recovering,signOut}=useAuth(),{role,data,patientId,busy,error,refresh}=useCare();const {page,navigate:setPage,back,canGoBack,chat,chatTarget,openChat,closeChat}=useWorkspaceNavigation(user?.id,role);const scrollRef=useWorkspaceScroll(user?.id,page,patientId,!!role&&data.profile?.id===user?.id);const [intro,setIntro]=useState(true);useEffect(()=>{const id=setTimeout(()=>setIntro(false),window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:1050);return()=>clearTimeout(id)},[]);const [dark,setDark]=useState(()=>localStorage.getItem('medimate-theme')==='dark');useEffect(()=>{document.documentElement.classList.toggle('dark',dark);localStorage.setItem('medimate-theme',dark?'dark':'light')},[dark]);
 // A link may open a reminder for review. Only a deliberate in-app tap
 // can confirm or snooze a dose, including after sign-in or a page reload.
 const [pushRequest,setPushRequest]=useState(null);
 useEffect(()=>{
   if(!user?.id || !role || data.profile?.id!==user.id) return;
   const url=new URL(window.location.href);
   const id=url.searchParams.get('medimate_notification_id');
   const action=url.searchParams.get('medimate_push_action');
   if(!id&&!action) return;
   url.searchParams.delete('medimate_notification_id');
   url.searchParams.delete('medimate_push_action');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   if(id && ['mark-taken','snooze','review'].includes(action)) setPushRequest({id,action,uid:user.id});
 },[user?.id,role,data.profile?.id]);
 const [slow,setSlow]=useState(false);
 const waiting=loading||Boolean(user&&!role&&!error&&!recovering);
 useEffect(()=>{
   if(!waiting){setSlow(false);return;}
   const timeout=setTimeout(()=>setSlow(true),20000);
   return ()=>clearTimeout(timeout);
 },[waiting]);
 if(waiting&&slow)return <main className="h-dvh grid place-items-center p-5"><section className="panel max-w-md text-center">
   <h1 className="font-bold text-lg">Connecting is taking longer than usual</h1>
   <p className="text-sm mt-2" role="status">Check your internet connection, then reload Medi-Mate.</p>
   <button className="primary-btn mt-4" onClick={()=>window.location.reload()}>Reload</button>
 </section></main>;
 if(loading||intro)return <BrandLoading/>;if(recovering)return <PasswordRecovery/>;if(!user)return <Login/>;if((!role||data.profile?.id!==user.id)&&!error)return <BrandLoading/>;if(!role||data.profile?.id!==user.id)return <main className="h-dvh grid place-items-center p-5"><section className="panel max-w-md text-center"><h1 className="font-bold text-lg">{error?'Unable to open care workspace':'Opening your care workspace'}</h1><p className="text-sm mt-2" role="status">{error||'Loading your account and connected records.'}</p><div className="flex flex-wrap justify-center gap-3 mt-4"><button className="primary-btn" onClick={refresh}>Retry</button><button className="secondary-btn" onClick={()=>signOut('local').catch(()=>window.alert('Could not sign out. Check your connection and try again.'))}>Sign out</button></div></section></main>;if(data.profile.role_confirmed===false)return <AccountRoleSetup/>;if(data.profile.account_status==='suspended')return <main className="account-role-setup"><section className="panel"><h1 className="font-bold text-lg">Account unavailable</h1><p>Contact support for help with your account.</p><button className="secondary-btn mt-3" onClick={()=>signOut()}>Sign out</button></section></main>;if(data.needsDoctorSetup)return <DoctorSetup/>;const pages={dashboard:role==='patient'&&!data.patients.length?<div className="page-stack"><LinkPatientCard/></div>:<Dashboard setPage={setPage}/>,patients:<PatientManagement onNavigate={setPage} onMessage={(patientId,contactId)=>openChat({patientId,contactId,nonce:Date.now()})}/>,medicines:<><ApprovalPanel type="medicine"/><Medicines/></>,schedule:<ScheduleManagement/>,prescriptions:<><ApprovalPanel type="prescription"/><PrescriptionManagement/></>,device:<DeviceManagement/>,history:<History/>,messages:<ChatDrawer open fullPage/>,notifications:<Notifications/>,info:<CareGuide/>,settings:<SettingsPage/>};return <AppLayout page={page} setPage={setPage} dark={dark} setDark={setDark} onChat={()=>openChat()} onBack={back} canGoBack={canGoBack}><div className="h-full min-h-0 flex flex-col">{error&&<div role="alert" className="mb-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-200 dark:border-rose-700 p-2 text-xs">Some saved records could not load: {error}</div>}{busy&&<span className="sr-only" role="status">Refreshing care records</span>}<div ref={scrollRef} className="workspace-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain pb-24 scroll-pb-24"><NotificationRuntime onNavigate={setPage} pushRequest={pushRequest}/><div className="clinical-page" key={['medicines','schedule','prescriptions','device','history'].includes(page)?`${page}:${patientId}`:page}>{['medicines','schedule','prescriptions','device','history'].includes(page)&&!patientId&&role!=='patient'?<div className="panel text-sm text-slate-700 dark:text-slate-200">No patient is currently selected. Open My Patients to create or connect a patient before using clinical tools.</div>:(pages[page]||pages.dashboard)}</div></div></div><ChatDrawer open={chat} target={chatTarget} onClose={closeChat}/></AppLayout>}

function BrandLoading(){return <main className="brand-loading" role="status" aria-label="Loading MediMate"><div className="brand-loading-logo"><MedimateLogo inverse/></div><span className="brand-loading-caption">Opening your care space</span><div className="brand-loading-track" aria-hidden="true"><span/></div></main>}
