// Connection apps + tutorials per protocol/platform (fa/en).
// Only official download links (verified live 2026-12-19): Google Play,
// App Store, GitHub releases of the project, or the official site.
export const PLATFORMS=['android','ios','windows','macos','linux'] as const;
export type Platform=typeof PLATFORMS[number];
export const isPlatform=(s:string):s is Platform=>(PLATFORMS as readonly string[]).includes(s);
export const PLATFORM_LABEL:Record<Platform,{fa:string;en:string}>={
 android:{fa:'📱 اندروید',en:'📱 Android'},ios:{fa:'🍎 آیفون / iOS',en:'🍎 iPhone / iOS'},
 windows:{fa:'🪟 ویندوز',en:'🪟 Windows'},macos:{fa:'🍏 مک',en:'🍏 macOS'},
 linux:{fa:'🐧 لینوکس',en:'🐧 Linux'}};
export interface AppInfo{name:string;url?:string}
export interface Guide{app:AppInfo;alt?:AppInfo;noApp?:boolean;
 stepsFa:string[];stepsEn:string[];errorsFa:string;errorsEn:string}

const TG:AppInfo={name:'Telegram',url:'https://telegram.org/apps'};
const V2:Record<Platform,{app:AppInfo;alt:AppInfo}>={
 android:{app:{name:'v2rayNG',url:'https://github.com/2dust/v2rayNG/releases'},
  alt:{name:'Hiddify',url:'https://play.google.com/store/apps/details?id=app.hiddify.com'}},
 ios:{app:{name:'Streisand',url:'https://apps.apple.com/us/app/streisand/id6450534064'},
  alt:{name:'Hiddify',url:'https://apps.apple.com/us/app/hiddify-proxy-vpn/id6596777532'}},
 windows:{app:{name:'v2rayN',url:'https://github.com/2dust/v2rayN/releases'},
  alt:{name:'Hiddify',url:'https://github.com/hiddify/hiddify-app/releases'}},
 macos:{app:{name:'Hiddify',url:'https://apps.apple.com/us/app/hiddify-proxy-vpn/id6596777532'},
  alt:{name:'v2rayN',url:'https://github.com/2dust/v2rayN/releases'}},
 linux:{app:{name:'Hiddify',url:'https://github.com/hiddify/hiddify-app/releases'},
  alt:{name:'v2rayN',url:'https://github.com/2dust/v2rayN/releases'}}};
const WG:AppInfo={name:'WireGuard (رسمی)',url:'https://www.wireguard.com/install/'};
const OVPN:Record<Platform,{app:AppInfo;alt?:AppInfo}>={
 android:{app:{name:'OpenVPN Connect',url:'https://openvpn.net/client/'}},
 ios:{app:{name:'OpenVPN Connect',url:'https://openvpn.net/client/'}},
 windows:{app:{name:'OpenVPN Connect',url:'https://openvpn.net/client/'},
  alt:{name:'OpenVPN GUI',url:'https://openvpn.net/community-downloads/'}},
 macos:{app:{name:'OpenVPN Connect',url:'https://openvpn.net/client/'},
  alt:{name:'Tunnelblick',url:'https://tunnelblick.net/'}},
 linux:{app:{name:'OpenVPN',url:'https://openvpn.net/community-downloads/'}}};
const SE:AppInfo={name:'SoftEther VPN Client',url:'https://www.softether.org/5-download'};

const V2RAY=['vless','vmess','trojan','ss','ssr','hysteria2','hysteria','tuic',
 'naive','anytls','brook','snell','juicity','mieru','v2ray'];
export const GUIDE_PROTOCOLS=['mtproto','faketls','webproxy','tgsocks','socks5','socks4',
 'http','https','vpngate','sstp','l2tp','softether','openvpn','wireguard',
 'v2ray','vless','vmess','trojan','ss','ssr','hysteria2','tuic','naive','anytls',
 'brook','snell','juicity','mieru'];
export const normalizeProtocol=(p:string)=>p==='tgsocks'?'socks5tg':p.toLowerCase();

