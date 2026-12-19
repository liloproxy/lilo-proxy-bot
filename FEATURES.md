# قابلیت‌های Lilo Proxy (رایگان، فقط پروکسی/کانفیگ)

## تحویل (همه رایگان؛ هر ۳۰ دقیقه یک مورد، مالک/ادمین نامحدود)
- پروکسی: MTProto، FakeTLS، WEB تلگرام، SOCKS5 تلگرام/عمومی، SOCKS4، HTTP، HTTPS، سریع‌ترین‌ها، فیلتر کشور
- کانفیگ: VPN Gate (فایل .ovpn + اطلاعات سرور)، SSTP (vpn/vpn + L2TP/SoftEther)، OpenVPN، WireGuard (.conf)، V2Ray، VLESS، VMess، Trojan، Shadowsocks، Hysteria2 (+ SSR/TUIC/Naive/AnyTLS/Brook/Snell/Juicity/Mieru در فیدها)
- اشتراک Clash/Mihomo (YAML) و sing-box (JSON) از کانفیگ‌های سالم
- دکمه اتصال تلگرام، دکمه کپی امن، علاقه‌مندی، تاریخچه، گزارش خرابی + جایگزین رایگان ظرف ۵ دقیقه
- منابع و مجوزها، آمار، راهنمای ایمنی

## سلامت‌سنجی (فقط سالم تحویل داده می‌شود)
- هندشیک SOCKS5/SOCKS4/HTTP-GET/HTTPS-CONNECT، پروب TLS FakeTLS، HTTPS443/TLS برای WEB
- MTProto: TCP + تأیید تازه منبع؛ کانفیگ TCP: اتصال TCP/TLS؛ UDP: تأیید تازه منبع (برچسب صادقانه)
- بازبینی هنگام تحویل + failover، قرنطینه با گزارش، انقضای ۴۸ ساعته، امتیازدهی و رتبه‌بندی
- پاک‌سازی .ovpn از دستورات خطرناک؛ مسدودسازی آی‌پی خصوصی و پروکسی credentialed

## منابع و به‌روزرسانی
- رجیستری منبع در DB با مجوز/انتساب/اعتماد/بازه؛ چک شرطی ETag/Last-Modified هر ۵ دقیقه، دانلود فقط تغییرات، backoff خطا
- مدیریت پنهان مالک/ادمین: /refresh، /sourceadd، /sourceenable، /sourcedisable، /healthcheck، /ban، /unban، /user، /deliveries، /sourcehealth، /import، /maintenance، /broadcast با تأیید، آمار

## حذف‌شده (محصول فروشی نیست)
اعتبار، پلن، اشتراک، پرداخت Stars، فروشگاه، پنل فروشنده، کد تخفیف، رفرال،
جایزه روزانه، ابزارهای عمومی/سازنده محتوا، تیم، کمپین، نوبت، فاکتور،
مینی‌اپ و API عمومی — همگی از تجربه کاربری، دستورات و کد حذف شده‌اند.

## Phases 1–3
best/operator/feedback/GeoIP/alerts; personal subscription links; Mini App;
status page; bilingual cards; referral cooldown bonus; GitHub source
discovery with owner approval; uptime snapshots/sparkline; channel
best-of-day auto-post (owner-configured); health-batch prioritization.

- برنامه و آموزش اتصال هر پروتکل×پلتفرم (`/device`، `/apps`، دکمه دانلود رسمی و آموزش قدم‌به‌قدم روی کارت تحویل و مینی‌اپ) + سبک متن یکدست فارسی/انگلیسی.
