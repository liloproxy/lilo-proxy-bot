// Config store: VPNGate/SSTP/OpenVPN/WireGuard/V2Ray ingest, health, delivery.
import type { Env, UserRow } from './types';
import { nowSec, isFreeProfile } from './utils';
import { workersSocketFactory } from './healthcheck';
import { claimCooldown, consumeCooldown, releaseCooldown } from './cooldown';
import { cachedJson } from './db';
import { freshPool, filterPoolConfigs, poolConfigStats } from './pool';
import { parseVpngateCsv, vpngateToConfigs, parseWireguardYaml, parseV2rayText,
 dedupeConfigs, type ParsedConfig, type ConfigType } from './configs';

export interface ConfigRow{id:number;type:string;host:string;port:number;transport:string|null;
 uri:string|null;config_text:string|null;country:string|null;country_name:string|null;
 score:number;health:string;health_method:string|null;last_health_at:number|null;
 latency_ms:number|null;source_ids:string;meta:string|null;last_seen_at:number;
 expires_at:number;active:number;consecutive_failures:number;report_count:number;first_seen_at?:number;}
export function parseConfigByFormat(format:string,text:string):ParsedConfig[]{
 switch(format){
  case 'vpngate_csv':return dedupeConfigs(parseVpngateCsv(text).flatMap(vpngateToConfigs));
  case 'wireguard_yaml':return dedupeConfigs(parseWireguardYaml(text));
  case 'v2ray_txt':return dedupeConfigs(parseV2rayText(text));
  default:throw new Error('unknown config format: '+format);}}
export const isConfigFormat=(f:string)=>['vpngate_csv','wireguard_yaml','v2ray_txt'].includes(f);

async function sha(s:string):Promise<string>{
 const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
 return[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,24);}
export async function ingestConfigs(env:Env,sourceId:number,trustTier:number,verified:boolean,
 list:ParsedConfig[]):Promise<{inserted:number;updated:number}>{
 const now=nowSec();const health=verified?'source_verified':'untested';
 const stmts:D1PreparedStatement[]=[];
 const rotated=list.length<=2000?list:[...list.slice((Math.floor(now/86400)*2000)%list.length),...list.slice(0,(Math.floor(now/86400)*2000)%list.length)];
 for(const c of rotated.slice(0,isFreeProfile(env)?120:2000)){
  const key=await sha(`${c.type}|${c.host}|${c.port}|${c.uri??c.configText??''}`);
  const score=Math.min(100,trustTier*0.7+(verified?20:0)+(c.latencyMs?Math.max(0,10-c.latencyMs/50):0));
  stmts.push(env.DB.prepare(`INSERT INTO configs(type,host,port,transport,uri,config_text,country,
   country_name,score,health,latency_ms,source_ids,dedupe_key,meta,first_seen_at,last_seen_at,expires_at)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
   ON CONFLICT(dedupe_key) DO UPDATE SET last_seen_at=excluded.last_seen_at,
   expires_at=excluded.expires_at,score=excluded.score,
   country=COALESCE(excluded.country,country),country_name=COALESCE(excluded.country_name,country_name),
   latency_ms=COALESCE(excluded.latency_ms,latency_ms),meta=COALESCE(excluded.meta,meta),
   health=CASE WHEN health='verified' THEN health
    WHEN health IN ('dead','quarantine') THEN 'untested' ELSE excluded.health END,
    source_ids=CASE WHEN instr(source_ids,','||?||',')>0 OR instr(source_ids,'['||?||']')>0
      OR instr(source_ids,'['||?||',')>0 OR instr(source_ids,','||?||']')>0
      THEN source_ids ELSE substr(source_ids,1,length(source_ids)-1)||','||?||']' END,
    active=1`)
   .bind(c.type,c.host,c.port,c.transport??null,c.uri??null,c.configText??null,c.country??null,
    c.countryName??null,score,health,c.latencyMs??null,JSON.stringify([sourceId]),key,
    c.meta?JSON.stringify(c.meta):null,now,now,now+48*3600,sourceId,sourceId,sourceId,sourceId,sourceId));}
 for(let i=0;i<stmts.length;i+=100)await env.DB.batch(stmts.slice(i,i+100));
 return{inserted:stmts.length,updated:0};}

