// Phases 1-3: smart recommendation, operator feedback, GeoIP, alerts,
// referral, source discovery, uptime snapshots, channel auto-post.
import type { Env, UserRow } from './types';
import { nowSec, esc, isFreeProfile } from './utils';
import { Telegram } from './telegram';
import { queryProxies, proxyStats } from './proxystore';
import { queryConfigs, configStats } from './configstore';
import { V2RAY_TYPES } from './subgen';

export const OPERATORS:Record<string,string>={irancell:'ایرانسل',mci:'همراه اول',
 rightel:'رایتل',wifi:'وای‌فای/ثابت',other:'سایر'};
export const operatorLabel=(op:string|null|undefined)=>op?(OPERATORS[op]??op):'—';

// Wilson-ish smoothed success rate in [0,1]; no data -> neutral 0.5.
export function feedbackRate(ok:number,bad:number):number{
 return (ok+2)/(ok+bad+4);}
export interface SmartInput{score:number;latencyMs:number|null;ageMin:number;
 fbOk:number;fbBad:number;opOk:number;opBad:number;}
export function smartScore(i:SmartInput):number{
 const lat=i.latencyMs==null?0.5:Math.max(0,1-i.latencyMs/2000);
 const fresh=Math.max(0,1-i.ageMin/2880);
 return i.score*0.45+lat*20+fresh*10+feedbackRate(i.fbOk,i.fbBad)*15
  +feedbackRate(i.opOk,i.opBad)*10;}
export function sparkline(values:number[]):string{
 if(!values.length)return '—';
 const blocks='▁▂▃▄▅▆▇█';const min=Math.min(...values),max=Math.max(...values);
 const span=max-min||1;
 return values.map(v=>blocks[Math.min(7,Math.floor((v-min)/span*8))]).join('');}
export const referralBonusAfter=(cur:number)=>Math.min(25,cur+10);

export async function recordFeedback(env:Env,user:UserRow,kind:'p'|'c',
 deliveryId:number,ok:boolean):Promise<{ok:boolean;error?:string}>{
 const table=kind==='p'?'proxy_deliveries':'config_deliveries';
 const idCol=kind==='p'?'proxy_id':'config_id';
 const d=await env.DB.prepare(`SELECT ${idCol} item_id,created_at FROM ${table}
  WHERE id=? AND telegram_id=?`).bind(deliveryId,user.telegram_id)
  .first<{item_id:number;created_at:number}>();
 if(!d)return{ok:false,error:'این تحویل متعلق به تو نیست.'};
 if(nowSec()-d.created_at>86400)return{ok:false,error:'مهلت بازخورد این تحویل گذشته است.'};
 const op=user.operator??null;
 const ins=await env.DB.prepare(`INSERT OR IGNORE INTO delivery_feedback
  (telegram_id,kind,delivery_id,item_id,operator,ok,created_at) VALUES(?,?,?,?,?,?,?)`)
  .bind(user.telegram_id,kind,deliveryId,d.item_id,op,ok?1:0,nowSec()).run();
 if(!ins.meta.changes)return{ok:false,error:'قبلاً برای این تحویل بازخورد داده‌ای.'};
 const itemTable=kind==='p'?'proxies':'configs';
 const stmts=[env.DB.prepare(`UPDATE ${itemTable} SET
   fb_ok=fb_ok+?,fb_bad=fb_bad+?,score=MAX(0,MIN(100,score+?)) WHERE id=?`)
   .bind(ok?1:0,ok?0:1,ok?2:-4,d.item_id)];
 if(op)stmts.push(env.DB.prepare(`INSERT INTO operator_scores(kind,item_id,operator,ok,bad)
   VALUES(?,?,?,?,?) ON CONFLICT(kind,item_id,operator) DO UPDATE SET
   ok=ok+excluded.ok,bad=bad+excluded.bad`)
   .bind(kind,d.item_id,op,ok?1:0,ok?0:1));
 await env.DB.batch(stmts);
 return{ok:true};}

