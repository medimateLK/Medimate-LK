import React,{createContext,useContext,useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';
const AuthContext=createContext(null);
export function AuthProvider({children}){const [session,setSession]=useState(null),[loading,setLoading]=useState(true),[recovering,setRecovering]=useState(false);
 useEffect(()=>{let mounted=true;supabase.auth.getSession().then(({data})=>{if(mounted){setSession(data.session);setLoading(false)}}).catch(()=>setLoading(false));const {data:{subscription}}=supabase.auth.onAuthStateChange((event,next)=>{if(event==='PASSWORD_RECOVERY')setRecovering(true);setSession(next);setLoading(false)});return()=>{mounted=false;subscription.unsubscribe()}},[]);
 const signOut=async()=>{const {error}=await supabase.auth.signOut();if(error)throw error;setSession(null)};
 return <AuthContext.Provider value={{session,user:session?.user||null,loading,recovering,setRecovering,signOut}}>{children}</AuthContext.Provider>;
}
export const useAuth=()=>useContext(AuthContext);
