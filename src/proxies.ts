// Proxy parsing, validation, dedupe and scoring for PUBLIC GitHub proxy lists.
// Only public, uncredentialed proxies; private/reserved IPs and localhost are blocked.
export type Protocol='mtproto'|'webproxy'|'http'|'https'|'socks4'|'socks5';
export interface ParsedProxy{protocol:Protocol;host:string;port:number;secret?:string;
 secretKind?:'plain'|'dd'|'ee';country?:string;countryName?:string;city?:string;asn?:string;
 anonymity?:string;latencyMs?:number;uptimePct?:number;}
const PRIVATE_V4=[/^10\./,/^127\./,/^192\.168\./,/^169\.254\./,/^0\./,/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
 /^172\.(1[6-9]|2\d|3[01])\./,/^192\.0\.[02]\./,/^192\.88\.99\./,/^198\.1[89]\./,
 /^198\.51\.100\./,/^203\.0\.113\./,/^22[4-9]\./,/^23\d\./,/^24\d\./,/^25[0-5]\./];
export function isPublicHost(host:string):boolean{
 const h=host.trim().toLowerCase();
 if(!h||h.length>253||h==='localhost'||/\.(local|internal|lan|home|corp|invalid|test|example)$/.test(h))return false;
 if(PRIVATE_V4.some(re=>re.test(h)))return false;
 if(h.includes(':'))return false; // no IPv6 literals in v1
 if(/^\d+\.\d+\.\d+\.\d+$/.test(h)){
  return h.split('.').every(o=>/^(0|[1-9]\d{0,2})$/.test(o)&&Number(o)<=255);}
 return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(h);}
const COUNTRY_NAMES:Record<string,string>={GERMANY:'DE',FRANCE:'FR',NETHERLANDS:'NL',FINLAND:'FI',JAPAN:'JP','UNITED STATES':'US','UNITED KINGDOM':'GB',CANADA:'CA',SINGAPORE:'SG',POLAND:'PL',SWEDEN:'SE',SPAIN:'ES',ITALY:'IT',TURKEY:'TR',RUSSIA:'RU',UKRAINE:'UA',IRAN:'IR',UAE:'AE','UNITED ARAB EMIRATES':'AE',AUSTRIA:'AT',SWITZERLAND:'CH',ROMANIA:'RO',BULGARIA:'BG',LITHUANIA:'LT',LATVIA:'LV',ESTONIA:'EE',CZECHIA:'CZ','CZECH REPUBLIC':'CZ',HUNGARY:'HU',NORWAY:'NO',DENMARK:'DK',IRELAND:'IE',BELGIUM:'BE',PORTUGAL:'PT',GREECE:'GR',CROATIA:'HR',SERBIA:'RS',MOLDOVA:'MD',GEORGIA:'GE',ARMENIA:'AM',AZERBAIJAN:'AZ',KAZAKHSTAN:'KZ',INDIA:'IN',AUSTRALIA:'AU',BRAZIL:'BR',MEXICO:'MX','SOUTH KOREA':'KR',KOREA:'KR',TAIWAN:'TW','HONG KONG':'HK',INDONESIA:'ID',MALAYSIA:'MY',THAILAND:'TH',VIETNAM:'VN',PHILIPPINES:'PH','SOUTH AFRICA':'ZA',EGYPT:'EG',ISRAEL:'IL',QATAR:'QA',BAHRAIN:'BH',KUWAIT:'KW',OMAN:'OM',PAKISTAN:'PK',BANGLADESH:'BD','SRI LANKA':'LK',NEPAL:'NP',UZBEKISTAN:'UZ',KYRGYZSTAN:'KG',TAJIKISTAN:'TJ',BELARUS:'BY',SLOVAKIA:'SK',SLOVENIA:'SI',ICELAND:'IS',LUXEMBOURG:'LU',MALTA:'MT',CYPRUS:'CY',ALBANIA:'AL','NORTH MACEDONIA':'MK',MONTENEGRO:'ME','BOSNIA AND HERZEGOVINA':'BA'};
export const validCountry=(v:unknown)=>{const c=String(v??'').trim().toUpperCase();
 if(/^[A-Z]{2}$/.test(c)&&c!=='XX')return c;return COUNTRY_NAMES[c];};
export function secretKind(secret:string):'plain'|'dd'|'ee'{
 const s=secret.toLowerCase();
 if(s.startsWith('ee'))return 'ee'; if(s.startsWith('dd'))return 'dd'; return 'plain';}
