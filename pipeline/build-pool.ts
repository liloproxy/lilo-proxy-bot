// GitHub Actions heavy pipeline: fetch all enabled public sources, dedupe,
// GeoIP, batch health-check, publish a verified ready pool (pool.json.gz +
// stats.json) as release assets. No secrets needed: sources are public and
// the bot token never leaves Cloudflare. Honest health labels throughout:
// UDP/plain-MTProto stay "source_verified", never claimed as proven.
import { createHash } from 'node:crypto';
import { connect } from 'node:net';
import { gzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { parseByFormat, dedupeParsed, scoreProxy, isSafeSourceUrl,
 type ParsedProxy, type Protocol } from '../src/proxies';
import { dedupeConfigs, type ParsedConfig } from '../src/configs';
import { isConfigFormat, parseConfigByFormat } from '../src/configstore';
import { checkProxy, type ProxySocket, type SocketFactory } from '../src/healthcheck';
import type { ProxyRow } from '../src/proxystore';
import type { ConfigRow } from '../src/configstore';
import type { Pool, PoolStats } from '../src/pool';
import sourcesJson from './sources.json' with { type: 'json' };

interface Source{id:number;name:string;url:string;format:string;default_protocol:string;
 license:string;attribution:string;trust_tier:number;verified:number;
 refresh_interval_min:number;enabled:number;}
const sources=(sourcesJson as Source[]).filter(s=>s.enabled);
const now=Math.floor(Date.now()/1000);
const arg=(k:string,d:number)=>{const v=process.argv.find(a=>a.startsWith('--'+k+'='));
 return v?Number(v.split('=')[1]):d;};
const NO_CHECK=process.argv.includes('--no-check');
const CHECK_PROXY_LIMIT=arg('check-proxies',2500);
const CHECK_CONFIG_LIMIT=arg('check-configs',2000);
const CONCURRENCY=arg('concurrency',300);
const OUT=process.env.POOL_OUT??'dist-pool';
const STATE=process.env.POOL_STATE??'.pool-state';
mkdirSync(OUT,{recursive:true});mkdirSync(STATE,{recursive:true});

const stableId=(key:string)=>{const h=createHash('sha256').update(key).digest();
 return (h.readUInt32BE(0)%2_000_000_000)+1;};
async function mapLimit<T,R>(items:T[],limit:number,fn:(x:T)=>Promise<R>):Promise<R[]>{
 const out:R[]=[];let i=0;
 await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
  while(i<items.length){const idx=i++;out[idx]=await fn(items[idx]!);}}));
 return out;}

// Node socket factory matching the Worker healthcheck interface.
const nodeSocketFactory:SocketFactory=(host,port)=>new Promise<ProxySocket>((resolve,reject)=>{
 const sock=connect({host,port});const chunks:Buffer[]=[];let waiter:((b:Uint8Array)=>void)|null=null;
 // 4.5s < withSocket's 5s race timeout, so a slow connect is destroyed here
 // instead of resolving late and leaking an idle socket that holds the
 // process open long after the pool is written.
 const timer=setTimeout(()=>{sock.destroy();reject(new Error('connect timeout'));},4500);
 sock.on('connect',()=>{clearTimeout(timer);resolve({
  async write(d){sock.write(Buffer.from(d));},
  read(timeoutMs){return new Promise<Uint8Array>((res,rej)=>{
   if(chunks.length)return res(chunks.shift()!);
   const t=setTimeout(()=>{waiter=null;rej(new Error('read timeout'));},timeoutMs);
   waiter=b=>{clearTimeout(t);res(b);};});},
  async close(){sock.destroy();}});});
 sock.on('data',(b:Buffer)=>{if(waiter){const w=waiter;waiter=null;w(b);}else chunks.push(b);});
 sock.on('error',e=>{clearTimeout(timer);sock.destroy();reject(e);});});
