import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {safePage,routeUrl,routeFromUrl,readRoute,advanceRoute} from '../lib/navigation';
const root=uid=>({uid,page:'dashboard',depth:0,chat:false,target:null});
function write(method,r){window.history[method]({...window.history.state,medimate:r},'',routeUrl(location.href,r.page))}
export function useWorkspaceNavigation(uid,role){
 const [route,setRoute]=useState(()=>root(uid));const ref=useRef(route),owner=useRef(null),pending=useRef(false);
 const apply=useCallback(r=>{ref.current=r;setRoute(r);pending.current=false},[]);
 useLayoutEffect(()=>{if(!uid||!role){owner.current=null;return}if(owner.current===uid)return;owner.current=uid;
 const saved=readRoute(history.state,uid,role);
 if(saved){apply(saved);return}
 const previous=history.state?.medimate;const requested=previous&&previous.uid!==uid?'dashboard':routeFromUrl(location.href,role);
 const base=root(uid);write('replaceState',base);
 if(requested!=='dashboard'){const next=advanceRoute(base,requested,role);write('pushState',next);apply(next)}else apply(base)
 },[uid,role,apply]);
 useEffect(()=>{if(!uid||!role)return;const pop=e=>{const next=readRoute(e.state,uid,role);if(next){apply(next);return}const base=root(uid);write('replaceState',base);apply(base)};window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop)},[uid,role,apply]);
 const back=useCallback(()=>{if(ref.current.depth>0&&!pending.current){pending.current=true;history.back()}},[]);
 const navigate=useCallback(page=>{if(!uid||!role||pending.current)return;const current=ref.current,next=safePage(page,role);if(next==='dashboard'){if(current.depth>0){pending.current=true;history.go(-current.depth)}return}if(current.page===next&&!current.chat)return;const r=advanceRoute(current,next,role);write('pushState',r);apply(r)},[uid,role,apply]);
 const openChat=useCallback((target=null)=>{if(!uid||!role||pending.current)return;const current=ref.current;if(current.chat)return;const r={...current,depth:current.depth+1,chat:true,target};write('pushState',r);apply(r)},[uid,role,apply]);
 const closeChat=useCallback(()=>{if(ref.current.chat)back()},[back]);
 return {page:route.uid===uid?safePage(route.page,role):'dashboard',chat:route.uid===uid&&route.chat,chatTarget:route.target,canGoBack:route.depth>0,navigate,back,openChat,closeChat};
}
export function useWorkspaceScroll(uid,page,patientId,ready){const el=useRef(null);const key='medimate-scroll:'+uid+':'+page+':'+(patientId||'none');useLayoutEffect(()=>{if(!ready||!el.current||!uid)return;const node=el.current;const saved=Number(sessionStorage.getItem(key)||0);let frame=requestAnimationFrame(()=>{node.scrollTop=Number.isFinite(saved)?saved:0});const save=()=>sessionStorage.setItem(key,String(node.scrollTop));node.addEventListener('scroll',save,{passive:true});window.addEventListener('pagehide',save);return()=>{cancelAnimationFrame(frame);node.removeEventListener('scroll',save);window.removeEventListener('pagehide',save);save()}},[key,ready,uid]);return el}