export function parseMtprotoLink(line:string):ParsedProxy|null{
 const m=line.trim().match(/(?:tg:\/\/proxy|https?:\/\/t\.me\/proxy)\?([^\s]+)/i);
 if(!m)return null;
 const q=new URLSearchParams(m[1]);
 const server=q.get('server')??'',port=Number(q.get('port')),secret=q.get('secret')??'';
 if(!isPublicHost(server)||!Number.isInteger(port)||port<1||port>65535)return null;
 if(secret.length>512||(!/^[0-9a-fA-F]{16,}$/.test(secret)&&!/^[A-Za-z0-9+/=_-]{16,}$/.test(secret)))return null;
 return{protocol:'mtproto',host:server.toLowerCase(),port,secret,secretKind:secretKind(secret)};}
export function parseWebproxyLink(line:string):ParsedProxy|null{
 const m=line.trim().match(/(?:tg:\/\/webproxy|https?:\/\/t\.me\/webproxy)\?([^\s]+)/i);
 if(!m)return null;
 const q=new URLSearchParams(m[1]);
 const host=(q.get('server')??q.get('hostname')??'').toLowerCase().split('/')[0]!;
 const secret=q.get('secret')??'';
 if(!isPublicHost(host)||!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host))return null;
 if(secret.length<8||secret.length>512||/\s/.test(secret))return null;
 return{protocol:'webproxy',host,port:443,secret,secretKind:secretKind(secret)};}
export function webproxyLink(p:{host:string;secret?:string|null}):string{
 return `https://t.me/webproxy?server=${encodeURIComponent(p.host)}&secret=${encodeURIComponent(p.secret??'')}`;}
export function socksLink(p:{host:string;port:number}):string{
 return `https://t.me/socks?server=${encodeURIComponent(p.host)}&port=${p.port}`;}
export function mtprotoLink(p:{host:string;port:number;secret?:string|null}):string{
 return `https://t.me/proxy?server=${encodeURIComponent(p.host)}&port=${p.port}&secret=${encodeURIComponent(p.secret??'')}`;}
export function parseProxyLine(line:string,defaultProtocol:Protocol='http'):ParsedProxy|null{
 const s=line.trim();if(!s||s.startsWith('#'))return null;
 const wp=parseWebproxyLink(s);if(wp)return wp;
 const tgSocks=s.match(/(?:tg:\/\/socks|https?:\/\/t\.me\/socks)\?([^\s]+)/i);
 if(tgSocks){const q=new URLSearchParams(tgSocks[1]);
  const host=(q.get('server')??'').toLowerCase(),port=Number(q.get('port'));
  if(isPublicHost(host)&&Number.isInteger(port)&&port>=1&&port<=65535)
   return{protocol:'socks5',host,port};
  return null;}
 const mt=parseMtprotoLink(s);if(mt)return mt;
 const scheme=s.match(/^(https?|socks4|socks5):\/\/([^\s/@:]+):(\d{1,5})\/?$/i);
 if(scheme){
  const host=scheme[2]!,port=Number(scheme[3]);
  if(!isPublicHost(host)||port<1||port>65535)return null;
  return{protocol:scheme[1]!.toLowerCase() as Protocol,host:host.toLowerCase(),port};}
 if(/@/.test(s))return null; // credentialed proxies are rejected
 const plain=s.match(/^([^\s/:]+):(\d{1,5})$/);
 if(plain){
  const host=plain[1]!,port=Number(plain[2]);
  if(!isPublicHost(host)||port<1||port>65535)return null;
  return{protocol:defaultProtocol,host:host.toLowerCase(),port};}
 return null;}
export function parseTxtList(text:string,defaultProtocol:Protocol='http'):ParsedProxy[]{
 const out:ParsedProxy[]=[];
 for(const line of text.split(/\r?\n/).slice(0,20000)){
  const p=parseProxyLine(line,defaultProtocol);if(p)out.push(p);}
 return out;}