function v2Guide(proto:string,platform:Platform):Guide{
 const {app,alt}=V2[platform];const udp=['hysteria2','hysteria','tuic','juicity'].includes(proto);
 return{app,alt,
  stepsFa:[`برنامه ${app.name} را از دکمه دانلود نصب کن.`,
   'روی کارت کانفیگ دکمه «📋 کپی کانفیگ» را بزن.',
   `در ${app.name} گزینه Import / افزودن از کلیپ‌بورد را بزن تا کانفیگ اضافه شود.`,
   'کانفیگ را انتخاب کن و دکمه اتصال را بزن؛ اجازه VPN را تأیید کن.',
   'یک سایت را باز کن تا از اتصال مطمئن شوی. برای همیشه تازه ماندن، لینک اشتراک /mysub را یک بار در برنامه وارد کن.'],
  stepsEn:[`Install ${app.name} from the download button.`,
   'Tap “📋 Copy config” on the delivery card.',
   `In ${app.name}, choose Import / Add from clipboard.`,
   'Select the config, tap Connect, and allow the VPN permission.',
   'Open a website to verify. For auto-updates, add your /mysub link once.'],
  errorsFa:udp?'این پروتکل UDP است؛ بعضی اپراتورها UDP را می‌بندند. اگر وصل نشد، VLESS بگیر یا اپراتور/شبکه را عوض کن. اجازه VPN و خاموش‌کردن بهینه‌سازی باتری برای برنامه هم مهم است.'
   :'اگر وصل نشد: برنامه را به‌روز کن (Reality به نسخه تازه نیاز دارد)، ساعت گوشی را خودکار کن، DNS خصوصی را خاموش/روشن امتحان کن و کانفیگ پورت ۴۴۳ بگیر. اجازه VPN و بهینه‌سازی باتری را هم بررسی کن.',
  errorsEn:udp?'This protocol uses UDP, which some operators block. If it fails, get a VLESS config or switch network. Also allow VPN permission and disable battery optimization for the app.'
   :'If it fails: update the app (Reality needs a recent version), set the clock to automatic, toggle Private DNS, and try a port-443 config. Check VPN permission and battery optimization too.'};}

