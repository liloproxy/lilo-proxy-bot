# Lilo Proxy — پروکسی و کانفیگ سالم رایگان (@LiloProxyBot)

ربات تلگرام فارسی، **کاملاً رایگان و بدون فروش**: پروکسی و کانفیگ VPN از
منابع عمومی معتبر (GitHub / VPNGate) به‌صورت خودکار جمع، حذف‌تکراری و
**سلامت‌سنجی** می‌شود و فقط موارد سالمِ فعلی تحویل داده می‌شود.
هر کاربر هر **۳۰ دقیقه یک تحویل** می‌گیرد (قابل تنظیم با `COOLDOWN_SEC`)؛
مالک/ادمین نامحدود. اگر مورد تحویلی ظرف ۵ دقیقه خراب گزارش شود، جایگزین
رایگان بدون کول‌داون داده می‌شود. تحویل ناموفق کول‌داون مصرف نمی‌کند.

انواع: **MTProto (+FakeTLS)، WEB تلگرام، SOCKS5 تلگرام/عمومی، SOCKS4،
HTTP/HTTPS، VPN Gate، SSTP، L2TP/IPsec، SoftEther، OpenVPN TCP/UDP (.ovpn)، WireGuard (.conf)،
V2Ray/Xray: VLESS، VMess، Trojan، Shadowsocks/SSR، Hysteria2، TUIC و…**
به‌همراه خروجی اشتراک Clash/Mihomo و sing-box، علاقه‌مندی، تاریخچه،
گزارش خرابی، منابع و راهنمای ایمنی. هیچ قابلیت پولی/فروشگاهی/ابزاری وجود ندارد.

> **قانون سخت سلامت:** مورد تست‌نشده ارسال نمی‌شود. SOCKS/HTTP با هندشیک
> واقعی، FakeTLS با پروب TLS، WEB با HTTPS443/TLS، MTProto ساده با TCP +
> تأیید تازه منبع، کانفیگ‌های TCP با اتصال TCP/TLS به endpoint و انواع UDP
> (WireGuard/Hysteria/TUIC و OpenVPN-UDP) با تأیید تازه منبع — روش بررسی
> روی هر کارت نوشته می‌شود. هنگام تحویل، اگر بررسی قدیمی باشد دوباره چک و
> در صورت خرابی به گزینه سالم بعدی سوئیچ می‌شود. فایل‌های .ovpn قبل از
> تحویل از دستورات خطرناک (script-security، up/down، plugin، management…)
> پاک‌سازی می‌شوند.

> ⚠️ پروکسی/VPN عمومی قابل اعتماد نیست: اطلاعات حساس (بانک، ایمیل اصلی)
> را از طریق آن نفرست.

منابع، مجوزها و شمارش هر نوع: [SOURCES.md](SOURCES.md) |
قابلیت‌ها: [FEATURES.md](FEATURES.md) | اجرای محلی: [LOCAL_LAUNCH.md](LOCAL_LAUNCH.md)

## به‌روزرسانی نزدیک به لحظه‌ای
هر ۵ دقیقه منابع سررسید با درخواست شرطی **ETag/Last-Modified** چک می‌شوند؛
فقط فیدهای تغییرکرده دانلود می‌شوند (304 = بدون تغییر). خطاها با backoff
نمایی تا ۴ ساعت عقب می‌افتند. سقف حجم/زمان هر فید رعایت می‌شود و دسته‌های
سلامت‌سنجی در هر چرخه اجرا می‌شوند؛ چرخه کامل همه منابع حداکثر هر ۱۵ تا
۶۰ دقیقه بر اساس بازه هر منبع است.

## اجرا
- محلی (فعلی): Worker + D1 محلی + پل polling + cron پنج‌دقیقه‌ای روی VM
  (سرویس‌های systemd `lilo-proxy-*`)؛ جزئیات در LOCAL_LAUNCH.md.
- ابری (اختیاری): Cloudflare Workers + D1 + webhook؛ `wrangler.jsonc`
  آماده است (cron `*/5 * * * *`).
- تست: `npm run typecheck && npm test`

