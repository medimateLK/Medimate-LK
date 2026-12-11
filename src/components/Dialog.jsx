import React,{useEffect,useId,useRef} from 'react';
import {X} from 'lucide-react';

export default function Dialog({title,onClose,error,children}){
 const ref=useRef(null),titleId=useId();
 useEffect(()=>{const dialog=ref.current;dialog.showModal();return()=>{if(dialog.open)dialog.close()}},[]);
 return <dialog ref={ref} className="app-dialog" aria-labelledby={titleId} onCancel={e=>{e.preventDefault();onClose()}}>
  <header className="app-dialog-header"><h2 id={titleId}>{title}</h2><button type="button" className="icon-btn app-dialog-close" aria-label="Close dialog" autoFocus onClick={onClose}><X size={20}/></button></header>
  <div className="app-dialog-body">{error&&<p className="app-dialog-error" role="alert">{error}</p>}{children}</div>
 </dialog>;
}
