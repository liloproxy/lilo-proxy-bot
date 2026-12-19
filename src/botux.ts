// Proxy/config-only UX (Persian). Free for everyone; 30-min cooldown.
import { reply, code, type Ctx } from './v2common';
import { esc, faNum, fmtDate, nowSec, parsePositiveInt, csvEscape } from './utils';
import { isSafeSourceUrl } from './proxies';
import { btn } from './telegram';
import { backMenu, mainMenu, sectionMenu, welcomeText, helpTextFor, langOf } from './menus';
import { isAdmin, audit, deleteMyData } from './db';
import { mtprotoLink, webproxyLink, socksLink, proxyToLine, HEALTH_LABELS, SAFETY_WARNING } from './proxies';
import { checkProxy, recordCheck } from './healthcheck';
import { deliverProxies, reportDead, listSources, refreshDueSources, refreshSource,
 healthCheckBatch, proxyStats, type ProxyRow, type ProxyFilter } from './proxystore';
import { deliverConfig, reportConfigDead, configStats, configHealthBatch,
 queryConfigs, checkConfig, recordConfigCheck, type ConfigRow, type ConfigFilter } from './configstore';
import { grantReplacementIfRecent, checkCooldown, claimCooldown, consumeCooldown, releaseCooldown, refundCooldown, cooldownSec, maintenanceOn } from './cooldown';
import { parseProxyLine, dedupeKey } from './proxies';
import { parseConfigUri } from './configs';
import { guideText, guideFor, deliveryGuideButtons, GUIDE_PROTOCOLS, PLATFORMS,
 PLATFORM_LABEL, isPlatform, type Platform } from './guides';
import { faRemaining } from './configs';
import { OPERATORS, operatorLabel, recordFeedback, pickBest, ensureReferralCode,
 registerReferral, uptimeSparkline } from './phases';
import { getOrCreateSubToken } from './webapp';
import { b64utf8, clashOutbound, singboxOutbound, V2RAY_TYPES } from './subgen';
export const flagEmoji=(cc:string)=>/^[A-Z]{2}$/.test(cc)?String.fromCodePoint(...[...cc].map(c=>0x1F1E6+c.charCodeAt(0)-65)):'🌍';
export const userLang=langOf;
export const deviceOf=(u:{device?:string|null}):Platform|null=>
 u.device&&isPlatform(u.device)?u.device:null;
// D1-outage degradation: DB-backed extras reply honestly instead of
// throwing 'internal error'; pool delivery/menu keep working.
export const DEGRADED_MSG='⏳ این بخش موقتاً در دسترس نیست (محدودیت روزانه دیتابیس)؛ تحویل پروکسی/کانفیگ از مخزن سالم ادامه دارد. چند ساعت دیگر دوباره امتحان کن.';
async function dbTry<T>(fn:()=>Promise<T>,fallback:T):Promise<T>{
 try{return await fn();}catch{return fallback;}}
export function deviceButtons(lang:'fa'|'en'='fa',current?:Platform|null){
 return [PLATFORMS.slice(0,3).map(p=>btn((current===p?'✅ ':'')+PLATFORM_LABEL[p][lang],`device:${p}`)),
  PLATFORMS.slice(3).map(p=>btn((current===p?'✅ ':'')+PLATFORM_LABEL[p][lang],`device:${p}`))];}
function appLine(protocol:string,user:{device?:string|null},lang:'fa'|'en'){
 const d=deviceOf(user);if(!d)return '';
 const g=guideFor(protocol,d);
 return lang==='en'?`\n📲 App: <b>${esc(g.app.name)}</b>${g.alt?' · alt: '+esc(g.alt.name):''}`
  :`\n📲 برنامه اتصال: <b>${esc(g.app.name)}</b>${g.alt?' · جایگزین: '+esc(g.alt.name):''}`;}
export const METHOD_FA:Record<string,string>={'tcp-connect':'اتصال TCP','tcp-tls':'اتصال TCP/TLS','socks5-handshake':'هندشیک SOCKS5','socks4-handshake':'هندشیک SOCKS4','http-get':'درخواست واقعی HTTP','https-connect':'CONNECT واقعی','faketls-tls':'TLS FakeTLS','mtproto-tcp':'TCP + تأیید منبع','webproxy-https':'HTTPS 443','udp-source-verified':'UDP — تأیید تازه منبع','openvpn-udp-source':'OpenVPN UDP — تأیید تازه منبع'};
export const methodFa=(m:string|null)=>m?(METHOD_FA[m]??m):'';

// QR is intentionally NOT generated via a third-party service: that would leak
// WireGuard private keys / V2Ray credentials in the request URL.
export const METHOD_EN:Record<string,string>={'tcp-connect':'TCP connect','tcp-tls':'TCP/TLS','socks5-handshake':'SOCKS5 handshake','socks4-handshake':'SOCKS4 handshake','http-get':'real HTTP request','https-connect':'real CONNECT','faketls-tls':'FakeTLS TLS','mtproto-tcp':'TCP + source-verified','webproxy-https':'HTTPS 443','udp-source-verified':'UDP — fresh source-verified','openvpn-udp-source':'OpenVPN UDP — fresh source-verified'};
export function proxyCard(p:ProxyRow,lang:'fa'|'en'='fa'):string{
 if(lang==='en'){const ageMin=Math.max(0,Math.round((nowSec()-p.last_seen_at)/60));
  return [`🔌 <b>${esc(p.protocol.toUpperCase())}</b> #${p.id} | score ${Math.round(p.score)}/100`,
   code(proxyToLine(p)),
   `${p.health}${p.health_method?' ('+esc(METHOD_EN[p.health_method]??p.health_method)+')':''}${p.secret_kind==='ee'?' | FakeTLS 🛡':''}`,
   `${p.country?flagEmoji(p.country)+' '+esc(p.country_name??p.country)+' | ':''}${p.latency_ms?'⚡ '+p.latency_ms+'ms | ':''}seen ${ageMin} min ago`].join('\n');}
 const ageMin=Math.max(0,Math.round((nowSec()-p.last_seen_at)/60));
 return [`🔌 <b>${esc(p.protocol.toUpperCase())}</b> #${p.id} | امتیاز ${faNum(Math.round(p.score))}/۱۰۰`,
  code(proxyToLine(p)),
  `${HEALTH_LABELS[p.health]??p.health}${p.health_method?' ('+esc(methodFa(p.health_method))+')':''}${p.last_health_at?' | بررسی: '+fmtDate(p.last_health_at):''}${p.secret_kind==='ee'?' | FakeTLS 🛡':''}`,
  `${p.country?`${flagEmoji(p.country)} ${esc(p.country_name??p.country)}${p.city?'، '+esc(p.city):''}${p.asn?' | '+esc(p.asn):''} | `:''}${p.latency_ms?`⚡ ${faNum(p.latency_ms)}ms | `:''}تازگی: ${faNum(ageMin)} دقیقه پیش`].join('\n');}
function deliveryErrorButtons(retry?:string){
 const rows:ReturnType<typeof btn>[][]=[];
 if(retry)rows.push([btn('🔁 دوباره امتحان کن',retry),btn('⚡ سریع‌ترین پروکسی','getproxy:fastest')]);
 rows.push([btn('🔔 خبرم کن وقتی آماده شد','notify_on'),btn('⏳ زمان انتظار من','cooldown')]);
 rows.push(...backMenu);return rows;}
async function sendProxyDelivery(ctx:Ctx,f:ProxyFilter,retry?:string){
 const r=await deliverProxies(ctx.env,ctx.user,f,1);
 if(!r.ok){await reply(ctx,'❌ '+esc(r.error??'خطا'),deliveryErrorButtons(retry));return;}
 for(const p of r.proxies){
  const buttons=[];
  if(p.protocol==='mtproto')buttons.push([{text:'🚀 اتصال در تلگرام',url:mtprotoLink(p)}]);
  if(p.protocol==='webproxy')buttons.push([{text:'🌐 اتصال WEB در تلگرام',url:webproxyLink(p)}]);
  if(p.protocol==='socks5')buttons.push([{text:'🧦 اتصال SOCKS5 در تلگرام',url:socksLink(p)}]);
  const line=proxyToLine(p);
  buttons.push([line.length<=256?{text:'📋 کپی',copy_text:{text:line}}:btn('📋 کپی',`copy:p:${p.id}`),
   btn('⭐ علاقه‌مندی',`fav:${p.id}`),btn('🔴 خراب است',`report:${p.id}`)]);
  buttons.push(...deliveryGuideButtons(p.protocol==='socks5'?'tgsocks':p.protocol,
   deviceOf(ctx.user),userLang(ctx.user)));
  buttons.push([btn('⬅️ منوی اصلی','home')]);
  try{const did=r.deliveryIds?.[r.proxies.indexOf(p)];
  if(did)buttons.push([btn('✅ وصل شد',`fb:p:${did}:1`),btn('❌ وصل نشد',`fb:p:${did}:0`)]);
  await ctx.tg.send(ctx.chatId,proxyCard(p,userLang(ctx.user))+appLine(p.protocol==='socks5'?'tgsocks':p.protocol,ctx.user,userLang(ctx.user))+(r.replacement?'\n♻️ جایگزین رایگان':'')+'\n'+SAFETY_WARNING,buttons);}
  catch(e){await refundCooldown(ctx.env,ctx.user,'proxy:'+(f.protocol??'any'),p.id);
   await ctx.env.DB.prepare('DELETE FROM proxy_deliveries WHERE telegram_id=? AND proxy_id=? AND created_at>?')
    .bind(ctx.user.telegram_id,p.id,nowSec()-300).run().catch(()=>undefined);throw e;}}}
function configMeta(c:ConfigRow):Record<string,unknown>{
 try{return c.meta?JSON.parse(c.meta):{};}catch{return{};}}
export function configCard(c:ConfigRow,lang:'fa'|'en'='fa'):string{
 if(lang==='en'){const m=configMeta(c);
  const lines=[`🔐 <b>${esc(c.type.toUpperCase())}</b> #${c.id} | score ${Math.round(c.score)}/100`,
   `${c.country?flagEmoji(c.country):'🌍'} ${esc(c.country_name??c.country??'—')} | ${code(c.host+':'+c.port)}${c.transport?' | '+esc(c.transport):''}`,
   `${c.health}${c.health_method?' ('+esc(METHOD_EN[c.health_method]??c.health_method)+')':''}`,
   c.latency_ms?'⚡ ping: '+c.latency_ms+'ms':''];
  if(['sstp','l2tp','softether'].includes(c.type))lines.push(`👤 user: ${code('vpn')} | 🔑 pass: ${code('vpn')}${c.type==='l2tp'?' | PSK: '+code('vpn'):''}`);
  if(c.type==='vpngate'||c.type==='openvpn')lines.push('📄 Sanitized .ovpn file follows.');
  if(c.uri)lines.push(code(c.uri));
  return lines.filter(Boolean).join('\n');}
 const m=configMeta(c);
 const lines=[`🔐 <b>${esc(c.type.toUpperCase())}</b> #${c.id} | امتیاز ${faNum(Math.round(c.score))}/۱۰۰`,
  `${c.country?flagEmoji(c.country):'🌍'} ${esc(c.country_name??c.country??'—')} | ${code(c.host+':'+c.port)}${c.transport?' | '+esc(c.transport):''}`,
  `${HEALTH_LABELS[c.health]??c.health}${c.health_method?' ('+esc(methodFa(c.health_method))+')':''}${c.last_health_at?' | بررسی: '+fmtDate(c.last_health_at):''}`,
  c.latency_ms?`⚡ پینگ: ${faNum(c.latency_ms)}ms`:''];
 if(c.type==='sstp')lines.push(`👤 نام کاربری: ${code('vpn')} | 🔑 رمز: ${code('vpn')}`,
  `L2TP/IPsec: کاربر/رمز ${code('vpn')} | کلید مشترک (PSK): ${code('vpn')}`,
  'SoftEther: پورت‌های 443/992/1194/5555');
 if(c.type==='l2tp')lines.push(`👤 نام کاربری: ${code('vpn')} | 🔑 رمز: ${code('vpn')} | PSK: ${code('vpn')}`);
 if(c.type==='softether')lines.push(`👤 نام کاربری: ${code('vpn')} | 🔑 رمز: ${code('vpn')} | پورت‌ها: 443/992/1194/5555`);
 if(c.type==='vpngate'||c.type==='openvpn')
  lines.push(`سرور: ${esc(String(m.hostName??''))} | سرعت: ${m.speed?faNum(Math.round(Number(m.speed)/1e6))+' Mbps':'—'} | نشست فعال: ${m.sessions?faNum(Number(m.sessions)):'—'}`,
   '📄 فایل .ovpn پاک‌سازی‌شده در پیام بعدی ارسال می‌شود.');
 if(c.type==='wireguard'&&m.peerKeyUnknown)lines.push('⚠️ این کانفیگ فقط لینک است و کلید عمومی سرور را ندارد؛ اگر برنامه‌ات قبول نکرد، «خراب است» را بزن.');
 if(c.uri)lines.push(code(c.uri));
 return lines.filter(Boolean).join('\n');}
