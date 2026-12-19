// Proxy store: source refresh/ingest, ranked delivery, favorites, reports, alerts, health.
import type { Env, UserRow } from './types';
import { parseByFormat, dedupeParsed, dedupeKey, scoreProxy, isExpired,
 type ParsedProxy, type Protocol, isSafeSourceUrl } from './proxies';
import { nowSec, isFreeProfile } from './utils';
import { claimCooldown, consumeCooldown, releaseCooldown } from './cooldown';
import { isConfigFormat, parseConfigByFormat, ingestConfigs, expireConfigs } from './configstore';
import { relayFetch } from './relay';
import { cachedJson } from './db';
import { checkProxy, recordCheck, recordChecks, isDeliverable, needsRecheck, type CheckerDeps, type CheckResult } from './healthcheck';
import { freshPool, filterPoolProxies, poolProxyStats } from './pool';

export interface SourceRow{id:number;name:string;url:string;format:string;default_protocol:string;
 license:string;attribution:string;trust_tier:number;verified:number;
 refresh_interval_min:number;enabled:number;last_fetched_at:number|null;last_status:string|null;
 last_count:number;last_error:string|null;etag:string|null;last_modified:string|null;
 consecutive_failures:number;next_fetch_at:number|null;}
export interface ProxyRow{id:number;protocol:Protocol;host:string;port:number;secret:string|null;
 secret_kind:string|null;country:string|null;country_name:string|null;city:string|null;
 asn:string|null;anonymity:string|null;latency_ms:number|null;uptime_pct:number|null;
 health:string;score:number;source_ids:string;first_seen_at:number;last_seen_at:number;
 last_checked_at:number|null;check_failures:number;report_count:number;expires_at:number;active:number;
 health_method:string|null;last_health_at:number|null;consecutive_success:number;
 consecutive_failures:number;uptime_score:number;}
export function rotateDaily<T>(list:T[],now=nowSec()):T[]{
 if(list.length<=2500)return list;
 const start=(Math.floor(now/86400)*2500)%list.length;
 return[...list.slice(start),...list.slice(0,start)];}
export async function listSources(env:Env,onlyEnabled=false):Promise<SourceRow[]>{
 const r=await env.DB.prepare(`SELECT * FROM proxy_sources ${onlyEnabled?'WHERE enabled=1':''} ORDER BY trust_tier DESC`)
  .all<SourceRow>();return r.results??[];}
export interface FetchResult{status:number;text:string;etag:string|null;lastModified:string|null;}
export async function fetchSourceConditional(source:SourceRow,fetchFn:typeof fetch,
 maxBytes=3_000_000,timeoutMs=60000):Promise<FetchResult>{
 if(!isSafeSourceUrl(source.url))throw new Error('unsafe source URL');
 const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),timeoutMs);
 try{
  const headers:Record<string,string>={'user-agent':'LiloProxyBot/3.0 (+public proxy/config aggregator; conditional requests)'};
  if(source.etag)headers['if-none-match']=source.etag;
  if(source.last_modified)headers['if-modified-since']=source.last_modified;
  let url=source.url;let res:Response|null=null;
  for(let hop=0;hop<=3;hop++){
   if(!isSafeSourceUrl(url))throw new Error('unsafe redirect URL');
   res=await fetchFn(url,{signal:ctrl.signal,redirect:'manual',headers});
   if([301,302,303,307,308].includes(res.status)){
    const loc=res.headers.get('location');if(!loc)throw new Error('redirect without location');
    url=new URL(loc,url).href;continue;}
   break;}
  if(!res)throw new Error('fetch failed');
  const etag=res.headers.get('etag'),lastModified=res.headers.get('last-modified');
  if(res.status===304)return{status:304,text:'',etag,lastModified};
  if(!res.ok)throw new Error('HTTP '+res.status);
  const declared=Number(res.headers.get('content-length')??0);
  if(declared>maxBytes)throw new Error('source too large: '+declared);
  const text=await res.text();
  if(new TextEncoder().encode(text).length>maxBytes)throw new Error('source too large');
  return{status:res.status,text,etag,lastModified};
 }finally{clearTimeout(timer);}}
