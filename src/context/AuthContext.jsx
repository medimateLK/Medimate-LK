import React,{createContext,useContext,useEffect,useCallback,useState} from 'react';
import {supabase} from '../lib/supabase';
const AuthContext=createContext(null);
export function AuthProvider({children}){const [signingIn,setSigningIn]=useState(false);const [session,setSession]=useState(null),[loading,setLoading]=useState(true),[recovering,setRecovering]=useState(false);
 useEffect(()=>{let mounted=true;supabase.auth.getSession().then(({data})=>{if(mounted){setSession(data.session);setLoading(false)}}).catch(()=>setLoading(false));const {data:{subscription}}=supabase.auth.onAuthStateChange((event,next)=>{if(event==='PASSWORD_RECOVERY')setRecovering(true);setSession(next);setLoading(false)});return()=>{mounted=false;subscription.unsubscribe()}},[]);
 const signInWithRole=async(email,password,expectedRole)=>{setSigningIn(true);try{const {data,error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;const {data:account,error:profileError}=await supabase.from('profiles').select('role').eq('id',data.user.id).maybeSingle();if(profileError||!account||account.role!==expectedRole){const result=await supabase.auth.signOut({scope:"local"});setSession(null);if(result.error)throw result.error;throw new Error(profileError?'Unable to verify the account role.':!account?'Account profile is not ready. Please contact support.':'This account belongs to the '+account.role+' portal. Select the correct role and sign in.')}setSession(data.session)}finally{setSigningIn(false)}};
 const signOut=useCallback(async (scope='global')=>{
   const {error}=await supabase.auth.signOut({scope});
   if(error)throw error;
   setRecovering(false);
   setSession(null);
 },[]);
 return <AuthContext.Provider value={{session:signingIn?null:session,user:signingIn?null:session?.user||null,loading,recovering,setRecovering,signOut,signInWithRole}}>{children}</AuthContext.Provider>;
}
export const useAuth=()=>useContext(AuthContext);