async function sendConfigDelivery(ctx:Ctx,f:ConfigFilter,retry?:string){
 const r=await deliverConfig(ctx.env,ctx.user,f);
 if(!r.ok||!r.config){await reply(ctx,'❌ '+esc(r.error??'خطا'),deliveryErrorButtons(retry));return;}
 const c=r.config;
 const copyBtn=(c.uri&&c.uri.length<=256)?{text:'📋 کپی کانفیگ',copy_text:{text:c.uri}}
  :{text:'📋 کپی سرور',copy_text:{text:c.host+':'+c.port}};
 const buttons=[[copyBtn,btn('⭐ علاقه‌مندی',`cfav:${c.id}`),btn('🔴 خراب است',`creport:${c.id}`)],
  ...deliveryGuideButtons(c.type,deviceOf(ctx.user),userLang(ctx.user)),
  [btn('⬅️ منوی اصلی','home')]];
 try{if(r.deliveryId)buttons.push([btn('✅ وصل شد',`fb:c:${r.deliveryId}:1`),btn('❌ وصل نشد',`fb:c:${r.deliveryId}:0`)]);
  await ctx.tg.send(ctx.chatId,configCard(c,userLang(ctx.user))+appLine(c.type,ctx.user,userLang(ctx.user))+(r.replacement?'\n♻️ جایگزین رایگان':'')+'\n'+SAFETY_WARNING,buttons);}
 catch(e){await refundCooldown(ctx.env,ctx.user,'config:'+c.type,c.id);throw e;}
 if(c.config_text&&(c.type==='vpngate'||c.type==='openvpn')){
  await ctx.tg.sendDocument(ctx.chatId,`lilo-${c.type}-${c.country??'xx'}-${c.id}.ovpn`,
   c.config_text,`📄 OpenVPN ${esc(c.country_name??'')} — ${c.host}:${c.port}`)
   .catch(async()=>{await reply(ctx,'⚠️ ارسال فایل .ovpn ناموفق بود؛ «خراب است» را بزن تا جایگزین رایگان بگیری.');});}
 if(c.config_text&&c.type==='wireguard'){
  await ctx.tg.sendDocument(ctx.chatId,`lilo-wireguard-${(c.country??'xx').toLowerCase()}-${c.id}.conf`,c.config_text,
   `🔑 WireGuard ${c.host}:${c.port}`)
   .catch(async()=>{await reply(ctx,'⚠️ ارسال فایل .conf ناموفق بود؛ «خراب است» را بزن تا جایگزین رایگان بگیری.');});
  }}
