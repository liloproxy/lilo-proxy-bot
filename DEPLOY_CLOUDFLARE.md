# استقرار @LiloProxyBot روی Cloudflare (همان توکن، بدون چرخش)

وضعیت: کد آماده است؛ فقط احراز هویت Cloudflare مانده. توکن ربات عوض نمی‌شود و
هیچ‌جا چاپ نمی‌شود؛ از `.dev.vars` (chmod 600) مستقیم به‌عنوان Secret آپلود می‌شود.

## احراز هویت لازم (یکی از دو راه)

1. `npx wrangler login` (مرورگر، حساب رایگان کافی است)، یا
2. API Token با دسترسی‌های حداقلی:
   - Account → Workers Scripts → Edit
   - Account → D1 → Edit
   - Account → Account Settings → Read
   و تنظیم `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` در محیط اجرا.
   (برای `workers.dev` نیازی به Zone/DNS نیست.)

## مراحل بعد از احراز هویت

```bash
cd ~/workspace/telegram-proxy-bot

# 1) ساخت دیتابیس D1
npx wrangler d1 create lilo-proxy-db
#    database_id خروجی را در wrangler.jsonc جای REPLACE_WITH_D1_DATABASE_ID بگذار

# 2) مهاجرت‌های 0001..0007 روی D1 ریموت (روی دیتابیس خالی تست شده‌اند:
#    22 جدول، 60 منبع، 55 فعال)
npm run db:migrate:remote

# 3) آپلود Secretها از .dev.vars بدون چاپ مقدار (همان BOT_TOKEN فعلی)
node scripts/cf-put-secrets.mjs
#    BOT_TOKEN, WEBHOOK_SECRET, OWNER_IDS, ADMIN_IDS
#    متغیرهای رله محلی (FETCH_RELAY_*, TELEGRAM_API_BASE) عمداً آپلود نمی‌شوند.

# 4) استقرار
npx wrangler deploy
#    خروجی: https://lilo-proxy-bot.<subdomain>.workers.dev

# 5) PUBLIC_URL را در wrangler.jsonc با همان آدرس پر کن و دوباره deploy کن
npx wrangler deploy

# 6) بررسی سلامت
curl https://lilo-proxy-bot.<subdomain>.workers.dev/health

# 7) تنظیم وبهوک تلگرام (secret_token + فقط آپدیت‌های پشتیبانی‌شده)
WORKER_URL=https://lilo-proxy-bot.<subdomain>.workers.dev node scripts/set-webhook.mjs
node scripts/webhook-info.mjs
```

`drop_pending_updates` پیش‌فرض `false` است تا آپدیت‌های صف‌شده گم نشوند؛
فقط اگر عمداً می‌خواهی صف خالی شود `DROP_PENDING=1` بده.

## ترتیب امن سوئیچ از محلی به Cloudflare (جلوگیری از پردازش دوگانه)

1. مراحل ۱ تا ۶ را انجام بده (وبهوک هنوز تنظیم نشده؛ ربات محلی با polling کار می‌کند).
2. سرویس‌های محلی را متوقف کن:
   `systemctl --user stop lilo-proxy-polling lilo-proxy-cron lilo-proxy-worker`
   (نام دقیق سرویس‌ها در LOCAL_LAUNCH.md)
3. بلافاصله وبهوک را تنظیم کن (مرحله ۷) و `webhook-info` را بررسی کن:
   `url` درست، `pending_update_count` رو به کاهش، بدون `last_error_message`.
4. در تلگرام `/start` و `/mtproto` را تست کن؛ لاگ زنده: `npx wrangler tail`.
5. اولین چرخه Cron حداکثر ۵ دقیقه بعد منابع را می‌گیرد؛ برای پر شدن سریع‌تر
   مخزن، از پنل ادمین ربات رفرش اجباری بزن (در پروفایل رایگان هر بار حداکثر
   ۴ منبع؛ چند بار با فاصله). توجه: دیتابیس Cloudflare از صفر شروع می‌شود و
   مخزن محلی منتقل نمی‌شود؛ تا پر شدن مخزن، تحویل ممکن است موقتاً خالی باشد.
   کاربران/کول‌داون/علاقه‌مندی‌ها هم از صفر شروع می‌شوند.

## بازگشت (Rollback) به محلی

اگر وبهوک خطا داد: وبهوک را حذف کن تا polling محلی دوباره کار کند، بعد
سرویس‌های محلی را روشن کن:

```bash
# deleteWebhook با همان توکن از .dev.vars (مقدار چاپ نمی‌شود)
node -e "const fs=require('fs');const v={};for(const l of fs.readFileSync('.dev.vars','utf8').split('\n')){const m=l.match(/^([A-Z_]+)=(.*)$/);if(m)v[m[1]]=m[2].trim()}fetch('https://api.telegram.org/bot'+v.BOT_TOKEN+'/deleteWebhook',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({drop_pending_updates:false})}).then(r=>r.json()).then(j=>console.log(j.ok))"
systemctl --user start lilo-proxy-worker lilo-proxy-polling lilo-proxy-cron
```

## محدودیت‌های پلن رایگان و تطبیق کد (RUNTIME_PROFILE=cloudflare-free)

