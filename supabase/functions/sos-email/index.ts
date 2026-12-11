// Only processes guardian jobs already created by the authorized patient SOS RPC.
// No patient names, medication details, health history or credentials enter the email.
const origin='https://medimatelk.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
function response(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers});}
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return response({status:'method_not_allowed'},405);
 const auth=req.headers.get('Authorization')||'';
 if(!auth.startsWith('Bearer '))return response({status:'unauthorized'},401);
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!anon||!service)return response({status:'unavailable'},503);
 try{
  const check=await fetch(url+'/auth/v1/user',{headers:{apikey:anon,Authorization:auth}});
  if(!check.ok)return response({status:'unauthorized'},401);
  const caller=await check.json();
  if(!caller.id)return response({status:'unauthorized'},401);
  const apiKey=Deno.env.get('RESEND_API_KEY'),from=Deno.env.get('SOS_SENDER_EMAIL');
  if(!apiKey||!from)return response({status:'not_configured',accepted:0});
  const rpc=async(name:string,body:unknown)=>fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const claimed=await rpc('claim_sos_email_jobs',{p_sender:caller.id});
  if(!claimed.ok)return response({status:'unavailable',accepted:0},503);
  const jobs=await claimed.json();
  let accepted=0,failed=0;
  for(const job of jobs){
   let ok=false;
   try{
    const sent=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':'medimate-sos-'+job.notification_id},body:JSON.stringify({from,to:[job.recipient_email],subject:'MediMate: Please check your urgent care alert',text:'A patient in your MediMate care team has requested urgent help. Please open MediMate and check your notifications or messages as soon as possible. https://medimatelk.github.io/Medimate-LK/ . If there is a medical emergency, contact emergency services directly. This is an automated message; do not reply with medical information.'}),signal:AbortSignal.timeout(8000)});
    ok=sent.ok;
   }catch{/* no sensitive values logged */}
   const finish=await rpc('finish_sos_email_job',{p_notification:job.notification_id,p_accepted:ok});
   if(!finish.ok){failed++;continue;}
   if(ok)accepted++;else failed++;
  }
  return response({status:failed?'partial_or_failed':accepted?'accepted':'no_eligible_email',accepted,failed});
 }catch{return response({status:'unavailable',accepted:0},503);}
});