const tcpCheck=async(host:string,port:number)=>{
 const started=Date.now();
 try{const s=await nodeSocketFactory(host,port);await s.close();
  return{ok:true,method:'tcp-connect',latencyMs:Date.now()-started};}
 catch(e){return{ok:false,method:'tcp-connect',latencyMs:Date.now()-started,
  reason:e instanceof Error?e.message:String(e)};}};

// ---- fetch sources (conditional via cached ETag/Last-Modified + carryover)
interface SourceState{etag?:string;lastModified?:string;}
const statePath=`${STATE}/sources-state.json`;
const state:Record<string,SourceState>=existsSync(statePath)
 ?JSON.parse(readFileSync(statePath,'utf8')):{};
const prevPoolPath=`${STATE}/pool-prev.json`;
const prevPool:Pool|null=existsSync(prevPoolPath)
 ?JSON.parse(readFileSync(prevPoolPath,'utf8')):null;

interface Fetched{source:Source;proxies:ParsedProxy[];configs:ParsedConfig[];
 ok:boolean;unchanged?:boolean;error?:string;}
async function fetchSource(source:Source):Promise<Fetched>{
 try{
  if(!isSafeSourceUrl(source.url))throw new Error('unsafe source URL');
  const headers:Record<string,string>={'user-agent':'LiloProxyBot pool-builder (public aggregator; conditional requests)'};
  const st=state[source.name];
  if(st?.etag)headers['if-none-match']=st.etag;
  if(st?.lastModified)headers['if-modified-since']=st.lastModified;
  let url=source.url,res:Response|null=null;
  for(let hop=0;hop<=3;hop++){
   if(!isSafeSourceUrl(url))throw new Error('unsafe redirect');
   res=await fetch(url,{redirect:'manual',headers,signal:AbortSignal.timeout(30000)});
   if([301,302,303,307,308].includes(res.status)){
    const loc=res.headers.get('location');
    await res.body?.cancel().catch(()=>undefined);
    if(!loc)throw new Error('redirect w/o location');
    url=new URL(loc,url).href;continue;}
   break;}
  if(!res)throw new Error('fetch failed');
  if(res.status===304){
   await res.body?.cancel().catch(()=>undefined);
   // Carry over this source's items from the previous pool.
   const tag=`"${source.name}"`;
   const proxies=(prevPool?.proxies??[]).filter(p=>p.source_ids.includes(tag))
    .map(p=>({protocol:p.protocol,host:p.host,port:p.port,secret:p.secret??undefined,
     secretKind:(p.secret_kind as ParsedProxy['secretKind'])??undefined,
     country:p.country??undefined,countryName:p.country_name??undefined,
     city:p.city??undefined,asn:p.asn??undefined,latencyMs:p.latency_ms??undefined}));
   const configs=(prevPool?.configs??[]).filter(c=>c.source_ids.includes(tag))
    .map(c=>({type:c.type as ParsedConfig['type'],host:c.host,port:c.port,
     transport:c.transport??undefined,uri:c.uri??undefined,
     configText:c.config_text??undefined,country:c.country??undefined,
     countryName:c.country_name??undefined,latencyMs:c.latency_ms??undefined,
     meta:c.meta?JSON.parse(c.meta):undefined}));
   return{source,proxies,configs,ok:true,unchanged:true};}
  if(!res.ok){await res.body?.cancel().catch(()=>undefined);
   throw new Error('HTTP '+res.status);}
  const text=await res.text();
  if(text.length>8_000_000)throw new Error('source too large');
  state[source.name]={etag:res.headers.get('etag')??undefined,
   lastModified:res.headers.get('last-modified')??undefined};
  if(isConfigFormat(source.format))
   return{source,proxies:[],configs:parseConfigByFormat(source.format,text),ok:true};
  return{source,configs:[],ok:true,
   proxies:dedupeParsed(parseByFormat(source.format,text,source.default_protocol as Protocol))};
 }catch(e){return{source,proxies:[],configs:[],ok:false,
  error:e instanceof Error?e.message:String(e)};}}

