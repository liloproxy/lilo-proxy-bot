// VPN/config parsing: VPNGate CSV, SSTP derivation, OpenVPN sanitize,
// WireGuard (Clash YAML + wireguard:// URI), V2Ray/Xray URI subscriptions.
// Only public feeds; dangerous OpenVPN directives are stripped before delivery.
import { isPublicHost } from './proxies';

export type ConfigType='vpngate'|'sstp'|'openvpn'|'wireguard'|'vless'|'vmess'|'trojan'|
 'ss'|'ssr'|'hysteria2'|'hysteria'|'tuic'|'naive'|'anytls'|'brook'|'snell'|'juicity'|'mieru'|'l2tp'|'softether';
export interface ParsedConfig{type:ConfigType;host:string;port:number;transport?:string;
 uri?:string;configText?:string;country?:string;countryName?:string;latencyMs?:number;
 score?:number;meta?:Record<string,unknown>;}
export const CONFIG_TYPES:ConfigType[]=['vpngate','sstp','openvpn','wireguard','vless','vmess',
 'trojan','ss','ssr','hysteria2','hysteria','tuic','naive','anytls','brook','snell','juicity','mieru','l2tp','softether'];

export function b64decode(s:string):string{
 const norm=s.replace(/-/g,'+').replace(/_/g,'/').replace(/\s/g,'');
 const pad=norm.length%4?norm+'='.repeat(4-norm.length%4):norm;
 const bin=atob(pad);const bytes=new Uint8Array(bin.length);
 for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
 return new TextDecoder().decode(bytes);}
