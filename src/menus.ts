import type { UserRow } from './types';
import { btn } from './telegram';
import { isAdmin } from './db';
import { esc, faNum } from './utils';
export type Lang='fa'|'en';
export function langOf(u:{state_data:string|null}):Lang{
 try{return JSON.parse(u.state_data??'{}').lang==='en'?'en':'fa';}catch{return 'fa';}}
const shareBtn=(lang:Lang)=>({text:lang==='en'?'📤 Share bot':'📤 اشتراک‌گذاری ربات',
 url:'https://t.me/share/url?url=https://t.me/LiloProxyBot&text='+
 encodeURIComponent(lang==='en'?'Free healthy proxies & VPN configs':'پروکسی و کانفیگ سالم رایگان')});
// Compact sectioned menu: 6 rows instead of 20 (mobile-first). Every category
// is still one extra tap away, and all direct commands keep working.
export function mainMenu(u:UserRow,lang:Lang=langOf(u)){
 const en=lang==='en';
 const rows=[
  [btn(en?'🎯 Best connection for me':'🎯 بهترین اتصال برای من','best'),
   {text:en?'📱 Mini App':'📱 مینی‌اپ',web_app:{url:'https://lilo-proxy-bot.liloproxy.workers.dev/app'}}],
  [btn(en?'✈️ Telegram proxies':'✈️ پروکسی تلگرام','menu:tg'),
   btn(en?'🌍 VPN configs':'🌍 کانفیگ VPN','menu:vpn')],
  [btn('🚀 V2Ray / Xray','menu:v2ray'),
   btn(en?'🧦 General proxies':'🧦 پروکسی عمومی','menu:general')],
  [btn(en?'⚡ Fastest proxy':'⚡ سریع‌ترین پروکسی','getproxy:fastest'),
   btn(en?'🌍 By country':'🌍 انتخاب کشور','countries')],
  [btn(en?'⭐ Favorites':'⭐ علاقه‌مندی','favorites'),
   btn(en?'🕘 History':'🕘 تاریخچه','history')],
  [btn(en?'📖 Apps & tutorials':'📖 برنامه و آموزش اتصال','apps'),
   btn(en?'📊 Stats':'📊 آمار','stats')],
  [btn(en?'⚙️ More':'⚙️ بیشتر','menu:more'),
   btn(en?'ℹ️ Help':'ℹ️ راهنما','help')]];
 if(isAdmin(u))rows.push([btn(en?'🛠 Admin':'🛠 مدیریت','admin')]);
 return rows;}
export function sectionMenu(section:string,u:UserRow,lang:Lang=langOf(u)){
 const en=lang==='en';const back=[btn(en?'⬅️ Main menu':'⬅️ منوی اصلی','home')];
 switch(section){
  case 'tg':return[
   [btn('✈️ MTProto','getproxy:mtproto'),btn('🌐 WEB','getproxy:webproxy')],
   [btn('🧦 SOCKS5','getproxy:tgsocks'),btn('🛡 FakeTLS','getproxy:faketls')],
   [btn(en?'⚡ Fastest':'⚡ سریع‌ترین','getproxy:fastest'),btn(en?'🎲 Random':'🎲 تصادفی','random')],back];
  case 'vpn':return[
   [btn('🌍 VPN Gate','getconfig:vpngate'),btn('🔐 SSTP','getconfig:sstp')],
   [btn('📄 OpenVPN','getconfig:openvpn'),btn('🔑 WireGuard','getconfig:wireguard')],
   [btn('🔐 L2TP/IPsec','getconfig:l2tp'),btn('🌊 SoftEther','getconfig:softether')],back];
  case 'v2ray':return[
   [btn(en?'🚀 Any V2Ray':'🚀 هر V2Ray','getconfig:v2ray'),btn('⚡ VLESS','getconfig:vless')],
   [btn('🧬 VMess','getconfig:vmess'),btn('🐴 Trojan','getconfig:trojan')],
   [btn('🌑 Shadowsocks','getconfig:ss'),btn('💧 Hysteria2','getconfig:hysteria2')],
   [btn(en?'🆕 Newest':'🆕 جدیدترین','newest'),btn(en?'📶 Lowest ping':'📶 کمترین پینگ','lowestping')],
   [btn('📦 Clash','sub:clash'),btn('📦 sing-box','sub:singbox')],
   [btn('📦 base64','sub:sub64')],back];
  case 'general':return[
   [btn('🧦 SOCKS5','getproxy:socks5'),btn('🧦 SOCKS4','getproxy:socks4')],
   [btn('🌐 HTTP','getproxy:http'),btn('🔒 HTTPS','getproxy:https')],
   [btn(en?'🌍 By country':'🌍 انتخاب کشور','countries'),
    btn(en?'🔎 Search /find':'🔎 جستجو','findhelp')],back];
  case 'more':return[
   [btn(en?'⏳ My cooldown':'⏳ زمان انتظار من','cooldown'),
    btn(en?'🔔 Notify me':'🔔 اطلاع‌رسانی','notify')],
   [btn(en?'📶 My operator':'📶 اپراتور من','operator'),
    btn(en?'🎁 Invite friends':'🎁 دعوت دوستان','invite')],
   [btn(en?'🔗 My subscription':'🔗 اشتراک شخصی','mysub'),
    btn(en?'🔔 New-config alerts':'🔔 هشدار کانفیگ جدید','alerts')],
   [btn(en?'📱 My device':'📱 دستگاه من','device'),
    btn(en?'📖 Apps & tutorials':'📖 برنامه و آموزش','apps')],
   [btn(en?'📚 Sources':'📚 منابع','sources'),btn(en?'🛡 Safety':'🛡 ایمنی','safety')],
   [btn('🌐 English/فارسی','lang'),btn(en?'🗑 Delete my data':'🗑 حذف داده‌های من','delete_my_data')],
   [shareBtn(lang)],back];
  default:return mainMenu(u,lang);}}