export interface BestPick{kind:'p'|'c';id:number;label:string;score:number;}
export async function pickBest(env:Env,user:UserRow):Promise<BestPick|null>{
 const op=user.operator??'';
 const [proxies,configs]=await Promise.all([
  queryProxies(env,{limit:30}),
  queryConfigs(env,{types:V2RAY_TYPES,limit:30,healthyOnly:true})]);
 const opRows=await env.DB.prepare(
  'SELECT kind,item_id,ok,bad FROM operator_scores WHERE operator=?').bind(op)
  .all<{kind:string;item_id:number;ok:number;bad:number}>().catch(()=>({results:[]}));
 const opMap=new Map((opRows.results??[]).map(r=>[r.kind+':'+r.item_id,r]));
 const now=nowSec();let best:BestPick|null=null;
 for(const p of proxies){
  const o=opMap.get('p:'+p.id);
  const s=smartScore({score:p.score,latencyMs:p.latency_ms,
   ageMin:(now-p.last_seen_at)/60,fbOk:(p as {fb_ok?:number}).fb_ok??0,
   fbBad:(p as {fb_bad?:number}).fb_bad??0,opOk:o?.ok??0,opBad:o?.bad??0});
  if(!best||s>best.score)best={kind:'p',id:p.id,label:p.protocol.toUpperCase(),score:s};}
 for(const c of configs){
  const o=opMap.get('c:'+c.id);
  const s=smartScore({score:c.score,latencyMs:c.latency_ms,
   ageMin:(now-c.last_seen_at)/60,fbOk:(c as {fb_ok?:number}).fb_ok??0,
   fbBad:(c as {fb_bad?:number}).fb_bad??0,opOk:o?.ok??0,opBad:o?.bad??0});
  if(!best||s>best.score)best={kind:'c',id:c.id,label:c.type.toUpperCase(),score:s};}
 return best;}

// --- GeoIP (free ip-api batch, cached; respects rate limits) ---
export interface GeoRow{ip:string;country:string|null;country_name:string|null;
 city:string|null;asn:string|null;}
export function parseGeoBatch(json:unknown):GeoRow[]{
 if(!Array.isArray(json))return[];
 const out:GeoRow[]=[];
 for(const r of json as Record<string,unknown>[]){
  if(!r||typeof r!=='object'||r.status!=='success'||typeof r.query!=='string')continue;
  out.push({ip:r.query,country:typeof r.countryCode==='string'?r.countryCode:null,
   country_name:typeof r.country==='string'?r.country:null,
   city:typeof r.city==='string'?r.city:null,
   asn:typeof r.as==='string'?r.as.slice(0,80):null});}
 return out;}
const IPV4=/^(?:\d{1,3}\.){3}\d{1,3}$/;
export async function geoEnrich(env:Env,limit=40):Promise<number>{
 try{
  // Update by id, never by host: there is no host index, so WHERE host=?
  // scanned the whole pool per IP and exhausted D1's free read budget.
  const rows=await env.DB.prepare(`SELECT id,host FROM proxies
   WHERE active=1 AND country IS NULL LIMIT ?`).bind(limit*4)
   .all<{id:number;host:string}>();
  const idsByHost=new Map<string,number[]>();
  for(const r of rows.results??[]){
   if(!IPV4.test(r.host))continue;
   const arr=idsByHost.get(r.host)??[];arr.push(r.id);idsByHost.set(r.host,arr);}
  const ips=[...idsByHost.keys()].slice(0,limit);
  if(!ips.length)return 0;
  const cached=await env.DB.prepare(
   `SELECT ip,country,country_name,city,asn FROM geo_cache WHERE ip IN (${ips.map(()=>'?').join(',')})`)
   .bind(...ips).all<GeoRow>();
  const have=new Map((cached.results??[]).map(r=>[r.ip,r]));
  const missing=ips.filter(ip=>!have.has(ip));
  let fetched:GeoRow[]=[];
  if(missing.length){
   // ip-api free batch endpoint (HTTP only on free tier); one request/cycle.
   const r=await fetch('http://ip-api.com/batch?fields=status,country,countryCode,city,as,query',
    {method:'POST',signal:AbortSignal.timeout(15000),
     headers:{'content-type':'application/json'},
     body:JSON.stringify(missing.map(q=>({query:q})))});
   if(r.ok)fetched=parseGeoBatch(await r.json().catch(()=>null));
   const now=nowSec();
   const stmts=fetched.map(g=>env.DB.prepare(`INSERT OR REPLACE INTO geo_cache
     (ip,country,country_name,city,asn,checked_at) VALUES(?,?,?,?,?,?)`)
     .bind(g.ip,g.country,g.country_name,g.city,g.asn,now));
   // Negative-cache misses for a day to respect rate limits.
   for(const ip of missing)if(!fetched.some(g=>g.ip===ip))
    stmts.push(env.DB.prepare(`INSERT OR REPLACE INTO geo_cache
     (ip,country,country_name,city,asn,checked_at) VALUES(?,NULL,NULL,NULL,NULL,?)`)
     .bind(ip,now));
   for(let i=0;i<stmts.length;i+=50)await env.DB.batch(stmts.slice(i,i+50));
   for(const g of fetched)have.set(g.ip,g);}
  const updates:D1PreparedStatement[]=[];
  for(const g of have.values())if(g.country){
   const ids=idsByHost.get(g.ip)??[];
   if(ids.length)updates.push(env.DB.prepare(`UPDATE proxies SET country=?,country_name=?,city=?,asn=?
     WHERE country IS NULL AND id IN (${ids.map(()=>'?').join(',')})`)
     .bind(g.country,g.country_name,g.city,g.asn,...ids));}
  for(let i=0;i<updates.length;i+=50)await env.DB.batch(updates.slice(i,i+50));
  return fetched.length;
 }catch(e){console.error('geo enrich failed',e instanceof Error?e.message:String(e));return 0;}}

