// GitHub-pool reader: heavy fetch/dedupe/GeoIP/health work runs in GitHub
// Actions every 15 min and publishes a verified ready pool (pool.json.gz +
// stats.json) as release assets. The Worker only fetches/caches that pool
// (Cache API) and delivers from it; D1 keeps users/cooldown/favorites/
// feedback/alerts/subscriptions. Behind POOL_MODE=github; any stale or
// unavailable pool falls back to the existing D1 pool.
import type { Env } from './types';
import type { ProxyRow, ProxyFilter } from './proxystore';
import type { ConfigRow, ConfigFilter } from './configstore';
import { nowSec } from './utils';

export interface PoolStats{
 generatedAt:number;sourcesTotal:number;sourcesOk:number;sourcesFailed:number;
 proxiesTotal:number;proxiesDeliverable:number;configsTotal:number;configsHealthy:number;
 byProtocol:Record<string,number>;byType:Record<string,{n:number;healthy:number}>;
 byHealth:Record<string,number>;fakeTls:number;geoKnown:number;
}
export interface Pool{version:number;generatedAt:number;stats:PoolStats;
 proxies:ProxyRow[];configs:ConfigRow[];}

export const poolMode=(env:Env)=>env.POOL_MODE==='github'&&!!env.POOL_URL;
export const poolMaxAge=(env:Env)=>Math.max(900,Number(env.POOL_MAX_AGE_SEC??2700)||2700);

export function parsePool(json:unknown):Pool|null{
 const p=json as Pool;
 if(!p||typeof p!=='object'||p.version!==1||typeof p.generatedAt!=='number')return null;
 if(!Array.isArray(p.proxies)||!Array.isArray(p.configs)||!p.stats)return null;
 p.proxies=p.proxies.filter(x=>x&&typeof x.host==='string'&&Number.isInteger(x.port)&&x.id>0);
 p.configs=p.configs.filter(x=>x&&typeof x.host==='string'&&Number.isInteger(x.port)&&x.id>0);
 return p;}
export const poolFresh=(pool:Pool|null,env:Env,now=nowSec())=>
 !!pool&&now-pool.generatedAt<=poolMaxAge(env)&&pool.proxies.length+pool.configs.length>0;

// In-isolate memo so a burst of updates in one isolate parses gzip once.
let memo:{at:number;pool:Pool|null}|null=null;
export async function loadPool(env:Env,fetchFn:typeof fetch=fetch):Promise<Pool|null>{
 if(!poolMode(env))return null;
 const now=nowSec();
 if(memo&&now-memo.at<300)return memo.pool;
 let pool:Pool|null=null;
 try{
  const cache=typeof caches!=='undefined'?caches.default:null;
  const cacheKey=new Request(env.POOL_URL!);
  let res=cache?await cache.match(cacheKey).catch(()=>undefined):undefined;
  if(!res){
   res=await fetchFn(env.POOL_URL!,{signal:AbortSignal.timeout(20000),
    headers:{'user-agent':'LiloProxyBot pool-reader'}});
   if(res.ok&&cache){
    const copy=res.clone();
    const headers=new Headers(copy.headers);
    headers.set('cache-control','public, max-age=600');
    await cache.put(cacheKey,new Response(copy.body,{headers})).catch(()=>undefined);}}
  if(res.ok){
   // Release asset is .gz; fetch follows the redirect and GitHub serves the
   // raw gzip bytes (no content-encoding), so decompress explicitly. If a
   // future host serves it pre-decoded, fall back to plain JSON.
   const buf=await res.arrayBuffer();
   const bytes=new Uint8Array(buf);
   let text:string;
   if(bytes[0]===0x1f&&bytes[1]===0x8b){
    const stream=new Response(buf).body!.pipeThrough(new DecompressionStream('gzip'));
    text=await new Response(stream).text();
   }else text=new TextDecoder().decode(bytes);
   pool=parsePool(JSON.parse(text));}
 }catch(e){console.error('pool load failed',e instanceof Error?e.message:String(e));}
 memo={at:now,pool};
 return pool;}
