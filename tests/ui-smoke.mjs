import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const base='http://127.0.0.1:4173/Medimate-LK/';
const browser=await chromium.launch({headless:true});
await mkdir('ui-qa',{recursive:true});
async function fit(page){
  const problems=await page.evaluate(()=>({width:window.innerWidth,documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth}));
  assert.ok(problems.documentWidth<=problems.width+1 && problems.bodyWidth<=problems.width+1,JSON.stringify(problems));
}
try{
 for(const width of [375,768,1440]) for(const theme of ['light','dark']){
  const context=await browser.newContext({viewport:{width,height:width===1440?900:812}});
  await context.addInitScript(theme=>localStorage.setItem('medimate-theme',theme),theme);
  await context.route('https://*.supabase.co/**',route=>route.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);await page.getByRole('heading',{name:'Welcome back'}).waitFor();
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
 const tables={profiles:[profile],patient_profiles:[{id:p1,full_name:'QA Patient One',created_by:id,date_of_birth:'1980-01-01',gender:'female'},{id:p2,full_name:'QA Patient Two',created_by:id,date_of_birth:'1990-01-01',gender:'male'}],medicines:[{id:'m1',patient_id:p1,name:'QA Medicine Alpha',strength:'Demo',dose_amount:1,dose_unit:'tablet',is_active:true},{id:'m2',patient_id:p2,name:'QA Medicine Beta',strength:'Demo',dose_amount:2,dose_unit:'tablet',is_active:true}],devices:[{id:did,patient_id:p1,device_name:'QA Dispenser',device_code:'QA-01',status:'offline'}],device_slots:[{id:'slot1',device_id:did,slot_number:1,medicine_id:'m1'}]};
 await context.route('https://*.supabase.co/**',async route=>{
  const u=new URL(route.request().url());const key=u.pathname.split('/').pop();
  let body=u.pathname.includes('/rest/v1/')?(tables[key]||[]):u.pathname.endsWith('/user')?user:{};
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(body)});
 });
 const page=await context.newPage();await page.goto(base);
 await page.getByLabel('Select active patient').waitFor({timeout:20000});
 await page.getByLabel('Select active patient').selectOption(p1);
 await page.getByRole('button',{name:'Open navigation'}).click();
 await page.getByRole('button',{name:'Medicines',exact:true}).click();
 await page.getByText('QA Medicine Alpha',{exact:true}).waitFor();
 assert.equal(await page.getByText('QA Medicine Beta',{exact:true}).count(),0);
 const heading=page.locator('.section-heading').filter({hasText:'Medicines'}).last(),action=heading.getByRole('button',{name:'Add medicine'});
 assert.ok(await action.isVisible());const h=await heading.locator('h2').boundingBox(),a=await action.boundingBox();assert.ok(h.x+h.width<=a.x+1||h.y+h.height<=a.y+1,'medicine heading overlaps action');
 await fit(page);await page.screenshot({path:'ui-qa/medicines-dark-390.png',fullPage:true});
 await page.getByLabel('Select active patient').selectOption(p2);
 await page.getByText('QA Medicine Beta',{exact:true}).waitFor();assert.equal(await page.getByText('QA Medicine Alpha',{exact:true}).count(),0);
 await page.getByLabel('Select active patient').selectOption(p1);
 await page.getByRole('button',{name:'Open navigation'}).click();
 await page.getByRole('button',{name:'Smart Dispenser',exact:true}).click();
 await page.getByText('QA Dispenser',{exact:true}).waitFor();
 await page.locator('[aria-label="Compartment 1, assigned"]').waitFor();
 await page.screenshot({path:'ui-qa/dispenser-dark-390.png',fullPage:true});
 await fit(page);await context.close();console.log('PASS synthetic guardian patient isolation, medicine action alignment and dispenser rendering');
}finally{await browser.close()}