// --- New-config alerts (opt-in, batched, anti-spam: max 1/user/day) ---
export async function processAlerts(env:Env,tg:Telegram):Promise<number>{
 let sent=0;const now=nowSec();
 try{
  const subs=await env.DB.prepare(`SELECT a.telegram_id,a.country,a.protocol,a.last_sent_at
   FROM alert_subs a JOIN users u ON u.telegram_id=a.telegram_id AND u.banned=0
   WHERE a.last_sent_at<? LIMIT 20`).bind(now-86400)
   .all<{telegram_id:number;country:string;protocol:string;last_sent_at:number}>();
  for(const s of subs.results??[]){
   const since=Math.max(s.last_sent_at,now-86400);
   const conds=['active=1','expires_at>?',"health IN ('verified','source_verified')",
    'first_seen_at>?'];const binds:unknown[]=[now,since];
   if(s.country){conds.push('country=?');binds.push(s.country);}
   if(s.protocol){conds.push('type=?');binds.push(s.protocol);}
   const c=await env.DB.prepare(`SELECT type,country,score FROM configs
     WHERE ${conds.join(' AND ')} ORDER BY score DESC LIMIT 1`)
     .bind(...binds).first<{type:string;country:string|null;score:number}>();
   const pConds=['active=1','expires_at>?',"health IN ('verified','tcp_reachable','source_verified')",
    'first_seen_at>?'];const pBinds:unknown[]=[now,since];
   if(s.country){pConds.push('country=?');pBinds.push(s.country);}
   if(s.protocol){pConds.push('protocol=?');pBinds.push(s.protocol);}
   const p=s.protocol&&!['mtproto','webproxy','socks5','socks4','http','https'].includes(s.protocol)
    ?null:await env.DB.prepare(`SELECT protocol,country,score FROM proxies
     WHERE ${pConds.join(' AND ')} ORDER BY score DESC LIMIT 1`)
     .bind(...pBinds).first<{protocol:string;country:string|null;score:number}>();
   const hit=c??p;if(!hit)continue;
   const label=('type' in hit?hit.type:hit.protocol).toUpperCase();
   const ok=await tg.send(s.telegram_id,
    `🔔 کانفیگ/پروکسی سالم جدید رسید: <b>${esc(label)}</b>${hit.country?' | '+esc(hit.country):''} | امتیاز ${Math.round(hit.score)}/۱۰۰\nبرای گرفتنش /start را بزن. (حداکثر روزی یک هشدار؛ خاموش: /alerts off)`)
    .then(()=>true).catch(()=>false);
   if(ok){sent++;await env.DB.prepare(`UPDATE alert_subs SET last_sent_at=?
     WHERE telegram_id=? AND country=? AND protocol=?`)
     .bind(now,s.telegram_id,s.country,s.protocol).run();}}
 }catch(e){console.error('alerts failed',e instanceof Error?e.message:String(e));}
 return sent;}

