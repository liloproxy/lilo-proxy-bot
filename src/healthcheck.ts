// Real health-check pipeline. Only proxies passing a check are delivered.
// - SOCKS5/SOCKS4/HTTP/HTTPS: protocol handshake through the proxy to a benign endpoint.
// - MTProto FakeTLS (ee): TLS ClientHello probe with SNI from the secret domain.
// - MTProto dd/plain: TCP reachability + fresh source verification (obfuscated2 probe
//   is not feasible in Workers without AES-CTR session crypto; labeled honestly).
// - Telegram WEB proxy: DNS + HTTPS 443 reachability/TLS via fetch.
// No sensitive traffic is ever sent; checks are rate-limited and batched.
import type { Env } from './types';
import { nowSec } from './utils';
import type { ProxyRow } from './proxystore';

export interface ProxySocket{write(d:Uint8Array):Promise<void>;read(timeoutMs:number):Promise<Uint8Array>;close():Promise<void>;}
export type SocketFactory=(host:string,port:number)=>Promise<ProxySocket>;
export const workersSocketFactory:SocketFactory=async(host,port)=>{
 const spec='cloudflare:sockets';
 const mod=await import(/* @vite-ignore */spec) as {
  connect:(o:{hostname:string;port:number})=>{
   readable:ReadableStream<Uint8Array>;writable:WritableStream<Uint8Array>;
   close:()=>Promise<void>;opened?:Promise<unknown>;}};
 const socket=mod.connect({hostname:host,port});
 await socket.opened;
 const writer=socket.writable.getWriter();const reader=socket.readable.getReader();
 return{
  async write(d){await writer.write(d);},
  async read(timeoutMs){
   const res=await Promise.race([reader.read(),
    new Promise<never>((_,rej)=>setTimeout(()=>rej(new Error('read timeout')),timeoutMs))]);
   return res.value??new Uint8Array();},
  async close(){try{await writer.close();}catch{/*noop*/}await socket.close().catch(()=>undefined);}};};
export interface CheckResult{ok:boolean;method:string;latencyMs:number;reason?:string;unknown?:boolean;}
const enc=new TextEncoder(),dec=new TextDecoder();
async function withSocket(factory:SocketFactory,host:string,port:number,
 fn:(s:ProxySocket)=>Promise<void>,timeoutMs=5000):Promise<CheckResult&{method:string}>{
 const started=Date.now();let socket:ProxySocket|null=null;let timedOut=false;
 try{
  const connecting=factory(host,port);
  // If connect loses the timeout race, close the late socket so it cannot
  // leak and hold the process/event loop open.
  connecting.then(s=>{if(timedOut)void s.close().catch(()=>undefined);},
   ()=>undefined);
  socket=await Promise.race([connecting,
   new Promise<never>((_,rej)=>setTimeout(()=>{timedOut=true;
    rej(new Error('connect timeout'));},timeoutMs))]);
  await fn(socket);
  return{ok:true,method:'',latencyMs:Date.now()-started};
 }catch(e){
  return{ok:false,method:'',latencyMs:Date.now()-started,reason:e instanceof Error?e.message:String(e)};
 }finally{if(socket)await socket.close().catch(()=>undefined);}}
async function readAtLeast(s:ProxySocket,n:number,timeoutMs=4000):Promise<Uint8Array>{
 const chunks:Uint8Array[]=[];let total=0;const deadline=Date.now()+timeoutMs;
 while(total<n&&Date.now()<deadline){
  const part=await s.read(Math.max(1,deadline-Date.now()));
  if(!part.length)break;chunks.push(part);total+=part.length;}
 const out=new Uint8Array(total);let o=0;
 for(const c of chunks){out.set(c,o);o+=c.length;}return out;}
export async function checkSocks5(host:string,port:number,factory:SocketFactory):Promise<CheckResult>{
 const r=await withSocket(factory,host,port,async s=>{
  await s.write(new Uint8Array([5,1,0]));
  const greet=await readAtLeast(s,2);
  if(greet.length<2||greet[0]!==5||greet[1]!==0)throw new Error('socks5 greeting rejected');
  const domain=enc.encode('example.com');
  await s.write(new Uint8Array([5,1,0,3,domain.length,...domain,0,80]));
  const reply=await readAtLeast(s,2);
  if(reply.length<2||reply[0]!==5||reply[1]!==0)throw new Error('socks5 connect failed: '+(reply[1]??'no reply'));
 });
 return{...r,method:'socks5-handshake'};}
export async function checkSocks4(host:string,port:number,factory:SocketFactory):Promise<CheckResult>{
 const r=await withSocket(factory,host,port,async s=>{
  // CONNECT example.com (93.184.216.34):80, empty userid
  await s.write(new Uint8Array([4,1,0,80,93,184,216,34,0]));
  const reply=await readAtLeast(s,2);
  if(reply.length<2||reply[1]!==0x5a)throw new Error('socks4 connect rejected');
 });
 return{...r,method:'socks4-handshake'};}