// Health: TCP/TLS reachability of endpoint via relay /check (protocol 'config'),
// UDP types (WireGuard/Hysteria/TUIC) labeled source-verified only — silent protocols.
const UDP_TYPES=new Set(['wireguard','hysteria2','hysteria','tuic','juicity','l2tp']);
export async function checkConfig(env:Env,c:ConfigRow):Promise<{ok:boolean;method:string;latencyMs:number;reason?:string;unknown?:boolean}>{
 if(UDP_TYPES.has(c.type)){
  const fresh=c.health==='source_verified'&&nowSec()-c.last_seen_at<=3600;
  return{ok:fresh,method:'udp-source-verified',latencyMs:c.latency_ms??0,
   reason:fresh?'UDP silent protocol; fresh source verification':'no fresh source verification'};}
 if(c.type==='openvpn'||c.type==='vpngate'){
  if((c.transport??'udp')==='udp'){
   const fresh=c.health==='source_verified'&&nowSec()-c.last_seen_at<=3600;
   return{ok:fresh,method:'openvpn-udp-source',latencyMs:c.latency_ms??0,
    reason:fresh?'OpenVPN UDP; fresh VPNGate score/freshness':'stale'};}}
 if(env.FETCH_RELAY_URL){
  try{
   const r=await fetch(env.FETCH_RELAY_URL.replace(/\/$/,'')+'/check',{method:'POST',signal:AbortSignal.timeout(15000),
    headers:{'content-type':'application/json',...(env.FETCH_RELAY_SECRET?{'x-lilo-relay-secret':env.FETCH_RELAY_SECRET}:{})},
    body:JSON.stringify({protocol:'config',host:c.host,port:c.port})});
   const j=await r.json() as {ok:boolean;method?:string;latencyMs?:number;reason?:string;unknown?:boolean};
   return{ok:!!j.ok,method:j.method??'tcp-tls',latencyMs:j.latencyMs??0,reason:j.reason,unknown:!!j.unknown};
  }catch(e){return{ok:false,method:'tcp-tls',latencyMs:0,reason:String(e),unknown:true};}}
 // Cloudflare (no relay): raw TCP connect via cloudflare:sockets. Proves the
 // endpoint accepts TCP; not a full protocol handshake, labeled honestly.
 // UDP types above stay source-verified (Workers has no UDP sockets).
 const started=Date.now();
 try{const s=await Promise.race([workersSocketFactory(c.host,c.port),
   new Promise<never>((_,rej)=>setTimeout(()=>rej(new Error('connect timeout')),5000))]);
  await s.close().catch(()=>undefined);
  return{ok:true,method:'tcp-connect',latencyMs:Date.now()-started};
 }catch(e){return{ok:false,method:'tcp-connect',latencyMs:Date.now()-started,
  reason:e instanceof Error?e.message:String(e)};}}
type CfgCheck={ok:boolean;method:string;latencyMs:number;reason?:string;unknown?:boolean};
export function configCheckStatements(env:Env,c:ConfigRow,r:CfgCheck):D1PreparedStatement[]{
 const now=nowSec();const out:D1PreparedStatement[]=[];
 if(r.unknown){out.push(env.DB.prepare('INSERT INTO config_checks(config_id,method,ok,latency_ms,reason,checked_at) VALUES(?,?,?,?,?,?)')
  .bind(c.id,r.method,0,r.latencyMs,r.reason??null,now));
  out.push(env.DB.prepare('UPDATE configs SET last_checked_at=? WHERE id=?').bind(now,c.id));return out;}
 out.push(env.DB.prepare('INSERT INTO config_checks(config_id,method,ok,latency_ms,reason,checked_at) VALUES(?,?,?,?,?,?)')
  .bind(c.id,r.method,r.ok?1:0,r.latencyMs,r.reason??null,now));
 if(r.ok)out.push(env.DB.prepare(`UPDATE configs SET health=?,health_method=?,last_health_at=?,
   last_checked_at=?,latency_ms=?,consecutive_success=consecutive_success+1,consecutive_failures=0,
   score=MIN(100,score+2),active=1 WHERE id=?`).bind(r.method.includes('source')?'source_verified':'verified',r.method,r.method.includes('source')?c.last_health_at:now,now,r.latencyMs,c.id));
 else{const f=(c.consecutive_failures??0)+1;
  out.push(env.DB.prepare(`UPDATE configs SET health_method=?,last_checked_at=?,check_failures=check_failures+1,
   consecutive_failures=?,consecutive_success=0,score=MAX(0,score-10),health=?,active=? WHERE id=?`)
   .bind(r.method,now,f,f>=2?'dead':'quarantine',f>=2?0:1,c.id));}
 return out;}