export interface RefreshResult{source:string;fetched:number;inserted:number;updated:number;error?:string;unchanged?:boolean;}
export async function refreshSource(env:Env,source:SourceRow,fetchFn:typeof fetch=relayFetch(env)):Promise<RefreshResult>{
 const now=nowSec();
 try{
  const fetched=await fetchSourceConditional(source,fetchFn);
  if(fetched.status===304){
   await env.DB.prepare(`UPDATE proxy_sources SET last_fetched_at=?,last_status='unchanged',
    last_error=NULL,consecutive_failures=0,next_fetch_at=NULL,enabled=1,trust_tier=MIN(95,trust_tier+1),
    etag=COALESCE(?,etag),last_modified=COALESCE(?,last_modified) WHERE id=?`)
    .bind(now,fetched.etag,fetched.lastModified,source.id).run();
   // A stable feed (304) still corroborates its rows: extend freshness so the
   // deliverable pool does not collapse just because the source stopped changing.
   // Indexed expression (migration 0010): rows whose only source is this one.
   // The old instr() membership test scanned both whole tables on every 304
   // and burned the D1 free-tier daily row-read budget.
   const member=`CAST(substr(source_ids,2,length(source_ids)-2) AS INTEGER)=?
     AND instr(source_ids,',')=0`;
   await env.DB.prepare(`UPDATE proxies SET last_seen_at=?,expires_at=?
     WHERE active=1 AND ${member}`).bind(now,now+48*3600,source.id).run();
   await env.DB.prepare(`UPDATE configs SET last_seen_at=?,expires_at=?
     WHERE active=1 AND ${member}`).bind(now,now+48*3600,source.id).run();
   return{source:source.name,fetched:source.last_count,inserted:0,updated:0,unchanged:true};}
  const text=fetched.text;
  if(text.trim().length<10&&source.last_count>20)throw new Error('empty feed (sanity check)');
  if(isConfigFormat(source.format)){
   const list=parseConfigByFormat(source.format,text);
   const r=await ingestConfigs(env,source.id,source.trust_tier,!!source.verified,list);
   await env.DB.prepare(`UPDATE proxy_sources SET last_fetched_at=?,last_status='ok',last_count=?,
    last_error=NULL,consecutive_failures=0,next_fetch_at=NULL,enabled=1,trust_tier=MIN(95,trust_tier+1),etag=?,last_modified=? WHERE id=?`)
    .bind(now,list.length,fetched.etag,fetched.lastModified,source.id).run();
   await env.DB.prepare('INSERT INTO proxy_refresh_log(source_id,fetched,inserted,updated,created_at) VALUES(?,?,?,?,?)')
    .bind(source.id,list.length,r.inserted,r.updated,now).run();
   return{source:source.name,fetched:list.length,inserted:r.inserted,updated:r.updated};}
  const parsed=dedupeParsed(parseByFormat(source.format,text,source.default_protocol as Protocol));
  const health=source.verified?'source_verified':'untested';
  const stmts:D1PreparedStatement[]=[];
  const cap=isFreeProfile(env)?120:2500;const rotated=rotateDaily(parsed);for(const p of rotated.slice(0,cap)){
   const key=await dedupeKey(p);
   const score=scoreProxy({trustTier:source.trust_tier,verified:!!source.verified,
    latencyMs:p.latencyMs,uptimePct:p.uptimePct,ageHours:0,protocol:p.protocol,port:p.port,
    secretKind:p.secretKind,failures:0,reports:0,health});
   stmts.push(env.DB.prepare(`INSERT INTO proxies(protocol,host,port,secret,secret_kind,dedupe_key,
    country,country_name,city,asn,anonymity,latency_ms,uptime_pct,health,score,source_ids,
    first_seen_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(dedupe_key) DO UPDATE SET last_seen_at=excluded.last_seen_at,
    expires_at=excluded.expires_at,score=excluded.score,
    country=COALESCE(excluded.country,country),country_name=COALESCE(excluded.country_name,country_name),
    city=COALESCE(excluded.city,city),asn=COALESCE(excluded.asn,asn),
    anonymity=COALESCE(excluded.anonymity,anonymity),
    latency_ms=COALESCE(excluded.latency_ms,latency_ms),uptime_pct=COALESCE(excluded.uptime_pct,uptime_pct),
    health=CASE WHEN health IN ('verified','tcp_reachable') THEN health
    WHEN health IN ('dead','quarantine') THEN 'untested' ELSE excluded.health END,
    source_ids=CASE WHEN instr(source_ids,','||?||',')>0 OR instr(source_ids,'['||?||']')>0
      OR instr(source_ids,'['||?||',')>0 OR instr(source_ids,','||?||']')>0
      THEN source_ids ELSE substr(source_ids,1,length(source_ids)-1)||','||?||']' END,
    active=1`)
    .bind(p.protocol,p.host,p.port,p.secret??null,p.secretKind??null,key,
     p.country??null,p.countryName??null,p.city??null,p.asn??null,p.anonymity??null,
     p.latencyMs??null,p.uptimePct??null,health,score,JSON.stringify([source.id]),now,now,now+48*3600,source.id,source.id,source.id,source.id,source.id));}
  const keys=await Promise.all(rotated.slice(0,cap).map(p=>dedupeKey(p)));
  let existingCount=0;
  for(let i=0;i<keys.length;i+=100){const chunk=keys.slice(i,i+100);
   const r=await env.DB.prepare(`SELECT COUNT(*) n FROM proxies WHERE dedupe_key IN (${chunk.map(()=>'?').join(',')})`)
    .bind(...chunk).first<{n:number}>();existingCount+=r?.n??0;}
  for(let i=0;i<stmts.length;i+=100)await env.DB.batch(stmts.slice(i,i+100));
  const inserted=Math.max(0,stmts.length-existingCount),updated=existingCount;
  await env.DB.prepare(`UPDATE proxy_sources SET last_fetched_at=?,last_status='ok',last_count=?,
   last_error=NULL,consecutive_failures=0,next_fetch_at=NULL,enabled=1,trust_tier=MIN(95,trust_tier+1),etag=?,last_modified=? WHERE id=?`)
   .bind(now,parsed.length,fetched.etag,fetched.lastModified,source.id).run();
  await env.DB.prepare('INSERT INTO proxy_refresh_log(source_id,fetched,inserted,updated,created_at) VALUES(?,?,?,?,?)')
   .bind(source.id,parsed.length,inserted,updated,now).run();
  return{source:source.name,fetched:parsed.length,inserted,updated};
 }catch(e){
  const msg=e instanceof Error?e.message:String(e);
  const failures=(source.consecutive_failures??0)+1;
  if(failures>=10)await env.DB.prepare('UPDATE proxy_sources SET enabled=0,trust_tier=MAX(10,trust_tier-10) WHERE id=?').bind(source.id).run();
  else await env.DB.prepare('UPDATE proxy_sources SET trust_tier=MAX(10,trust_tier-2) WHERE id=?').bind(source.id).run();
  const backoffMin=Math.min(240,5*Math.pow(2,Math.min(5,failures-1)));
  await env.DB.prepare(`UPDATE proxy_sources SET last_fetched_at=?,last_status='error',last_error=?,
   consecutive_failures=?,next_fetch_at=? WHERE id=?`)
   .bind(now,msg.slice(0,300),failures,now+backoffMin*60,source.id).run();
  await env.DB.prepare('INSERT INTO proxy_refresh_log(source_id,error,created_at) VALUES(?,?,?)')
   .bind(source.id,msg.slice(0,300),now).run();
  return{source:source.name,fetched:0,inserted:0,updated:0,error:msg};
 }}