export function maybeBase64Subscription(text:string):string{
 const t=text.trim();
 if(/^(vless|vmess|trojan|ss|ssr|hysteria2?|tuic|naive|anytls|brook|snell|juicity|mieru|wireguard):\/\//m.test(t))return t;
 const compact=t.replace(/\s/g,'');
 if(compact.length<=3_000_000&&/^[A-Za-z0-9+/=_-]+$/.test(compact)&&compact.length>40){
  try{const dec=b64decode(compact);
   if(dec.includes('://'))return dec;}catch{/* not base64 */}}
 return t;}

// ---------- OpenVPN ----------
// Allowlist sanitizer: unknown/dangerous directives (scripts, plugins,
// management, file paths, routes/DNS pushes) never reach the user's client.
const OVPN_ALLOWED=new Set(['client','dev','proto','remote','resolv-retry','nobind',
 'persist-key','persist-tun','remote-cert-tls','auth','cipher','data-ciphers',
 'data-ciphers-fallback','keysize','verb','mute','connect-retry','connect-timeout',
 'tls-version-min','tls-cipher','ecdh-curve','reneg-sec','ping','ping-restart',
 'inactive','explicit-exit-notify','float','fast-io','comp-lzo','compress',
 'auth-nocache','remote-random','server-poll-timeout','hand-window','tran-window']);
export function sanitizeOvpn(text:string):string{
 const out:string[]=[];let block:string|null=null;
 for(const raw of text.split(/\r?\n/).slice(0,2000)){
  const line=raw.trim();if(!line)continue;
  const open=line.match(/^<(ca|cert|key|tls-auth|tls-crypt|dh)>$/i);
  if(open){block=open[1]!.toLowerCase();out.push(line);continue;}
  if(block){out.push(line);if(line.toLowerCase()===`</${block}>`)block=null;continue;}
  if(line.startsWith('#')||line.startsWith(';'))continue;
  const directive=line.split(/\s+/)[0]!.toLowerCase().replace(/^--/,'');
  if(!OVPN_ALLOWED.has(directive))continue;
  if(directive==='remote'&&out.some(l=>/^remote\s/i.test(l)))continue;
  if(/^(auth|cipher|data-ciphers)\s+none\b/i.test(line))continue;
  if(directive==='float'||directive==='comp-lzo'||directive==='compress')continue;
  if(/(^|\s)(\/|\.\.|[A-Za-z]:\\)/.test(line))continue; // no file paths
  out.push(line);}
 return out.join('\n').trim()+'\n';}
export function parseOvpnRemote(text:string):{host:string;port:number;proto:string}|null{
 const proto=(text.match(/^\s*proto\s+(\S+)/im)?.[1]??'udp').toLowerCase();
 const m=text.match(/^\s*remote\s+(\S+)\s+(\d{1,5})/im);
 if(!m)return null;
 const host=m[1]!.toLowerCase(),port=Number(m[2]);
 if(!isPublicHost(host)||port<1||port>65535)return null;
 return{host,port,proto:proto.startsWith('tcp')?'tcp':'udp'};}

// ---------- VPNGate ----------
export interface VpngateServer{hostName:string;ip:string;score:number;ping:number;speed:number;
 countryLong:string;countryShort:string;sessions:number;uptime:number;ovpn:string;}
export function parseVpngateCsv(text:string):VpngateServer[]{
 const lines=text.split(/\r?\n/).filter(l=>l.trim()&&!l.startsWith('*'));
 const headerIdx=lines.findIndex(l=>l.startsWith('#HostName'));
 if(headerIdx<0)return[];
 const out:VpngateServer[]=[];
 for(const line of lines.slice(headerIdx+1,headerIdx+1001)){
  if(line.startsWith('*'))continue;
  const f:string[]=[];{let cur='',q=false;
   for(let i=0;i<line.length;i++){const ch=line[i]!;
    if(q){if(ch==='"'&&line[i+1]==='"'){cur+='"';i++;}else if(ch==='"')q=false;else cur+=ch;}
    else if(ch==='"')q=true;else if(ch===','){f.push(cur);cur='';}else cur+=ch;}
   f.push(cur);}
  if(f.length<15)continue;
  const ip=f[1]!.trim();
  if(!isPublicHost(ip))continue;
  if(f[14]!.length>200000)continue;let ovpn='';try{ovpn=b64decode(f[14]!.trim());}catch{continue;}if(ovpn.length>100000)continue;
  if(!parseOvpnRemote(ovpn))continue;
  out.push({hostName:f[0]!.trim(),ip,score:Number(f[2])||0,ping:Number(f[3])||0,
   speed:Number(f[4])||0,countryLong:f[5]!.trim(),countryShort:/^[A-Z]{2}$/.test(f[6]!.trim().toUpperCase())?f[6]!.trim().toUpperCase():'',
   sessions:Number(f[7])||0,uptime:Number(f[8])||0,ovpn});}
 return out;}
export function vpngateToConfigs(s:VpngateServer):ParsedConfig[]{
 const remote=parseOvpnRemote(s.ovpn)!;
 const meta={hostName:s.hostName,ping:s.ping,speed:s.speed,sessions:s.sessions,
  uptime:s.uptime,vpngateScore:s.score,proto:remote.proto};
 const base={host:remote.host,port:remote.port,country:s.countryShort||undefined,
  countryName:s.countryLong||undefined,latencyMs:s.ping>0?s.ping:undefined,meta};
 return[
  {...base,type:'vpngate',transport:remote.proto,configText:sanitizeOvpn(s.ovpn)},
  {...base,type:'openvpn',transport:remote.proto,configText:sanitizeOvpn(s.ovpn)},
  // VPNGate convention: SSTP on 443, username/password vpn/vpn (official howto).
  {type:'sstp',host:s.ip,port:443,transport:'tcp',country:base.country,
   countryName:base.countryName,latencyMs:base.latencyMs,
   meta:{...meta,username:'vpn',password:'vpn',l2tp:'vpn/vpn, PSK: vpn',softether:'443/992/1194/5555'}},
  {type:'l2tp',host:s.ip,port:1701,transport:'udp',country:base.country,
   countryName:base.countryName,latencyMs:base.latencyMs,
   meta:{...meta,username:'vpn',password:'vpn',psk:'vpn'}},
  {type:'softether',host:s.ip,port:443,transport:'tcp',country:base.country,
   countryName:base.countryName,latencyMs:base.latencyMs,
   meta:{...meta,username:'vpn',password:'vpn',ports:'443/992/1194/5555'}},
 ];}

// ---------- WireGuard ----------
export function parseWireguardYaml(text:string):ParsedConfig[]{
 const out:ParsedConfig[]=[];
 const blocks=text.split(/\n(?=-\s+name:)/);
 for(const b of blocks){
  if(!/type:\s*wireguard/i.test(b))continue;
  const get=(k:string)=>b.match(new RegExp(`^\\s*${k}:\\s*"?([^"\\n]+)"?`,'m'))?.[1]?.trim();
  const host=(get('server')??'').toLowerCase(),port=Number(get('port'));
  const pub=get('public-key'),priv=get('private-key');
  if(!isPublicHost(host)||!Number.isInteger(port)||port<1||port>65535||!pub||!priv)continue;
  const wgKey=/^[A-Za-z0-9+/]{43}=$/;
  if(!wgKey.test(pub)||!wgKey.test(priv))continue;
  const ip=(get('ip')??'10.0.0.2/32').split(',')[0]!.trim();
  const dns=(get('dns')??'1.1.1.1').split(',')[0]!.trim();
  const allowed=(get('allowed-ips')??'0.0.0.0/0').replace(/\s/g,'');
  const mtu=get('mtu');
  if(!/^\d{1,3}(\.\d{1,3}){3}\/(3[0-2]|[12]?\d)$/.test(ip))continue;
  if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(dns))continue;
  if(!/^[0-9a-fA-F:./,]+$/.test(allowed)||allowed.length>80)continue;
  if(mtu&&(!/^\d{3,4}$/.test(mtu)||Number(mtu)<576||Number(mtu)>9000))continue;
  const psk=get('pre-shared-key');if(psk&&!wgKey.test(psk))continue;
  const name=(get('name')??'').replace(/\\U[0-9a-fA-F]{8}/g,'').trim();
  const conf=['[Interface]',`PrivateKey = ${priv}`,
   `Address = ${ip}`,
   `DNS = ${dns}`,
   mtu?`MTU = ${mtu}`:'','[Peer]',`PublicKey = ${pub}`,
   psk?`PresharedKey = ${psk}`:'',
   `AllowedIPs = ${allowed}`,
   `Endpoint = ${host}:${port}`,'PersistentKeepalive = 25','']
   .filter(Boolean).join('\n');
  out.push({type:'wireguard',host,port,transport:'udp',configText:conf,
   meta:{name:name.slice(0,80),publicKey:pub}});}
 return out;}
