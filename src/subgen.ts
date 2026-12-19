// Subscription generators (base64 / Clash / sing-box) shared by bot + personal links.
import type { ConfigRow } from './configstore';
export function configMeta(c:ConfigRow):Record<string,unknown>{try{return c.meta?JSON.parse(c.meta):{};}catch{return{};}}
export const V2RAY_TYPES=['vless','vmess','trojan','ss','ssr','hysteria2','hysteria','tuic','naive','anytls','brook','snell','juicity','mieru'];
export function b64utf8(s:string):string{
 const bytes=new TextEncoder().encode(s);let bin='';
 for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(bin);}
export function clashOutbound(c:ConfigRow):string|null{
 if(!c.uri)return null;const m=configMeta(c);
 const nm=String(m.name||`${c.type}-${c.id}`).replace(/["\n\r]/g,' ').slice(0,60)||`${c.type}-${c.id}`;
 const q=(v:unknown)=>JSON.stringify(String(v??''));
 try{
  if(c.type==='vmess'){
   const j=JSON.parse(atob(c.uri.slice(8).split('#')[0]!.replace(/-/g,'+').replace(/_/g,'/'))) as Record<string,unknown>;
   return `  - {name: ${q(nm)}, type: vmess, server: ${q(c.host)}, port: ${c.port}, uuid: ${q(j.id)}, alterId: ${Number(j.aid)||0}, cipher: ${q(j.scy||'auto')}, udp: true, tls: ${j.tls==='tls'}, network: ${q(j.net||'tcp')}, servername: ${q(j.sni||j.host||c.host)}, ws-opts: {path: ${q(j.path||'/')}, headers: {Host: ${q(j.host||c.host)}}}}`;}
  const u=new URL(c.uri);const sp=u.searchParams;
  if(c.type==='vless')return `  - {name: ${q(nm)}, type: vless, server: ${q(c.host)}, port: ${c.port}, uuid: ${q(decodeURIComponent(u.username))}, udp: true, tls: ${sp.get('security')==='tls'||sp.get('security')==='reality'}, network: ${q(sp.get('type')||'tcp')}, servername: ${q(sp.get('sni')||c.host)}, flow: ${q(sp.get('flow')||'')}, reality-opts: {public-key: ${q(sp.get('pbk')||'')}, short-id: ${q(sp.get('sid')||'')}}}`;
  if(c.type==='trojan')return `  - {name: ${q(nm)}, type: trojan, server: ${q(c.host)}, port: ${c.port}, password: ${q(decodeURIComponent(u.username))}, udp: true, sni: ${q(sp.get('sni')||c.host)}}`;
  if(c.type==='ss'){
   let method='',password='';
   try{const dec=atob(decodeURIComponent(u.username).replace(/-/g,'+').replace(/_/g,'/'));
    const i=dec.indexOf(':');method=dec.slice(0,i);password=dec.slice(i+1);}catch{return null;}
   return `  - {name: ${q(nm)}, type: ss, server: ${q(c.host)}, port: ${c.port}, cipher: ${q(method)}, password: ${q(password)}, udp: true}`;}
 }catch{return null;}
 return null;}
export function singboxOutbound(c:ConfigRow):Record<string,unknown>|null{
 if(!c.uri)return null;const tag=`${c.type}-${c.id}`;
 try{
  if(c.type==='vmess'){
   const j=JSON.parse(atob(c.uri.slice(8).split('#')[0]!.replace(/-/g,'+').replace(/_/g,'/'))) as Record<string,unknown>;
   return{type:'vmess',tag,server:c.host,server_port:c.port,uuid:String(j.id??''),
    security:String(j.scy||'auto'),alter_id:Number(j.aid)||0,
    tls:j.tls==='tls'?{enabled:true,server_name:String(j.sni||j.host||c.host)}:undefined,
    transport:j.net==='ws'?{type:'ws',path:String(j.path||'/'),headers:{Host:String(j.host||c.host)}}:undefined};}
  const u=new URL(c.uri);const sp=u.searchParams;
  if(c.type==='vless')return{type:'vless',tag,server:c.host,server_port:c.port,
   uuid:decodeURIComponent(u.username),flow:sp.get('flow')||undefined,
   tls:sp.get('security')?{enabled:true,server_name:sp.get('sni')||c.host,
    reality:sp.get('security')==='reality'?{enabled:true,public_key:sp.get('pbk')||'',short_id:sp.get('sid')||''}:undefined}:undefined,
   transport:sp.get('type')==='ws'?{type:'ws',path:sp.get('path')||'/',headers:{Host:sp.get('host')||c.host}}:undefined};
  if(c.type==='trojan')return{type:'trojan',tag,server:c.host,server_port:c.port,
   password:decodeURIComponent(u.username),tls:{enabled:true,server_name:sp.get('sni')||c.host}};
  if(c.type==='ss'){
   const dec=atob(decodeURIComponent(u.username).replace(/-/g,'+').replace(/_/g,'/'));
   const i=dec.indexOf(':');if(i<0)return null;
   return{type:'shadowsocks',tag,server:c.host,server_port:c.port,
    method:dec.slice(0,i),password:dec.slice(i+1)};}
 }catch{return null;}
 return null;}