export async function refreshDueSources(env:Env,force=false,fetchFn:typeof fetch=relayFetch(env)):Promise<RefreshResult[]>{
 const now=nowSec();
 const due=(await listSources(env,false)).filter(s=>s.enabled||(s.consecutive_failures>=10&&(!s.last_fetched_at||now-s.last_fetched_at>86400)))
  .sort((a,b)=>(a.last_fetched_at??0)-(b.last_fetched_at??0))
  .filter(s=>force||((!s.next_fetch_at||now>=s.next_fetch_at)&&
   (!s.last_fetched_at||now-s.last_fetched_at>=s.refresh_interval_min*60)))
  .slice(0,force?(isFreeProfile(env)?2:100):(isFreeProfile(env)?1:12));
 const out:RefreshResult[]=[];let idx=0;
 async function worker(){
  while(idx<due.length){const s=due[idx++]!;
   out.push(await refreshSource(env,s,fetchFn));}}
 await Promise.all(Array.from({length:isFreeProfile(env)?2:4},()=>worker()));
 await expireStale(env);await expireConfigs(env);
 return out;}
export async function expireStale(env:Env):Promise<number>{
 const now=nowSec();
 const r=await env.DB.prepare('UPDATE proxies SET active=0,health=? WHERE active=1 AND expires_at<?')
  .bind('dead',now).run();
 return r.meta.changes??0;}