const t0=Date.now();
const fetched=await mapLimit(sources,16,fetchSource);
console.log(`stage fetch: ${Math.round((Date.now()-t0)/1000)}s`);
for(const f of fetched)console.log(f.ok
 ?`${f.source.name}: ${f.proxies.length+f.configs.length}${f.unchanged?' (304 carryover)':''}`
 :`${f.source.name}: ERROR ${f.error}`);

// ---- merge + dedupe (keep best trust, collect source names)
interface MergedP{p:ParsedProxy;trust:number;verified:boolean;names:string[];}
const pMap=new Map<string,MergedP>();
for(const f of fetched)for(const p of f.proxies){
 const key=`${p.protocol}|${p.host}|${p.port}|${p.secret??''}`;
 const prev=pMap.get(key);
 if(!prev)pMap.set(key,{p,trust:f.source.trust_tier,verified:!!f.source.verified,names:[f.source.name]});
 else{prev.names.push(f.source.name);
  if(f.source.trust_tier>prev.trust){prev.trust=f.source.trust_tier;prev.p={...p,...prev.p,
   country:prev.p.country??p.country,latencyMs:prev.p.latencyMs??p.latencyMs};}
  prev.verified=prev.verified||!!f.source.verified;}}
interface MergedC{c:ParsedConfig;trust:number;verified:boolean;names:string[];}
const cMap=new Map<string,MergedC>();
for(const f of fetched)for(const c of dedupeConfigs(f.configs)){
 const key=`${c.type}|${c.host}|${c.port}|${c.uri?c.uri.split('#')[0]:c.configText??''}`;
 const prev=cMap.get(key);
 if(!prev)cMap.set(key,{c,trust:f.source.trust_tier,verified:!!f.source.verified,names:[f.source.name]});
 else{prev.names.push(f.source.name);prev.trust=Math.max(prev.trust,f.source.trust_tier);
  prev.verified=prev.verified||!!f.source.verified;}}

// ---- GeoIP (ip-api free batch, cached in state, capped per run)
const geoPath=`${STATE}/geo-cache.json`;
const geoCache:Record<string,{country?:string;countryName?:string;city?:string;asn?:string}>
 =existsSync(geoPath)?JSON.parse(readFileSync(geoPath,'utf8')):{};
const IPV4=/^(?:\d{1,3}\.){3}\d{1,3}$/;
const needGeo=[...new Set([...pMap.values()].map(m=>m.p.host)
 .concat([...cMap.values()].map(m=>m.c.host)))]
 .filter(h=>IPV4.test(h)&&!geoCache[h]).slice(0,2000);
const tGeo=Date.now();
for(let i=0;i<needGeo.length;i+=100){
 try{const r=await fetch('http://ip-api.com/batch?fields=status,country,countryCode,city,as,query',
   {method:'POST',signal:AbortSignal.timeout(20000),
    headers:{'content-type':'application/json'},
    body:JSON.stringify(needGeo.slice(i,i+100).map(q=>({query:q})))});
  if(r.ok)for(const row of await r.json() as Record<string,string>[])
   if(row.status==='success'&&row.query)geoCache[row.query]=
    {country:row.countryCode,countryName:row.country,city:row.city,asn:row.as?.slice(0,80)};
 }catch{/* GeoIP is best-effort */}
 if(i+100<needGeo.length)
  await new Promise(r=>setTimeout(r,1500)); // respect free rate limit
}
console.log(`stage geoip: ${Math.round((Date.now()-tGeo)/1000)}s (${needGeo.length} lookups)`);
writeFileSync(geoPath,JSON.stringify(geoCache));
const geoOf=(host:string)=>geoCache[host]??{};

