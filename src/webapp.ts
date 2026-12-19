// Phase 2 web surfaces: personal subscription links, Mini App, status page.
import type { Env, UserRow } from './types';
import { nowSec, esc, safeEqual } from './utils';
import { ensureUser } from './db';
import { cooldownSec, checkCooldown } from './cooldown';
import { queryConfigs, deliverConfig } from './configstore';
import { deliverProxies, proxyStats } from './proxystore';
import { b64utf8, clashOutbound, singboxOutbound, V2RAY_TYPES } from './subgen';
import { configStats } from './configstore';
import { uptimeSparkline } from './phases';
import { guideFor, isPlatform, PLATFORM_LABEL, type Platform } from './guides';

export async function sha256hex(s:string):Promise<string>{
 const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
 return[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');}
export const makeSubToken=()=>'lilo_'+crypto.randomUUID().replace(/-/g,'')+
 crypto.randomUUID().replace(/-/g,'').slice(0,16);
export async function getOrCreateSubToken(env:Env,userId:number,rotate=false)
 :Promise<string|null>{
 const existing=await env.DB.prepare('SELECT token_hash FROM sub_tokens WHERE telegram_id=?')
  .bind(userId).first<{token_hash:string}>();
 if(existing&&!rotate)return null; // plaintext shown only once at creation
 const token=makeSubToken();const hash=await sha256hex(token);
 await env.DB.prepare(`INSERT INTO sub_tokens(telegram_id,token_hash,created_at,last_fetch_at,fetch_count)
  VALUES(?,?,?,0,0) ON CONFLICT(telegram_id) DO UPDATE SET
  token_hash=excluded.token_hash,created_at=excluded.created_at,last_fetch_at=0`)
  .bind(userId,hash,nowSec()).run();
 return token;}

export async function serveSubscription(env:Env,token:string,format:string)
 :Promise<Response>{
 if(!/^lilo_[a-f0-9]{48}$/.test(token))return new Response('Not found',{status:404});
 const hash=await sha256hex(token);
 const row=await env.DB.prepare(`SELECT s.telegram_id,s.last_fetch_at,u.banned,
   u.role,u.cooldown_bonus_min FROM sub_tokens s JOIN users u
   ON u.telegram_id=s.telegram_id WHERE s.token_hash=?`).bind(hash)
  .first<{telegram_id:number;last_fetch_at:number;banned:number;role:string;
   cooldown_bonus_min:number}>();
 if(!row||row.banned)return new Response('Not found',{status:404});
 const now=nowSec();
 const user={telegram_id:row.telegram_id,role:row.role,
  cooldown_bonus_min:row.cooldown_bonus_min} as UserRow;
 const interval=row.role==='owner'||row.role==='admin'?60:await cooldownSec(env,user);
 if(now-row.last_fetch_at<interval)
  return new Response('Rate limited: subscription refreshes once per cooldown.',
   {status:429,headers:{'retry-after':String(interval-(now-row.last_fetch_at))}});
 const rows=(await queryConfigs(env,{types:V2RAY_TYPES,limit:50,healthyOnly:true}))
  .filter(c=>c.uri&&['vless','vmess','trojan','ss'].includes(c.type)).slice(0,20);
 if(!rows.length)return new Response('No healthy configs right now; try later.',{status:503});
 let body='',type='text/plain; charset=utf-8';
 if(format==='clash'){
  const lines=rows.map(clashOutbound).filter(Boolean) as string[];
  if(!lines.length)return new Response('No Clash-compatible configs.',{status:503});
  const names=lines.map(l=>{try{return JSON.parse(l.match(/name: ("(?:[^"\\]|\\.)*")/)![1]!) as string;}catch{return 'LILO';}});
  body='proxies:\n'+lines.join('\n')+'\nproxy-groups:\n  - {name: LILO, type: select, proxies: ['+
   names.map(n=>JSON.stringify(n)).join(', ')+']}\nrules:\n  - MATCH,LILO\n';
  type='text/yaml; charset=utf-8';
 }else if(format==='singbox'){
  const outs=rows.map(singboxOutbound).filter(Boolean);
  if(!outs.length)return new Response('No sing-box-compatible configs.',{status:503});
  body=JSON.stringify({outbounds:[...outs,
   {type:'selector',tag:'LILO',outbounds:outs.map(o=>(o as {tag:string}).tag)},
   {type:'direct',tag:'direct'}],route:{final:'LILO'}},null,2);
  type='application/json; charset=utf-8';
 }else body=b64utf8(rows.map(c=>c.uri).join('\n'));
 await env.DB.prepare(`UPDATE sub_tokens SET last_fetch_at=?,fetch_count=fetch_count+1
  WHERE telegram_id=?`).bind(now,row.telegram_id).run();
 return new Response(body,{headers:{'content-type':type,
  'cache-control':'no-store','x-content-type-options':'nosniff',
  'subscription-userinfo':'upload=0; download=0; total=0; expire=0'}});}

// Telegram Mini App initData validation (HMAC-SHA256, WebAppData secret).
export async function validateInitData(initData:string,botToken:string,
 now=nowSec()):Promise<{id:number;first_name?:string;username?:string}|null>{
 try{
  const params=new URLSearchParams(initData);
  const hash=params.get('hash');if(!hash)return null;
  const authDate=Number(params.get('auth_date')??0);
  if(!authDate||now-authDate>86400||authDate-now>300)return null;
  params.delete('hash');
  const pairs=[...params.entries()].sort(([a],[b])=>a<b?-1:1)
   .map(([k,v])=>`${k}=${v}`).join('\n');
  const enc=new TextEncoder();
  const secretKey=await crypto.subtle.importKey('raw',enc.encode('WebAppData'),
   {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const secret=await crypto.subtle.sign('HMAC',secretKey,enc.encode(botToken));
  const key=await crypto.subtle.importKey('raw',secret,
   {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=await crypto.subtle.sign('HMAC',key,enc.encode(pairs));
  const hex=[...new Uint8Array(sig)].map(b=>b.toString(16).padStart(2,'0')).join('');
  if(!safeEqual(hex,hash.toLowerCase()))return null;
  const user=JSON.parse(params.get('user')??'null') as
   {id:number;first_name?:string;username?:string}|null;
  return user&&Number.isSafeInteger(user.id)?user:null;
 }catch{return null;}}

const page=(title:string,body:string)=>`<!doctype html><html lang="fa" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{font-family:system-ui,Tahoma,sans-serif;background:#0b1220;color:#e8eefc;margin:0;padding:20px}
.card{background:#131e33;border:1px solid #24365c;border-radius:16px;padding:16px;margin:12px auto;max-width:640px}
h1{font-size:22px}.big{font-size:34px;font-weight:800;color:#38e1ff}
button{background:#0ea5e9;color:#fff;border:0;border-radius:12px;padding:12px 16px;margin:4px;font-size:15px;cursor:pointer}
.muted{color:#9db2d5}code{background:#0b1220;padding:2px 6px;border-radius:6px;direction:ltr;display:inline-block}
</style></head><body>${body}</body></html>`;

export async function statusPage(env:Env):Promise<Response>{
 // Each stats section is guarded independently: a failing query must degrade
 // that section, never throw the whole page (Cloudflare 1101). Errors are
 // logged with their section so `wrangler tail` names the failing query.
 const guard=async<T>(section:string,fallback:T,fn:()=>Promise<T>):Promise<T>=>{
  try{return await fn();}catch(err){
   console.error('statusPage',section,err instanceof Error?err.message:String(err));
   return fallback;}};
 const s=await guard('proxyStats',
  {total:0,fakeTls:0,deliveries:0,sources:0,deliverable:0,byProtocol:[],byHealth:[]},
  ()=>proxyStats(env));
 const cs=await guard('configStats',{byType:[]},()=>configStats(env));
 const src=await guard('proxy_sources',null,()=>env.DB.prepare(
  `SELECT COUNT(*) n,SUM(consecutive_failures>0) failing,
  MAX(last_fetched_at) last FROM proxy_sources WHERE enabled=1`)
  .first<{n:number;failing:number;last:number|null}>());
 const spark=await uptimeSparkline(env).catch(()=>'—');
 const cfgHealthy=cs.byType.reduce((a,b)=>a+b.healthy,0);
 const html=page('Lilo Proxy — وضعیت',`<div class="card"><h1>🛡 Lilo Proxy</h1>
 <p class="muted">پروکسی و کانفیگ سالم رایگان — وضعیت زنده</p>
 <p><span class="big">${s.deliverable}</span> پروکسی آماده تحویل از ${s.total} فعال</p>
 <p><span class="big">${cfgHealthy}</span> کانفیگ سالم تازه</p>
 <p>📚 منبع فعال: ${src?.n??s.sources} | خطادار: ${src?.failing??0}<br>
 🕘 آخرین به‌روزرسانی منابع: ${src?.last?new Date(src.last*1000).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}):'—'}<br>
 📈 روند مخزن ۲۴ ساعت: <code>${esc(spark)}</code></p>
 <p>${s.byProtocol.map(p=>`${esc(p.protocol)}: ${p.n}`).join(' | ')}</p>
 <p>${cs.byType.map(t=>`${esc(t.type)}: ${t.healthy}/${t.n}`).join(' | ')}</p>
 <p><a href="https://t.me/${esc(env.BOT_USERNAME??'LiloProxyBot')}" style="color:#38e1ff">دریافت رایگان در تلگرام</a></p></div>`);
 return new Response(html,{headers:{'content-type':'text/html; charset=utf-8',
  'cache-control':'public, max-age=60','x-content-type-options':'nosniff'}});}

export function miniAppPage(env:Env):Response{
 const html=page('Lilo Proxy',`<div class="card"><h1>🛡 Lilo Proxy</h1>
 <p class="muted" id="hello">در حال بارگذاری…</p>
 <p><span class="big" id="pool">—</span> پروکسی آماده | <span class="big" id="cfg">—</span> کانفیگ سالم</p>
 <p id="cd" class="muted"></p>
 <p>📱 دستگاه من:
  <button onclick="setDevice('android')">اندروید</button>
  <button onclick="setDevice('ios')">آیفون</button>
  <button onclick="setDevice('windows')">ویندوز</button>
  <button onclick="setDevice('macos')">مک</button>
  <button onclick="setDevice('linux')">لینوکس</button>
  <span id="dev" class="muted"></span></p>
 <div>
  <button onclick="deliver('best')">🎯 بهترین اتصال برای من</button>
  <button onclick="deliver('mtproto')">✈️ MTProto</button>
  <button onclick="deliver('v2ray')">🚀 V2Ray</button>
  <button onclick="deliver('fastest')">⚡ سریع‌ترین</button>
 </div>
 <p id="out" style="white-space:pre-wrap;direction:ltr;text-align:left"></p>
 <div id="guide" class="muted" style="white-space:pre-wrap"></div>
 <h3>🕘 تاریخچه</h3><div id="hist" class="muted">—</div>
 <h3>⭐ علاقه‌مندی</h3><div id="fav" class="muted">—</div></div>
 <script src="https://telegram.org/js/telegram-web-app.js"></script>
 <script>
 const tg=window.Telegram&&Telegram.WebApp; if(tg){tg.ready();tg.expand();}
 const initData=tg?tg.initData:'';
 async function api(action,extra){const r=await fetch('/api/app',{method:'POST',
  headers:{'content-type':'application/json'},
  body:JSON.stringify({initData,action,...(extra||{})})});return r.json();}
 function fmtCd(s){if(s<=0)return '✅ الان می‌توانی بگیری';const m=Math.ceil(s/60);
  return '⏳ '+m+' دقیقه تا تحویل بعدی';}
 async function load(){const d=await api('home');
  if(!d.ok){document.getElementById('hello').textContent='خطا: '+(d.error||'');return;}
  document.getElementById('hello').textContent='سلام '+(d.name||'')+' 👋 کاملاً رایگان';
  document.getElementById('pool').textContent=d.deliverable;
  document.getElementById('cfg').textContent=d.healthyConfigs;
  document.getElementById('cd').textContent=fmtCd(d.cooldownRemaining);
  document.getElementById('dev').textContent=d.device?('✅ '+d.device):'— انتخاب کن تا آموزش درست را ببینی';
  document.getElementById('hist').textContent=d.history.join(' | ')||'—';
  document.getElementById('fav').textContent=d.favorites.join(' | ')||'—';}
 async function setDevice(device){const d=await api('setDevice',{device});
  if(d.ok)load();}
 async function deliver(kind){const out=document.getElementById('out');
  out.textContent='…';const d=await api('deliver',{kind});
  out.textContent=d.ok?d.text:('❌ '+(d.error||'خطا'));
  const g=document.getElementById('guide');
  if(d.ok&&d.guide){g.innerHTML='📖 <b>آموزش اتصال</b>\nبرنامه: '+d.guide.app+
   (d.guide.url?' — <a style="color:#38e1ff" href="'+d.guide.url+'">دانلود رسمی</a>':'')+
   '\n'+d.guide.steps.map((s,i)=>(i+1)+') '+s).join('\n')+
   '\n🛠 اگر وصل نشد: '+d.guide.errors;}
  else g.textContent='';load();}
 load();
 </script>`);
 return new Response(html,{headers:{'content-type':'text/html; charset=utf-8',
  'cache-control':'no-store','x-content-type-options':'nosniff'}});}

export async function miniAppApi(env:Env,request:Request):Promise<Response>{
 const body=await request.json().catch(()=>null) as
  {initData?:string;action?:string;kind?:string;device?:string}|null;
 if(!body?.initData)return Response.json({ok:false,error:'initData missing'},{status:401});
 const tgUser=await validateInitData(body.initData,env.BOT_TOKEN);
 if(!tgUser)return Response.json({ok:false,error:'invalid initData'},{status:401});
 const {user}=await ensureUser(env,tgUser);
 if(user.banned)return Response.json({ok:false,error:'banned'},{status:403});
 if(body.action==='setDevice'){
  if(!body.device||!isPlatform(body.device))
   return Response.json({ok:false,error:'invalid device'},{status:400});
  await env.DB.prepare('UPDATE users SET device=? WHERE telegram_id=?')
   .bind(body.device,user.telegram_id).run();
  return Response.json({ok:true,device:body.device});}
 if(body.action==='home'){
  const s=await proxyStats(env);const cs=await configStats(env);
  const cd=await checkCooldown(env,user);
  const hist=await env.DB.prepare(`SELECT kind,ref FROM (
    SELECT 'proxy' kind,proxy_id ref,id FROM proxy_deliveries WHERE telegram_id=?
    UNION ALL SELECT 'config',config_id,id FROM config_deliveries WHERE telegram_id=?)
    ORDER BY id DESC LIMIT 6`).bind(user.telegram_id,user.telegram_id)
   .all<{kind:string;ref:number}>();
  const fav=await env.DB.prepare(`SELECT kind,ref FROM (
    SELECT 'proxy' kind,proxy_id ref,created_at FROM proxy_favorites WHERE telegram_id=?
    UNION ALL SELECT 'config',config_id,created_at FROM config_favorites WHERE telegram_id=?)
    ORDER BY created_at DESC LIMIT 6`).bind(user.telegram_id,user.telegram_id)
   .all<{kind:string;ref:number}>();
  return Response.json({ok:true,name:user.first_name??'',deliverable:s.deliverable,
   healthyConfigs:cs.byType.reduce((a,b)=>a+b.healthy,0),
   cooldownRemaining:cd.allowed?0:cd.remainingSec,device:user.device??null,
   history:(hist.results??[]).map(h=>`${h.kind} #${h.ref}`),
   favorites:(fav.results??[]).map(h=>`${h.kind} #${h.ref}`)});}
 const guidePayload=(proto:string)=>{
  const d=user.device&&isPlatform(user.device)?user.device:null;
  if(!d)return null;const g=guideFor(proto,d);
  return{app:g.app.name,url:g.app.url??null,alt:g.alt?.name??null,
   steps:g.stepsFa,errors:g.errorsFa,platform:PLATFORM_LABEL[d].fa};};
 if(body.action==='deliver'){
  const kind=body.kind??'best';
  if(kind==='mtproto'||kind==='fastest'){
   const r=await deliverProxies(env,user,
    kind==='mtproto'?{protocol:'mtproto'}:{fastest:true},1);
   if(!r.ok)return Response.json({ok:false,error:r.error});
   const p=r.proxies[0]!;
   return Response.json({ok:true,guide:guidePayload(p.protocol==='socks5'?'tgsocks':p.protocol),text:`${p.protocol} ${p.host}:${p.port}`+
    (p.secret?`\nsecret: ${p.secret}`:'')});}
  if(kind==='v2ray'){
   const r=await deliverConfig(env,user,{types:V2RAY_TYPES});
   if(!r.ok||!r.config)return Response.json({ok:false,error:r.error});
   return Response.json({ok:true,guide:guidePayload(r.config.type),text:r.config.uri??`${r.config.host}:${r.config.port}`});}
  // best: try proxy pool first (MTProto bias for Telegram users)
  const {pickBest}=await import('./phases');
  const pick=await pickBest(env,user);
  if(!pick)return Response.json({ok:false,error:'مخزن سالم خالی است'});
  if(pick.kind==='p'){
   const r=await deliverProxies(env,user,{id:pick.id},1);
   if(!r.ok)return Response.json({ok:false,error:r.error});
   const p=r.proxies[0]!;
   return Response.json({ok:true,guide:guidePayload(p.protocol==='socks5'?'tgsocks':p.protocol),text:`${p.protocol} ${p.host}:${p.port}`+
    (p.secret?`\nsecret: ${p.secret}`:'')});}
  const r=await deliverConfig(env,user,{id:pick.id});
  if(!r.ok||!r.config)return Response.json({ok:false,error:r.error});
  return Response.json({ok:true,guide:guidePayload(r.config.type),text:r.config.uri??`${r.config.host}:${r.config.port}`});}
 return Response.json({ok:false,error:'unknown action'},{status:400});}