export interface ProxyFilter{protocol?:string;country?:string;fakeTlsOnly?:boolean;
 minScore?:number;health?:string;limit?:number;random?:boolean;fastest?:boolean;
 includeUntestedForCheck?:boolean;id?:number;smart?:boolean;}
export async function queryProxies(env:Env,f:ProxyFilter={}):Promise<ProxyRow[]>{
 const pool=await freshPool(env);
 if(pool)return filterPoolProxies(pool,f);
 const now=nowSec();
 // STRICT healthy-only delivery: default query returns only verified/fresh-source
 // proxies. includeUntestedForCheck widens the candidate pool for recheck-on-delivery;
 // those candidates are sent ONLY if they pass the check at delivery time.
 const conds=['active=1','expires_at>?'];
 const binds:unknown[]=[now];
 if(f.includeUntestedForCheck){
  conds.push("health NOT IN ('dead','quarantine')");
 }else{
  conds.push("health IN ('verified','tcp_reachable','source_verified')");
  conds.push("(last_health_at>? OR (health='source_verified' AND last_seen_at>?))");
  binds.push(now-3600,now-1800);
 }
 if(f.id){conds.push('id=?');binds.push(f.id);}
 if(f.protocol){conds.push('protocol=?');binds.push(f.protocol);}
 if(f.country){conds.push('country=?');binds.push(f.country.toUpperCase());}
 if(f.fakeTlsOnly)conds.push("secret_kind='ee'");
 if(f.minScore!==undefined){conds.push('score>=?');binds.push(f.minScore);}
 if(f.health){conds.push('health=?');binds.push(f.health);}
 const order=f.random?'RANDOM()':f.fastest?'latency_ms IS NULL,latency_ms ASC,score DESC':'score DESC,last_seen_at DESC';
 const r=await env.DB.prepare(`SELECT * FROM proxies WHERE ${conds.join(' AND ')} ORDER BY ${order} LIMIT ?`)
  .bind(...binds,Math.min(200,Math.max(1,f.limit??10))).all<ProxyRow>();
 return r.results??[];}