// ---- build rows, health-check top candidates in batches
const proxyRows:ProxyRow[]=[...pMap.values()].map(m=>{
 const g=geoOf(m.p.host);
 const health=m.verified?'source_verified':'untested';
 return{id:stableId(`p|${m.p.protocol}|${m.p.host}|${m.p.port}|${m.p.secret??''}`),
  protocol:m.p.protocol,host:m.p.host,port:m.p.port,secret:m.p.secret??null,
  secret_kind:m.p.secretKind??null,country:m.p.country??g.country??null,
  country_name:m.p.countryName??g.countryName??null,city:m.p.city??g.city??null,
  asn:m.p.asn??g.asn??null,anonymity:m.p.anonymity??null,
  latency_ms:m.p.latencyMs??null,uptime_pct:m.p.uptimePct??null,health,
  score:scoreProxy({trustTier:m.trust,verified:m.verified,latencyMs:m.p.latencyMs,
   uptimePct:m.p.uptimePct,ageHours:0,protocol:m.p.protocol,port:m.p.port,
   secretKind:m.p.secretKind,failures:0,reports:0,health}),
  source_ids:JSON.stringify(m.names),first_seen_at:now,last_seen_at:now,
  last_checked_at:null,check_failures:0,report_count:0,expires_at:now+48*3600,
  active:1,health_method:null,last_health_at:null,consecutive_success:0,
  consecutive_failures:0,uptime_score:50} as ProxyRow;})
 .sort((a,b)=>b.score-a.score);
const UDP=new Set(['wireguard','hysteria2','hysteria','tuic','juicity','l2tp']);
const configRows:ConfigRow[]=[...cMap.values()].map(m=>{
 const g=geoOf(m.c.host);
 return{id:stableId(`c|${m.c.type}|${m.c.host}|${m.c.port}|${m.c.uri??m.c.configText??''}`),
  type:m.c.type,host:m.c.host,port:m.c.port,transport:m.c.transport??null,
  uri:m.c.uri??null,config_text:m.c.configText??null,
  country:m.c.country??g.country??null,country_name:m.c.countryName??g.countryName??null,
  score:Math.min(100,m.trust*0.7+(m.verified?20:0)+
   (m.c.latencyMs?Math.max(0,10-m.c.latencyMs/50):0)),
  health:m.verified?'source_verified':'untested',health_method:null,last_health_at:null,
  latency_ms:m.c.latencyMs??null,source_ids:JSON.stringify(m.names),
  meta:m.c.meta?JSON.stringify(m.c.meta):null,last_seen_at:now,
  expires_at:now+48*3600,active:1,consecutive_failures:0,report_count:0,
  // carried for snapshot/feedback compatibility
  first_seen_at:now} as ConfigRow;})
 .sort((a,b)=>b.score-a.score);

if(!NO_CHECK){
 const tCheck=Date.now();
 await Promise.all([
 mapLimit(proxyRows.slice(0,CHECK_PROXY_LIMIT),CONCURRENCY,async p=>{
  const r=await checkProxy(p,{socketFactory:nodeSocketFactory});
  const checkedAt=Math.floor(Date.now()/1000);
  p.last_checked_at=checkedAt;p.health_method=r.method;
  if(r.ok){p.health='verified';p.last_health_at=checkedAt;p.latency_ms=r.latencyMs;
   p.consecutive_success=1;p.score=Math.min(100,p.score+2);}
  else if(p.health!=='source_verified'){p.health='dead';p.active=0;}
  // source_verified but our probe failed: keep label honest, demote score;
  // Worker rechecks on delivery before sending.
  else p.score=Math.max(0,p.score-15);}),
 mapLimit(configRows.slice(0,CHECK_CONFIG_LIMIT),CONCURRENCY,async c=>{
  if(UDP.has(c.type)||((c.type==='openvpn'||c.type==='vpngate')&&(c.transport??'udp')==='udp')){
   c.health_method=UDP.has(c.type)?'udp-source-verified':'openvpn-udp-source';return;}
  const r=await tcpCheck(c.host,c.port);
  c.health_method=r.method;
  if(r.ok){c.health='verified';c.last_health_at=Math.floor(Date.now()/1000);c.latency_ms=r.latencyMs;}
  else if(c.health!=='source_verified'){c.health='dead';c.active=0;}
  else c.score=Math.max(0,c.score-15);}),
 ]);
 console.log(`stage health-check: ${Math.round((Date.now()-tCheck)/1000)}s`);
}