پلن رایگان Workers: ‏10ms CPU در هر اجرا، ۵۰ ساب‌ریکوئست و ۵۰ کوئری D1 در هر
اجرا، ۱۰۰هزار درخواست در روز، D1 ‏۱۰۰هزار ردیف نوشته در روز.

- Cron هر ۵ دقیقه: حداکثر ۲ منبع سررسید در هر چرخه (به‌جای ۱۲)، واکشی شرطی
  ETag/Last-Modified، سقف ورود ۴۰۰ ردیف برای هر منبع (به‌جای ۲۵۰۰/۲۰۰۰)،
  تست سلامت ۱۲ پروکسی + ۱۲ کانفیگ با ثبت دسته‌ای (batch) در D1،
  پاک‌سازی داده ساعتی به‌جای هر چرخه، اعلان کول‌داون حداکثر ۲۰ در چرخه.
- با ۵۵ منبع، چرخه کامل منابع در پلن رایگان تدریجی است (هر منبع طبق
  refresh_interval خودش، صف‌بندی‌شده)؛ «لحظه‌ای» بودن نسبت به محلی کمتر می‌شود.
- رله محلی روی Cloudflare وجود ندارد: واکشی منابع و تلگرام با fetch مستقیم،
  تست پروکسی/کانفیگ TCP با `cloudflare:sockets` (هندشیک SOCKS/HTTP/FakeTLS
  مثل قبل؛ کانفیگ‌های TCP برچسب صادقانه `tcp-connect`).
- Workers سوکت UDP ندارد: WireGuard/Hysteria2/TUIC/L2TP/OpenVPN-UDP همچنان
  فقط با تأیید تازه منبع و برچسب صادقانه تحویل داده می‌شوند.
- اتصال TCP به IPهای Cloudflare و پورت ۲۵ مسدود است؛ پروکسی روی آن‌ها
  در تست رد می‌شود (رفتار درست، قرنطینه می‌شود).
- اگر CPU ‏10ms برای پارس فیدهای بزرگ کم آورد (خطای 1102 در لاگ)، راه‌حل
  Workers Paid ($5/ماه) است؛ در غیر این صورت سقف ۴۰۰ ردیف نگه داشته می‌شود.

## Secretها و متغیرها

| نام | نوع | منبع |
|---|---|---|
| BOT_TOKEN | Secret | همان توکن فعلی از .dev.vars |
| WEBHOOK_SECRET | Secret | .dev.vars |
| OWNER_IDS / ADMIN_IDS | Secret | .dev.vars |
| BOT_USERNAME, COOLDOWN_SEC, RUNTIME_PROFILE, PUBLIC_URL | vars در wrangler.jsonc | — |
| FETCH_RELAY_URL/SECRET, TELEGRAM_API_BASE | فقط محلی | روی Cloudflare تنظیم نشود |

## وضعیت نهایی استقرار (2026-12-18 22:28–22:45 UTC)
- Worker: https://lilo-proxy-bot.liloproxy.workers.dev (subdomain: liloproxy)
- D1: lilo-proxy-db (929b5e1c-4001-4a0a-833a-83403da6ff97)، مهاجرت‌های 0001–0007 اعمال شدند.
- Secretها آپلود شدند (BOT_TOKEN همان توکن قبلی، WEBHOOK_SECRET، OWNER_IDS).
- Cron ‏*/5 ثبت و فعال است؛ اولین چرخه (22:40 UTC) ۲ منبع گرفت.
- وبهوک تنظیم شد: /webhook با secret_token، pending=0، بدون خطا.
- سرویس‌های محلی متوقف و disable شدند تا پردازش دوگانه نشود؛ rollback طبق بخش بالا (deleteWebhook + systemctl enable/start).
- نکته: /health از داخل VM به‌علت محدودیت egress قابل تست مستقیم نبود؛ سلامت از طریق D1، کرون و webhook-info تأیید شد.

## Phases 1–3 deploy (2026-12-19)
Migration 0008 applied remotely; Worker deployed (269.66 KiB / gzip
60.82 KiB); cron */5 verified; chat menu button set to Mini App /app;
47 BotFather commands; /status, /app, /health return 200; webhook pending 0.

## /status 1101 incident (2026-12-19 ~07:41 Tehran)
GET /status deterministically returned Cloudflare 1101 while /health, /app,
/ and webhook (pending 0, no last_error) stayed healthy; /sub/<fake> 404
proved migration 0008 tables exist remotely. Local src renders /status fine
in workerd against local D1 (all migrations, 30k proxies + 30k configs), so
the throw is remote-only (deployed bundle vs local src, or a remote D1 query
error) and needs `wrangler tail` to name. Fix prepared locally: statusPage
now guards each stats section independently and logs `statusPage <section>
<error>` instead of throwing the page; tests/webapp.test.ts covers it
(50/50 tests + typecheck pass, deploy dry-run OK).
DEPLOY PENDING: wrangler OAuth expired 2026-12-18T23:26Z and cannot refresh
non-interactively. After `npx wrangler login` (or CLOUDFLARE_API_TOKEN):
`npx wrangler d1 migrations list lilo-proxy-db --remote` (confirm 0009),
`npx wrangler deploy`, then curl /status + /health; if a section shows 0,
`npx wrangler tail` prints which query fails remotely.