export function parseWireguardUri(line:string):ParsedConfig|null{
 const m=line.trim().match(/^wireguard:\/\/([^@\s]+)@([^:\s]+):(\d{1,5})/i);
 if(!m)return null;
 let priv='';try{priv=decodeURIComponent(m[1]!);}catch{priv=m[1]!;}
 const host=m[2]!.toLowerCase(),port=Number(m[3]);
 if(!isPublicHost(host)||!Number.isInteger(port)||port<1||port>65535||priv.length<20||priv.length>200)return null;
 // gfpcom wireguard:// carries only private key + endpoint; public key unknown,
 // so deliver URI as-is and label meta (client must supply peer key if required).
 return{type:'wireguard',host,port,transport:'udp',uri:line.trim(),
  meta:{privateKeyPresent:priv.length>20,peerKeyUnknown:true}};}

// ---------- V2Ray/Xray URIs ----------
const URI_SCHEMES:Record<string,ConfigType>={vless:'vless',vmess:'vmess',trojan:'trojan',naive:'naive',
 ss:'ss',ssr:'ssr',hysteria2:'hysteria2',hy2:'hysteria2',hysteria:'hysteria',tuic:'tuic',anytls:'anytls',brook:'brook',snell:'snell',juicity:'juicity',mieru:'mieru'};