// --- Referral ---
export async function ensureReferralCode(env:Env,userId:number):Promise<string>{
 const row=await env.DB.prepare('SELECT referral_code FROM users WHERE telegram_id=?')
  .bind(userId).first<{referral_code:string|null}>();
 if(row?.referral_code)return row.referral_code;
 const code='r'+crypto.randomUUID().replace(/-/g,'').slice(0,10);
 await env.DB.prepare('UPDATE users SET referral_code=? WHERE telegram_id=?')
  .bind(code,userId).run();
 return code;}
export async function registerReferral(env:Env,invitee:UserRow,code:string):Promise<boolean>{
 if(!/^r[a-f0-9]{10}$/.test(code))return false;
 const inviter=await env.DB.prepare('SELECT telegram_id FROM users WHERE referral_code=?')
  .bind(code).first<{telegram_id:number}>();
 if(!inviter||inviter.telegram_id===invitee.telegram_id)return false;
 const deliveries=await env.DB.prepare(`SELECT (SELECT COUNT(*) FROM proxy_deliveries WHERE telegram_id=?)
  +(SELECT COUNT(*) FROM config_deliveries WHERE telegram_id=?) n`)
  .bind(invitee.telegram_id,invitee.telegram_id).first<{n:number}>();
 if((deliveries?.n??0)>0)return false; // only brand-new users count
 const r=await env.DB.prepare(`INSERT OR IGNORE INTO referrals(invitee_id,inviter_id,created_at)
  VALUES(?,?,?)`).bind(invitee.telegram_id,inviter.telegram_id,nowSec()).run();
 return !!r.meta.changes;}
export async function notifyReferralRewards(env:Env,tg:Telegram):Promise<void>{
 try{
  const rows=await env.DB.prepare(`SELECT invitee_id,inviter_id FROM referrals
   WHERE rewarded_at IS NOT NULL AND notified=0 LIMIT 20`)
   .all<{invitee_id:number;inviter_id:number}>();
  for(const r of rows.results??[]){
   const ok=await tg.send(r.inviter_id,
    '🎉 دوستت اولین پروکسی رایگانش را گرفت؛ زمان انتظارت ۱۰ دقیقه کمتر شد (حداقل ۵ دقیقه). /invite')
    .then(()=>true).catch(()=>false);
   if(ok)await env.DB.prepare('UPDATE referrals SET notified=1 WHERE invitee_id=?')
    .bind(r.invitee_id).run();}
 }catch{/* pre-migration */}}

// --- GitHub discovery of WEB/WireGuard feeds (admin approval required) ---
export function discoveryTrust(stars:number,pushedAt:number,now=nowSec()):number{
 const ageDays=Math.max(0,(now-pushedAt)/86400);
 return Math.max(5,Math.min(60,20+Math.min(25,Math.log10(stars+1)*10)
  +(ageDays<2?15:ageDays<14?8:ageDays<60?0:-15)));}