export async function recordConfigCheck(env:Env,c:ConfigRow,r:CfgCheck){
 await env.DB.batch(configCheckStatements(env,c,r));}
export async function recordConfigChecks(env:Env,pairs:{c:ConfigRow;r:CfgCheck}[]){
 const stmts=pairs.flatMap(({c,r})=>configCheckStatements(env,c,r));
 for(let i=0;i<stmts.length;i+=100)await env.DB.batch(stmts.slice(i,i+100));}

export interface ConfigFilter{type?:string;types?:string[];country?:string;fastest?:boolean;limit?:number;newest?:boolean;healthyOnly?:boolean;port?:number;id?:number;}
export async function queryConfigs(env:Env,f:ConfigFilter={}):Promise<ConfigRow[]>{
 const pool=await freshPool(env);
 if(pool)return filterPoolConfigs(pool,f);
 const now=nowSec();const conds=['active=1','expires_at>?',"health NOT IN ('dead','quarantine')"];
 if(f.healthyOnly){conds.push("health IN ('verified','source_verified')");
  conds.push("(last_health_at>? OR (health='source_verified' AND last_seen_at>?))");}
 const binds:unknown[]=[now];
 if(f.healthyOnly)binds.push(now-3600,now-1800);
 if(f.id){conds.push('id=?');binds.push(f.id);}
 if(f.type){conds.push('type=?');binds.push(f.type);}
 if(f.types?.length){conds.push(`type IN (${f.types.map(()=>'?').join(',')})`);binds.push(...f.types);}
 if(f.country){conds.push('country=?');binds.push(f.country.toUpperCase());}
 if(f.port){conds.push('port=?');binds.push(f.port);}
 const order=f.newest?'last_seen_at DESC,score DESC':f.fastest?'latency_ms IS NULL,latency_ms ASC,score DESC':'score DESC,last_seen_at DESC';
 const r=await env.DB.prepare(`SELECT * FROM configs WHERE ${conds.join(' AND ')} ORDER BY ${order} LIMIT ?`)
  .bind(...binds,Math.min(50,f.limit??10)).all<ConfigRow>();
 return r.results??[];}
export async function deliverConfig(env:Env,user:UserRow,f:ConfigFilter):
 Promise<{ok:boolean;config?:ConfigRow;error?:string;replacement?:boolean;deliveryId?:number}>{
 const cd=await claimCooldown(env,user);
 if(!cd.allowed)return{ok:false,error:cd.error};
 try{
  const recent=await (async()=>{try{return await env.DB.prepare(
   `SELECT config_id FROM config_deliveries WHERE telegram_id=? ORDER BY id DESC LIMIT 20`)
   .bind(user.telegram_id).all<{config_id:number}>();}
   catch{return{results:[] as {config_id:number}[]};}})();
  const recentIds=new Set((recent.results??[]).map(r=>r.config_id));
  const pool=await queryConfigs(env,{...f,limit:50});
  const freshPool=pool.filter(c=>!recentIds.has(c.id));
  const candidates=freshPool.length?freshPool:pool;
  let checks=0;
  for(const cand of candidates){
   const fresh=(cand.last_health_at&&nowSec()-cand.last_health_at<=3600)||
    (cand.health==='source_verified'&&nowSec()-cand.last_seen_at<=1800&&UDP_TYPES.has(cand.type));
   if(!fresh){
    if(checks>=6)continue;checks++;
    const r=await checkConfig(env,cand);
    await recordConfigCheck(env,cand,r).catch(()=>undefined);
    if(!r.ok)continue;
    cand.health='verified';cand.health_method=r.method;cand.last_health_at=nowSec();
    if(r.latencyMs)cand.latency_ms=r.latencyMs;}
   await snapshotConfig(env,cand).catch(()=>undefined);
   const ins=await (async()=>{try{return await env.DB.prepare(
    'INSERT INTO config_deliveries(telegram_id,config_id,created_at) VALUES(?,?,?) RETURNING id')
    .bind(user.telegram_id,cand.id,nowSec()).first<{id:number}>();}catch{return null;}})();
   await consumeCooldown(env,user,'config:'+cand.type,cand.id,cd.replacement,cd.token);
   return{ok:true,config:cand,replacement:cd.replacement,deliveryId:ins?.id};}
  await releaseCooldown(env,user,cd.token);
  return{ok:false,error:'در این لحظه کانفیگ سالمِ بررسی‌شده‌ای با این فیلتر نیست؛ چند دقیقه دیگر دوباره امتحان کن (زمان انتظارت مصرف نشد)'};
 }catch(e){await releaseCooldown(env,user,cd.token);throw e;}}