export function welcomeText(u:UserRow,cooldownMin=30,lang:Lang=langOf(u)){
 if(lang==='en')return `Hi ${esc(u.first_name??'there')} 👋\nWelcome to <b>Lilo Proxy</b> — fresh, health-checked proxies & VPN configs, <b>completely free</b>.\n\n• Just Telegram? Get <b>MTProto</b>.\n• Whole device / other apps? Get <b>V2Ray</b> or <b>WireGuard</b>.\n⏳ One free delivery every ${cooldownMin} minutes${isAdmin(u)?' (you are owner/admin: unlimited ♾️)':''}. Only checked-healthy items are sent.\n\nPick a section below 👇`;
 return `سلام ${esc(u.first_name??'دوست عزیز')} 👋\nبه <b>Lilo Proxy</b> خوش اومدی؛ پروکسی و کانفیگ سالم، تازه و <b>کاملاً رایگان</b>.\n\n• فقط تلگرام می‌خوای؟ <b>MTProto</b> بگیر.\n• کل گوشی/برنامه‌های دیگر؟ <b>V2Ray</b> یا <b>WireGuard</b> بگیر.\n⏳ هر ${faNum(cooldownMin)} دقیقه یک تحویل رایگان${isAdmin(u)?' (شما مالک/ادمین هستید: نامحدود ♾️)':''}؛ فقط سالم‌های بررسی‌شده ارسال می‌شوند.\n\nاز منوی زیر انتخاب کن 👇`;}
export const backMenu=[[btn('⬅️ منوی اصلی','home')]];
export function helpTextFor(lang:Lang,cooldownMin=30):string{
 if(lang==='en')return `ℹ️ <b>Lilo Proxy help — completely free</b>\n\n✈️ /mtproto /webproxy /tgsocks /faketls — Telegram\n🌍 /vpngate /sstp /openvpn /wireguard /l2tp /softether — VPN\n🚀 /v2ray /vless /vmess /trojan /ss /hysteria2\n🧦 /socks5 /socks4 /http /https /fastest /random\n/country DE · /countries · /find vless DE 443\n/best /operator /device /apps /invite /mysub /alerts\n/favorites /history /cooldown /notify /guide\n/sources /safety /proxystats /clash /singbox /sub64\n/lang language · /delete_my_data\n\n⏳ One free delivery every ${cooldownMin} minutes. If it is dead, tap “خراب است” (report) within 5 minutes for a free replacement.`;
 return `ℹ️ <b>راهنمای Lilo Proxy — کاملاً رایگان</b>\n\n✈️ /mtproto پروکسی تلگرام | /webproxy WEB | /tgsocks SOCKS5 تلگرام | /faketls\n🌍 /vpngate VPN Gate | /sstp | /openvpn | /wireguard | /l2tp | /softether\n🚀 /v2ray | /vless | /vmess | /trojan | /ss | /hysteria2\n🧦 /socks5 | /socks4 | /http | /https | /fastest | /random\n/country DE کشور خاص | /countries فهرست کشورها | /find vless DE 443 جستجو\n/best بهترین اتصال | /operator اپراتور | /device دستگاه من | /apps برنامه و آموزش | /invite دعوت | /mysub اشتراک شخصی | /alerts هشدار\n/favorites علاقه‌مندی | /history تاریخچه | /cooldown تحویل بعدی | /notify اطلاع‌رسانی\n/guide راهنمای اتصال | /sources منابع | /safety ایمنی | /proxystats آمار\n/clash | /singbox | /sub64 اشتراک‌ها | /lang زبان | /delete_my_data حذف داده‌ها\n\n⏳ هر ${faNum(cooldownMin)} دقیقه یک تحویل رایگان؛ اگر خراب بود ظرف ۵ دقیقه دکمه «خراب است» را بزن تا جایگزین رایگان بگیری.`;}
export const helpText=helpTextFor('fa');