export function parseMonosansJson(text:string):ParsedProxy[]{
 const arr=JSON.parse(text) as Record<string,unknown>[];
 if(!Array.isArray(arr))throw new Error('monosans: expected array');
 const out:ParsedProxy[]=[];
 for(const item of arr.slice(0,10000)){
  if(!item||typeof item!=='object')continue;
  if(item.username||item.password)continue; // no credentialed proxies
  const protocol=String(item.protocol??'').toLowerCase() as Protocol;
  const host=String(item.host??''),port=Number(item.port);
  if(!['http','https','socks4','socks5'].includes(protocol))continue;
  if(!isPublicHost(host)||!Number.isInteger(port)||port<1||port>65535)continue;
  const geo=(item.geolocation??{}) as Record<string,unknown>;
  const country=((geo.country??{}) as Record<string,unknown>).iso_code as string|undefined;
  const city=(((geo.city??{}) as Record<string,unknown>).names as Record<string,string>|undefined)?.en;
  const asn=((item.asn??{}) as Record<string,unknown>).autonomous_system_organization as string|undefined;
  out.push({protocol,host:host.toLowerCase(),port,country:validCountry(country),city:city?.slice(0,80),asn:asn?.slice(0,120),
   latencyMs:item.timeout?Math.round(Number(item.timeout)*1000):undefined});}
 return out;}
export function parseProxmintJson(text:string):ParsedProxy[]{
 const root=JSON.parse(text) as {proxies?:Record<string,unknown>[]};
 const arr=root.proxies??[];const out:ParsedProxy[]=[];
 for(const item of arr.slice(0,10000)){
  if(!item||typeof item!=='object')continue;
  const protocol=String(item.protocol??'').toLowerCase() as Protocol;
  const host=String(item.ip??item.host??''),port=Number(item.port);
  if(!['http','https','socks4','socks5'].includes(protocol))continue;
  if(!isPublicHost(host)||!Number.isInteger(port)||port<1||port>65535)continue;
  out.push({protocol,host:host.toLowerCase(),port,
   country:validCountry(item.country),
   countryName:item.countryName?String(item.countryName):undefined,
   anonymity:item.anonymity?String(item.anonymity):undefined,
   latencyMs:item.latencyMs?Number(item.latencyMs):undefined,
   uptimePct:item.uptimePct?Number(item.uptimePct):undefined});}
 return out;}
export function parseGenericJson(text:string):ParsedProxy[]{
 const root=JSON.parse(text) as unknown;
 const arr=Array.isArray(root)?root:((root as {proxies?:unknown[]}).proxies??[]);
 const out:ParsedProxy[]=[];
 for(const item of (arr as unknown[]).slice(0,10000)){
  if(!item||typeof item!=='object')continue;
  const rec=item as Record<string,unknown>;
  if(typeof item==='string'){const p=parseProxyLine(item);if(p)out.push(p);continue;}
  const protocol=String(rec.protocol??rec.type??'http').toLowerCase() as Protocol;
  const host=String(rec.host??rec.ip??rec.server??''),port=Number(rec.port);
  if(!['http','https','socks4','socks5','mtproto'].includes(protocol))continue;
  if(!isPublicHost(host)||!Number.isInteger(port)||port<1||port>65535)continue;
  if(rec.username||rec.password)continue;
  if(protocol==='mtproto'&&!rec.secret)continue;
  out.push({protocol,host:host.toLowerCase(),port,
   secret:rec.secret?String(rec.secret):undefined,
   secretKind:rec.secret?secretKind(String(rec.secret)):undefined,
   country:validCountry(rec.country),
   latencyMs:rec.latencyMs?Number(rec.latencyMs):rec.latency?Number(rec.latency):undefined,
   uptimePct:rec.uptimePct?Number(rec.uptimePct):undefined});}
 return out;}
export function parseJsonLinks(text:string):ParsedProxy[]{
 const root=JSON.parse(text) as {links?:string[]};
 const out:ParsedProxy[]=[];
 for(const link of (root.links??[]).slice(0,10000)){
  const p=parseProxyLine(String(link),'socks5');if(p)out.push(p);}
 return out;}
export function parseJsonWebproxy(text:string):ParsedProxy[]{
 const root=JSON.parse(text) as {proxies?:Record<string,unknown>[]};
 const out:ParsedProxy[]=[];
 for(const item of (root.proxies??[]).slice(0,1000)){
  const p=item.connect_url?parseWebproxyLink(String(item.connect_url)):null;
  if(!p)continue;
  out.push({...p,country:validCountry(item.country),
   latencyMs:item.latency_ms?Number(item.latency_ms):undefined});}
 return out;}
