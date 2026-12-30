'use strict';
(()=>{
const config=window.SHARENMA_LICENSE_CONFIG;
const app=document.getElementById('app'),status=document.getElementById('status');
const PLAN_INFO={studio_individual:{name:'Legacy APEX authoring test',type:'personal'},lms_organization:{name:'Legacy APEX LMS test',type:'organization'}};
const EXPECTED={'studio_individual:month':3999,'studio_individual:year':29999,'lms_organization:month':1999,'lms_organization:year':19999};
const STATES={preparing:'Preparing test checkout',checkout_open:'Test checkout open',pending_payment:'Awaiting verified test payment',paid_test:'Test payment verified — no license granted',past_due:'Test payment past due',canceled:'Test subscription canceled',expired:'Test checkout expired',review_required:'Test record requires review'};
let client=null,user=null,data=null,busy=false;
const el=(tag,txt,cls)=>{let e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e};
const add=(parent,...items)=>{parent.append(...items);return parent};
const panel=(...items)=>add(el('div',undefined,'panel'),...items);
const para=t=>el('p',t);
const btn=(label,fn,cls)=>{let b=el('button',label,cls);b.type='button';b.onclick=()=>run(fn);return b};
const field=(name,type)=>{const i=el('input');i.type=type;i.required=true;i.setAttribute('aria-label',name);return [add(el('label',name),i),i]};
const select=(name,opts)=>{const s=el('select');s.setAttribute('aria-label',name);for(const [value,title] of opts){const o=el('option',title);o.value=value;s.append(o)}return [add(el('label',name),s),s]};
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
const date=x=>x?new Date(x).toLocaleString():'—';
function message(t='',bad=false){status.hidden=!t;status.textContent=t;status.className='status'+(bad?' error':'')}
async function run(fn){if(busy)return;busy=true;app.setAttribute('aria-busy','true');message('Working…');try{await fn();if(status.textContent==='Working…')message()}catch(e){message(String(e?.message||'Request failed.').slice(0,250),true)}finally{busy=false;app.removeAttribute('aria-busy')}}
function unwrap(v){if(v.error)throw Error(v.error.message);return v.data}
async function initClient(){if(client)return client;const u=new URL(config.supabaseUrl);if(u.protocol!=='https:'||u.hostname!=='pfuvfxtoykrbkmxplggq.supabase.co'||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey))throw Error('Public connection configuration unavailable.');
 if(!window.supabase?.createClient)await new Promise((ok,no)=>{const s=el('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';s.async=true;s.onload=ok;s.onerror=()=>no(Error('Account connection could not load.'));document.head.append(s)});
 client=window.supabase.createClient(config.supabaseUrl,config.publishableKey,{auth:{storage:sessionStorage,storageKey:'sharenma-license-pilot-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'}});return client;
}
async function load(){const d=unwrap(await client.auth.getUser());if(!d?.user)throw Error('Sign in again.');user=d.user;data=unwrap(await client.rpc('commercial_pilot_status'));if(!data||data.live_enabled!==false)throw Error('Test-only account state unavailable.');renderAccount()}
function login(){user=null;data=null;const form=el('form'),[le,email]=field('Email','email'),[lp,password]=field('Password','password');email.autocomplete='username';password.autocomplete='current-password';
 const submit=el('button','Sign in');submit.type='submit';form.append(le,lp,submit);form.onsubmit=e=>{e.preventDefault();run(async()=>{await initClient();try{unwrap(await client.auth.signInWithPassword({email:email.value.trim(),password:password.value}));await load()}finally{password.value=''}})};
 app.replaceChildren(panel(el('h3','Sign in to the founder pilot'),para('Use your existing confirmed SHARENMA account. Public registration will open only after production approval.'),form))}
async function request(body){const session=unwrap(await client.auth.getSession()).session;if(!session?.access_token)throw Error('Your session ended. Sign in again.');let response;try{response=await fetch(config.supabaseUrl+'/functions/v1/'+config.functionName,{method:'POST',headers:{authorization:'Bearer '+session.access_token,apikey:config.publishableKey,'content-type':'application/json'},body:JSON.stringify(body)})}catch{throw Error('Test payment service unavailable. Check its deployment and retry.')}
 const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.error||'Test payment service unavailable.');const url=new URL(result.url);const expected=body.action==='portal'?'billing.stripe.com':'checkout.stripe.com';if(url.protocol!=='https:'||url.hostname!==expected||url.username||url.password)throw Error('Unexpected provider link.');window.location.assign(url.href)}
function catalogOkay(plans){return Array.isArray(plans)&&plans.length===4&&plans.every(p=>p.currency==='USD'&&p.product_status==='development'&&p.plan_status==='draft'&&p.price_status==='draft'&&p.amount_minor===EXPECTED[p.plan_code+':'+p.billing_interval])&&new Set(plans.map(p=>p.plan_code+':'+p.billing_interval)).size===4}
function renderAccount(){const wrap=add(el('div',undefined,'row spread'),el('strong',user.email||'Confirmed account'),btn('Sign out',async()=>{unwrap(await client.auth.signOut({scope:'local'}));login();message('Signed out.')},'secondary'));
 app.replaceChildren(panel(wrap));
 if(data.allowed!==true){app.append(panel(el('h3','Commercial access is not open'),para('This account does not have founder test billing access. APEX and APEX LMS retain independent licenses.')));return}
 if(!catalogOkay(data.plans)){app.append(panel(el('h3','Catalog mismatch'),para('Checkout is blocked until the server catalog matches the historical test prices.')));return}
 app.append(panel(el('h3','Founder billing pilot'),para('Test access expires: '+date(data.expires_at)+'. These historical separate-plan test orders are not the new unified APEX subscription and do not grant real licenses.'),btn('Refresh test records',load,'secondary')));
 const choices=data.plans.map(x=>[x.plan_code+':'+x.billing_interval,PLAN_INFO[x.plan_code].name+' — '+(x.billing_interval==='year'?'Annual':'Monthly')+' · '+money(x.amount_minor)]);
 const [pl,plan]=select('Plan',choices),[wl,workspace]=select('Workspace',[]),cost=para(''),warning=para('Stripe test checkout uses simulated payments only. Never enter a real card here.');
 const launch=btn('Open Stripe test checkout',async()=>{const [p,i]=plan.value.split(':');if(!workspace.value)throw Error('Choose an authorized workspace.');message('Opening Stripe test mode…');await request({action:'checkout',plan_code:p,interval:i,workspace_id:workspace.value,request_id:crypto.randomUUID()})});
 function pick(){const [p,i]=plan.value.split(':'),ps=data.plans.find(x=>x.plan_code===p&&x.billing_interval===i);workspace.replaceChildren();for(const w of data.workspaces.filter(w=>w.type===PLAN_INFO[p].type)){const o=el('option',w.name);o.value=w.id;workspace.append(o)}launch.disabled=!workspace.options.length;cost.textContent=ps?money(ps.amount_minor)+' per '+i+' · TEST only':'Select a plan.';if(!workspace.options.length)cost.textContent+=' No compatible owner workspace.'}
 plan.onchange=pick; const f=el('form');f.onsubmit=e=>e.preventDefault();f.append(pl,wl,cost,warning,launch);app.append(panel(el('h3','Retest a historical sandbox plan'),f));pick();
 const records=panel(el('h3','Test checkout history'),para('Verified Stripe events update this list. A return from checkout is not payment proof. No test record enables a commercial entitlement.'));
 if(!data.attempts.length)records.append(para('No test checkouts recorded.'));
 for(const a of data.attempts){const w=data.workspaces.find(w=>w.id===a.workspace_id),item=add(el('article',undefined,'attempt'),el('h4',PLAN_INFO[a.plan_code]?.name+' · '+a.interval),el('span',STATES[a.state]||'Unknown test state','tag'),para((w?.name||'Workspace')+' · '+money(a.amount_minor)+' · '+date(a.created_at)));if(a.cancel_at_period_end)item.append(para('Scheduled test cancellation at period end.'));if(a.period_end)item.append(para('Test period end: '+date(a.period_end)));
 const controls=el('div',undefined,'row');if(a.state==='pending_payment')item.append(para('If the prior checkout is still open, resume it to retry payment. If Stripe is processing a completed checkout, refresh test records instead.'));if(['preparing','checkout_open','pending_payment'].includes(a.state))controls.append(btn('Resume test checkout',()=>request({action:'resume',attempt_id:a.id}),'secondary'));if(a.has_customer&&w)controls.append(btn('Manage test subscription',()=>request({action:'portal',attempt_id:a.id}),'secondary'));item.append(controls);records.append(item)}app.append(records)
}
async function boot(){try{await initClient();const session=unwrap(await client.auth.getSession()).session;if(session)await load();else login();const value=new URL(location.href).searchParams.get('checkout');if(value==='success')message('Back from Stripe test checkout. Refresh test records to see verified payment status.');if(value==='cancel')message('Test checkout left without confirmation. Resume or let the test session expire.');if(value)history.replaceState({},'',location.pathname)}catch(e){login();message('Account connection unavailable. '+String(e?.message||'').slice(0,160),true)}}
boot();
})();
