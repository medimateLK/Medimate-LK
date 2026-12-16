import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const siteBase='http://127.0.0.1:4173/Medimate-LK/';
const base=siteBase+(process.env.MEDIMATE_RELEASE_ENTRY||'');
const browser=await chromium.launch({headless:true});
await mkdir('ui-qa',{recursive:true});
async function checkBrand(logo,theme){
  await logo.evaluate(img=>img.decode());
  const src=await logo.getAttribute('src');
  assert.ok(src.endsWith('medimate-logo-v10-'+theme+'.png'),src);
  const result=await logo.evaluate(img=>{
    const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);const px=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let transparent=0,white=0,navy=0,teal=0;
    for(let i=0;i<px.length;i+=4){const [r,g,b,a]=[px[i],px[i+1],px[i+2],px[i+3]];
      if(a===0)transparent++;
      if(a>220&&r>210&&g>210&&b>210)white++;
      if(a>220&&r<75&&g<115&&b>g+15)navy++;
      if(a>220&&g>r+35&&b>r+35)teal++;
    }
    const rect=img.getBoundingClientRect();
    return {w:canvas.width,h:canvas.height,transparent:transparent/(canvas.width*canvas.height),white,navy,teal,corner:[px[3],px[(canvas.width-1)*4+3],px[(canvas.width*(canvas.height-1))*4+3],px[px.length-1]],displayWidth:rect.width,displayHeight:rect.height};
  });
  assert.equal(result.w,1600);assert.ok(result.w/result.h>1.9&&result.w/result.h<2.6);
  assert.ok(result.transparent>.20&&result.corner.every(a=>a===0),'Opaque backdrop: '+JSON.stringify(result));
  assert.ok(result.teal>2500,'Missing logo accent: '+JSON.stringify(result));
  assert.ok(theme==='dark'?result.white>18000:result.navy>18000,'Low contrast wordmark: '+JSON.stringify(result));
  assert.ok(result.displayWidth>=180&&result.displayHeight>=48,'Logo too small: '+JSON.stringify(result));
  assert.ok(result.w>=result.displayWidth*3,'Insufficient high-density source size');
  return result;
}
async function fit(page){
  const problems=await page.evaluate(()=>({width:window.innerWidth,documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth}));
  assert.ok(problems.documentWidth<=problems.width+1 && problems.bodyWidth<=problems.width+1,JSON.stringify(problems));
}
try{
 for(const width of [375,768,1024,1280,1440]) for(const theme of ['light','dark']){
  const context=await browser.newContext({viewport:{width,height:width===1024?600:width===1280?720:width===1440?900:812},deviceScaleFactor:3});
  await context.addInitScript(theme=>localStorage.setItem('medimate-theme',theme),theme);
  await context.route('https://*.supabase.co/**',route=>route.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base,{waitUntil:'commit'});
  const splash=page.locator('.brand-loading .medimate-brand-logo img');
  await splash.waitFor({state:'visible'});
  assert.equal(await splash.count(),1,'Splash must show one approved logo, not layered or alternate artwork');
  const splashSource=await splash.getAttribute('src');assert.ok(splashSource.endsWith('medimate-logo-v10-dark.png'),splashSource);
  assert.equal(await page.locator('.brand-loading').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(21, 46, 69)');
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark');
  await splash.evaluate(img=>img.decode());
  if(width===375||width===1440)await splash.screenshot({path:'ui-qa/logo-loading-'+width+'-'+theme+'.png',animations:'disabled'});
  await page.getByRole('heading',{name:'Welcome back'}).waitFor();const logo=page.locator(width>=1024?'.auth-brand img:visible':'.auth-mobile-brand .medimate-brand-logo img:visible').first();await checkBrand(logo,width>=1024?'dark':theme);if(width>=1024||theme==='dark')assert.equal(await logo.getAttribute('src'),splashSource,'Loading and navy login must use identical artwork');await logo.screenshot({path:'ui-qa/logo-login-'+width+'-'+theme+'.png'});for(const alt of ['Young adult caregivers','Older adult couple']){const art=page.getByRole('img',{name:alt});await art.evaluate(img=>img.decode());assert.ok(await art.evaluate(img=>img.naturalWidth>=400));}
  assert.equal(await page.locator('input[name=email]').inputValue(),'');
  assert.equal(await page.locator('input[name=password]').inputValue(),'');
  assert.equal(await page.locator('.auth-roles button').count(),3);
  await page.locator('.auth-roles button').filter({hasText:'Doctor'}).click();
  assert.equal(await page.locator('.auth-roles button').filter({hasText:'Doctor'}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Show password',exact:true}).click();
  assert.equal(await page.locator('input[name=password]').getAttribute('type'),'text');
  await page.getByRole('button',{name:'Hide password',exact:true}).click();
  const mascot=page.locator(width>=1024?'.auth-art img':'.mobile-mascot');
  await mascot.evaluate(img=>img.decode());
  assert.equal(await mascot.evaluate(img=>img.naturalWidth),1316);
  assert.ok(await mascot.isVisible());
  if(width>=1024){
    const check=async()=>{const q=await mascot.evaluate(i=>{const b=i.getBoundingClientRect(),a=i.closest('.auth-art').getBoundingClientRect(),t=document.querySelector('.auth-intro').getBoundingClientRect(),c=document.querySelector('.auth-caption').getBoundingClientRect(),s=document.querySelector('.auth-showcase').getBoundingClientRect();return {image:{top:b.top,bottom:b.bottom,left:b.left,right:b.right,height:b.height},art:{top:a.top,bottom:a.bottom,left:a.left,right:a.right},introBottom:t.bottom,captionTop:c.top,showcaseBottom:s.bottom,viewportHeight:innerHeight,fit:getComputedStyle(i).objectFit};});assert.ok(q.image.top>=q.art.top-1&&q.image.bottom<=q.art.bottom+1&&q.image.left>=q.art.left-1&&q.image.right<=q.art.right+1&&q.image.top>=q.introBottom-1&&q.image.bottom<=q.captionTop+1&&q.image.bottom<=q.showcaseBottom+1&&q.image.top>=0&&q.image.bottom<=q.viewportHeight+1&&q.showcaseBottom<=q.viewportHeight+1&&q.fit==='contain'&&q.image.height>=150,'Doctor image clipped or overlaps text: '+JSON.stringify(q));};
    await check();
    await page.locator('.auth-showcase').screenshot({path:'ui-qa/login-full-doctor-'+width+'-'+theme+'.png'});
  }
  const input=page.locator('input[name=email]'),icon=page.locator('.auth-input-wrap').first().locator('svg');
  const a=await input.boundingBox(),b=await icon.boundingBox();
  assert.ok(a.x>=b.x+b.width-1,'email icon overlaps input');
  await fit(page);
  await page.screenshot({path:'ui-qa/login-'+width+'-'+theme+'.png',fullPage:true});
  await page.getByRole('button',{name:'Create an account',exact:true}).click();
  await page.getByRole('heading',{name:'Create your account'}).waitFor();
  await page.getByRole('button',{name:'Back to sign in',exact:true}).click();
  await page.getByRole('button',{name:'Forgot password?',exact:true}).click();
  await page.getByRole('heading',{name:'Reset password'}).waitFor();
  assert.equal(await page.locator('input[name=password]').count(),0);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS login layout and interactions',width,theme);
 }
 // Synthetic data only: exercise actual app rendering and patient switching without touching live health data.
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const id='11111111-1111-4111-8111-111111111111',p1='22222222-2222-4222-8222-222222222222',p2='33333333-3333-4333-8333-333333333333',did='44444444-4444-4444-8444-444444444444';
 const profile={id,role:'guardian',full_name:'Demo Guardian',gender:'female',account_status:'active'};
 const user={id,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:'2025-01-01T00:00:00Z'};
 const exp=Math.floor(Date.now()/1000)+3600,enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),token=enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:id,role:'authenticated',exp})+'.cWE';
 await context.addInitScript(({user,token,exp})=>{localStorage.setItem('sb-ydoshqpfdcquryungybs-auth-token',JSON.stringify({access_token:token,refresh_token:'synthetic-test-only',expires_at:exp,expires_in:3600,token_type:'bearer',user}));localStorage.setItem('medimate-theme','dark')},{user,token,exp});
 const pa='55555555-5555-4555-8555-555555555555',pb='66666666-6666-4666-8666-666666666666',dr='77777777-7777-4777-8777-777777777777';
 const tables={doctor_profiles:[{doctor_user_id:dr,registration_number:'QA-123',verification_status:'self_registered'}],profiles:[profile,{id:pa,role:'patient',full_name:'QA Patient One',account_status:'active',gender:'female',date_of_birth:'1950-01-01',avatar_variant:'patient_senior_female'},{id:pb,role:'patient',full_name:'QA Patient Two',account_status:'active'},{id:dr,role:'doctor',full_name:'QA Doctor',account_status:'active'}],guardian_patient_links:[{patient_id:p1,guardian_user_id:id},{patient_id:p2,guardian_user_id:id}],doctor_patient_links:[{patient_id:p1,doctor_user_id:dr,status:'active'}],patient_profiles:[{id:p1,full_name:'QA Patient One',created_by:id,linked_user_id:pa,date_of_birth:'1973-01-01',gender:'female',avatar_variant:'patient_senior_female'},{id:p2,full_name:'QA Patient Two',created_by:id,linked_user_id:pb,date_of_birth:'1990-01-01',gender:'male'}],medicines:[{id:'m1',patient_id:p1,name:'QA Medicine Alpha',strength:'Demo',dose_amount:1,dose_unit:'tablet',is_active:true},{id:'m2',patient_id:p2,name:'QA Medicine Beta',strength:'Demo',dose_amount:2,dose_unit:'tablet',is_active:true}],devices:[{id:did,patient_id:p1,device_name:'QA Dispenser',device_code:'QA-01',status:'offline'}],device_slots:[{id:'slot1',device_id:did,slot_number:1,medicine_id:'m1'}]};
 await context.route('https://*.supabase.co/**',async route=>{
  const u=new URL(route.request().url());const key=u.pathname.split('/').pop();
  if(key==='create_patient_with_history'){
 const payload=route.request().postDataJSON().p_details;assert.equal(payload.email,'new-patient@example.invalid');assert.equal(payload.full_name,'QA New Patient');assert.equal(payload.date_of_birth,'2010-04-10');assert.equal(payload.chronic_conditions,'QA chronic condition');
 const newPatient={id:'88888888-8888-4888-8888-888888888888',created_by:id,linked_user_id:null,full_name:payload.full_name,email:payload.email,date_of_birth:payload.date_of_birth,gender:payload.gender,chronic_conditions:payload.chronic_conditions,link_code:'A123456789012345678901234567890B'};
 tables.patient_profiles.push(newPatient);tables.guardian_patient_links.push({patient_id:newPatient.id,guardian_user_id:id});
 await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(newPatient)});return;
 }if((key==='patient_profiles'||key==='profiles')&&route.request().method()==='PATCH'){const record=tables[key].find(x=>x.id===u.searchParams.get('id')?.slice(3));assert.ok(record);Object.assign(record,route.request().postDataJSON());await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{id:record.id}])});return;}let body=u.pathname.includes('/rest/v1/')?(tables[key]||[]):u.pathname.endsWith('/user')?user:{};if(u.pathname.includes('/rest/v1/')&&u.searchParams.get('id')?.startsWith('eq.'))body=body.filter(x=>x.id===u.searchParams.get('id').slice(3));if(route.request().headers()['accept']?.includes('application/vnd.pgrst.object+json')&&Array.isArray(body))body=body[0]||null;
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(body)});
 });
 const page=await context.newPage();await page.goto(base);
 await page.getByLabel('Select active patient').waitFor({timeout:20000});
 await page.getByLabel('Select active patient').selectOption(p1);
 // Dashboard must show the welcome first, with one patient selector and current age below it.
 assert.equal(await page.getByLabel('Select active patient').count(),1);
 assert.equal(await page.locator('.app-header').getByLabel('Select active patient').count(),0);
 const hero=await page.locator('.dashboard-welcome').boundingBox(),patientCard=await page.locator('.dashboard-patient-card').boundingBox();
 assert.ok(hero.y+hero.height<=patientCard.y+1,'patient context must follow the welcome');
 const ageFor=year=>new Date().getFullYear()-year;
 assert.equal(await page.locator('.dashboard-patient-card .patient-age').textContent(),'Age '+ageFor(1973));
 await page.getByLabel('Select active patient').selectOption(p2);
 await page.locator('.dashboard-patient-card .patient-age').filter({hasText:'Age '+ageFor(1990)}).waitFor();
 await page.getByLabel('Select active patient').selectOption(p1);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:844});await fit(page);const h=await page.locator('.dashboard-welcome').boundingBox(),p=await page.locator('.dashboard-patient-card').boundingBox();assert.ok(h.y+h.height<=p.y+1);}
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'ui-qa/dashboard-guardian-dark-390.png'});
 await page.getByRole('button',{name:'Open navigation'}).click();
 const sidebarLogo=page.locator('.logo-home img:visible');await checkBrand(sidebarLogo,'dark');await page.locator('.logo-home').screenshot({path:'ui-qa/logo-sidebar-dark-390.png'});
 await page.locator('.app-sidebar').getByRole('button',{name:'Close navigation'}).click();await page.getByRole('button',{name:'Toggle color theme'}).click();await page.getByRole('button',{name:'Open navigation'}).click();await checkBrand(sidebarLogo,'dark');await page.locator('.logo-home').screenshot({path:'ui-qa/logo-sidebar-light-390.png'});
 await page.locator('.app-sidebar').getByRole('button',{name:'Close navigation'}).click();await page.getByRole('button',{name:'Toggle color theme'}).click();await page.getByRole('button',{name:'Open navigation'}).click();
 await page.getByRole('button',{name:'Medicines',exact:true}).click();
 await page.getByText('QA Medicine Alpha',{exact:true}).waitFor();
 assert.equal(await page.getByLabel('Select active patient').count(),1);assert.equal(await page.locator('.app-header .patient-age').textContent(),'Age '+ageFor(1973));
 assert.equal(await page.getByText('QA Medicine Beta',{exact:true}).count(),0);
 const heading=page.locator('.section-heading').filter({hasText:'Medicines'}).last(),action=heading.getByRole('button',{name:'Add medicine'});
 assert.ok(await action.isVisible());const h=await heading.locator('h2').boundingBox(),a=await action.boundingBox();assert.ok(h.x+h.width<=a.x+1||h.y+h.height<=a.y+1,'medicine heading overlaps action');
 await fit(page);await page.screenshot({path:'ui-qa/medicines-dark-390.png',fullPage:true});
 await page.getByLabel('Select active patient').selectOption(p2);
 await page.getByText('QA Medicine Beta',{exact:true}).waitFor();assert.equal(await page.getByText('QA Medicine Alpha',{exact:true}).count(),0);
 assert.equal(new URL(page.url()).searchParams.get('page'),'medicines');
 await page.reload();await page.getByText('QA Medicine Beta',{exact:true}).waitFor();assert.equal(await page.getByLabel('Select active patient').inputValue(),p2);
 await page.goBack();await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
 assert.equal(new URL(page.url()).searchParams.get('page'),null);
 await page.goForward();await page.getByText('QA Medicine Beta',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Back to previous page'}).click();await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Back to previous page'}).count(),0);
 console.log('PASS browser back, forward, reload and selected patient persistence');

 await page.getByLabel('Select active patient').selectOption(p1);
 await page.getByRole('button',{name:'Open navigation'}).click();
 await page.getByRole('button',{name:'Smart Dispenser',exact:true}).click();
 await page.getByText('QA Dispenser',{exact:true}).waitFor();
 await page.locator('[aria-label="Compartment 1, assigned"]').waitFor();
 await page.screenshot({path:'ui-qa/dispenser-dark-390.png',fullPage:true});
 await fit(page);
 await page.getByRole('button',{name:'Open messages',exact:true}).click();
 await page.getByRole('button',{name:/QA Doctor/}).waitFor();
 await page.getByRole('button',{name:/QA Patient One/}).click();
 await page.getByRole('heading',{name:'Start your conversation'}).waitFor();
 await page.getByRole('button',{name:'Back to contacts'}).click();
 await page.getByLabel('Chat patient').selectOption(p2);
 await page.getByRole('button',{name:/QA Patient Two/}).waitFor();
 assert.equal(await page.getByRole('button',{name:/QA Doctor/}).count(),0);
 assert.equal(await page.getByRole('button',{name:/QA Patient One/}).count(),0);
 await page.getByRole('button',{name:/QA Patient Two/}).click();
 await page.getByRole('heading',{name:'Start your conversation'}).waitFor();
 await page.screenshot({path:'ui-qa/messenger-390.png'});
 await page.getByRole('button',{name:'Close chat'}).click();
 await page.getByRole('button',{name:'Help and quick actions'}).click();
 await page.getByText('Why does my dispenser show offline?',{exact:true}).click();
 await page.getByText('The app has not received a recent online heartbeat.',{exact:false}).waitFor();
 await page.getByRole('button',{name:'Full guide'}).click();
 await page.getByRole('heading',{name:'Welcome to your care guide'}).waitFor();
 await page.getByRole('button',{name:'Development partner',exact:true}).click();
 assert.ok(await page.locator('#development-contact').isVisible());
 assert.ok(await page.getByRole('link',{name:'Compose in Gmail instead'}).getAttribute('href'));
 assert.equal(await page.getByLabel('App release').textContent(),'App version: '+(process.env.GITHUB_SHA||'local').slice(0,7));
 assert.equal(await page.getByRole('button',{name:'Help and quick actions'}).count(),0);
 await page.getByRole('link',{name:'medimate.lk@gmail.com'}).waitFor();
 assert.equal(await page.getByRole('link',{name:'medimate.lk@gmail.com'}).getAttribute('href'),'mailto:medimate.lk@gmail.com?subject=Medimate%20Support');
 assert.equal(await page.locator('.app-sidebar').getByText('Desmen Solutions',{exact:false}).count(),0);
 assert.equal(await page.locator('#development-contact').getByRole('link',{name:'+94 76 45 41 664',exact:true}).getAttribute('href'),'tel:+94764541664');
 assert.equal(await page.locator('#development-contact').getByRole('link',{name:'+94 72 45 45 664',exact:true}).getAttribute('href'),'tel:+94724545664');
 assert.equal(await page.locator('.guide-page').getByText('(PVT) LTD',{exact:false}).count(),0);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});await fit(page);await page.locator('.guide-contact-grid').screenshot({path:'ui-qa/guide-contacts-'+width+'.png'});}await page.setViewportSize({width:390,height:844});
 assert.equal(await page.getByLabel('Select active patient').count(),0,'guide has no patient selector');
 await page.locator('#development-contact').getByRole('heading',{name:'Desmen Solutions',exact:true}).waitFor();
 await page.getByRole('searchbox',{name:'Find an answer'}).fill('zzzz-no-answer');await page.getByRole('button',{name:'Clear search'}).click();await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
 await fit(page);
 await page.getByRole('button',{name:'Open navigation'}).click();await page.getByRole('button',{name:'Go to dashboard'}).click();
 await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();assert.equal(new URL(page.url()).searchParams.get('page'),null);assert.equal(await page.getByRole('button',{name:'Back to previous page'}).count(),0);
 console.log('PASS logo home returns to history root');

 assert.equal(await page.getByRole('button',{name:'Emergency SOS'}).count(),0);
 await page.getByRole('button',{name:'Open navigation'}).click();await page.getByRole('button',{name:'My Patients',exact:true}).click();await page.getByRole('button',{name:'Add Patient',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Add Patient'});await modal.locator('[name=full_name]').fill('QA New Patient');await modal.locator('[name=date_of_birth]').fill('2010-04-10');await modal.locator('[name=email]').fill('new-patient@example.invalid');await modal.locator('[name=gender]').selectOption('male');await modal.getByRole('textbox',{name:'Long-term conditions'}).fill('QA chronic condition');await modal.getByRole('button',{name:'Create patient',exact:true}).click();
 await page.getByText('Awaiting patient account',{exact:true}).waitFor();assert.equal(await page.getByLabel('Select active patient').inputValue(),'88888888-8888-4888-8888-888888888888');
 const card=page.locator('.panel').filter({has:page.getByRole('heading',{name:'QA New Patient',exact:true})});await card.getByRole('button',{name:'Edit details'}).click();const edit=page.getByRole('dialog',{name:'Edit patient details'});await edit.getByRole('textbox',{name:'Previous operations'}).fill('QA operation 2020');await edit.getByRole('button',{name:'Save changes'}).click();await page.getByText('Patient details saved.',{exact:true}).waitFor();await card.locator('summary').click();await card.getByText('QA operation 2020',{exact:true}).waitFor();await card.getByText('QA chronic condition',{exact:true}).waitFor();console.log('PASS patient medical history creation and edit');await page.screenshot({path:'ui-qa/patient-created-390.png',fullPage:true});console.log('PASS guardian creates unlinked patient with DOB, email and invitation');
 const patientCardWithContacts=page.locator('.panel').filter({has:page.getByRole('heading',{name:'QA Patient One',exact:true})});
 await patientCardWithContacts.getByRole('button',{name:'Message',exact:true}).click();
 const drawer=page.getByRole('dialog',{name:'Care messages'});
 const chatPatient=drawer.getByRole('combobox',{name:'Chat patient'});
 await drawer.getByRole('heading',{name:'Start your conversation'}).waitFor();
 await chatPatient.selectOption('88888888-8888-4888-8888-888888888888');
 await drawer.getByText('0 connected contacts',{exact:true}).waitFor({state:'attached'});
 assert.equal(await drawer.getByRole('button',{name:/QA Doctor/}).count(),0);
 assert.equal(await drawer.getByRole('textbox',{name:'Write a message'}).count(),0);
 await chatPatient.selectOption(p1);
 await drawer.getByRole('button',{name:/QA Doctor/}).waitFor();
 await drawer.getByRole('button',{name:/QA Patient One/}).waitFor();
 assert.equal(await drawer.getByRole('textbox',{name:'Write a message'}).count(),0);
 await drawer.getByRole('button',{name:'Close chat'}).click();
 console.log('PASS direct Message, unlinked patient, and return without opening a stale thread');
 await context.close();console.log('PASS synthetic guardian patient isolation, medicine action alignment, dispenser, new chat contacts and page help');
// Exercise patient and doctor workspaces with isolated synthetic care teams.
 for(const testRole of ['patient','doctor']){
  const ctx=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2});
  const uid=testRole==='patient'?pa:dr;
  const u={...user,id:uid},tk=enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:uid,role:'authenticated',exp})+'.cWE';
  await ctx.addInitScript(({u,tk,exp})=>{localStorage.setItem('sb-ydoshqpfdcquryungybs-auth-token',JSON.stringify({access_token:tk,refresh_token:'synthetic-test-only',expires_at:exp,expires_in:3600,token_type:'bearer',user:u}));localStorage.setItem('medimate-theme','light')},{u,tk,exp});
  let sosCalls=0,emailCalls=0;
  await ctx.route('https://*.supabase.co/**',async route=>{
   const url=new URL(route.request().url()),key=url.pathname.split('/').pop();
   let body;
   if(key==='send_patient_sos'){sosCalls++;assert.equal(testRole,'patient');assert.equal(route.request().postDataJSON().p_patient_id,p1);body=2;}
   else if(key==='sos-email'){emailCalls++;assert.equal(testRole,'patient');body={status:'not_configured',accepted:0};}
   else if((key==='profiles'||key==='patient_profiles')&&route.request().method()==='PATCH'){const rec=tables[key].find(x=>x.id===url.searchParams.get('id')?.slice(3));assert.ok(rec);Object.assign(rec,route.request().postDataJSON());body=[{id:rec.id}];}
   else if(url.pathname.includes('/rest/v1/')){
    body=(tables[key]||[]).filter(x=>key!=='patient_profiles'||x.id===p1);
    for(const [k,v] of url.searchParams){if(v.startsWith('eq.'))body=body.filter(x=>String(x[k])===v.slice(3));}
    if(route.request().headers()['accept']?.includes('application/vnd.pgrst.object+json'))body=body[0]||null;
   }else body=url.pathname.endsWith('/user')?u:{};
   await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(body)});
  });
  const tab=await ctx.newPage();await tab.goto(base);
  await tab.locator('.dashboard-character').waitFor({timeout:20000});
  await tab.locator('.dashboard-character').evaluate(img=>img.decode());
  if(testRole==='doctor'){assert.ok((await tab.locator('.dashboard-character').getAttribute('src')).endsWith('/doctor-mascot.webp'),'Doctor dashboard uses lady doctor artwork');for(const width of [320,390,768,1440]){await tab.setViewportSize({width,height:900});await fit(tab);}await tab.setViewportSize({width:1440,height:900});}
  await tab.screenshot({path:'ui-qa/dashboard-'+testRole+'-1440.png'});
  if(testRole==='patient'){
   const hero=tab.locator('.dashboard-character'),small=tab.locator('.dashboard-patient-card img'),account=tab.locator('.account-header-button img');
   const samePortrait=async(suffix,variant)=>{await hero.waitFor();const src=await hero.getAttribute('src');assert.ok(src.endsWith(suffix),src);assert.equal(await small.getAttribute('src'),src);assert.equal(await account.getAttribute('src'),src);assert.equal(await hero.getAttribute('data-avatar-variant'),variant);await hero.evaluate(i=>i.decode());const q=await hero.evaluate(i=>{const b=i.getBoundingClientRect(),c=i.closest('.dashboard-welcome').querySelector('.dashboard-welcome-copy').getBoundingClientRect();return {naturalWidth:i.naturalWidth,naturalHeight:i.naturalHeight,width:b.width,height:b.height,overlap:Math.min(b.right,c.right)-Math.max(b.left,c.left),fit:getComputedStyle(i).objectFit,ratio:i.naturalWidth/i.naturalHeight}});assert.ok(q.naturalHeight>=300&&q.naturalWidth>=240,'Portrait source too small: '+JSON.stringify(q));assert.ok(q.overlap<=1&&q.fit==='contain','Portrait overlaps dashboard text: '+JSON.stringify(q));assert.ok(q.width<=q.naturalWidth&&q.height<=q.naturalHeight,'CSS enlarges source: '+JSON.stringify(q));};
   await samePortrait('patient_adult_female.webp','patient_adult_female');
   await tab.setViewportSize({width:390,height:844});await fit(tab);await samePortrait('patient_adult_female.webp','patient_adult_female');await tab.screenshot({path:'ui-qa/patient-age-53-dashboard-390.png',animations:'disabled'}); assert.ok(await tab.locator('.app-sidebar').evaluate(x=>x.getBoundingClientRect().right<=1),'Sidebar covers mobile dashboard after transitions');
   await tab.setViewportSize({width:1440,height:900});await tab.getByRole('button',{name:'My account settings'}).click();
   const own=tab.locator('section.panel').filter({has:tab.getByRole('heading',{name:'My Profile',exact:true})});
   const shared=tab.locator('section.panel').filter({has:tab.getByRole('heading',{name:'Patient Profile',exact:true})});
   assert.equal(await own.getByRole('radiogroup').count(),0);assert.equal(await shared.getByRole('radiogroup').count(),0);
   assert.ok((await shared.locator('.avatar-selected-preview img').getAttribute('src')).endsWith('patient_adult_female.webp'));
   const year=new Date().getFullYear();
   for(const [age,gender,suffix,variant] of [[60,'female','patient_senior_female.webp','patient_senior_female'],[10,'male','age-patient-male-00.webp','patient_child_male'],[10,'female','patient_child_female.webp','patient_child_female'],[18,'male','age-patient-male-20.webp','patient_young_male'],[18,'female','patient_young_female.webp','patient_young_female'],[53,'male','age-patient-male-50.webp','patient_adult_male'],[65,'male','age-patient-male-70.webp','patient_senior_male'],[53,'female','patient_adult_female.webp','patient_adult_female']]){
    await shared.getByRole('button',{name:'Edit personal and medical details'}).click();
    const edit=tab.getByRole('dialog',{name:'Edit patient details'});await edit.locator('[name=date_of_birth]').fill((year-age)+'-01-01');await edit.locator('[name=gender]').selectOption(gender);await edit.getByRole('button',{name:'Save changes'}).click();await tab.getByText('Patient details saved.',{exact:true}).waitFor();
    assert.ok((await shared.locator('.avatar-selected-preview img').getAttribute('src')).endsWith(suffix));
    await tab.getByRole('button',{name:'Back to previous page'}).click();for(const width of [390,768,1440]){await tab.setViewportSize({width,height:900});await fit(tab);await samePortrait(suffix,variant);await tab.locator('.dashboard-welcome').screenshot({path:'ui-qa/avatar-'+variant+'-'+width+'-2x.png',animations:'disabled'});}await tab.getByRole('button',{name:'My account settings'}).click();
   }
   await tab.getByRole('button',{name:'Back to previous page'}).click();await tab.reload();await samePortrait('patient_adult_female.webp','patient_adult_female');
   console.log('PASS eight age-and-gender categories, legacy senior override ignored, identical large and small dashboard images, reload');
  }
  await tab.getByRole('button',{name:'Open messages',exact:true}).click();
  await tab.getByRole('button',{name:/Demo Guardian/}).waitFor();
  if(testRole==='patient')await tab.getByRole('button',{name:/QA Doctor/}).waitFor();
  else await tab.getByRole('button',{name:/QA Patient One/}).waitFor();
  await tab.getByRole('button',{name:'Close chat'}).click();
  if(testRole==='patient'){
   await tab.getByRole('button',{name:'Emergency SOS',exact:true}).click();
   await tab.getByRole('button',{name:'Hold for three seconds to send SOS'}).click();
   assert.equal(sosCalls,0,'Short press must not send an SOS');
   const hold=tab.getByRole('button',{name:'Hold for three seconds to send SOS'});const box=await hold.boundingBox();await tab.mouse.move(box.x+box.width/2,box.y+box.height/2);await tab.mouse.down();await tab.waitForTimeout(3200);await tab.mouse.up();await tab.getByText('Guardian email delivery is not configured yet.',{exact:false}).waitFor();assert.equal(sosCalls,1);assert.equal(emailCalls,1);await tab.getByRole('button',{name:'Use confirmation instead'}).click();
   await tab.getByRole('button',{name:'Confirm SOS',exact:true}).click();
   await tab.getByText('Guardian email delivery is not configured yet.',{exact:false}).waitFor();
   assert.equal(sosCalls,2);assert.equal(emailCalls,2);
   await tab.screenshot({path:'ui-qa/sos-patient-1440.png'});
   await tab.getByRole('button',{name:'Close SOS'}).click();
  }else assert.equal(await tab.getByRole('button',{name:'Emergency SOS'}).count(),0);
  await fit(tab);await ctx.close();console.log('PASS '+testRole+' role dashboard, linked contacts and SOS access');
 }
 const preview=await browser.newPage({viewport:{width:1440,height:900}});await preview.goto(siteBase+'dashboard-preview.html');await preview.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();await preview.getByLabel('Demo patient').selectOption('1');await preview.getByText('25%',{exact:true}).waitFor();await preview.getByRole('button',{name:'Dark mode'}).click();assert.ok(await preview.locator('body.dark').count());await fit(preview);await preview.screenshot({path:'ui-qa/dashboard-preview-dark-1440.png'});await preview.setViewportSize({width:375,height:812});await fit(preview);await preview.screenshot({path:'ui-qa/dashboard-preview-dark-375.png',fullPage:true});await preview.close();console.log('PASS separate dashboard preview and responsive theme');
}finally{await browser.close()}