export async function freshPool(env:Env):Promise<Pool|null>{
 const pool=await loadPool(env);
 return poolFresh(pool,env)?pool:null;}

const deliverableProxy=(p:ProxyRow,now:number)=>
 p.active===1&&p.expires_at>now&&['verified','tcp_reachable','source_verified'].includes(p.health)&&
 ((p.last_health_at&&now-p.last_health_at<=3600)||
  (p.health==='source_verified'&&now-p.last_seen_at<=1800));
export function filterPoolProxies(pool:Pool,f:ProxyFilter,now=nowSec()):ProxyRow[]{
 let rows=pool.proxies.filter(p=>f.includeUntestedForCheck
  ?p.active===1&&p.expires_at>now&&!['dead','quarantine'].includes(p.health)
  :deliverableProxy(p,now));
 if(f.id)rows=rows.filter(p=>p.id===f.id);
 if(f.protocol)rows=rows.filter(p=>p.protocol===f.protocol);
 if(f.country)rows=rows.filter(p=>p.country===f.country!.toUpperCase());
 if(f.fakeTlsOnly)rows=rows.filter(p=>p.secret_kind==='ee');
 if(f.minScore!==undefined)rows=rows.filter(p=>p.score>=f.minScore!);
 if(f.health)rows=rows.filter(p=>p.health===f.health);
 rows.sort(f.fastest
  ?(a,b)=>(a.latency_ms??1e9)-(b.latency_ms??1e9)||b.score-a.score
  :f.random?()=>Math.random()-0.5
  :(a,b)=>b.score-a.score||b.last_seen_at-a.last_seen_at);
 return rows.slice(0,Math.min(200,Math.max(1,f.limit??10)));}
const healthyConfig=(c:ConfigRow,now:number)=>
 c.active===1&&c.expires_at>now&&['verified','source_verified'].includes(c.health)&&
 ((c.last_health_at&&now-c.last_health_at<=3600)||
  (c.health==='source_verified'&&now-c.last_seen_at<=1800));
export function filterPoolConfigs(pool:Pool,f:ConfigFilter,now=nowSec()):ConfigRow[]{
 let rows=pool.configs.filter(c=>f.healthyOnly?healthyConfig(c,now)
  :c.active===1&&c.expires_at>now&&!['dead','quarantine'].includes(c.health));
 if(f.id)rows=rows.filter(c=>c.id===f.id);
 if(f.type)rows=rows.filter(c=>c.type===f.type);
 if(f.types?.length)rows=rows.filter(c=>f.types!.includes(c.type));
 if(f.country)rows=rows.filter(c=>c.country===f.country!.toUpperCase());
 if(f.port)rows=rows.filter(c=>c.port===f.port);
 rows.sort(f.newest?(a,b)=>b.last_seen_at-a.last_seen_at||b.score-a.score
  :f.fastest?(a,b)=>(a.latency_ms??1e9)-(b.latency_ms??1e9)||b.score-a.score
  :(a,b)=>b.score-a.score||b.last_seen_at-a.last_seen_at);
 return rows.slice(0,Math.min(50,f.limit??10));}

export function poolProxyStats(pool:Pool){
 const s=pool.stats;
 return{total:s.proxiesTotal,fakeTls:s.fakeTls,deliveries:0,sources:s.sourcesOk,
  deliverable:s.proxiesDeliverable,
  byProtocol:Object.entries(s.byProtocol).map(([protocol,n])=>({protocol,n})),
  byHealth:Object.entries(s.byHealth).map(([health,n])=>({health,n}))};}
export function poolConfigStats(pool:Pool){
 return{byType:Object.entries(pool.stats.byType)
  .map(([type,v])=>({type,n:v.n,healthy:v.healthy}))
  .sort((a,b)=>b.n-a.n)};}