export function parseConfigUri(line:string):ParsedConfig|null{
 const s=line.trim();if(s.length>4096)return null;
 const wg=parseWireguardUri(s);if(wg)return wg;
 const m=s.match(/^([a-z0-9]+)(?:\+[a-z0-9]+)?:\/\//i);if(!m)return null;
 const type=URI_SCHEMES[m[1]!.toLowerCase()];if(!type)return null;
 try{
  if(type==='vmess'){
   const j=JSON.parse(b64decode(s.slice('vmess://'.length).split('#')[0]!)) as Record<string,unknown>;
   const host=String(j.add??'').toLowerCase(),port=Number(j.port);
   if(!isPublicHost(host)||!Number.isInteger(port)||port<1||port>65535)return null;
   return{type,host,port,transport:String(j.net??'tcp').slice(0,20),uri:s,
    meta:{name:String(j.ps??'').slice(0,80),tls:String(j.tls??'').slice(0,20)}};}
  if(type==='ssr'){
   const dec=b64decode(s.slice('ssr://'.length));
   const mm=dec.match(/^([^:]+):(\d{1,5}):/);
   if(!mm||!isPublicHost(mm[1]!.toLowerCase()))return null;
   return{type,host:mm[1]!.toLowerCase(),port:Number(mm[2]),transport:'tcp',uri:s};}
  if(type==='ss'&&!s.includes('@')){
   const dec=b64decode(s.slice('ss://'.length).split('#')[0]!);
   const mm=dec.match(/@([^:\s]+):(\d{1,5})$/);
   if(!mm||!isPublicHost(mm[1]!.toLowerCase()))return null;
   return{type,host:mm[1]!.toLowerCase(),port:Number(mm[2]),transport:'tcp',uri:s};}
  const u=new URL(s.replace(/^naive\+https:/i,'https:'));
  if(u.searchParams.has('plugin')||u.searchParams.get('allowInsecure')==='1'||
     u.searchParams.get('insecure')==='1')return null;
  const host=u.hostname.toLowerCase();
  const port=Number(u.port)||(type==='ss'?8388:['trojan','vless','hysteria2','hysteria','tuic','naive','anytls'].includes(type)?443:0);
  if(!port)return null;
  if(!isPublicHost(host)||port<1||port>65535)return null;
  let name='';try{name=decodeURIComponent(u.hash.replace(/^#/,''));}catch{name=u.hash.replace(/^#/, '');}
  const flag=name.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u)?.[0];
  const cc=flag?[...flag].map(ch=>String.fromCharCode(ch.codePointAt(0)!-0x1F1E6+65)).join(''):undefined;
  return{type,host,port,transport:u.searchParams.get('type')??'tcp',uri:s,country:cc,
   meta:{name:name.slice(0,80),flag:flag??'',security:(u.searchParams.get('security')??'').slice(0,30)}};
 }catch{return null;}}
export function parseV2rayText(text:string):ParsedConfig[]{
 const body=maybeBase64Subscription(text);
 const out:ParsedConfig[]=[];
 for(const line of body.split(/\r?\n/).slice(0,20000)){
  const p=parseConfigUri(line);if(p)out.push(p);}
 return out;}
export function dedupeConfigs(list:ParsedConfig[]):ParsedConfig[]{
 const seen=new Map<string,ParsedConfig>();
 for(const c of list){
  const key=`${c.type}|${c.host}|${c.port}|${c.uri?c.uri.split('#')[0]:c.configText??''}`;
  if(!seen.has(key))seen.set(key,c);}
 return[...seen.values()];}

// ---------- Cooldown (free for everyone; 1 delivery / 30 min) ----------
export const COOLDOWN_SEC=1800;
export interface CooldownState{lastDeliveryAt:number|null;replacementUntil:number|null;}
export function cooldownDecision(state:CooldownState,unlimited:boolean,now:number,
 cooldownSec=COOLDOWN_SEC):{allowed:boolean;remainingSec:number;replacement:boolean}{
 if(unlimited)return{allowed:true,remainingSec:0,replacement:false};
 if(state.replacementUntil&&now<=state.replacementUntil)
  return{allowed:true,remainingSec:0,replacement:true};
 if(!state.lastDeliveryAt)return{allowed:true,remainingSec:0,replacement:false};
 const elapsed=now-state.lastDeliveryAt;
 if(elapsed>=cooldownSec)return{allowed:true,remainingSec:0,replacement:false};
 return{allowed:false,remainingSec:cooldownSec-elapsed,replacement:false};}
export function faRemaining(sec:number):string{
 const m=Math.ceil(sec/60);
 return m>=60?`${Math.floor(m/60)} ساعت و ${m%60} دقیقه`:`${m} دقیقه`;}