export async function reportConfigDead(env:Env,userId:number,id:number){
 const exists=await env.DB.prepare('SELECT id FROM configs WHERE id=?').bind(id).first();
 if(!exists)return{ok:false,reports:0,deactivated:false};
 const ins=await env.DB.prepare('INSERT OR IGNORE INTO config_reports(telegram_id,config_id,created_at) VALUES(?,?,?)')
  .bind(userId,id,nowSec()).run();
 if(!ins.meta.changes)return{ok:false,reports:0,deactivated:false};
 await env.DB.prepare("UPDATE configs SET report_count=report_count+1,score=MAX(0,score-5) WHERE id=?").bind(id).run();
 const r=await env.DB.prepare('SELECT report_count FROM configs WHERE id=?').bind(id).first<{report_count:number}>();
 const reports=r?.report_count??0;let deactivated=false;
 if(reports>=2){await env.DB.prepare("UPDATE configs SET active=0,health='dead' WHERE id=?").bind(id).run();deactivated=true;}
 return{ok:true,reports,deactivated};}
export async function configHealthBatch(env:Env,limit=15){
 const lim=Math.min(60,limit);const picked:ConfigRow[]=[];
 for(const h of ['source_verified','untested','verified']){
  if(picked.length>=lim)break;
  const r=await env.DB.prepare(`SELECT * FROM configs WHERE active=1 AND health=? AND expires_at>?
   ORDER BY score DESC,last_checked_at ASC LIMIT ?`)
   .bind(h,nowSec(),lim-picked.length).all<ConfigRow>();
  picked.push(...(r.results??[]));}
 const rows={results:picked};
 let up=0,down=0,unknown=0;const list=rows.results??[];let idx=0;
 const pairs:{c:ConfigRow;r:CfgCheck}[]=[];
 async function w(){while(idx<list.length){const c=list[idx++]!;
  const r=await checkConfig(env,c);pairs.push({c,r});
  if(r.ok)up++;else if(r.unknown)unknown++;else down++;}}
 await Promise.all(Array.from({length:isFreeProfile(env)?6:10},()=>w()));
 await recordConfigChecks(env,pairs);
 return{checked:(rows.results??[]).length,up,down,unknown};}
export async function snapshotConfig(env:Env,c:ConfigRow):Promise<void>{
 await env.DB.prepare(`INSERT INTO configs(id,type,host,port,transport,uri,config_text,country,
  country_name,score,health,health_method,last_health_at,latency_ms,source_ids,dedupe_key,meta,
  first_seen_at,last_seen_at,expires_at,active)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)
  ON CONFLICT(id) DO UPDATE SET last_seen_at=excluded.last_seen_at,
  expires_at=excluded.expires_at,health=excluded.health,score=excluded.score,
  health_method=excluded.health_method,last_health_at=excluded.last_health_at,active=1`)
  .bind(c.id,c.type,c.host,c.port,c.transport,c.uri,c.config_text,c.country,
   c.country_name,c.score,c.health,c.health_method,c.last_health_at,c.latency_ms,
   '["github-pool"]','pool:'+c.id,c.meta,c.last_seen_at,c.last_seen_at,
   Math.max(c.expires_at,nowSec()+48*3600)).run();}
export async function configStats(env:Env){
 const pool=await freshPool(env);
 if(pool)return poolConfigStats(pool);
 return cachedJson(env,'stats_config_cache',isFreeProfile(env)?3600:300,async()=>{
 const now=nowSec();
 const byType=await env.DB.prepare(`SELECT type,COUNT(*) n,
  SUM(CASE WHEN health IN ('verified','source_verified')
   AND (last_health_at>? OR (health='source_verified' AND last_seen_at>?)) THEN 1 ELSE 0 END) healthy
  FROM configs WHERE active=1 AND expires_at>? GROUP BY type ORDER BY n DESC`)
  .bind(now-3600,now-1800,now).all<{type:string;n:number;healthy:number}>();
 return{byType:byType.results??[]};});}
export async function expireConfigs(env:Env){
 await env.DB.prepare("UPDATE configs SET active=0,health='dead' WHERE active=1 AND expires_at<?")
  .bind(nowSec()).run();}
export type { ConfigType };