export async function checkHttpProxy(host:string,port:number,factory:SocketFactory,connect=false):Promise<CheckResult>{
 const r=await withSocket(factory,host,port,async s=>{
  await s.write(enc.encode(connect
   ?'CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\nProxy-Connection: close\r\n\r\n'
   :'GET http://example.com/ HTTP/1.0\r\nHost: example.com\r\nConnection: close\r\n\r\n'));
  const data=dec.decode(await s.read(5000));
  const m=data.match(/^HTTP\/\d\.\d (\d{3})/);
  if(!m)throw new Error('no HTTP response via proxy');
  const status=Number(m[1]);
  if(connect&&status!==200)throw new Error('CONNECT status '+status);
  if(!connect&&status>=400)throw new Error('GET via proxy status '+status);
 });
 return{...r,method:connect?'https-connect':'http-get'};}
export function fakeTlsDomain(secret:string):string|null{
 const s=secret.toLowerCase();
 if(!s.startsWith('ee')||s.length<36)return null;
 const hex=s.slice(34); // ee + 16-byte secret (32 hex) + domain hex
 if(!/^[0-9a-f]+$/.test(hex)||hex.length%2)return null;
 let domain='';for(let i=0;i<hex.length;i+=2)domain+=String.fromCharCode(parseInt(hex.slice(i,i+2),16));
 return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)?domain:null;}
export function buildClientHello(sni:string):Uint8Array{
 const random=new Uint8Array(32);crypto.getRandomValues(random);
 const sniBytes=enc.encode(sni);
 const serverName=new Uint8Array([0,0,0,0,0,0,0,0,0]); // placeholder replaced below
 void serverName;
 const sniExt=new Uint8Array(4+2+1+2+sniBytes.length);
 const dv=new DataView(sniExt.buffer);
 dv.setUint16(0,0);dv.setUint16(2,2+1+2+sniBytes.length);
 dv.setUint16(4,1+2+sniBytes.length);sniExt[6]=0;dv.setUint16(7,sniBytes.length);
 sniExt.set(sniBytes,9);
 const ciphers=new Uint8Array([0x13,0x01,0x13,0x02,0x13,0x03,0xc0,0x2f,0xc0,0x30,0x00,0x9e]);
 const body=new Uint8Array(2+32+1+2+ciphers.length+2+sniExt.length);
 const bv=new DataView(body.buffer);let o=0;
 bv.setUint16(o,0x0303);o+=2;body.set(random,o);o+=32;body[o++]=0;
 bv.setUint16(o,ciphers.length);o+=2;body.set(ciphers,o);o+=ciphers.length;
 body[o++]=1;body[o++]=0; // compression: null
 // extensions length is appended after body slice fix below
 const hello=new Uint8Array(5+4+o+2+sniExt.length);
 const hv=new DataView(hello.buffer);
 hello[0]=0x16;hv.setUint16(1,0x0301);hv.setUint16(3,4+o+2+sniExt.length);
 hello[5]=0x01;hello[6]=0;hv.setUint16(7,o+2+sniExt.length);
 hello.set(body.slice(0,o),9);
 hv.setUint16(9+o,sniExt.length);hello.set(sniExt,11+o);
 return hello;}
export async function checkMtproto(p:{host:string;port:number;secret:string|null;secret_kind:string|null},
 factory:SocketFactory,sourceVerifiedFresh:boolean):Promise<CheckResult>{
 if(p.secret_kind==='ee'&&p.secret){
  const domain=fakeTlsDomain(p.secret);
  if(domain){
   const r=await withSocket(factory,p.host,p.port,async s=>{
    await s.write(buildClientHello(domain));
    const data=await s.read(4000);
    if(!data.length||data[0]!==0x16)throw new Error('no TLS ServerHello from FakeTLS proxy');
   });
   return{...r,method:'faketls-clienthello'};}}
 const r=await withSocket(factory,p.host,p.port,async()=>{/* TCP connect only */});
 if(!r.ok)return{...r,method:'tcp'};
 if(!sourceVerifiedFresh)
  return{ok:false,method:'tcp+source',latencyMs:r.latencyMs,
   reason:'TCP ok but no fresh source verification'};
 return{...r,method:'tcp+source-verified'};}
export async function checkWebProxy(host:string,fetchFn:typeof fetch=fetch):Promise<CheckResult>{
 const started=Date.now();
 try{
  const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),6000);
  const res=await fetchFn(`https://${host}/`,{method:'GET',signal:ctrl.signal,redirect:'manual',
   headers:{'user-agent':'LiloProxyBot/2.0 health-check'}});
  clearTimeout(timer);
  await res.body?.cancel().catch(()=>undefined);
  // Any HTTP response over valid TLS proves 443/TLS reachability; bridge capability
  // is not documented for probing, so we do not fake a deeper check.
  return{ok:true,method:'https443-tls',latencyMs:Date.now()-started,
   reason:'HTTP '+res.status+' over TLS'};
 }catch(e){
  return{ok:false,method:'https443-tls',latencyMs:Date.now()-started,
   reason:e instanceof Error?e.message:String(e)};}}