export async function deliverProxies(env:Env,user:UserRow,f:ProxyFilter,count=1,deps:CheckerDeps={}):
 Promise<{ok:boolean;proxies:ProxyRow[];error?:string;replacement?:boolean;deliveryIds?:number[]}>{
 deps={fetchFn:relayFetch(env),relayUrl:env.FETCH_RELAY_URL,relaySecret:env.FETCH_RELAY_SECRET,...deps};
 const cd=await claimCooldown(env,user);
 if(!cd.allowed)return{ok:false,proxies:[],error:cd.error};
 try{
  const recent=await (async()=>{try{return await env.DB.prepare(
   `SELECT proxy_id FROM proxy_deliveries WHERE telegram_id=? ORDER BY id DESC LIMIT 20`)
   .bind(user.telegram_id).all<{proxy_id:number}>();}
   catch{return{results:[] as {proxy_id:number}[]};}})();
  const recentIds=new Set((recent.results??[]).map(r=>r.proxy_id));
  const pool=await queryProxies(env,{...f,includeUntestedForCheck:true,limit:50});
  // Prefer fresh hosts and avoid repeating the user's recent deliveries;
  // fall back to repeats only if the pool is otherwise empty.
  const fresh=pool.filter(p=>!recentIds.has(p.id));
  const candidates=[...(fresh.length?fresh:pool)].sort((a,b)=>
   (b.score+(f.random?Math.random()*20:0))-(a.score+(f.random?Math.random()*20:0)));
  const accepted:ProxyRow[]=[];const usedHosts=new Set<string>();let checks=0;
  for(const cand of candidates){
   if(accepted.length>=count)break;
   if(usedHosts.has(cand.host)&&candidates.length>count)continue;
   const freshVerified=isDeliverable(cand)&&!needsRecheck(cand);
   if(!freshVerified){
    if(checks>=6)continue;
    checks++;
    const r=await checkProxy(cand,deps);
    await recordCheck(env,cand,r).catch(()=>undefined);
    if(!r.ok)continue;
    accepted.push({...cand,health:'verified',health_method:r.method,last_health_at:nowSec(),latency_ms:r.latencyMs});
   }else accepted.push(cand);
   usedHosts.add(cand.host);
  }
  if(!accepted.length){await releaseCooldown(env,user,cd.token);
   return{ok:false,proxies:[],error:'در این لحظه پروکسی سالمِ بررسی‌شده‌ای با این فیلتر نیست؛ چند دقیقه دیگر دوباره امتحان کن (زمان انتظارت مصرف نشد)'};}
  const deliveryIds:number[]=[];
  for(const p of accepted){
   await snapshotProxy(env,p).catch(()=>undefined);
   const ins=await (async()=>{try{return await env.DB.prepare(
    'INSERT INTO proxy_deliveries(telegram_id,proxy_id,cost,created_at) VALUES(?,?,0,?) RETURNING id')
    .bind(user.telegram_id,p.id,nowSec()).first<{id:number}>();}catch{return null;}})();
   if(ins)deliveryIds.push(ins.id);}
  await consumeCooldown(env,user,'proxy:'+(f.protocol??'any'),accepted[0]!.id,cd.replacement,cd.token);
  return{ok:true,proxies:accepted,replacement:cd.replacement,deliveryIds};
 }catch(e){await releaseCooldown(env,user,cd.token);throw e;}}
export async function reportDead(env:Env,userId:number,proxyId:number):Promise<{ok:boolean;reports:number;deactivated:boolean}>{
 const exists=await env.DB.prepare('SELECT id FROM proxies WHERE id=?').bind(proxyId).first();
 if(!exists)return{ok:false,reports:0,deactivated:false};
 const ins=await env.DB.prepare("INSERT OR IGNORE INTO proxy_reports(telegram_id,proxy_id,reason,created_at) VALUES(?,?,'dead',?)")
  .bind(userId,proxyId,nowSec()).run();
 if(!ins.meta.changes){
  const r=await env.DB.prepare('SELECT report_count FROM proxies WHERE id=?').bind(proxyId).first<{report_count:number}>();
  return{ok:false,reports:r?.report_count??0,deactivated:false};}
 await env.DB.prepare("UPDATE proxies SET report_count=report_count+1,score=MAX(0,score-5) WHERE id=?").bind(proxyId).run();
 const r=await env.DB.prepare('SELECT report_count FROM proxies WHERE id=?').bind(proxyId).first<{report_count:number}>();
 const reports=r?.report_count??0;let deactivated=false;
 if(reports>=2){
  await env.DB.prepare("UPDATE proxies SET active=0,health='dead' WHERE id=?").bind(proxyId).run();
  deactivated=true;}
 return{ok:true,reports,deactivated};}