export function guideFor(protocolRaw:string,platform:Platform):Guide{
 const proto=normalizeProtocol(protocolRaw);
 if(V2RAY.includes(proto))return v2Guide(proto,platform);
 switch(proto){
  case 'mtproto':case 'faketls':case 'webproxy':case 'socks5tg':
   return{app:TG,noApp:true,
    stepsFa:['نیازی به برنامه جدا نیست؛ داخل خود تلگرام وصل می‌شوی.',
     'روی دکمه «🚀 اتصال در تلگرام» در کارت پروکسی بزن.',
     'در پنجره تلگرام Connect / اتصال را تأیید کن.',
     'بالای فهرست چت‌ها آیکون سپر را می‌بینی؛ یعنی پروکسی فعال است.'],
    stepsEn:['No extra app needed — it connects inside Telegram.',
     'Tap the “🚀 Connect in Telegram” button on the card.',
     'Confirm Connect in Telegram.',
     'A shield icon above your chats means the proxy is active.'],
    errorsFa:'اگر وصل نشد، تلگرام را به‌روز کن و یک پروکسی دیگر بگیر؛ پروکسی فقط تلگرام را وصل می‌کند، نه کل گوشی را.',
    errorsEn:'If it fails, update Telegram and get another proxy. This proxy only connects Telegram, not the whole device.'};
  case 'wireguard':
   return{app:WG,
    stepsFa:['برنامه رسمی WireGuard را از دکمه دانلود نصب کن.',
     'فایل .conf که ربات فرستاده را دانلود کن.',
     'در WireGuard دکمه + و سپس Import from file را بزن و فایل را انتخاب کن.',
     'تونل را فعال کن و اجازه VPN را تأیید کن.',
     'یک سایت را باز کن تا از اتصال مطمئن شوی.'],
    stepsEn:['Install the official WireGuard app from the download button.',
     'Download the .conf file the bot sent.',
     'In WireGuard tap + → Import from file and pick the file.',
     'Enable the tunnel and allow the VPN permission.',
     'Open a website to verify the connection.'],
    errorsFa:'WireGuard روی UDP است و راحت‌تر مسدود می‌شود؛ اگر وصل نشد VLESS بگیر. نام فایل را کوتاه نگه دار و اجازه VPN را بررسی کن.',
    errorsEn:'WireGuard uses UDP and is easier to block; if it fails, get VLESS. Keep the file name short and check VPN permission.'};
  case 'openvpn':case 'vpngate':{
   const {app,alt}=OVPN[platform];
   return{app,alt,
    stepsFa:[`برنامه ${app.name} را از دکمه دانلود نصب کن.`,
     'فایل .ovpn که ربات فرستاده را دانلود کن.',
     `در ${app.name} گزینه Import Profile / وارد کردن فایل را بزن و فایل را انتخاب کن.`,
     'Connect را بزن و اجازه VPN را تأیید کن.',
     'یک سایت را باز کن تا از اتصال مطمئن شوی.'],
    stepsEn:[`Install ${app.name} from the download button.`,
     'Download the .ovpn file the bot sent.',
     `In ${app.name}, choose Import Profile / Import file and pick it.`,
     'Tap Connect and allow the VPN permission.',
     'Open a website to verify the connection.'],
    errorsFa:'کانفیگ TCP روی پورت ۴۴۳ شانس بیشتری دارد. اگر خطای گواهی دیدی، یک سرور دیگر بگیر؛ ساعت دستگاه هم باید خودکار باشد.',
    errorsEn:'TCP configs on port 443 work more often. On certificate errors, get another server; keep the device clock automatic.'};}
  case 'sstp':{
   if(platform==='windows')return{app:{name:'VPN داخلی ویندوز'},noApp:true,
    stepsFa:['نیازی به برنامه جدا نیست؛ SSTP داخل ویندوز هست.',
     'Settings ← Network & internet ← VPN ← Add VPN را باز کن.',
     'نوع VPN را SSTP بگذار و سرور کارت ربات را وارد کن.',
     'نام کاربری و رمز هر دو vpn است؛ Save و بعد Connect را بزن.'],
    stepsEn:['No extra app needed — SSTP is built into Windows.',
     'Open Settings → Network & internet → VPN → Add VPN.',
     'Set VPN type to SSTP and enter the server from the card.',
     'Username and password are both vpn; Save, then Connect.'],
    errorsFa:'اگر خطای گواهی دیدی یا وصل نشد، سرور دیگری بگیر یا از OpenVPN همان سرور استفاده کن.',
    errorsEn:'On certificate errors or failure, get another server or use OpenVPN for the same server.'};
   if(platform==='linux')return{app:{name:'sstp-client (NetworkManager)'},
    stepsFa:['بسته sstp-client و افزونه NetworkManager SSTP را از مخزن توزیعت نصب کن.',
     'در تنظیمات شبکه یک VPN از نوع SSTP بساز.',
     'سرور کارت ربات و کاربر/رمز vpn / vpn را وارد و وصل شو.'],
    stepsEn:['Install sstp-client and the NetworkManager SSTP plugin from your distro repos.',
     'Create an SSTP VPN in network settings.',
     'Enter the server from the card with user/pass vpn / vpn and connect.'],
    errorsFa:'اگر افزونه در توزیعت نیست، از OpenVPN استفاده کن؛ ساده‌تر و مطمئن‌تر است.',
    errorsEn:'If the plugin is unavailable, use OpenVPN instead — simpler and more reliable.'};
   return{app:{name:platform==='ios'?'SSTP Connect (شخص ثالث)':'Open SSTP Client (شخص ثالث)'},
    stepsFa:['راستش را بگویم: برای SSTP روی این دستگاه برنامه رایگان خوب و مطمئنی نیست و پشتیبانی داخلی هم ندارد.',
     'پیشنهاد من: از ربات OpenVPN یا VLESS بگیر؛ همان سرورها با برنامه رسمی وصل می‌شوند.',
     'اگر اصرار به SSTP داری، برنامه شخص ثالث بالا را فقط از فروشگاه رسمی دستگاه بگیر، سرور و کاربر/رمز vpn / vpn را وارد کن.'],
    stepsEn:['Honestly: there is no good free SSTP app for this device, and no built-in support.',
     'My advice: get OpenVPN or VLESS from the bot instead — same servers, official apps.',
     'If you insist on SSTP, install the third-party app above only from the official store and enter the server with vpn / vpn.'],
    errorsFa:'برنامه‌های ناشناس SSTP را از سایت‌های متفرقه نصب نکن؛ OpenVPN انتخاب امن‌تری است.',
    errorsEn:'Do not install unknown SSTP apps from random sites; OpenVPN is the safer choice.'};}
  case 'l2tp':{
   const androidNote=platform==='android';
   return{app:{name:'VPN داخلی دستگاه'},noApp:true,
    stepsFa:['نیازی به برنامه جدا نیست؛ L2TP/IPsec داخل تنظیمات VPN دستگاه است.'+(androidNote?' در اندروید ۱۲ به بالا ساخت پروفایل L2TP جدید حذف شده؛ اگر گزینه‌اش را ندیدی OpenVPN بگیر.':''),
     'یک VPN از نوع L2TP/IPsec PSK بساز.',
     'سرور کارت ربات، کلید مشترک (PSK) برابر vpn و کاربر/رمز vpn / vpn را وارد کن.',
     'ذخیره و وصل شو؛ یک سایت را برای اطمینان باز کن.'],
    stepsEn:['No extra app needed — L2TP/IPsec is in the device VPN settings.'+(androidNote?' Android 12+ removed creating new L2TP profiles; if missing, get OpenVPN.':''),
     'Create an L2TP/IPsec PSK VPN.',
     'Enter the server from the card, pre-shared key vpn, and user/pass vpn / vpn.',
     'Save, connect, and open a website to verify.'],
    errorsFa:'L2TP روی UDP است و بعضی شبکه‌ها می‌بندندش؛ اگر وصل نشد OpenVPN یا VLESS بگیر.',
    errorsEn:'L2TP uses UDP and some networks block it; if it fails, get OpenVPN or VLESS.'};}
  case 'softether':{
   if(platform==='android'||platform==='ios')return{app:OVPN[platform].app,
    stepsFa:['برای موبایل کلاینت رسمی SoftEther نیست؛ بهترین راه OpenVPN همان سرور است.',
     'از ربات /vpngate بگیر تا فایل .ovpn آماده بیاید.',
     'فایل را در OpenVPN Connect وارد و وصل شو.'],
    stepsEn:['There is no official SoftEther client for phones; OpenVPN to the same server is best.',
     'Get /vpngate from the bot for a ready .ovpn file.',
     'Import it in OpenVPN Connect and connect.'],
    errorsFa:'اگر OpenVPN وصل نشد، VLESS بگیر؛ روی موبایل پایدارتر است.',
    errorsEn:'If OpenVPN fails, get VLESS — more stable on phones.'};
   return{app:SE,
    stepsFa:['SoftEther VPN Client را از سایت رسمی دانلود و نصب کن.',
     'یک اتصال جدید بساز؛ سرور کارت ربات و پورت ۴۴۳ را وارد کن.',
     'نام کاربری و رمز هر دو vpn است؛ وصل شو.'],
    stepsEn:['Download SoftEther VPN Client from the official site.',
     'Create a new connection with the server from the card, port 443.',
     'Username and password are both vpn; connect.'],
    errorsFa:'اگر کلاینت رسمی روی سیستمت نصب نشد، OpenVPN همان سرور ساده‌تر است.',
    errorsEn:'If the official client will not install, OpenVPN to the same server is simpler.'};}
  case 'socks5':case 'socks4':case 'http':case 'https':{
   const where:Record<Platform,{fa:string;en:string}>={
    android:{fa:'در تلگرام: تنظیمات ← داده و ذخیره‌سازی ← پروکسی؛ یا در مرورگر/برنامه‌ای که پروکسی می‌پذیرد',en:'In Telegram: Settings → Data and Storage → Proxy; or any app that accepts a proxy'},
    ios:{fa:'در تلگرام: تنظیمات ← داده و ذخیره‌سازی ← پروکسی؛ یا Wi-Fi ← Configure Proxy ← Manual',en:'In Telegram: Settings → Data and Storage → Proxy; or Wi-Fi → Configure Proxy → Manual'},
    windows:{fa:'در Telegram Desktop: Settings ← Advanced ← Proxy؛ یا Settings ویندوز ← Proxy',en:'In Telegram Desktop: Settings → Advanced → Proxy; or Windows Settings → Proxy'},
    macos:{fa:'در Telegram: Settings ← Advanced ← Proxy؛ یا System Settings ← Network ← Proxies',en:'In Telegram: Settings → Advanced → Proxy; or System Settings → Network → Proxies'},
    linux:{fa:'در Telegram Desktop: Settings ← Advanced ← Proxy؛ یا متغیر محیطی http_proxy/https_proxy',en:'In Telegram Desktop: Settings → Advanced → Proxy; or http_proxy/https_proxy env vars'}};
   return{app:{name:'بدون برنامه جدا'},noApp:true,
    stepsFa:[where[platform].fa,
     `نوع پروکسی را ${proto.toUpperCase()} بگذار و سرور و پورت کارت ربات را دقیق وارد کن.`,
     'ذخیره و فعالش کن؛ یک صفحه را باز کن تا از کارکردش مطمئن شوی.'],
    stepsEn:[where[platform].en,
     `Set the proxy type to ${proto.toUpperCase()} and enter the server and port exactly as on the card.`,
     'Save, enable it, and open a page to verify.'],
    errorsFa:proto.startsWith('http')?'پروکسی HTTP فقط برای وب است و ترافیک رمزنگاری‌نشده را می‌بیند؛ فقط سایت HTTPS باز کن. برای کل دستگاه VLESS بگیر.'
     :'پروکسی عمومی فقط برنامه‌ای را وصل می‌کند که در آن تنظیمش کرده‌ای؛ برای کل دستگاه VLESS بگیر.',
    errorsEn:proto.startsWith('http')?'HTTP proxies are web-only and can see unencrypted traffic; open HTTPS sites only. For the whole device, get VLESS.'
     :'A general proxy only connects the app you set it in; for the whole device, get VLESS.'};}
  default:return v2Guide(proto,platform);
 }}