export async function discoverSources(env:Env):Promise<number>{
 const now=nowSec();
 const last=await env.DB.prepare("SELECT value FROM app_settings WHERE key='last_discovery_at'")
  .first<{value:string}>().catch(()=>null);
 if(last&&now-Number(last.value)<7*86400)return 0;
 await env.DB.prepare(`INSERT INTO app_settings(key,value) VALUES('last_discovery_at',?)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(String(now)).run();
 const queries:[string,string,string][]=[
  ['telegram webproxy proxy list','webproxy_txt','webproxy'],
  ['wireguard free configs list','v2ray_txt','wireguard']];
 let added=0;
 for(const [q,format,proto] of queries){
  try{
   const r=await fetch('https://api.github.com/search/repositories?q='+
    encodeURIComponent(q)+'&sort=updated&order=desc&per_page=10',
    {signal:AbortSignal.timeout(15000),headers:{'user-agent':'LiloProxyBot/3.0',
     accept:'application/vnd.github+json'}});
   if(!r.ok)continue;
   const j=await r.json() as {items?:{full_name:string;html_url:string;
    stargazers_count:number;pushed_at:string;default_branch:string}[]};
   for(const repo of j.items??[]){
    const pushed=Math.floor(Date.parse(repo.pushed_at)/1000)||now;
    if(now-pushed>90*86400)continue;
    const url=`https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/README.md`;
    const known=await env.DB.prepare(`SELECT 1 x FROM proxy_sources WHERE attribution LIKE ?
      UNION SELECT 1 FROM discovered_sources WHERE url=?`)
      .bind('%'+repo.full_name+'%',url).first();
    if(known)continue;
    const ins=await env.DB.prepare(`INSERT OR IGNORE INTO discovered_sources
     (name,url,format,default_protocol,trust,stars,pushed_at,created_at)
     VALUES(?,?,?,?,?,?,?,?)`)
     .bind(repo.full_name.slice(0,80),url,format,proto,
      Math.round(discoveryTrust(repo.stargazers_count,pushed,now)),
      repo.stargazers_count,pushed,now).run();
    if(ins.meta.changes)added++;}
  }catch(e){console.error('discovery failed',e instanceof Error?e.message:String(e));}}
 return added;}

// --- Uptime snapshots + channel best-of-day ---
export async function snapshotUptime(env:Env):Promise<void>{
 const now=nowSec();const hour=Math.floor(now/3600)*3600;
 const s=await proxyStats(env);const cs=await configStats(env);
 await env.DB.prepare(`INSERT OR REPLACE INTO uptime_snapshots
  (ts,deliverable,healthy_configs,total_proxies,sources_enabled) VALUES(?,?,?,?,?)`)
  .bind(hour,s.deliverable,cs.byType.reduce((a,b)=>a+b.healthy,0),s.total,s.sources).run();
 await env.DB.prepare('DELETE FROM uptime_snapshots WHERE ts<?')
  .bind(now-30*86400).run().catch(()=>undefined);}
export async function uptimeSparkline(env:Env):Promise<string>{
 const r=await env.DB.prepare(`SELECT deliverable FROM uptime_snapshots
  ORDER BY ts DESC LIMIT 24`).all<{deliverable:number}>().catch(()=>({results:[]}));
 return sparkline((r.results??[]).map(x=>x.deliverable).reverse());}
export async function maybePostBestOfDay(env:Env,tg:Telegram):Promise<boolean>{
 try{
  const ch=await env.DB.prepare("SELECT value FROM app_settings WHERE key='channel_id'")
   .first<{value:string}>().catch(()=>null);
  if(!ch?.value)return false;
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Tehran'});
  const last=await env.DB.prepare("SELECT value FROM app_settings WHERE key='channel_last_post'")
   .first<{value:string}>().catch(()=>null);
  if(last?.value===today)return false;
  const s=await proxyStats(env);const cs=await configStats(env);
  const top=await queryProxies(env,{protocol:'mtproto',limit:1});
  const p=top[0];
  const text=`🌍 <b>Lilo Proxy — بهترین‌های امروز</b>\n`+
   `🔌 پروکسی سالم آماده: ${s.deliverable} | کانفیگ سالم: ${cs.byType.reduce((a,b)=>a+b.healthy,0)} | منبع فعال: ${s.sources}\n`+
   (p?`✈️ سریع‌ترین MTProto امروز: ${esc(p.country_name??p.country??'')} | امتیاز ${Math.round(p.score)}/۱۰۰\n`:'')+
   `دریافت رایگان: @${env.BOT_USERNAME??'LiloProxyBot'}`;
  const chatId=/^-?\d+$/.test(ch.value)?Number(ch.value):ch.value;
  await tg.call('sendMessage',{chat_id:chatId,text,parse_mode:'HTML',
   disable_web_page_preview:true});
  await env.DB.prepare(`INSERT INTO app_settings(key,value) VALUES('channel_last_post',?)
   ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(today).run();
  return true;
 }catch(e){console.error('channel post failed',e instanceof Error?e.message:String(e));return false;}}
export { isFreeProfile };
