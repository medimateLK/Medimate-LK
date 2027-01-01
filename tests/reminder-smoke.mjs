import assert from 'node:assert/strict';

// All traffic in this check stays in the test browser. No Auth users, emails,
// phone notifications or dispenser commands are created on the hosted project.
export async function verifyReminderFlow(browser,base) {
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const uid='11111111-1111-4111-8111-111111111111',patient='22222222-2222-4222-8222-222222222222';
  const user={id:uid,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',user_metadata:{},app_metadata:{}};
  const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
  const exp=Math.floor(Date.now()/1000)+3600;
  const session={user,expires_at:exp,expires_in:3600,token_type:'bearer',refresh_token:'local-check',
    access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,role:'authenticated',exp})+'.cWE'};
  const due=Math.floor(Date.now()/60000)*60000-60000;
  const when=new Date(due).toISOString();
  const time=new Date(due+330*60000).toISOString().slice(11,19);
  const schedule={id:'s',patient_id:patient,medicine_id:'m',scheduled_time:time,
    days_of_week:[0,1,2,3,4,5,6],is_active:true,dose_amount:1,dose_unit:'unit'};
  const note={id:'n',category:'medication',title:'Scheduled check',patient_id:patient,
    recipient_user_id:uid,is_read:false,created_at:when,
    metadata:{action:'medication_confirmation',schedule_id:'s',scheduled_for:when}};
  const tables={
    profiles:[{...user,role:'guardian',full_name:'Sample Guardian',account_status:'active'}],
    patient_profiles:[{id:patient,created_by:uid,full_name:'Sample Patient'}],
    guardian_patient_links:[{patient_id:patient,guardian_user_id:uid}],
    medicines:[{id:'m',patient_id:patient,name:'Example record',is_active:true}],
    medication_schedules:[schedule],medication_logs:[],notifications:[
      {...note,id:'old',created_at:new Date(due-72*3600000).toISOString(),metadata:{...note.metadata,scheduled_for:new Date(due-72*3600000).toISOString()}},
      note,{...note,id:'duplicate'}
    ]
  };
  let writes=0,receipts=0,loggedOut=false,missing=false;
  const failures=[];
  await ctx.routeWebSocket(/wss:\/\/.*\.supabase\.co\//,()=>{});
  await ctx.route('https://*.supabase.co/**',async route=>{
    const req=route.request(),url=new URL(req.url()),key=url.pathname.split('/').pop();
    let body=tables[key]||[],status=200;
    if(key==='user'){
      if(missing){status=403;body={code:'user_not_found',message:'User no longer exists'};}
      else body=user;
    }else if(key==='logout'){loggedOut=true;body={};}
    else if(key==='notifications'&&req.method()==='PATCH'){
      if(url.searchParams.get('recipient_user_id')!=='eq.'+uid)failures.push('Wrong recipient');
      receipts++;
      tables.notifications.forEach(n=>{if(n.id!=='old')n.is_read=true;});
      body=[];
    }else if(key==='confirm_medication_dose'){
      writes++;
      const args=req.postDataJSON();
      if(args.p_schedule_id!=='s'||Date.parse(args.p_scheduled_for)!==due)failures.push('Wrong occurrence');
      tables.medication_logs=[{medicine_id:'m',schedule_id:'s',patient_id:patient,scheduled_for:when,
        confirmation_source:'manual',status:'taken',confirmed_at:new Date().toISOString()}];
      body=1;
    }else if(req.method()!=='GET')failures.push('Unexpected request to '+key);
    if(req.headers().accept?.includes('application/vnd.pgrst.object+json')&&Array.isArray(body))body=body[0]||null;
    await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  });
  await ctx.addInitScript(session=>{
    if(!sessionStorage.getItem('seeded')){
      localStorage.setItem('sb-ydoshqpfdcquryungybs-auth-token',JSON.stringify(session));
      sessionStorage.setItem('seeded','1');
    }
  },session);
  const page=await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>failures.push(e.message));
  try{
    await page.goto(base+'?medimate_notification_id=n&medimate_push_action=mark-taken');
    const popup=page.getByRole('alertdialog');
    await popup.getByText('Sample Patient').waitFor();
    assert.equal(await popup.count(),1);
    assert.equal(writes,0,'Opening an action URL must never record intake');
    assert.ok(!new URL(page.url()).searchParams.has('medimate_push_action'));
    await popup.getByRole('button',{name:'Mark taken'}).click();
    await page.getByText('Confirmation recorded.',{exact:false}).waitFor();
    await page.getByText('Taken',{exact:true}).waitFor();
    assert.equal(await popup.count(),0);
    assert.equal(writes,1);
    assert.equal(receipts,1);
    await page.reload();
    await page.getByText('Taken',{exact:true}).waitFor();
    assert.equal(writes,1);
    assert.equal(await popup.count(),0);
    tables.profiles=[];
    missing=true;
    await page.reload();
    await page.getByRole('heading',{name:'Welcome back'}).waitFor();
    assert.equal(loggedOut,true);
    assert.equal(await page.evaluate(()=>localStorage.getItem('sb-ydoshqpfdcquryungybs-auth-token')),null);
    assert.deepEqual(failures,[]);
    console.log('PASS explicit dose confirmation, no duplicate or stale alerts, deleted account returns to login');
  }finally{await ctx.close();}
}