export function parseByFormat(format:string,text:string,defaultProtocol:Protocol):ParsedProxy[]{
 switch(format){
  case 'mtproto_txt':return parseTxtList(text,'mtproto').filter(p=>p.protocol==='mtproto');
  case 'webproxy_txt':return parseTxtList(text,'webproxy').filter(p=>p.protocol==='webproxy');
  case 'json_monosans':return parseMonosansJson(text);
  case 'json_proxmint':return parseProxmintJson(text);
  case 'json_generic':return parseGenericJson(text);
  case 'json_links':return parseJsonLinks(text);
  case 'json_webproxy':return parseJsonWebproxy(text);
  case 'txt_force':return parseTxtList(text,defaultProtocol)
    .filter(p=>['http','https','socks4','socks5'].includes(p.protocol))
    .map(p=>({...p,protocol:defaultProtocol,secret:undefined,secretKind:undefined}));
  case 'txt_scheme':return parseTxtList(text,defaultProtocol);
  case 'txt_ipport':return parseTxtList(text,defaultProtocol);
  default:throw new Error('unknown source format: '+format);}}
export async function dedupeKey(p:ParsedProxy):Promise<string>{
 let secretHash='';
 if(p.secret){
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.secret));
  secretHash=[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,16);}
 return `${p.protocol}|${p.host.toLowerCase()}|${p.port}|${secretHash}`;}
export function dedupeParsed(list:ParsedProxy[]):ParsedProxy[]{
 const seen=new Map<string,ParsedProxy>();
 for(const p of list){
  const key=`${p.protocol}|${p.host.toLowerCase()}|${p.port}|${p.secret??''}`;
  const prev=seen.get(key);
  if(!prev||(p.latencyMs!==undefined&&prev.latencyMs===undefined))seen.set(key,p);}
 return[...seen.values()];}
export interface ScoreInput{trustTier:number;verified:boolean;latencyMs?:number|null;
 uptimePct?:number|null;ageHours:number;protocol:Protocol;port:number;
 secretKind?:string|null;failures:number;reports:number;health:string;}
export function scoreProxy(s:ScoreInput):number{
 let score=s.trustTier*0.45;                                  // source trust 0..45
 if(s.verified)score+=15;                                     // source-checked
 if(s.health==='tcp_reachable')score+=12;
 if(s.health==='dead')score-=40;
 if(s.latencyMs!==undefined&&s.latencyMs!==null)
  score+=Math.max(0,15-Math.min(15,Math.max(0,s.latencyMs)/100));          // 0ms->15, 1500ms+->0
 if(s.uptimePct!==undefined&&s.uptimePct!==null)score+=Math.min(100,Math.max(0,s.uptimePct))*0.1;
 score+=Math.max(0,10-s.ageHours*0.5);                        // freshness, gone after 20h
 if(s.protocol==='mtproto'&&s.secretKind==='ee')score+=6;    // FakeTLS
 if(s.protocol==='mtproto'&&s.secretKind==='dd')score+=3;
 if(s.port===443)score+=4;
 score-=s.failures*8;score-=s.reports*5;
 return Math.round(Math.max(0,Math.min(100,score))*10)/10;}
export function isExpired(lastSeenAt:number,now:number,ttlHours=48):boolean{
 return now-lastSeenAt>ttlHours*3600;}
export function proxyToLine(p:{protocol:string;host:string;port:number;secret?:string|null}):string{
 if(p.protocol==='mtproto')return mtprotoLink(p);
 if(p.protocol==='webproxy')return webproxyLink(p);
 return `${p.protocol}://${p.host}:${p.port}`;}
export const HEALTH_LABELS:Record<string,string>={
 verified:'✅ سالم — بررسی‌شده توسط ما',source_verified:'✅ بررسی‌شده توسط منبع',
 tcp_reachable:'🟢 قابل دسترس (TCP)',untested:'⚪ تست‌نشده',
 quarantine:'🟠 قرنطینه — در حال بازبینی',dead:'🔴 از کار افتاده'};
export const SAFETY_WARNING='⚠️ این اتصال عمومی است؛ برای بانک و حساب‌های حساس از آن استفاده نکن.';

export function isSafeSourceUrl(raw:string):boolean{
 try{const u=new URL(raw);
  return u.protocol==='https:'&&!u.username&&!u.password&&
   (!u.port||u.port==='443')&&isPublicHost(u.hostname)&&raw.length<=500;
 }catch{return false;}}