// Ready pool only: verified by us, or fresh source-verified (honest label).
// Per-protocol/type caps keep rare types (WEB, WireGuard) from being crowded out.
const capPer=<T,>(rows:T[],key:(r:T)=>string,cap:number,total:number)=>{
 const counts=new Map<string,number>();const out:T[]=[];
 for(const r of rows){const k=key(r);const n=counts.get(k)??0;
  if(n>=cap)continue;counts.set(k,n+1);out.push(r);if(out.length>=total)break;}
 return out;};
const readyProxies=capPer(proxyRows.filter(p=>p.active&&
 ['verified','source_verified'].includes(p.health)),p=>p.protocol,1500,6000);
const readyConfigs=capPer(configRows.filter(c=>c.active&&
 ['verified','source_verified'].includes(c.health)),c=>c.type,1000,4000);

// generatedAt is stamped after health checks, immediately before writing,
// and ready rows are re-stamped as seen now: the Worker treats
// source_verified rows as fresh for 30 min from last_seen_at, so anchoring
// to script start would age the pool before it is even published.
const generatedAt=Math.floor(Date.now()/1000);
for(const r of [...readyProxies,...readyConfigs]){
 r.last_seen_at=generatedAt;r.expires_at=generatedAt+48*3600;}
const stats:PoolStats={generatedAt,sourcesTotal:sources.length,
 sourcesOk:fetched.filter(f=>f.ok).length,sourcesFailed:fetched.filter(f=>!f.ok).length,
 proxiesTotal:proxyRows.length,proxiesDeliverable:readyProxies.length,
 configsTotal:configRows.length,configsHealthy:readyConfigs.length,
 byProtocol:{},byType:{},byHealth:{},
 fakeTls:readyProxies.filter(p=>p.secret_kind==='ee').length,
 geoKnown:readyProxies.filter(p=>p.country).length+
  readyConfigs.filter(c=>c.country).length};
for(const p of readyProxies){stats.byProtocol[p.protocol]=(stats.byProtocol[p.protocol]??0)+1;
 stats.byHealth[p.health]=(stats.byHealth[p.health]??0)+1;}
for(const c of readyConfigs){const t=stats.byType[c.type]??={n:0,healthy:0};
 t.n++;t.healthy++;stats.byType[c.type]=t;}

const pool:Pool={version:1,generatedAt,stats,proxies:readyProxies,configs:readyConfigs};
const json=JSON.stringify(pool);
writeFileSync(`${OUT}/pool.json.gz`,gzipSync(json,{level:9}));
writeFileSync(`${OUT}/stats.json`,JSON.stringify(stats,null,1));
writeFileSync(`${OUT}/pool.sha256`,
 createHash('sha256').update(json).digest('hex')+'  pool.json\n');
writeFileSync(prevPoolPath,json);
writeFileSync(statePath,JSON.stringify(state));
const summary=`pool: ${readyProxies.length} proxies, ${readyConfigs.length} configs, `+
 `${stats.sourcesOk}/${stats.sourcesTotal} sources ok, `+
 `${Math.round(gzipSync(json).length/1024)} KiB gz, `+
 `total ${Math.round((Date.now()-t0)/1000)}s`;
if(!readyProxies.length&&!readyConfigs.length){
 console.error(summary+'\nempty pool');process.exit(1);}
// Exit explicitly: idle keep-alive/proxy sockets must never hold the
// process (and thus publishing) open after the pool is written.
await new Promise<void>(r=>process.stdout.write(summary+'\n',()=>r()));
process.exit(0);