export async function healthCheckBatch(env:Env,limit=10,deps:CheckerDeps={}){
 deps={fetchFn:relayFetch(env),relayUrl:env.FETCH_RELAY_URL,relaySecret:env.FETCH_RELAY_SECRET,...deps};
 const lim=Math.min(60,limit);const picked:ProxyRow[]=[];
 for(const h of ['source_verified','untested','verified','tcp_reachable']){
  if(picked.length>=lim)break;
  const r=await env.DB.prepare(`SELECT * FROM proxies WHERE active=1 AND health=? AND expires_at>?
   ORDER BY score DESC,last_checked_at ASC LIMIT ?`)
   .bind(h,nowSec(),lim-picked.length).all<ProxyRow>();
  picked.push(...(r.results??[]));}
 const rows={results:picked};
 let up=0,down=0,unknown=0;const list=rows.results??[];let idx=0;
 const pairs:{p:ProxyRow;r:CheckResult}[]=[];
 async function w(){while(idx<list.length){const p=list[idx++]!;
  const r=await checkProxy(p,deps);pairs.push({p,r});
  if(r.ok)up++;else if(r.unknown)unknown++;else down++;}}
 await Promise.all(Array.from({length:isFreeProfile(env)?6:10},()=>w()));
 await recordChecks(env,pairs);
 return{checked:(rows.results??[]).length,up,down,unknown};}
export async function snapshotProxy(env:Env,p:ProxyRow):Promise<void>{
 await env.DB.prepare(`INSERT INTO proxies(id,protocol,host,port,secret,secret_kind,dedupe_key,
  country,country_name,city,asn,anonymity,latency_ms,uptime_pct,health,score,source_ids,
  first_seen_at,last_seen_at,expires_at,health_method,last_health_at,active)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)
  ON CONFLICT(id) DO UPDATE SET last_seen_at=excluded.last_seen_at,
  expires_at=excluded.expires_at,health=excluded.health,score=excluded.score,
  health_method=excluded.health_method,last_health_at=excluded.last_health_at,active=1`)
  .bind(p.id,p.protocol,p.host,p.port,p.secret,p.secret_kind,'pool:'+p.id,
   p.country,p.country_name,p.city,p.asn,p.anonymity,p.latency_ms,p.uptime_pct,
   p.health,p.score,'["github-pool"]',p.first_seen_at,p.last_seen_at,
   Math.max(p.expires_at,nowSec()+48*3600),p.health_method,p.last_health_at).run();}
export async function proxyStats(env:Env){
 const pool=await freshPool(env);
 if(pool){const st=poolProxyStats(pool);
  const d=await (async()=>{try{return await env.DB.prepare(
   'SELECT COUNT(*) n FROM proxy_deliveries').first<{n:number}>();}
   catch{return null;}})();
  return{...st,deliveries:d?.n??0};}
 return cachedJson(env,'stats_proxy_cache',isFreeProfile(env)?3600:300,async()=>{
 const now=nowSec();
 const grouped=await env.DB.prepare(`SELECT protocol,health,secret_kind,COUNT(*) n,
   SUM(CASE WHEN health IN ('verified','tcp_reachable','source_verified')
    AND (last_health_at>? OR (health='source_verified' AND last_seen_at>?))
    THEN 1 ELSE 0 END) deliverable
  FROM proxies WHERE active=1 AND expires_at>?
  GROUP BY protocol,health,secret_kind`).bind(now-3600,now-1800,now)
  .all<{protocol:string;health:string;secret_kind:string|null;n:number;deliverable:number}>();
 const byProtocol=new Map<string,number>(),byHealth=new Map<string,number>();
 let total=0,fakeTls=0,deliverable=0;
 for(const r of grouped.results??[]){
  total+=r.n;deliverable+=r.deliverable??0;
  if(r.secret_kind==='ee')fakeTls+=r.n;
  byProtocol.set(r.protocol,(byProtocol.get(r.protocol)??0)+r.n);
  byHealth.set(r.health,(byHealth.get(r.health)??0)+r.n);}
 const [deliveries,sources]=await Promise.all([
  env.DB.prepare('SELECT COUNT(*) n FROM proxy_deliveries').first<{n:number}>(),
  env.DB.prepare('SELECT COUNT(*) n FROM proxy_sources WHERE enabled=1').first<{n:number}>()]);
 return{total,fakeTls,deliveries:deliveries?.n??0,sources:sources?.n??0,deliverable,
  byProtocol:[...byProtocol].map(([protocol,n])=>({protocol,n})),
  byHealth:[...byHealth].map(([health,n])=>({health,n}))};});}
export { isExpired };
export type { ParsedProxy };