async function sendSubscription(ctx:Ctx,kind:'clash'|'singbox'|'sub64'){
 const cd=await claimCooldown(ctx.env,ctx.user);
 if(!cd.allowed){await reply(ctx,'❌ '+esc(cd.error??''));return;}
 try{
  const rows=(await queryConfigs(ctx.env,{types:V2RAY_TYPES,limit:50,healthyOnly:true}))
   .filter(c=>c.uri&&['vless','vmess','trojan','ss'].includes(c.type)).slice(0,30);
  if(!rows.length){await releaseCooldown(ctx.env,ctx.user,cd.token);
   await reply(ctx,'کانفیگ سالمِ بررسی‌شده‌ای برای ساخت اشتراک نیست (زمان انتظارت مصرف نشد).');return;}
  let content='',name='';
  if(kind==='sub64'){name='lilo-subscription.txt';content=b64utf8(rows.map(c=>c.uri).join('\n'));}
  else if(kind==='clash'){
   const lines=rows.map(clashOutbound).filter(Boolean) as string[];
   if(!lines.length){await releaseCooldown(ctx.env,ctx.user,cd.token);
    await reply(ctx,'کانفیگ قابل تبدیل به Clash نیست (زمان انتظارت مصرف نشد).');return;}
   name='lilo-clash.yaml';
   const names=lines.map(l=>{try{return JSON.parse(l.match(/name: ("(?:[^"\\]|\\.)*")/)![1]!) as string;}catch{return 'LILO';}});
   content='proxies:\n'+lines.join('\n')+'\nproxy-groups:\n  - {name: LILO, type: select, proxies: ['+
    names.map(n=>JSON.stringify(n)).join(', ')+']}\nrules:\n  - MATCH,LILO\n';}
  else{
   const outs=rows.map(singboxOutbound).filter(Boolean);
   if(!outs.length){await releaseCooldown(ctx.env,ctx.user,cd.token);
    await reply(ctx,'کانفیگ قابل تبدیل به sing-box نیست (زمان انتظارت مصرف نشد).');return;}
   name='lilo-singbox.json';
   content=JSON.stringify({outbounds:[...outs,
    {type:'selector',tag:'LILO',outbounds:outs.map(o=>(o as {tag:string}).tag)},
    {type:'direct',tag:'direct'}],
    route:{final:'LILO'}},null,2);}
  await ctx.tg.sendDocument(ctx.chatId,name,content,
   `📦 اشتراک ${kind} از ${faNum(kind==='clash'?content.split('\n').filter(l=>l.startsWith('  - {name:')).length:kind==='singbox'?JSON.parse(content).outbounds.length-2:rows.length)} کانفیگ سالم بررسی‌شده`);
  await consumeCooldown(ctx.env,ctx.user,kind,rows[0]!.id,cd.replacement,cd.token);
 }catch(e){await releaseCooldown(ctx.env,ctx.user,cd.token);throw e;}}

export async function botCommand(ctx:Ctx):Promise<boolean>{
 const{env,user}=ctx;
 switch(ctx.cmd){
  case '/start':case '/menu':case '/proxy':case '/proxies':{
   if(ctx.args[0]?.startsWith('ref_'))
    await registerReferral(env,user,ctx.args[0].slice(4)).catch(()=>false);
   const s=await proxyStats(env).catch(()=>({deliverable:0,sources:0}));
   const cs=await configStats(env).catch(()=>({byType:[] as {type:string;n:number;healthy:number}[]}));
   const cfgFresh=cs.byType.reduce((a,b)=>a+b.healthy,0);
   const cdMin=Math.max(1,Math.round(await cooldownSec(env,user)/60));
   const askDevice=!deviceOf(user);
   await ctx.tg.send(ctx.chatId,
    welcomeText(user,cdMin)+`\n\n📊 آماده تحویل: ${faNum(s.deliverable)} پروکسی | ${faNum(cfgFresh)} کانفیگ | ${faNum(s.sources)} منبع فعال`+
    (askDevice?'\n\n📱 برای اینکه برنامه و آموزش درست هر کانفیگ را نشان بدهم، دستگاهت را انتخاب کن (فقط یک بار):':''),
    askDevice?[...deviceButtons(userLang(user)),...mainMenu(user)]:mainMenu(user));
   return true;}
  case '/help':await reply(ctx,helpTextFor(userLang(user),Math.max(1,Math.round(await cooldownSec(env)/60))));return true;
  case '/mtproto':await sendProxyDelivery(ctx,{protocol:'mtproto'},'getproxy:mtproto');return true;
  case '/webproxy':await sendProxyDelivery(ctx,{protocol:'webproxy'},'getproxy:webproxy');return true;
  case '/tgsocks':await sendProxyDelivery(ctx,{protocol:'socks5'},'getproxy:tgsocks');return true;
  case '/socks5':await sendProxyDelivery(ctx,{protocol:'socks5'},'getproxy:tgsocks');return true;
  case '/socks4':await sendProxyDelivery(ctx,{protocol:'socks4'});return true;
  case '/http':await sendProxyDelivery(ctx,{protocol:'http'});return true;
  case '/https':await sendProxyDelivery(ctx,{protocol:'https'});return true;
  case '/faketls':await sendProxyDelivery(ctx,{protocol:'mtproto',fakeTlsOnly:true},'getproxy:faketls');return true;
  case '/fastest':await sendProxyDelivery(ctx,{fastest:true},'getproxy:fastest');return true;
  case '/vpngate':await sendConfigDelivery(ctx,{type:'vpngate'},'getconfig:vpngate');return true;
  case '/sstp':await sendConfigDelivery(ctx,{type:'sstp'},'getconfig:sstp');return true;
  case '/openvpn':await sendConfigDelivery(ctx,{type:'openvpn'},'getconfig:openvpn');return true;
  case '/wireguard':await sendConfigDelivery(ctx,{type:'wireguard'},'getconfig:wireguard');return true;
  case '/v2ray':await sendConfigDelivery(ctx,{types:V2RAY_TYPES},'getconfig:v2ray');return true;
  case '/vless':await sendConfigDelivery(ctx,{type:'vless'},'getconfig:vless');return true;
  case '/vmess':await sendConfigDelivery(ctx,{type:'vmess'},'getconfig:vmess');return true;
  case '/trojan':await sendConfigDelivery(ctx,{type:'trojan'},'getconfig:trojan');return true;
  case '/ss':await sendConfigDelivery(ctx,{type:'ss'},'getconfig:ss');return true;
  case '/hysteria2':await sendConfigDelivery(ctx,{type:'hysteria2'},'getconfig:hysteria2');return true;
  case '/clash':await sendSubscription(ctx,'clash');return true;
  case '/singbox':await sendSubscription(ctx,'singbox');return true;
  case '/l2tp':await sendConfigDelivery(ctx,{type:'l2tp'},'getconfig:l2tp');return true;
  case '/softether':await sendConfigDelivery(ctx,{type:'softether'},'getconfig:softether');return true;
  case '/sub64':await sendSubscription(ctx,'sub64');return true;
  case '/newest':await sendConfigDelivery(ctx,{types:V2RAY_TYPES,newest:true});return true;
  case '/lowestping':await sendConfigDelivery(ctx,{types:[...V2RAY_TYPES,'vpngate','sstp'],fastest:true});return true;
  case '/random':await sendProxyDelivery(ctx,{random:true});return true;
  case '/best':{
   if(!user.operator){await reply(ctx,'📶 اول اپراتورت را انتخاب کن تا بهترین اتصال برای شبکه تو را پیدا کنم:',
    [Object.entries(OPERATORS).map(([k,v])=>btn(v,'operator:'+k)),...backMenu]);return true;}
   const pick=await pickBest(env,user);
   if(!pick){await reply(ctx,'در این لحظه مخزن سالم خالی است؛ چند دقیقه دیگر امتحان کن.');return true;}
   await reply(ctx,`🎯 بهترین اتصال برای ${esc(operatorLabel(user.operator))}: <b>${esc(pick.label)}</b> (امتیاز هوشمند ${faNum(Math.round(pick.score))})`);
   if(pick.kind==='p')await sendProxyDelivery(ctx,{id:pick.id},'best');
   else await sendConfigDelivery(ctx,{id:pick.id},'best');
   return true;}
  case '/operator':{
   await reply(ctx,`📶 اپراتور فعلی: <b>${esc(operatorLabel(user.operator))}</b>\nاپراتورت را انتخاب کن تا رتبه‌بندی بر اساس تجربه همان شبکه باشد:`,
    [Object.entries(OPERATORS).map(([k,v])=>btn((user.operator===k?'✅ ':'')+v,'operator:'+k)),...backMenu]);
   return true;}
  case '/invite':{
   const codeRef=await dbTry(()=>ensureReferralCode(env,user.telegram_id),null);
   if(!codeRef){await reply(ctx,DEGRADED_MSG,backMenu);return true;}
   const stats=await dbTry(async()=>env.DB.prepare(`SELECT COUNT(*) total,SUM(rewarded_at IS NOT NULL) rewarded
    FROM referrals WHERE inviter_id=?`).bind(user.telegram_id)
    .first<{total:number;rewarded:number}>(),null);
   const link=`https://t.me/${env.BOT_USERNAME??'LiloProxyBot'}?start=ref_${codeRef}`;
   await reply(ctx,`🎁 <b>دعوت دوستان — کاملاً رایگان</b>\nلینک تو:\n${code(link)}\nهر دوست جدیدی که اولین پروکسی‌اش را بگیرد، زمان انتظارت <b>۱۰ دقیقه کمتر</b> می‌شود (حداقل ۵ دقیقه).\nدعوت‌ها: ${faNum(stats?.total??0)} | پاداش‌گرفته: ${faNum(stats?.rewarded??0)} | کاهش فعلی: ${faNum(user.cooldown_bonus_min??0)} دقیقه`,
    [[{text:'📤 اشتراک‌گذاری لینک دعوت',url:'https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('پروکسی و کانفیگ سالم رایگان')}],[...backMenu].flat()]);
   return true;}
  case '/mysub':{
   const base=(env.PUBLIC_URL??'https://lilo-proxy-bot.liloproxy.workers.dev').replace(/\/$/,'');
   const token=await dbTry(()=>getOrCreateSubToken(env,user.telegram_id,ctx.args[0]==='rotate'),undefined);
   if(token===undefined){await reply(ctx,DEGRADED_MSG,backMenu);return true;}
   if(!token){await reply(ctx,'🔗 اشتراک شخصی تو فعال است (لینک فقط یک بار نشان داده می‌شود).\nبرای ساخت لینک جدید و باطل‌کردن قبلی: /mysub rotate');return true;}
   await reply(ctx,`🔗 <b>اشتراک شخصی خودکاربه‌روز</b> (این لینک را نگه دار؛ فقط همین یک بار نشان داده می‌شود)\nV2Ray:\n${code(base+'/sub/'+token)}\nClash:\n${code(base+'/sub/'+token+'/clash')}\nsing-box:\n${code(base+'/sub/'+token+'/singbox')}\n⏳ به‌روزرسانی حداکثر یک بار در هر زمان انتظار؛ باطل‌کردن: /mysub rotate`);
   return true;}
  case '/alerts':{
   if(ctx.args[0]==='off'){await env.DB.prepare('DELETE FROM alert_subs WHERE telegram_id=?')
     .bind(user.telegram_id).run();await reply(ctx,'🔕 هشدار کانفیگ جدید خاموش شد.');return true;}
   const cc=(ctx.args[0]??'').toUpperCase();
   const proto=(ctx.args[1]??'').toLowerCase();
   if(ctx.args[0]&&!/^[A-Z]{2}$/.test(cc)){await reply(ctx,'فرمت: /alerts DE vless یا /alerts DE یا /alerts off');return true;}
   await env.DB.prepare(`INSERT OR IGNORE INTO alert_subs(telegram_id,country,protocol,created_at)
    VALUES(?,?,?,?)`).bind(user.telegram_id,/^[A-Z]{2}$/.test(cc)?cc:'',proto,nowSec()).run();
   await reply(ctx,`🔔 هشدار روشن شد${cc?' برای '+esc(cc):''}${proto?' | '+esc(proto):''}؛ حداکثر روزی یک پیام. خاموش: /alerts off`);
   return true;}
  case '/app':{
   await reply(ctx,'📱 مینی‌اپ Lilo Proxy:',[[{text:'📱 باز کردن مینی‌اپ',
    web_app:{url:(env.PUBLIC_URL??'https://lilo-proxy-bot.liloproxy.workers.dev')+'/app'}}],...backMenu]);
   return true;}
  case '/cooldown':{
   const cd=await checkCooldown(env,user);const total=await cooldownSec(env);
   await reply(ctx,cd.allowed?'✅ الان می‌توانی پروکسی/کانفیگ بگیری.':
    cd.remainingSec<=0?esc(cd.error??'موقتاً در دسترس نیست.')
    :`⏳ ${faRemaining(cd.remainingSec)} تا تحویل بعدی (هر ${faNum(Math.round(total/60))} دقیقه یک مورد رایگان).`,
    cd.allowed?mainMenu(user):[[btn('🔔 وقتی آماده شد خبرم کن','notify_on')],...backMenu]);
   return true;}
  case '/notify':{
   if(!ctx.args[0]){
    const cur=await env.DB.prepare('SELECT country FROM notify_optin WHERE telegram_id=? AND kind=?')
     .bind(user.telegram_id,'cooldown').first<{country:string|null}>();
    await reply(ctx,cur?'🔔 اطلاع‌رسانی پایان زمان انتظار روشن است. خاموش: /notify off':'🔕 اطلاع‌رسانی خاموش است. روشن: /notify on');return true;}
   const on=ctx.args[0]!=='off';const cc=(ctx.args[1]??'').toUpperCase();
   if(on)await env.DB.prepare('INSERT OR REPLACE INTO notify_optin(telegram_id,kind,country,created_at) VALUES(?,?,?,?)')
    .bind(user.telegram_id,'cooldown',/^[A-Z]{2}$/.test(cc)?cc:null,nowSec()).run();
   else await env.DB.prepare('DELETE FROM notify_optin WHERE telegram_id=?').bind(user.telegram_id).run();
   await reply(ctx,on?'🔔 اطلاع‌رسانی پایان زمان انتظار روشن شد (فقط پایان زمان انتظار؛ هشدار کشور خاص نداریم).':'🔕 اطلاع‌رسانی خاموش شد.');
   return true;}
  case '/lang':{
   const cur=userLang(user);const next=cur==='fa'?'en':'fa';
   let state:Record<string,unknown>={};try{state=JSON.parse(user.state_data??'{}');}catch{/*reset*/}
   state.lang=next;
   await dbTry(async()=>{await env.DB.prepare('UPDATE users SET state_data=? WHERE telegram_id=?')
    .bind(JSON.stringify(state),user.telegram_id).run();},undefined);
   await reply(ctx,next==='en'?'🌐 Language: English (menus, help & delivery cards).':'🌐 زبان: فارسی (منو و راهنما)',
    mainMenu({...user,state_data:JSON.stringify(state)},next));
   return true;}
  case '/device':{
   const arg=(ctx.args[0]??'').toLowerCase();
   if(isPlatform(arg)){await dbTry(async()=>{await env.DB.prepare(
     'UPDATE users SET device=? WHERE telegram_id=?').bind(arg,user.telegram_id).run();},undefined);
    user.device=arg;
    await reply(ctx,`📱 دستگاهت ثبت شد: <b>${PLATFORM_LABEL[arg][userLang(user)]}</b>\nاز این به بعد روی هر تحویل، برنامه و آموزش همان دستگاه را می‌بینی.`,mainMenu(user));return true;}
   await reply(ctx,`📱 دستگاه فعلی: <b>${deviceOf(user)?PLATFORM_LABEL[deviceOf(user)!][userLang(user)]:'ثبت نشده'}</b>\nدستگاهت را انتخاب کن تا برنامه و آموزش درست هر کانفیگ را نشان بدهم:`,
    [...deviceButtons(userLang(user),deviceOf(user)),...backMenu]);return true;}
  case '/apps':{
   const a0=(ctx.args[0]??'').toLowerCase();const a1=(ctx.args[1]??'').toLowerCase();
   const plat=isPlatform(a0)?a0:deviceOf(user);
   const proto=GUIDE_PROTOCOLS.includes(a1)?a1:GUIDE_PROTOCOLS.includes(a0)?a0:null;
   if(!plat){await reply(ctx,'📱 اول دستگاهت را انتخاب کن:',[...deviceButtons(userLang(user)),...backMenu]);return true;}
   if(!proto){await reply(ctx,`📲 <b>برنامه اتصال برای ${PLATFORM_LABEL[plat][userLang(user)]}</b>\nنوع اتصال را انتخاب کن:`,
     [...GUIDE_PROTOCOLS.reduce<string[][]>((rows,x,i)=>{if(i%3===0)rows.push([]);rows[rows.length-1]!.push(x);return rows;},[])
      .map(row=>row.map(x=>btn(x,`guide2:${x}:${plat}`))),...backMenu]);return true;}
   const g=guideFor(proto,plat);
   await reply(ctx,guideText(proto,plat,userLang(user)),
    [...deliveryGuideButtons(proto,plat,userLang(user)),...backMenu]);return true;}
  case '/guide':{
   const proto=(ctx.args[0]??'').toLowerCase();const plat=(ctx.args[1]??'').toLowerCase();
   if(!GUIDE_PROTOCOLS.includes(proto)||!(PLATFORMS as readonly string[]).includes(plat)){
    await reply(ctx,'📖 راهنمای اتصال — پروتکل را انتخاب کن:',
     GUIDE_PROTOCOLS.reduce<string[][]>((rows,p,i)=>{if(i%3===0)rows.push([]);rows[rows.length-1]!.push(p);return rows;},[])
      .map(row=>row.map(p=>btn(p,`guide:${p}`))));
    return true;}
   await reply(ctx,guideText(proto,plat,userLang(user)),
    [...deliveryGuideButtons(proto,plat as Platform,userLang(user)),...backMenu]);return true;}
  case '/find':{
   const alias:Record<string,string>={shadowsocks:'ss',hy2:'hysteria2',tg:'mtproto',web:'webproxy'};
   const kind=alias[(ctx.args[0]??'').toLowerCase()]??(ctx.args[0]??'').toLowerCase();
   const cc=(ctx.args[1]??'').toUpperCase();const port=Number(ctx.args[2]??0);
   if(ctx.args[1]&&!/^[A-Z]{2}$/.test(cc)){await reply(ctx,'کد کشور باید دو حرف باشد؛ مثال: /find vless DE 443');return true;}
   if(ctx.args[2]&&(!Number.isInteger(port)||port<1||port>65535)){await reply(ctx,'پورت معتبر نیست (۱ تا ۶۵۵۳۵).');return true;}
   const country=/^[A-Z]{2}$/.test(cc)?cc:undefined;
   if(kind==='v2ray'){await sendConfigDelivery(ctx,{types:V2RAY_TYPES,country,port:port||undefined});return true;}
   if(['vpngate','sstp','l2tp','softether','openvpn','wireguard',...V2RAY_TYPES].includes(kind)){
    await sendConfigDelivery(ctx,{type:kind,country,port:port||undefined});return true;}
   if(['mtproto','webproxy','socks5','socks4','http','https'].includes(kind)){
    await sendProxyDelivery(ctx,{protocol:kind,country});return true;}
   await reply(ctx,'فرمت: /find vless DE 443 یا /find mtproto DE\nانواع: mtproto webproxy socks5 socks4 http https vpngate sstp openvpn wireguard v2ray vless vmess trojan ss hysteria2');return true;}
  case '/countries':{
   const now=nowSec();
   const r=await dbTry(async()=>env.DB.prepare(`SELECT country,COUNT(*) n FROM proxies
     WHERE active=1 AND expires_at>? AND country IS NOT NULL AND length(country)=2
     AND health IN ('verified','tcp_reachable','source_verified')
     AND (last_health_at>? OR (health='source_verified' AND last_seen_at>?))
     GROUP BY country ORDER BY n DESC LIMIT 24`).bind(now,now-3600,now-1800)
     .all<{country:string;n:number}>(),null);
   if(!r){await reply(ctx,DEGRADED_MSG+'\nبرای تحویل فوری /fastest یا /mtproto را بزن.',backMenu);return true;}
   const rows=(r.results??[]).reduce<{country:string;n:number}[][]>((acc,c,i)=>{
    if(i%4===0)acc.push([]);acc[acc.length-1]!.push(c);return acc;},[]);
   await reply(ctx,(r.results??[]).length?'🌍 <b>انتخاب کشور</b> (فقط کشورهای دارای پروکسی سالم آماده تحویل):':'🌍 فعلاً کشوری با پروکسی سالم آماده تحویل نیست؛ /fastest را امتحان کن.',
    [...rows.map(row=>row.map(c=>btn(`${flagEmoji(c.country)} ${c.country} (${faNum(c.n)})`,`country:${c.country}`))),...backMenu]);
   return true;}
  case '/country':{
   const cc=(ctx.args[0]??'').toUpperCase();
   if(!/^[A-Z]{2}$/.test(cc)){await reply(ctx,'فرمت: /country DE (کد دوحرفی کشور)');return true;}
   const kind=(ctx.args[1]??'').toLowerCase();
   if(['vpngate','sstp','l2tp','softether','openvpn','wireguard',...V2RAY_TYPES].includes(kind))
    await sendConfigDelivery(ctx,{country:cc,type:kind});
   else if(!kind||['mtproto','webproxy','socks5','socks4','http','https'].includes(kind))
    await sendProxyDelivery(ctx,{country:cc,protocol:kind||undefined});
   else await reply(ctx,'نوع معتبر نیست. مثال: /country JP vpngate یا /country DE mtproto');
   return true;}
  case '/favorites':case '/history':case '/myproxies':{
   const fav=ctx.cmd==='/favorites';
   const r=await dbTry(async()=>fav?env.DB.prepare(`SELECT p.*,f.created_at delivered_at FROM proxy_favorites f JOIN proxies p ON p.id=f.proxy_id
    WHERE f.telegram_id=? ORDER BY f.created_at DESC LIMIT 6`).bind(user.telegram_id).all<ProxyRow&{delivered_at:number}>()
    :env.DB.prepare(`SELECT p.*,d.created_at delivered_at FROM proxy_deliveries d
    JOIN proxies p ON p.id=d.proxy_id WHERE d.telegram_id=? ORDER BY d.id DESC LIMIT 6`)
    .bind(user.telegram_id).all<ProxyRow&{delivered_at:number}>(),null);
   const cr=await dbTry(async()=>fav?env.DB.prepare(`SELECT c.*,f.created_at delivered_at FROM config_favorites f JOIN configs c ON c.id=f.config_id
    WHERE f.telegram_id=? ORDER BY f.created_at DESC LIMIT 6`).bind(user.telegram_id).all<ConfigRow&{delivered_at:number}>()
    :env.DB.prepare(`SELECT c.*,d.created_at delivered_at FROM config_deliveries d
    JOIN configs c ON c.id=d.config_id WHERE d.telegram_id=? ORDER BY d.id DESC LIMIT 6`)
    .bind(user.telegram_id).all<ConfigRow&{delivered_at:number}>(),null);
   if(!r&&!cr){await reply(ctx,DEGRADED_MSG,backMenu);return true;}
   type Item={at:number;text:string;row:ReturnType<typeof btn>[]};
   const items:Item[]=[
    ...(r?.results??[]).map(p=>({at:p.delivered_at,
     text:proxyCard(p)+`\n${fav?'⭐':'دریافت'}: ${fmtDate(p.delivered_at)}${p.active?'':'\n⚠️ دیگر فعال نیست'}`,
     row:[btn(`📋 کپی #${p.id}`,`copy:p:${p.id}`),
      ...(fav?[btn(`⭐ حذف #${p.id}`,`fav:${p.id}`)]:[btn(`🔴 خراب #${p.id}`,`report:${p.id}`)])]})),
    ...(cr?.results??[]).map(c=>({at:c.delivered_at,
     text:configCard(c)+`\n${fav?'⭐':'دریافت'}: ${fmtDate(c.delivered_at)}${c.active?'':'\n⚠️ دیگر فعال نیست'}`,
     row:[btn(`📋 کپی #${c.id}`,`copy:c:${c.id}`),
      ...(fav?[btn(`⭐ حذف #${c.id}`,`cfav:${c.id}`)]:[btn(`🔴 خراب #${c.id}`,`creport:${c.id}`)])]})),
   ].sort((a,b)=>b.at-a.at).slice(0,6);
   await reply(ctx,(fav?'⭐ <b>علاقه‌مندی‌ها</b>':'🕘 <b>تاریخچه دریافت‌ها</b>')+
    ' (۶ مورد اخیر، جدیدترین اول؛ سلامت فعلی روی کارت است)\n\n'+
    (items.map(i=>i.text).join('\n\n')||(fav?'هنوز علاقه‌مندی نداری؛ زیر هر پروکسی/کانفیگ ⭐ را بزن.':'هنوز چیزی نگرفته‌ای. /start')),
    [...items.map(i=>i.row),...backMenu]);
   return true;}
  case '/reportdead':{
   const id=parsePositiveInt(ctx.args[0]);if(!id){await reply(ctx,'فرمت: /reportdead ID');return true;}
   await handleReport(ctx,id,false);return true;}
  case '/sources':{
   const sources=await dbTry(()=>listSources(env),null);
   if(!sources){await reply(ctx,DEGRADED_MSG,backMenu);return true;}
   const all=sources.filter(s=>s.enabled);
   const page=Math.max(0,(parsePositiveInt(ctx.args[0])??1)-1);
   const enabled=all.slice(page*15,page*15+15);
   const nav:ReturnType<typeof btn>[][]=[];
   const navRow:ReturnType<typeof btn>[]=[];
   if(page>0)navRow.push(btn('⬅️ صفحه قبل',`sources:${page}`));
   if((page+1)*15<all.length)navRow.push(btn('صفحه بعد ➡️',`sources:${page+2}`));
   if(navRow.length)nav.push(navRow);nav.push(...backMenu);
   await reply(ctx,`📚 <b>منابع عمومی (${faNum(all.length)} منبع فعال) — صفحه ${faNum(page+1)} از ${faNum(Math.max(1,Math.ceil(all.length/15)))}</b>\n\n`+enabled.map(s=>
    `${s.last_status==='error'?'🟠':'🟢'} <b>${esc(s.name)}</b> | اعتماد ${faNum(s.trust_tier)} | ${s.verified?'بررسی‌شده توسط منبع':'با بررسی سلامت ما'}\n${esc(s.attribution)} | مجوز: ${esc(s.license)}\nآخرین به‌روزرسانی: ${s.last_fetched_at?fmtDate(s.last_fetched_at):'—'} | تعداد: ${faNum(s.last_count)}`).join('\n\n'),nav);
   return true;}
  case '/proxystats':case '/stats':{
   const s=await proxyStats(env).catch(()=>({deliverable:0,total:0,fakeTls:0,deliveries:0,sources:0,byProtocol:[] as {protocol:string;n:number}[]}));
   const cs=await configStats(env).catch(()=>({byType:[] as {type:string;n:number;healthy:number}[]}));
   const top=await dbTry(async()=>env.DB.prepare(`SELECT country,COUNT(*) n FROM configs WHERE active=1 AND country IS NOT NULL GROUP BY country ORDER BY n DESC LIMIT 8`).all<{country:string;n:number}>(),null);
   const last=await dbTry(async()=>env.DB.prepare('SELECT MAX(last_fetched_at) t FROM proxy_sources WHERE enabled=1').first<{t:number}>(),null);
   await reply(ctx,`📊 <b>آمار عمومی</b>\nپروکسی سالم آماده تحویل: ${faNum(s.deliverable)} از ${faNum(s.total)} فعال | FakeTLS: ${faNum(s.fakeTls)} | تحویل: ${faNum(s.deliveries)} | منبع فعال: ${faNum(s.sources)}\nپروکسی فعال: ${s.byProtocol.map(p=>`${esc(p.protocol)} ${faNum(p.n)}`).join(' | ')}\nکانفیگ فعال: ${cs.byType.map(t=>`${esc(t.type)} ${faNum(t.n)} (سالم تازه ${faNum(t.healthy)})`).join(' | ')}\nکشورهای برتر کانفیگ: ${(top?.results??[]).map(c=>flagEmoji(c.country)+' '+esc(c.country)+' '+faNum(c.n)).join(' | ')}\nآخرین به‌روزرسانی منابع: ${last?.t?fmtDate(last.t):'—'}`);
   return true;}
  case '/delete_my_data':{
   await reply(ctx,'🗑 تاریخچه، علاقه‌مندی، اعلان و گزارش‌هایت حذف شود؟\nفقط یک رکورد ناشناس برای جلوگیری از دورزدن مسدودیت/زمان انتظار می‌ماند. برگشت‌پذیر نیست.',
    [[btn('✅ بله، حذف کن','delete_my_data_confirm'),btn('⬅️ انصراف','home')]]);return true;}
  case '/safety':{
   await reply(ctx,`🛡 <b>ایمنی پروکسی/کانفیگ عمومی</b>\n${SAFETY_WARNING}\n• پروکسی عمومی می‌تواند ترافیک رمزنگاری‌نشده را ببیند.\n• برای تلگرام MTProto/FakeTLS و برای وب فقط HTTPS.\n• VPN عمومی (VPNGate و…) برای بانک/ایمیل حساس مناسب نیست.\n• برچسب روش بررسی روی هر تحویل نوشته شده؛ «منبع» یعنی منبع لیست چک کرده، «TCP/TLS» یعنی اتصال ما موفق بوده. هیچ‌کدام تضمین امنیت نیست.`);
   return true;}
 }
 if(isAdmin(user)){
  const OWNER_ONLY=['/refresh','/sourceadd','/sourceenable','/sourcedisable','/ban','/unban','/broadcast','/setcooldown','/maintenance','/import','/setchannel','/approve','/reject'];
  if(OWNER_ONLY.includes(ctx.cmd)&&user.role!=='owner'){
   await reply(ctx,'⛔ این دستور فقط برای مالک ربات است.');return true;}
  if(ctx.cmd==='/refresh'){
   const name=ctx.args[0];
   if(!name){await reply(ctx,'🔄 همه منابع فعال اجباری به‌روزرسانی شوند؟ ممکن است چند دقیقه طول بکشد.',
     [[btn('✅ بله، همه را رفرش کن','admin:refreshall_confirm'),btn('⬅️ انصراف','admin')]]);return true;}
   const sources=await listSources(env,true);
   const target=sources.find(x=>x.name===name);
   if(!target){await reply(ctx,'منبع فعال پیدا نشد. /sourcehealth');return true;}
   const r=await refreshSource(env,target);
   await audit(env,user.telegram_id,'source_refresh','source',name,r.error?{error:r.error}:{fetched:r.fetched});
   await reply(ctx,r.error?`❌ ${esc(name)}: ${esc(r.error)}`
    :r.unchanged?`⏸ ${esc(name)}: بدون تغییر (304)`
    :`✅ ${esc(name)}: ${faNum(r.fetched)} دریافت، ${faNum(r.inserted)} جدید، ${faNum(r.updated)} به‌روز`);
   return true;}
  if(ctx.cmd==='/sourceadd'){
   const parts=ctx.rest.split('|').map(x=>x.trim());
   const FORMATS=['mtproto_txt','webproxy_txt','json_links','json_webproxy','json_monosans','json_proxmint','txt_scheme','txt_ipport','txt_force','json_generic','vpngate_csv','v2ray_txt','wireguard_yaml'];
   const PROTOS=['mtproto','webproxy','socks5','socks4','http','https'];
   if(!parts[0]||!parts[1]||!isSafeSourceUrl(parts[1])||!FORMATS.includes(parts[2]??'')||
      (parts[3]&&!PROTOS.includes(parts[3]))){
    await reply(ctx,`فرمت: ${code('/sourceadd نام | https://... | فرمت | پروتکل | اعتماد')}\nفرمت‌ها: ${FORMATS.join(' ')}`);return true;}
   const exists=await env.DB.prepare('SELECT id,enabled FROM proxy_sources WHERE name=?').bind(parts[0]).first();
   if(exists){await reply(ctx,`⚠️ منبعی با نام «${esc(parts[0])}» هست؛ برای جلوگیری از بازنویسی تصادفی اول /sourcedisable ${esc(parts[0])} و نام دیگری انتخاب کن.`);return true;}
   await env.DB.prepare(`INSERT INTO proxy_sources(name,url,format,default_protocol,license,attribution,trust_tier,verified,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)`)
    .bind(parts[0].slice(0,60),parts[1].slice(0,500),parts[2]??'txt_scheme',parts[3]??'http',
     'not specified','admin-added',Math.min(100,Math.max(0,Number(parts[4]??50)||50)),0,nowSec()).run();
   await audit(env,user.telegram_id,'source_add','source',parts[0]);
   await reply(ctx,`✅ منبع «${esc(parts[0])}» اضافه شد (اعتماد اولیه پایین تا تأیید شود). /refresh ${esc(parts[0])}`);return true;}
  if(ctx.cmd==='/sourcedisable'||ctx.cmd==='/sourceenable'){
   const name=ctx.args[0]??'';
   const src=(await listSources(env)).find(x=>x.name===name);
   if(!src){await reply(ctx,'منبع پیدا نشد. /sourcehealth');return true;}
   if(ctx.cmd==='/sourcedisable'&&src.enabled){
    await reply(ctx,`⏸ منبع «${esc(name)}» غیرفعال شود؟ ردیف‌هایش تا چرخه پاک‌سازی بعدی می‌مانند.`,
     [[btn('✅ بله، غیرفعال کن',`admin:sourcedisable:${src.id}`),btn('⬅️ انصراف','admin')]]);return true;}
   const r=await env.DB.prepare('UPDATE proxy_sources SET enabled=? WHERE name=?')
    .bind(ctx.cmd==='/sourceenable'?1:0,name).run();
   await audit(env,user.telegram_id,ctx.cmd.slice(1),'source',name);
   await reply(ctx,r.meta.changes?`✅ منبع ${esc(name)} ${ctx.cmd==='/sourceenable'?'فعال':'غیرفعال'} شد.`:'تغییری نکرد (از قبل همین وضعیت بود).');
   return true;}
  if(ctx.cmd==='/sourcehealth'||ctx.cmd==='/allsources'){
   const srcs=await listSources(env);
   const failing=srcs.filter(x=>x.enabled&&x.consecutive_failures>0);
   await reply(ctx,`🩺 <b>سلامت منابع</b> | فعال: ${faNum(srcs.filter(x=>x.enabled).length)} | غیرفعال: ${faNum(srcs.filter(x=>!x.enabled).length)} | خطادار: ${faNum(failing.length)}\n\n`+
    srcs.map(x=>`${x.enabled?(x.consecutive_failures?'🟠':'🟢'):'⚪'} <b>${esc(x.name)}</b> | ${esc(x.format)} | اعتماد ${faNum(x.trust_tier)} | تعداد ${faNum(x.last_count)} | خطای پیاپی ${faNum(x.consecutive_failures)} | آخرین: ${x.last_fetched_at?fmtDate(x.last_fetched_at):'—'}${x.last_error?`\n   ⚠️ ${esc(x.last_error.slice(0,120))}`:''}`).join('\n'),
    [[btn('🔄 رفرش همه','admin:refreshall'),btn('🛠 مدیریت','admin')]]);
   return true;}
  if(ctx.cmd==='/healthcheck'){
   const a=await healthCheckBatch(env,15);const b=await configHealthBatch(env,15);
   await audit(env,user.telegram_id,'healthcheck','pool',undefined,{a,b});
   await reply(ctx,`🩺 پروکسی: ${faNum(a.checked)} بررسی | 🟢 ${faNum(a.up)} | 🔴 ${faNum(a.down)} | ⚪ نامشخص ${faNum(a.unknown)}\nکانفیگ: ${faNum(b.checked)} بررسی | 🟢 ${faNum(b.up)} | 🔴 ${faNum(b.down)} | ⚪ نامشخص ${faNum(b.unknown)}`);
   return true;}
  if(ctx.cmd==='/user'){
   const q=(ctx.args[0]??'').replace(/^@/,'');
   const row=/^\d+$/.test(q)
    ?await env.DB.prepare('SELECT * FROM users WHERE telegram_id=?').bind(Number(q)).first<Record<string,unknown>>()
    :await env.DB.prepare('SELECT * FROM users WHERE lower(username)=lower(?)').bind(q).first<Record<string,unknown>>();
   if(!row){await reply(ctx,'کاربر پیدا نشد. فرمت: /user 123456 یا /user @username');return true;}
   const id=Number(row.telegram_id);
   const counts=await env.DB.prepare(`SELECT (SELECT COUNT(*) FROM proxy_deliveries WHERE telegram_id=?) p,
    (SELECT COUNT(*) FROM config_deliveries WHERE telegram_id=?) c,
    (SELECT MAX(created_at) FROM (SELECT created_at FROM proxy_deliveries WHERE telegram_id=?
     UNION ALL SELECT created_at FROM config_deliveries WHERE telegram_id=?)) last`)
    .bind(id,id,id,id).first<{p:number;c:number;last:number|null}>();
   const cd=await env.DB.prepare('SELECT last_delivery_at FROM user_cooldown WHERE telegram_id=?')
    .bind(id).first<{last_delivery_at:number|null}>();
   await reply(ctx,`👤 <b>${esc(String(row.first_name??''))}</b> @${esc(String(row.username??'—'))} | ID ${code(String(id))}\nنقش: ${esc(String(row.role))} | مسدود: ${row.banned?'🔴 بله':'🟢 نه'} | عضویت: ${fmtDate(Number(row.created_at))} | آخرین حضور: ${fmtDate(Number(row.last_seen_at))}\nتحویل پروکسی: ${faNum(counts?.p??0)} | کانفیگ: ${faNum(counts?.c??0)} | آخرین تحویل: ${counts?.last?fmtDate(counts.last):'—'}${cd?.last_delivery_at?` | زمان انتظار از ${fmtDate(cd.last_delivery_at)}`:''}`,
    user.role==='owner'&&id!==user.telegram_id?[[btn(row.banned?'✅ آزاد کن':'⛔ مسدود کن',row.banned?`admin:unban:${id}`:`admin:banask:${id}`)],...backMenu]:backMenu);
   return true;}
  if(ctx.cmd==='/deliveries'){
   const n=Math.min(30,Math.max(1,parsePositiveInt(ctx.args[0])??15));
   const r=await env.DB.prepare(`SELECT telegram_id,kind,ref,created_at FROM (
     SELECT telegram_id,'proxy' kind,proxy_id ref,created_at FROM proxy_deliveries
     UNION ALL SELECT telegram_id,'config',config_id,created_at FROM config_deliveries)
     ORDER BY created_at DESC LIMIT ?`).bind(n).all<{telegram_id:number;kind:string;ref:number;created_at:number}>();
   const today=await env.DB.prepare(`SELECT COUNT(*) n FROM (
     SELECT created_at FROM proxy_deliveries UNION ALL SELECT created_at FROM config_deliveries)
     WHERE created_at>?`).bind(nowSec()-86400).first<{n:number}>();
   await reply(ctx,`📦 <b>تحویل‌های اخیر</b> | ۲۴ ساعت گذشته: ${faNum(today?.n??0)}\n`+
    ((r.results??[]).map(d=>`${fmtDate(d.created_at)} | کاربر ${code(String(d.telegram_id))} | ${d.kind} #${d.ref}`).join('\n')||'هنوز تحویلی نیست.'));
   return true;}
  if(ctx.cmd==='/ban'||ctx.cmd==='/unban'){
   const id=parsePositiveInt(ctx.args[0]);if(!id){await reply(ctx,'فرمت: /ban ID [دلیل]');return true;}
   if(id===user.telegram_id||parseIdsSafe(env.OWNER_IDS).has(id)){
    await reply(ctx,'⛔ نمی‌توانی خودت/مالک را مسدود یا آزاد کنی.');return true;}
   const target=await env.DB.prepare('SELECT telegram_id,banned,username FROM users WHERE telegram_id=?')
    .bind(id).first<{telegram_id:number;banned:number;username:string|null}>();
   if(!target){await reply(ctx,'⚠️ چنین کاربری در ربات ثبت نشده؛ چیزی تغییر نکرد.');return true;}
   if(ctx.cmd==='/ban'&&!target.banned){
    await reply(ctx,`⛔ کاربر ${code(String(id))}${target.username?' @'+esc(target.username):''} مسدود شود؟ دیگر هیچ تحویلی نمی‌گیرد.`,
     [[btn('✅ بله، مسدود کن',`admin:ban:${id}`),btn('⬅️ انصراف','admin')]]);return true;}
   const r=await env.DB.prepare('UPDATE users SET banned=? WHERE telegram_id=?')
    .bind(ctx.cmd==='/ban'?1:0,id).run();
   await audit(env,user.telegram_id,ctx.cmd.slice(1),'user',String(id),{reason:ctx.args.slice(1).join(' ').slice(0,200)});
   await reply(ctx,r.meta.changes?`✅ کاربر ${id} ${ctx.cmd==='/ban'?'مسدود':'آزاد'} شد.`:'تغییری نکرد (از قبل همین وضعیت بود).');
   return true;}
  if(ctx.cmd==='/broadcast'){
   if(!ctx.rest){await reply(ctx,'فرمت: /broadcast متن پیام');return true;}
   const cnt=await env.DB.prepare('SELECT COUNT(*) n FROM users WHERE banned=0').first<{n:number}>();
   await env.DB.prepare("INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind('broadcast_pending_'+user.telegram_id,JSON.stringify({text:ctx.rest.slice(0,1000),at:nowSec()})).run();
   await reply(ctx,`📣 <b>پیش‌نمایش پیام همگانی</b> برای ${faNum(cnt?.n??0)} کاربر:\n\n📣 ${esc(ctx.rest)}\n\nارسال شود؟`,
    [[btn('✅ ارسال کن','admin:broadcast_confirm'),btn('⬅️ انصراف','admin:broadcast_cancel')]]);
   return true;}
  if(ctx.cmd==='/maintenance'){
   const on=await maintenanceOn(env);
   if(!ctx.args[0]){await reply(ctx,`🛠 حالت تعمیرات: ${on?'🔴 روشن (تحویل کاربر عادی بسته)':'🟢 خاموش'}\n/maintenance on یا /maintenance off`);return true;}
   const want=ctx.args[0]==='on';
   if(want&&!on){await reply(ctx,'🛠 تعمیرات روشن شود؟ تحویل کاربران عادی بسته می‌شود (تو نامحدود می‌مانی).',
     [[btn('✅ بله، روشن کن','admin:maintenance_on'),btn('⬅️ انصراف','admin')]]);return true;}
   await env.DB.prepare("INSERT INTO app_settings(key,value) VALUES('maintenance',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(want?'1':'0').run();
   await audit(env,user.telegram_id,'maintenance','settings',want?'on':'off');
   await reply(ctx,want?'🛠 تعمیرات روشن شد.':'✅ تعمیرات خاموش شد؛ تحویل باز است.');
   return true;}
  if(ctx.cmd==='/import'){
   const raw=ctx.rest.trim();
   if(!raw){await reply(ctx,'فرمت: /import لینک MTProto/WEB/SOCKS یا host:port یا کانفیگ V2Ray');return true;}
   const cfg=parseConfigUri(raw);
   if(cfg){
    const key=await sha24(`${cfg.type}|${cfg.host}|${cfg.port}|${cfg.uri??''}`);
    await env.DB.prepare(`INSERT INTO configs(type,host,port,transport,uri,country,score,health,source_ids,dedupe_key,meta,first_seen_at,last_seen_at,expires_at)
     VALUES(?,?,?,?,?,?,70,'untested','[]',?,?,?, ?,?) ON CONFLICT(dedupe_key) DO UPDATE SET last_seen_at=excluded.last_seen_at,expires_at=excluded.expires_at,active=1`)
     .bind(cfg.type,cfg.host,cfg.port,cfg.transport??'tcp',cfg.uri??null,cfg.country??null,key,
      JSON.stringify({manual:true}),nowSec(),nowSec(),nowSec()+48*3600).run();
    const row=await env.DB.prepare('SELECT * FROM configs WHERE dedupe_key=?').bind(key).first<ConfigRow>();
    const chk=row?await checkConfig(env,row):null;
    if(row&&chk&&!chk.unknown)await recordConfigCheck(env,row,chk);
    await audit(env,user.telegram_id,'manual_import','config',cfg.type);
    await reply(ctx,`✅ کانفیگ ${esc(cfg.type)} ${code(cfg.host+':'+cfg.port)} وارد شد؛ بررسی: ${chk?(chk.unknown?'⚪ نامشخص':chk.ok?'🟢 سالم':'🔴 خراب/قرنطینه'):'—'}`);
    return true;}
   const px=parseProxyLine(raw,'socks5');
   if(!px){await reply(ctx,'❌ قالب شناخته نشد؛ لینک tg://proxy یا tg://webproxy یا host:port یا URI کانفیگ بفرست.');return true;}
   const key=await dedupeKey(px);
   await env.DB.prepare(`INSERT INTO proxies(protocol,host,port,secret,secret_kind,dedupe_key,health,score,source_ids,first_seen_at,last_seen_at,expires_at)
    VALUES(?,?,?,?,?,?,'untested',70,'[]',?,?,?) ON CONFLICT(dedupe_key) DO UPDATE SET last_seen_at=excluded.last_seen_at,expires_at=excluded.expires_at,active=1`)
    .bind(px.protocol,px.host,px.port,px.secret??null,px.secretKind??null,key,nowSec(),nowSec(),nowSec()+48*3600).run();
   const row=await env.DB.prepare('SELECT * FROM proxies WHERE dedupe_key=?').bind(key).first<ProxyRow>();
   const chk=row?await checkProxy(row,{relayUrl:env.FETCH_RELAY_URL,relaySecret:env.FETCH_RELAY_SECRET}):null;
   if(row&&chk&&!chk.unknown)await recordCheck(env,row,chk);
   await audit(env,user.telegram_id,'manual_import','proxy',px.protocol);
   await reply(ctx,`✅ پروکسی ${esc(px.protocol)} ${code(px.host+':'+px.port)} وارد شد؛ بررسی: ${chk?(chk.unknown?'⚪ نامشخص':chk.ok?'🟢 سالم':'🔴 خراب/قرنطینه'):'—'}`);
   return true;}
  if(ctx.cmd==='/setcooldown'){
   const min=Number(ctx.args[0]);
   if(!Number.isInteger(min)||min<0||min>1440){await reply(ctx,'فرمت: /setcooldown دقیقه (عدد صحیح ۰ تا ۱۴۴۰)');return true;}
   const old=Math.round(await cooldownSec(env)/60);
   await env.DB.prepare("INSERT INTO app_settings(key,value) VALUES('cooldown_sec',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(String(min*60)).run();
   await audit(env,user.telegram_id,'set_cooldown','settings',String(min),{old});
   await reply(ctx,`⏳ زمان انتظار از ${faNum(old)} به ${faNum(min)} دقیقه تغییر کرد${min===0?' (بدون محدودیت برای همه!)':''}.`);
   return true;}
  if(ctx.cmd==='/audit'){
   const page=Math.max(0,(parsePositiveInt(ctx.args[0])??1)-1);
   const r=await env.DB.prepare('SELECT actor_id,action,target_type,target_id,created_at FROM audit_logs ORDER BY id DESC LIMIT 20 OFFSET ?')
    .bind(page*20).all<{actor_id:number|null;action:string;target_type:string;target_id:string;created_at:number}>();
   await reply(ctx,`🧾 <b>لاگ حسابرسی — صفحه ${faNum(page+1)}</b>\n`+((r.results??[]).map(a=>
    `${fmtDate(a.created_at)} | ${a.actor_id??'سیستم'} | ${esc(a.action)} | ${esc(a.target_type??'')} ${esc(a.target_id??'')}`).join('\n')||'خالی')+
    ((r.results??[]).length===20?`\nصفحه بعد: /audit ${page+2}`:''));
   return true;}
  if(ctx.cmd==='/exportstats'||ctx.cmd==='/exportdeliveries'){
   if(ctx.cmd==='/exportdeliveries'){
    const r=await env.DB.prepare(`SELECT date(created_at,'unixepoch') day,kind,COUNT(*) n FROM (
      SELECT created_at,'proxy' kind FROM proxy_deliveries
      UNION ALL SELECT created_at,'config' FROM config_deliveries)
      WHERE created_at>? GROUP BY day,kind ORDER BY day DESC`).bind(nowSec()-30*86400)
      .all<{day:string;kind:string;n:number}>();
    const csv='day,kind,deliveries\n'+(r.results??[]).map(x=>[x.day,x.kind,x.n].map(csvEscape).join(',')).join('\n');
    await ctx.tg.sendDocument(ctx.chatId,'lilo-deliveries-30d.csv',csv,'📦 تحویل‌های ۳۰ روز اخیر (تجمیعی، بدون شناسه کاربر)');
    await audit(env,user.telegram_id,'export_deliveries','csv');return true;}
   const s=await proxyStats(env);const cs=await configStats(env);const srcs=await listSources(env);
   const csv='name,format,trust,enabled,last_count,last_status,consecutive_failures,license\n'+srcs.map(x=>
    [x.name,x.format,x.trust_tier,x.enabled,x.last_count,x.last_status??'',x.consecutive_failures,x.license].map(csvEscape).join(',')).join('\n');
   await ctx.tg.sendDocument(ctx.chatId,'lilo-sources.csv',csv,
    `📊 پروکسی آماده ${s.deliverable}/${s.total} | کانفیگ سالم تازه ${cs.byType.reduce((a,b)=>a+b.healthy,0)} | منبع فعال ${s.sources}`);
   await audit(env,user.telegram_id,'export_stats','csv');
   return true;}
  if(ctx.cmd==='/setchannel'){
   const target=ctx.args[0]??'';
   if(!target){const cur=await env.DB.prepare("SELECT value FROM app_settings WHERE key='channel_id'")
     .first<{value:string}>().catch(()=>null);
    await reply(ctx,`📣 کانال فعلی: ${cur?.value?esc(cur.value):'تنظیم نشده'}\nفرمت: /setchannel @channel یا /setchannel -1001234567890\nاول کانال را بساز و ربات را ادمین کانال کن؛ بعد این دستور را بزن تا هر روز بهترین‌ها خودکار پست شود.`);return true;}
   const chatId=/^-?\d+$/.test(target)?Number(target):target;
   try{const me=await ctx.tg.call<{id:number}>('getMe');
    const member=await ctx.tg.call<{status:string}>('getChatMember',{chat_id:chatId,user_id:me.id});
    if(!['administrator','creator'].includes(member.status)){
     await reply(ctx,'⚠️ ربات ادمین این کانال نیست؛ اول ربات را ادمین کانال کن.');return true;}
   }catch(e){await reply(ctx,'❌ بررسی کانال ناموفق: '+esc(e instanceof Error?e.message:String(e)));return true;}
   await env.DB.prepare(`INSERT INTO app_settings(key,value) VALUES('channel_id',?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(target).run();
   await audit(env,user.telegram_id,'set_channel','channel',target);
   await reply(ctx,`✅ کانال ${esc(target)} ثبت شد؛ هر روز بهترین‌ها خودکار پست می‌شود.`);return true;}
  if(ctx.cmd==='/discovered'){
   const r=await env.DB.prepare(`SELECT id,name,format,default_protocol,trust,stars,status
    FROM discovered_sources ORDER BY status='pending' DESC,id DESC LIMIT 20`)
    .all<{id:number;name:string;format:string;default_protocol:string;trust:number;stars:number;status:string}>()
    .catch(()=>({results:[]}));
   await reply(ctx,'🔎 <b>منابع کشف‌شده خودکار</b> (تأیید: /approve ID | رد: /reject ID)\n'+
    ((r.results??[]).map(x=>`#${x.id} ${x.status==='pending'?'🟡':x.status==='approved'?'🟢':'⚪'} <b>${esc(x.name)}</b> | ${esc(x.default_protocol)} | اعتماد ${faNum(x.trust)} | ⭐ ${faNum(x.stars)}`).join('\n')||'هنوز منبعی کشف نشده؛ جستجو هفتگی خودکار است.'));
   return true;}
  if(ctx.cmd==='/approve'||ctx.cmd==='/reject'){
   const id=parsePositiveInt(ctx.args[0]);if(!id){await reply(ctx,'فرمت: /approve ID');return true;}
   const d=await env.DB.prepare('SELECT * FROM discovered_sources WHERE id=?').bind(id)
    .first<{name:string;url:string;format:string;default_protocol:string;trust:number;status:string}>();
   if(!d||d.status!=='pending'){await reply(ctx,'منبع در انتظار تأیید پیدا نشد. /discovered');return true;}
   if(ctx.cmd==='/reject'){
    await env.DB.prepare("UPDATE discovered_sources SET status='rejected' WHERE id=?").bind(id).run();
    await audit(env,user.telegram_id,'discovery_reject','source',d.name);
    await reply(ctx,`⚪ منبع ${esc(d.name)} رد شد.`);return true;}
   await env.DB.prepare(`INSERT OR IGNORE INTO proxy_sources
    (name,url,format,default_protocol,license,attribution,trust_tier,verified,refresh_interval_min,created_at)
    VALUES(?,?,?,?,?,?,?,?,60,?)`)
    .bind(('disc-'+d.name).slice(0,60),d.url,d.format,d.default_protocol,'not specified',
     'github.com/'+d.name,Math.min(40,d.trust),0,nowSec()).run();
   await env.DB.prepare("UPDATE discovered_sources SET status='approved' WHERE id=?").bind(id).run();
   await audit(env,user.telegram_id,'discovery_approve','source',d.name);
   await reply(ctx,`✅ منبع ${esc(d.name)} با اعتماد پایین فعال شد؛ در چرخه بعدی گرفته و تست می‌شود. توجه: URL فعلی README ریپو است؛ اگر فید واقعی جای دیگری است با /sourceadd اصلاحش کن.`);return true;}
  if(ctx.cmd==='/uptime'){
   const spark=await uptimeSparkline(env).catch(()=>'—');
   const r=await env.DB.prepare(`SELECT ts,deliverable,healthy_configs FROM uptime_snapshots
    ORDER BY ts DESC LIMIT 12`).all<{ts:number;deliverable:number;healthy_configs:number}>()
    .catch(()=>({results:[]}));
   await reply(ctx,`📈 <b>روند مخزن (۲۴ ساعت)</b>\n${code(spark)}\n`+
    (r.results??[]).map(x=>`${fmtDate(x.ts)} | پروکسی آماده ${faNum(x.deliverable)} | کانفیگ سالم ${faNum(x.healthy_configs)}`).join('\n'));
   return true;}
  if(ctx.cmd==='/admin'){
   const s=await proxyStats(env);const cs=await configStats(env);
   const users=await env.DB.prepare('SELECT COUNT(*) n,SUM(banned) banned FROM users').first<{n:number;banned:number}>();
   const today=await env.DB.prepare(`SELECT COUNT(*) n FROM (SELECT created_at FROM proxy_deliveries
    UNION ALL SELECT created_at FROM config_deliveries) WHERE created_at>?`).bind(nowSec()-86400).first<{n:number}>();
   const failing=await env.DB.prepare('SELECT COUNT(*) n FROM proxy_sources WHERE enabled=1 AND consecutive_failures>0').first<{n:number}>();
   const cdMin=Math.round(await cooldownSec(env)/60);const maint=await maintenanceOn(env);
   await reply(ctx,`🛠 <b>مدیریت Lilo Proxy</b> (${user.role==='owner'?'مالک':'ادمین'})\n👥 کاربر: ${faNum(users?.n??0)} (مسدود ${faNum(users?.banned??0)}) | تحویل ۲۴س: ${faNum(today?.n??0)}\n🔌 پروکسی آماده: ${faNum(s.deliverable)}/${faNum(s.total)} | کانفیگ سالم تازه: ${faNum(cs.byType.reduce((a,b)=>a+b.healthy,0))}\n📚 منبع فعال: ${faNum(s.sources)} | خطادار: ${faNum(failing?.n??0)} | زمان انتظار: ${faNum(cdMin)} دقیقه | تعمیرات: ${maint?'🔴 روشن':'🟢 خاموش'}\n\nدستورها: /user ID | /deliveries | /sourcehealth | /refresh [نام] | /sourceadd | /import | /ban ID | /broadcast متن | /setcooldown دقیقه | /maintenance on|off | /audit | /exportstats | /exportdeliveries`,
    [[btn('📊 آمار','admin:stats'),btn('🩺 سلامت منابع','admin:sourcehealth')],
     [btn('📦 تحویل‌ها','admin:deliveries'),btn('🧾 لاگ حسابرسی','admin:audit')],
     [btn('🩺 بررسی سلامت','admin:healthcheck'),btn('📄 خروجی منابع','admin:export')],
     ...(user.role==='owner'?[[btn('🔄 رفرش همه منابع','admin:refreshall'),
       btn(maint?'✅ پایان تعمیرات':'🛠 شروع تعمیرات',maint?'admin:maintenance_off':'admin:maintenance_confirm')]]:[]),
     ...backMenu]);
   return true;}
 }
 return false;}
function parseIdsSafe(v?:string):Set<number>{return new Set((v??'').split(',').map(x=>Number(x.trim())).filter(x=>Number.isSafeInteger(x)&&x>0));}
async function sha24(s:string):Promise<string>{
 const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
 return[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,24);}
async function handleReport(ctx:Ctx,id:number,isConfig:boolean){
 const env=ctx.env;
 const owned=isConfig
  ?await env.DB.prepare('SELECT id FROM config_deliveries WHERE telegram_id=? AND config_id=? ORDER BY id DESC LIMIT 1')
    .bind(ctx.user.telegram_id,id).first()
  :await env.DB.prepare('SELECT id FROM proxy_deliveries WHERE telegram_id=? AND proxy_id=? ORDER BY id DESC LIMIT 1')
    .bind(ctx.user.telegram_id,id).first();
 if(!owned){await reply(ctx,'این مورد به تو تحویل داده نشده؛ فقط پروکسی/کانفیگ دریافتی خودت را می‌توانی گزارش کنی.');return;}
 const r=isConfig?await reportConfigDead(env,ctx.user.telegram_id,id)
  :await reportDead(env,ctx.user.telegram_id,id);
 if(!r.ok){await reply(ctx,'قبلاً این مورد را گزارش کرده‌ای.');return;}
 let recheck='';let confirmedDead=r.deactivated;
 if(isConfig){
  const row=await env.DB.prepare('SELECT * FROM configs WHERE id=?').bind(id).first<ConfigRow>();
  if(row){const chk=await checkConfig(env,row);
   if(chk.unknown)recheck=' بازبینی فوری به‌علت خطای زیرساخت نامشخص بود؛ جریمه‌ای ثبت نشد.';
   else{await recordConfigCheck(env,row,chk);confirmedDead=confirmedDead||!chk.ok;
    recheck=chk.ok?' بازبینی فوری: سالم بود ✅':' بازبینی فوری: خراب بود و قرنطینه شد 🔴';}}
 }else{
  const row=await env.DB.prepare('SELECT * FROM proxies WHERE id=?').bind(id).first<ProxyRow>();
  if(row){const chk=await checkProxy(row,{fetchFn:undefined,relayUrl:env.FETCH_RELAY_URL,relaySecret:env.FETCH_RELAY_SECRET});
   if(chk.unknown)recheck=' بازبینی فوری به‌علت خطای زیرساخت نامشخص بود؛ جریمه‌ای ثبت نشد.';
   else{await recordCheck(env,row,chk);confirmedDead=confirmedDead||!chk.ok;
    recheck=chk.ok?' بازبینی فوری: سالم بود ✅':' بازبینی فوری: خراب بود و قرنطینه شد 🔴';}}}
 const replacement=confirmedDead
  ?await grantReplacementIfRecent(env,ctx.user.telegram_id,(isConfig?'c:':'p:')+id):false;
 const rowType=isConfig
  ?(await env.DB.prepare('SELECT type FROM configs WHERE id=?').bind(id).first<{type:string}>())?.type
  :(await env.DB.prepare('SELECT protocol FROM proxies WHERE id=?').bind(id).first<{protocol:string}>())?.protocol;
 const again=isConfig?`getconfig:${rowType??'v2ray'}`:`getproxy:${rowType==='socks5'?'tgsocks':rowType??'mtproto'}`;
 await reply(ctx,`🙏 گزارش ثبت شد (${faNum(r.reports)} گزارش)${r.deactivated?'؛ از فهرست حذف شد.':''}${recheck}`+
  (replacement?'\n♻️ جایگزین رایگان داری؛ دکمه زیر را بزن.':
   confirmedDead?'':'\nاگر از سمت تو وصل نمی‌شود، راهنمای اتصال را ببین یا بعد از زمان انتظار یکی دیگر بگیر.'),
  [[btn(replacement?'♻️ گرفتن جایگزین رایگان':'🔁 گرفتن یکی دیگر',again),
    btn('📖 راهنمای اتصال',`guide:${rowType??'mtproto'}`)],...backMenu]);}
export async function botCallback(ctx:Ctx,data:string):Promise<boolean>{
 const menuSec=data.match(/^menu:(tg|vpn|v2ray|general|more)$/);
 if(menuSec){const titles:Record<string,string>={tg:'✈️ پروکسی تلگرام',vpn:'🌍 کانفیگ VPN',v2ray:'🚀 V2Ray / Xray',general:'🧦 پروکسی عمومی',more:'⚙️ بیشتر'};
  await reply(ctx,`<b>${titles[menuSec[1]!]}</b> — انتخاب کن:`,sectionMenu(menuSec[1]!,ctx.user));return true;}
 if(data==='best'){await botCommand({...ctx,cmd:'/best',args:[],rest:''});return true;}
 if(data==='operator'){await botCommand({...ctx,cmd:'/operator',args:[],rest:''});return true;}
 const opM=data.match(/^operator:(irancell|mci|rightel|wifi|other)$/);
 if(opM){await dbTry(async()=>{await ctx.env.DB.prepare(
   'UPDATE users SET operator=? WHERE telegram_id=?').bind(opM[1],ctx.user.telegram_id).run();},undefined);
  ctx.user.operator=opM[1];
  await reply(ctx,`📶 اپراتورت ثبت شد: <b>${esc(operatorLabel(opM[1]))}</b>؛ رتبه‌بندی بهترین اتصال بر اساس تجربه همین شبکه می‌شود.`,
   [[btn('🎯 بهترین اتصال برای من','best')],...backMenu]);return true;}
 if(data==='invite'){await botCommand({...ctx,cmd:'/invite',args:[],rest:''});return true;}
 if(data==='mysub'){await botCommand({...ctx,cmd:'/mysub',args:[],rest:''});return true;}
 if(data==='alerts'){await reply(ctx,'🔔 هشدار کانفیگ جدید:\n/alerts DE vless — کشور و نوع خاص\n/alerts DE — هر نوع از آلمان\n/alerts — همه\n/alerts off — خاموش',
   [[btn('🔔 روشن کن (همه)','alert:on'),btn('🔕 خاموش','alert:off')],...backMenu]);return true;}
 if(data==='alert:on'||data==='alert:off'){
  await botCommand({...ctx,cmd:'/alerts',args:data==='alert:off'?['off']:[],rest:''});return true;}
 const fb=data.match(/^fb:([pc]):(\d+):([01])$/);
 if(fb){const r=await recordFeedback(ctx.env,ctx.user,fb[1] as 'p'|'c',Number(fb[2]),fb[3]==='1');
  await reply(ctx,r.ok?(fb[3]==='1'?'✅ ممنون! امتیاز این سرور برای اپراتورت بالا رفت.':'🙏 ممنون؛ امتیازش کم شد تا کمتر پیشنهاد شود.')
   :'⚠️ '+esc(r.error??'خطا'));return true;}
 if(data==='findhelp'){await reply(ctx,'🔎 جستجو با دستور:\n'+code('/find vless DE 443')+'\n'+code('/find mtproto DE')+'\n'+code('/country JP vpngate'));return true;}
 if(data==='delete_my_data'){await botCommand({...ctx,cmd:'/delete_my_data',args:[],rest:''});return true;}
 const srcPage=data.match(/^sources:(\d+)$/);
 if(srcPage){await botCommand({...ctx,cmd:'/sources',args:[srcPage[1]!],rest:srcPage[1]!});return true;}
 if(data.startsWith('admin:')){
  if(!isAdmin(ctx.user)){await reply(ctx,'⛔ این بخش فقط برای مدیریت است.');return true;}
  const ownerOnly=/^admin:(refreshall|refreshall_confirm|broadcast_confirm|broadcast_cancel|maintenance_on|maintenance_off|maintenance_confirm|ban:\d+|banask:\d+|unban:\d+|sourcedisable:\d+)$/.test(data);
  if(ownerOnly&&ctx.user.role!=='owner'){await reply(ctx,'⛔ فقط مالک ربات.');return true;}
  if(data==='admin:stats'){await botCommand({...ctx,cmd:'/proxystats',args:[],rest:''});return true;}
  if(data==='admin:sourcehealth'){await botCommand({...ctx,cmd:'/sourcehealth',args:[],rest:''});return true;}
  if(data==='admin:deliveries'){await botCommand({...ctx,cmd:'/deliveries',args:[],rest:''});return true;}
  if(data==='admin:audit'){await botCommand({...ctx,cmd:'/audit',args:[],rest:''});return true;}
  if(data==='admin:healthcheck'){await botCommand({...ctx,cmd:'/healthcheck',args:[],rest:''});return true;}
  if(data==='admin:export'){await botCommand({...ctx,cmd:'/exportstats',args:[],rest:''});return true;}
  if(data==='admin:refreshall'){
   await reply(ctx,'🔄 همه منابع فعال اجباری به‌روزرسانی شوند؟ ممکن است چند دقیقه طول بکشد.',
    [[btn('✅ بله، همه را رفرش کن','admin:refreshall_confirm'),btn('⬅️ انصراف','admin')]]);return true;}
  if(data==='admin:maintenance_confirm'){
   await reply(ctx,'🛠 تعمیرات روشن شود؟ تحویل کاربران عادی بسته می‌شود.',
    [[btn('✅ بله، روشن کن','admin:maintenance_on'),btn('⬅️ انصراف','admin')]]);return true;}
  const banAsk=data.match(/^admin:banask:(\d+)$/);
  if(banAsk){await reply(ctx,`⛔ کاربر ${code(banAsk[1]!)} مسدود شود؟`,
    [[btn('✅ بله، مسدود کن',`admin:ban:${banAsk[1]}`),btn('⬅️ انصراف','admin')]]);return true;}
  if(data==='admin:refreshall_confirm'){
   const results=await refreshDueSources(ctx.env,true);
   const errs=results.filter(r=>r.error);
   await audit(ctx.env,ctx.user.telegram_id,'source_refresh_all','sources',String(results.length),{errors:errs.length});
   await reply(ctx,`🔄 رفرش اجباری: ${faNum(results.length)} منبع | ✅ ${faNum(results.filter(r=>!r.error&&!r.unchanged).length)} به‌روز | ⏸ ${faNum(results.filter(r=>r.unchanged).length)} بدون تغییر | ❌ ${faNum(errs.length)} خطا`+
    (errs.length?'\n'+errs.slice(0,10).map(r=>`❌ ${esc(r.source)}: ${esc((r.error??'').slice(0,100))}`).join('\n'):''));
   return true;}
  if(data==='admin:maintenance_on'||data==='admin:maintenance_off'){
   const on=data.endsWith('_on');
   await ctx.env.DB.prepare("INSERT INTO app_settings(key,value) VALUES('maintenance',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(on?'1':'0').run();
   await audit(ctx.env,ctx.user.telegram_id,'maintenance','settings',on?'on':'off');
   await reply(ctx,on?'🛠 تعمیرات روشن شد؛ تحویل کاربر عادی بسته است.':'✅ تعمیرات خاموش شد.');return true;}
  const banM=data.match(/^admin:(ban|unban):(\d+)$/);
  if(banM){const id=Number(banM[2]);
   if(parseIdsSafe(ctx.env.OWNER_IDS).has(id)){await reply(ctx,'⛔ مالک قابل مسدودشدن نیست.');return true;}
   const r=await ctx.env.DB.prepare('UPDATE users SET banned=? WHERE telegram_id=?')
    .bind(banM[1]==='ban'?1:0,id).run();
   await audit(ctx.env,ctx.user.telegram_id,banM[1]!,'user',String(id));
   if(banM[1]==='ban'&&r.meta.changes)await ctx.tg.send(id,'⛔ حساب شما در Lilo Proxy مسدود شد.').catch(()=>undefined);
   await reply(ctx,r.meta.changes?`✅ کاربر ${id} ${banM[1]==='ban'?'مسدود':'آزاد'} شد.`:'تغییری نکرد.');return true;}
  const sd=data.match(/^admin:sourcedisable:(\d+)$/);
  if(sd){const srcRow=await ctx.env.DB.prepare('SELECT name FROM proxy_sources WHERE id=?')
    .bind(Number(sd[1])).first<{name:string}>();
   const name=srcRow?.name??'';
   const r=await ctx.env.DB.prepare('UPDATE proxy_sources SET enabled=0 WHERE id=?').bind(Number(sd[1])).run();
   await audit(ctx.env,ctx.user.telegram_id,'sourcedisable','source',name);
   await reply(ctx,r.meta.changes?`⏸ منبع ${esc(name)} غیرفعال شد.`:'منبع پیدا نشد.');return true;}
  if(data==='admin:broadcast_cancel'){
   await ctx.env.DB.prepare('DELETE FROM app_settings WHERE key=?')
    .bind('broadcast_pending_'+ctx.user.telegram_id).run();
   await reply(ctx,'⬅️ پیام همگانی لغو شد.');return true;}
  if(data==='admin:broadcast_confirm'){
   const row=await ctx.env.DB.prepare('SELECT value FROM app_settings WHERE key=?')
    .bind('broadcast_pending_'+ctx.user.telegram_id).first<{value:string}>();
   let pending:{text:string;at:number}|null=null;
   try{pending=row?JSON.parse(row.value):null;}catch{pending=null;}
   if(!pending||nowSec()-pending.at>3600){await reply(ctx,'⚠️ پیش‌نمایش منقضی شده؛ دوباره /broadcast بفرست.');return true;}
   await ctx.env.DB.prepare('DELETE FROM app_settings WHERE key=?')
    .bind('broadcast_pending_'+ctx.user.telegram_id).run();
   let sent=0,failed=0,offset=0;
   while(true){
    const users=await ctx.env.DB.prepare('SELECT telegram_id FROM users WHERE banned=0 ORDER BY telegram_id LIMIT 200 OFFSET ?')
     .bind(offset).all<{telegram_id:number}>();
    if(!(users.results??[]).length)break;offset+=users.results!.length;
    for(const u of users.results??[]){
     try{await ctx.tg.send(u.telegram_id,'📣 '+esc(pending.text));sent++;}
     catch{failed++;}
     await new Promise(r=>setTimeout(r,50));}}
   await audit(ctx.env,ctx.user.telegram_id,'broadcast','users',String(sent),{failed});
   await reply(ctx,`📣 ارسال شد: ${faNum(sent)} | ناموفق/مسدودکرده ربات: ${faNum(failed)}`);
   return true;}
  return false;}
 if(data==='home'){await botCommand({...ctx,cmd:'/start',args:[],rest:''});return true;}
 if(data==='help'){await reply(ctx,helpTextFor(userLang(ctx.user),Math.max(1,Math.round(await cooldownSec(ctx.env)/60))));return true;}
 if(data==='favorites'){await botCommand({...ctx,cmd:'/favorites',args:[],rest:''});return true;}
 if(data==='history'){await botCommand({...ctx,cmd:'/history',args:[],rest:''});return true;}
 if(data==='sources'){await botCommand({...ctx,cmd:'/sources',args:[],rest:''});return true;}
 if(data==='safety'){await botCommand({...ctx,cmd:'/safety',args:[],rest:''});return true;}
 if(data==='admin'){if(!isAdmin(ctx.user)){await reply(ctx,'⛔ این بخش فقط برای مدیریت است.');return true;}
  await botCommand({...ctx,cmd:'/admin',args:[],rest:''});return true;}
 if(data==='delete_my_data_confirm'){
  if(isAdmin(ctx.user)){await reply(ctx,'⛔ مالک/ادمین نمی‌تواند داده‌اش را از این مسیر حذف کند.');return true;}
  await deleteMyData(ctx.env,ctx.user.telegram_id);
  await reply(ctx,'🗑 داده‌هایت حذف شد. هر وقت خواستی با /start از نو شروع کن.');return true;}
 if(data==='newest'){await botCommand({...ctx,cmd:'/newest',args:[],rest:''});return true;}
 if(data==='lowestping'){await botCommand({...ctx,cmd:'/lowestping',args:[],rest:''});return true;}
 if(data==='random'){await botCommand({...ctx,cmd:'/random',args:[],rest:''});return true;}
 const sub=data.match(/^sub:(clash|singbox|sub64)$/);if(sub){await sendSubscription(ctx,sub[1] as 'clash'|'singbox'|'sub64');return true;}
 if(data==='guide'){await botCommand({...ctx,cmd:'/guide',args:[],rest:''});return true;}
 if(data==='device'){await botCommand({...ctx,cmd:'/device',args:[],rest:''});return true;}
 if(data==='apps'){await botCommand({...ctx,cmd:'/apps',args:[],rest:''});return true;}
 const devM=data.match(/^device:(android|ios|windows|macos|linux)$/);
 if(devM){await botCommand({...ctx,cmd:'/device',args:[devM[1]!],rest:devM[1]!});return true;}
 if(data==='stats'){await botCommand({...ctx,cmd:'/proxystats',args:[],rest:''});return true;}
 if(data==='cooldown'){await botCommand({...ctx,cmd:'/cooldown',args:[],rest:''});return true;}
 if(data==='notify_on'){await botCommand({...ctx,cmd:'/notify',args:['on'],rest:'on'});return true;}
 if(data==='notify'){
  const cur=await dbTry(async()=>ctx.env.DB.prepare(
   'SELECT telegram_id FROM notify_optin WHERE telegram_id=? AND kind=?')
   .bind(ctx.user.telegram_id,'cooldown').first(),null);
  await botCommand({...ctx,cmd:'/notify',args:[cur?'off':'on'],rest:cur?'off':'on'});return true;}
 if(data==='lang'){await botCommand({...ctx,cmd:'/lang',args:[],rest:''});return true;}
 if(data==='country'||data==='countries'){await botCommand({...ctx,cmd:'/countries',args:[],rest:''});return true;}
 const gd=data.match(/^guide:(\w+)$/);
 if(gd){const d=deviceOf(ctx.user);
  if(d){await reply(ctx,guideText(gd[1]!,d,userLang(ctx.user)),
   [...deliveryGuideButtons(gd[1]!,d,userLang(ctx.user)),...backMenu]);return true;}
  await reply(ctx,`📖 برای آموزش دقیق ${esc(gd[1]!.toUpperCase())}، دستگاهت را انتخاب کن:`,
   [...deviceButtons(userLang(ctx.user)),...backMenu]);return true;}
 const gd2=data.match(/^guide2:(\w+):(\w+)$/);
 if(gd2){if(!isPlatform(gd2[2]!))return false;
  await reply(ctx,guideText(gd2[1]!,gd2[2]!,userLang(ctx.user)),
   [...deliveryGuideButtons(gd2[1]!,gd2[2]!,userLang(ctx.user)),...backMenu]);return true;}
 const ctry=data.match(/^country:([A-Z]{2})$/);
 if(ctry){await sendProxyDelivery(ctx,{country:ctry[1]});return true;}
 const cp=data.match(/^copy:([pc]):(\d+)$/);
 if(cp){
  const id=Number(cp[2]);
  if(cp[1]==='p'){
   const owned=await ctx.env.DB.prepare(`SELECT 1 x FROM proxy_deliveries WHERE telegram_id=? AND proxy_id=?
    UNION SELECT 1 FROM proxy_favorites WHERE telegram_id=? AND proxy_id=? LIMIT 1`)
    .bind(ctx.user.telegram_id,id,ctx.user.telegram_id,id).first();
   if(!owned){await reply(ctx,'این مورد به تو تحویل داده نشده است.');return true;}
   const row=await ctx.env.DB.prepare('SELECT * FROM proxies WHERE id=?').bind(id).first<ProxyRow>();
   await reply(ctx,row?code(proxyToLine(row)):'پیدا نشد.');}
  else{
   const owned=await ctx.env.DB.prepare(`SELECT 1 x FROM config_deliveries WHERE telegram_id=? AND config_id=?
    UNION SELECT 1 FROM config_favorites WHERE telegram_id=? AND config_id=? LIMIT 1`)
    .bind(ctx.user.telegram_id,id,ctx.user.telegram_id,id).first();
   if(!owned){await reply(ctx,'این مورد به تو تحویل داده نشده است.');return true;}
   const row=await ctx.env.DB.prepare('SELECT * FROM configs WHERE id=?').bind(id).first<ConfigRow>();
   if(!row)await reply(ctx,'پیدا نشد.');
   else if(row.uri)await reply(ctx,code(row.uri));
   else if(row.config_text)await ctx.tg.sendDocument(ctx.chatId,
     `lilo-${row.type}-${(row.country??'xx').toLowerCase()}-${row.id}.${row.type==='wireguard'?'conf':'ovpn'}`,
     row.config_text,`📄 ${esc(row.type.toUpperCase())} ${row.host}:${row.port}`);
   else await reply(ctx,code(row.host+':'+row.port)+'\nکاربر/رمز: '+code('vpn')+' / '+code('vpn')); }
  return true;}
 const gp=data.match(/^getproxy:(\w+)$/);
 if(gp){
  const map:Record<string,ProxyFilter>={mtproto:{protocol:'mtproto'},webproxy:{protocol:'webproxy'},
   tgsocks:{protocol:'socks5'},faketls:{protocol:'mtproto',fakeTlsOnly:true},
   socks5:{protocol:'socks5'},socks4:{protocol:'socks4'},http:{protocol:'http'},https:{protocol:'https'},fastest:{fastest:true}};
  const f=map[gp[1]!];if(!f)return false;
  await sendProxyDelivery(ctx,f,`getproxy:${gp[1]}`);return true;}
 const gc=data.match(/^getconfig:(\w+)$/);
 if(gc){
  const kind=gc[1]!;
  if(kind!=='v2ray'&&!['vpngate','sstp','l2tp','softether','openvpn','wireguard',...V2RAY_TYPES].includes(kind))return false;
  await sendConfigDelivery(ctx,kind==='v2ray'?{types:V2RAY_TYPES}:{type:kind},`getconfig:${kind}`);return true;}
 const fav=data.match(/^fav:(\d+)$/);
 if(fav){const id=Number(fav[1]);
  const owned=await ctx.env.DB.prepare('SELECT 1 x FROM proxy_deliveries WHERE telegram_id=? AND proxy_id=? LIMIT 1')
   .bind(ctx.user.telegram_id,id).first();
  if(!owned){await reply(ctx,'فقط مورد تحویل‌شده به خودت را می‌توانی علاقه‌مندی کنی.');return true;}
  const del=await ctx.env.DB.prepare('DELETE FROM proxy_favorites WHERE telegram_id=? AND proxy_id=?')
   .bind(ctx.user.telegram_id,id).run();
  if(!del.meta.changes)await ctx.env.DB.prepare('INSERT INTO proxy_favorites(telegram_id,proxy_id,created_at) VALUES(?,?,?)')
   .bind(ctx.user.telegram_id,id,nowSec()).run();
  await reply(ctx,del.meta.changes?'⭐ از علاقه‌مندی‌ها حذف شد.':'⭐ به علاقه‌مندی‌ها اضافه شد. /favorites');return true;}
 const cfav=data.match(/^cfav:(\d+)$/);
 if(cfav){const id=Number(cfav[1]);
  const owned=await ctx.env.DB.prepare('SELECT 1 x FROM config_deliveries WHERE telegram_id=? AND config_id=? LIMIT 1')
   .bind(ctx.user.telegram_id,id).first();
  if(!owned){await reply(ctx,'فقط مورد تحویل‌شده به خودت را می‌توانی علاقه‌مندی کنی.');return true;}
  const del=await ctx.env.DB.prepare('DELETE FROM config_favorites WHERE telegram_id=? AND config_id=?')
   .bind(ctx.user.telegram_id,id).run();
  if(!del.meta.changes)await ctx.env.DB.prepare('INSERT INTO config_favorites(telegram_id,config_id,created_at) VALUES(?,?,?)')
   .bind(ctx.user.telegram_id,id,nowSec()).run();
  await reply(ctx,del.meta.changes?'⭐ از علاقه‌مندی‌ها حذف شد.':'⭐ به علاقه‌مندی‌ها اضافه شد. /favorites');return true;}
 const rep=data.match(/^report:(\d+)$/);
 if(rep){await handleReport(ctx,Number(rep[1]),false);return true;}
 const crep=data.match(/^creport:(\d+)$/);
 if(crep){await handleReport(ctx,Number(crep[1]),true);return true;}
 return false;}