## امکانات کامل
منوی فارسی با دکمه‌های دسته‌بندی، انتخاب کشور با پرچم، سریع‌ترین/جدیدترین/
کمترین پینگ/تصادفی، جستجو `/find`، کپی امن، فایل .ovpn/.conf، راهنمای اتصال
هر پروتکل برای Android/iOS/Windows/macOS/Linux (`/guide`)، آمار عمومی،
شمارش معکوس زمان انتظار، اطلاع‌رسانی پایان آن (`/notify`)، اشتراک‌گذاری،
تغییر زبان فارسی/English (`/lang`)، خروجی Clash/sing-box/base64، حالت inline امن (بدون افشای کانفیگ در چت عمومی؛ تحویل در چت خصوصی). مدیریت مالک: پنل دکمه‌ای `/admin`، `/user`، `/deliveries`، `/sourcehealth`، `/import`، `/maintenance`، پیام همگانی با پیش‌نمایش و تأیید، آمار،
منابع، رفرش اجباری، بازبینی سلامت، بن، پیام همگانی، تنظیم زمان انتظار، خروجی،
لاگ حسابرسی و هشدار خطای منبع/کمبود مخزن. بکاپ روزانه دیتابیس با تایمر systemd.

## Phases 1–3 (2026-12-19)
- **Quality:** `/best` smart recommendation (speed/uptime/freshness/trust +
  user feedback + operator), `/operator` (Irancell/MCI/Rightel/WiFi),
  ✅/❌ post-delivery feedback (once per delivered item), free GeoIP
  enrichment (ip-api batch, cached), `/alerts [CC] [protocol]` new-config
  alerts (max 1/day).
- **UX:** personal subscription `/mysub` (`/sub/<token>`, `/clash`, `/singbox`;
  shown once, `/mysub rotate` revokes; refresh once per cooldown),
  Mini App at `/app` (initData HMAC-validated, chat menu button set),
  public status at `/status`, bilingual fa/en delivery cards.
- **Growth/scale:** `/invite` referral (-10 min cooldown per rewarded invite,
  floor 5 min, invitee must receive first delivery), weekly GitHub discovery
  of WEB/WireGuard feeds (`/discovered`, owner `/approve|/reject`),
  hourly uptime snapshots (`/uptime`, sparkline on `/status`),
  health batches prioritize deliverable pool, check origin labeled honestly.
- **Channel:** owner `/setchannel @channel` after creating the channel and
  making the bot admin; then best-of-day auto-posts daily. Bot does not
  create channels itself.

## برنامه و آموزش اتصال + سبک متن (2026-12-19)
- `/device` دستگاه کاربر (Android/iOS/Windows/macOS/Linux) یک بار پرسیده و ذخیره می‌شود؛ `/apps` برنامه و آموزش هر پروتکل را برای همان دستگاه نشان می‌دهد. روی هر کارت تحویل: برنامه پیشنهادی + جایگزین با دکمه دانلود رسمی (Google Play/App Store/GitHub رسمی/سایت رسمی) و آموزش قدم‌به‌قدم فارسی/انگلیسی با خطاهای رایج. مینی‌اپ هم انتخاب دستگاه و آموزش بعد از تحویل دارد. SSTP روی موبایل/مک برنامه رایگان خوب ندارد و صادقانه گفته می‌شود؛ پیشنهاد OpenVPN/VLESS است.
- **Style guide متن ربات:** لحن دوستانه صاحب ربات؛ عنوان کوتاه، خط‌های کوتاه و فاصله‌گذاری؛ ایموجی کم و هدفمند؛ بدون دیوار متن و اصطلاح بدون توضیح؛ اصطلاح ثابت «پروکسی/کانفیگ/اتصال» و «زمان انتظار» به‌جای کول‌داون؛ دکمه کوتاه و فعل‌محور؛ عدد و زمان فارسی‌پسند؛ نشانه‌گذاری درست راست‌به‌چپ. تست‌های `tests/guides.test.ts` پوشش پروتکل×پلتفرم و سبک متن را بررسی می‌کنند.


## GitHub pool pipeline

Heavy fetch/health work can move to GitHub Actions (ready pool as release assets, Worker delivers, D1 fallback). See [GITHUB_PIPELINE.md](GITHUB_PIPELINE.md). Feature flag `POOL_MODE` is off until the pool is verified live.