export function guideText(protocol:string,platform:string,lang:'fa'|'en'='fa'):string{
 const plat=isPlatform(platform)?platform:'android';
 const g=guideFor(protocol,plat);const en=lang==='en';
 const steps=en?g.stepsEn:g.stepsFa;
 return [`📖 <b>${en?'How to connect':'آموزش اتصال'} ${protocol.toUpperCase()}</b> · ${PLATFORM_LABEL[plat][lang]}`,
  '',
  `📲 <b>${en?'App':'برنامه'}:</b> ${g.app.name}${g.alt?`\n🔁 ${en?'Alternative':'جایگزین'}: ${g.alt.name}`:''}`,
  '',
  ...steps.map((s,i)=>`${en?i+1+'.':['۱','۲','۳','۴','۵'][i]+')'} ${s}`),
  '',
  `🛠 <b>${en?'If it does not connect':'اگر وصل نشد'}:</b> ${en?g.errorsEn:g.errorsFa}`,
  '',
  en?'⚠️ Public proxies/VPNs are not for banking or sensitive accounts.'
    :'⚠️ پروکسی و VPN عمومی برای بانک و حساب‌های حساس مناسب نیست.'].join('\n');}

// Buttons for a delivery card: official app download + alternative + tutorial.
export function deliveryGuideButtons(protocol:string,platform:Platform|null,
 lang:'fa'|'en'='fa'):{text:string;url?:string;callback_data?:string}[][]{
 const en=lang==='en';
 if(!platform)return[[{text:en?'📱 Which device do you use?':'📱 دستگاهت چیه؟',
   callback_data:'device'}],
  [{text:en?'📖 Connection tutorial':'📖 آموزش اتصال',callback_data:`guide:${protocol}`}]];
 const g=guideFor(protocol,platform);
 const rows:{text:string;url?:string;callback_data?:string}[][]=[];
 const dl:{text:string;url?:string;callback_data?:string}[]=[];
 if(g.app.url)dl.push({text:`⬇️ ${g.app.name}`,url:g.app.url});
 if(g.alt?.url)dl.push({text:`⬇️ ${g.alt.name}`,url:g.alt.url});
 if(dl.length)rows.push(dl);
 rows.push([{text:en?'📖 Step-by-step tutorial':'📖 آموزش قدم‌به‌قدم اتصال',
   callback_data:`guide2:${protocol}:${platform}`},
  {text:en?'📱 Change device':'📱 تغییر دستگاه',callback_data:'device'}]);
 return rows;}