export interface CheckerDeps{socketFactory?:SocketFactory;fetchFn?:typeof fetch;relayUrl?:string;relaySecret?:string;}
export async function checkProxy(p:ProxyRow,deps:CheckerDeps={}):Promise<CheckResult>{
 if(deps.relayUrl){
  try{
   const r=await fetch(deps.relayUrl.replace(/\/$/,'')+'/check',{method:'POST',
    signal:AbortSignal.timeout(15000),
    headers:{'content-type':'application/json',...(deps.relaySecret?{'x-lilo-relay-secret':deps.relaySecret}:{})},
    body:JSON.stringify({protocol:p.protocol,host:p.host,port:p.port,secret:p.secret})});
   const j=await r.json() as CheckResult;
   return{ok:!!j.ok,method:j.method??'relay-check',latencyMs:j.latencyMs??0,reason:j.reason,unknown:!!(j as {unknown?:boolean}).unknown};
  }catch(e){return{ok:false,method:'relay-check',latencyMs:0,
   reason:e instanceof Error?e.message:String(e),unknown:true};}
 }
 const factory=deps.socketFactory??workersSocketFactory;
 const sourceFresh=p.health==='source_verified'&&nowSec()-p.last_seen_at<=1800;
 switch(p.protocol){
  case 'socks5':return checkSocks5(p.host,p.port,factory);
  case 'socks4':return checkSocks4(p.host,p.port,factory);
  case 'http':return checkHttpProxy(p.host,p.port,factory,false);
  case 'https':return checkHttpProxy(p.host,p.port,factory,true);
  case 'mtproto':return checkMtproto(p,factory,sourceFresh);
  case 'webproxy':return checkWebProxy(p.host,deps.fetchFn);
  default:return{ok:false,method:'unknown',latencyMs:0,reason:'unknown protocol'};}}
export function checkStatements(env:Env,p:ProxyRow,r:CheckResult):D1PreparedStatement[]{
 const now=nowSec();const out:D1PreparedStatement[]=[];
 if(r.unknown){out.push(env.DB.prepare('INSERT INTO proxy_checks(proxy_id,method,ok,latency_ms,reason,checked_at) VALUES(?,?,?,?,?,?)')
  .bind(p.id,r.method,0,r.latencyMs,r.reason??null,now));
  out.push(env.DB.prepare('UPDATE proxies SET last_checked_at=? WHERE id=?').bind(now,p.id));return out;}
 out.push(env.DB.prepare('INSERT INTO proxy_checks(proxy_id,method,ok,latency_ms,reason,checked_at) VALUES(?,?,?,?,?,?)')
  .bind(p.id,r.method,r.ok?1:0,r.latencyMs,r.reason??null,now));
 if(r.ok){
  out.push(env.DB.prepare(`UPDATE proxies SET health='verified',health_method=?,last_health_at=?,
   last_checked_at=?,latency_ms=?,check_failures=0,
   consecutive_success=consecutive_success+1,consecutive_failures=0,
   uptime_score=MIN(100,uptime_score+5),score=MIN(100,score+2),active=1 WHERE id=?`)
   .bind(r.method,now,now,r.latencyMs,p.id));
 }else{
  const failures=(p.consecutive_failures??0)+1;
  out.push(env.DB.prepare(`UPDATE proxies SET health_method=?,last_checked_at=?,
   check_failures=check_failures+1,consecutive_failures=?,consecutive_success=0,
   uptime_score=MAX(0,uptime_score-10),score=MAX(0,score-10),
   health=?,active=? WHERE id=?`)
   .bind(r.method,now,failures,failures>=2?'dead':'quarantine',failures>=2?0:1,p.id));
 }return out;}
export async function recordCheck(env:Env,p:ProxyRow,r:CheckResult):Promise<void>{
 await env.DB.batch(checkStatements(env,p,r));}
export async function recordChecks(env:Env,pairs:{p:ProxyRow;r:CheckResult}[]):Promise<void>{
 const stmts=pairs.flatMap(({p,r})=>checkStatements(env,p,r));
 for(let i=0;i<stmts.length;i+=100)await env.DB.batch(stmts.slice(i,i+100));}
export const HEALTHY_TTL_SEC=3600;      // our check valid 60 min
export const RECHECK_AFTER_SEC=900;     // recheck on delivery if check older than 15 min
export function isDeliverable(p:ProxyRow,now=nowSec()):boolean{
 if(!p.active||p.expires_at<=now)return false;
 if(p.health==='untested'||p.health==='dead'||p.health==='quarantine')return false;
 if(p.last_health_at&&now-p.last_health_at<=HEALTHY_TTL_SEC)return true;
 if(p.health==='source_verified'&&now-p.last_seen_at<=1800)return true;
 return false;}
export function needsRecheck(p:ProxyRow,now=nowSec()):boolean{
 return !p.last_health_at||now-p.last_health_at>RECHECK_AFTER_SEC;}
