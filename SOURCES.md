# منابع Lilo Proxy — راستی‌آزمایی زنده

آخرین تولید: 2026-12-18 21:51 UTC

## روش شمارش
شمارش = فید فعالِ متمایز که واقعاً آن نوع را دارد؛ فید مخلوط برای هر پروتکل موجود شمرده می‌شود؛ فایل‌های پروتکلی یک ریپو فقط وقتی فید جدا هستند شمرده می‌شوند. آینه‌های تکراری (ferhatacer90≈tgmtproxy، SoliSpirit all≈ALIILAPRO، Argh94 HTTPS که MTProto بود) رد شدند.

## شمارش فید فعال به تفکیک نوع
| نوع | فید فعال |
|---|---|
| MTProto | 10 (radikal×2, solispirit, tgmtproxy, suryadev, argh94, aliilapro, surfboard, therealwh-verified, misterorange) |
| WEB تلگرام | 5 (therealwh-web, iliya-web, nikkhah, novix, therealwh-site) — همه فیدهای عمومی واقعی یافت‌شده |
| SOCKS5 | 10 (monosans, proxmint, maximilian, hproxy, iplocate, roosterkid, proxymonster, argh94, nikkhah, proxygenerator-tgsocks) |
| SOCKS4 | 8 (monosans, proxmint, maximilian, hproxy, iplocate, roosterkid, proxymonster, argh94) |
| HTTP | 8 (monosans, proxmint, maximilian, hproxy, iplocate, proxymonster, argh94, stormsia) |
| HTTPS | 7 (proxmint, maximilian, hproxy, iplocate, roosterkid, proxymonster, mmpx12) |
| VPNGate/OpenVPN/SSTP/L2TP/SoftEther | 4 endpoint (رسمی vpngate.net + آینه GeorgeXie + jsDelivr همان آینه + آینه US) — داده یکسان VPNGate؛ فید مستقل دیگری برای SSTP/L2TP وجود ندارد، از سرورهای VPNGate مشتق می‌شوند (vpn/vpn) |
| WireGuard | 2 (FastNodes YAML بررسی‌شده، gfpcom URI) — فید عمومی معتبر دیگری یافت نشد |
| V2Ray/Xray | 7 فید/6 ریپو (Radikal top100+verified، MatinGhanbari، FastNodes، igareck، Mahan، mohammadaz) |
| SSH tunnel | 0 — فید عمومی معتبر/ایمن با حساب مشترک یافت نشد؛ حساب‌های SSH عمومی credentialed و ناامن‌اند، اضافه نشد (پارسر ssh:// پشتیبانی می‌شود) |

## جدول منابع
| منبع | فرمت | اعتماد | بررسی منبع | بازه (دقیقه) | فعال | آخرین تعداد | وضعیت | مجوز | انتساب | URL |
|---|---|---|---|---|---|---|---|---|---|---|
| vpngate-official | vpngate_csv | 95 | بله | 30 | 🟢 | 282 | ok | VPNGate public list | vpngate.net (Univ. of Tsukuba) | https://www.vpngate.net/api/iphone/ |
| radikal-top100 | mtproto_txt | 90 | بله | 15 | 🟢 | 100 | ok | MIT | 0xRadikal/Free-Telegram-Proxy | https://raw.githubusercontent.com/0xRadikal/Free-Telegram-Proxy/main/top100.txt |
| monosans-json | json_monosans | 90 | بله | 30 | 🟢 | 1972 | ok | MIT | monosans/proxy-list | https://raw.githubusercontent.com/monosans/proxy-list/main/proxies.json |
| vpngate-mirror-georgexie | vpngate_csv | 90 | بله | 30 | 🟢 | 285 | ok | MIT (mirror); VPNGate data | github.com/GeorgeXie2333/vpngate-list-mirror | https://raw.githubusercontent.com/GeorgeXie2333/vpngate-list-mirror/main/data/vpngate.csv |
| radikal-v2ray-top100 | v2ray_txt | 90 | بله | 15 | 🟢 | 100 | ok | MIT | github.com/0xRadikal/Free-v2ray-Configs | https://raw.githubusercontent.com/0xRadikal/Free-v2ray-Configs/main/top100.txt |
| fastnodes-top | v2ray_txt | 90 | بله | 60 | 🟢 | 574 | ok | MIT | github.com/rtwo2/FastNodes | https://raw.githubusercontent.com/rtwo2/FastNodes/outputs/sub/top.txt |
| radikal-resilient | mtproto_txt | 85 | بله | 15 | 🟢 | 609 | ok | MIT | 0xRadikal/Free-Telegram-Proxy | https://raw.githubusercontent.com/0xRadikal/Free-Telegram-Proxy/main/resilient/tme.txt |
| proxmint-json | json_proxmint | 85 | بله | 30 | 🟢 | 1407 | ok | CC BY 4.0 | proxmint/free-proxy-list (proxmint.com) | https://raw.githubusercontent.com/proxmint/free-proxy-list/main/proxies/all.json |
| vpngate-mirror-jsdelivr | vpngate_csv | 85 | بله | 30 | 🟢 | 0 | error | MIT (mirror); VPNGate data | jsDelivr mirror of GeorgeXie2333/vpngate-list-mirror | https://cdn.jsdelivr.net/gh/GeorgeXie2333/vpngate-list-mirror@main/data/vpngate.csv |
| fastnodes-wireguard | wireguard_yaml | 85 | بله | 60 | 🟢 | 78 | ok | MIT | github.com/rtwo2/FastNodes | https://raw.githubusercontent.com/rtwo2/FastNodes/outputs/sub/protocols/wireguard.txt |
| radikal-v2ray-verified | v2ray_txt | 85 | بله | 30 | 🟢 | 2578 | ok | MIT | github.com/0xRadikal/Free-v2ray-Configs | https://raw.githubusercontent.com/0xRadikal/Free-v2ray-Configs/main/verified/configs_base64.txt |
| solispirit-verified | mtproto_txt | 80 | بله | 30 | 🟢 | 76 | ok | not specified | SoliSpirit/mtproto | https://raw.githubusercontent.com/SoliSpirit/mtproto/master/verified.txt |
| tgmtproxy | mtproto_txt | 80 | بله | 30 | 🟢 | 900 | ok | not specified | github.com/tgmtproxy/telegram-mtproto-proxy-list | https://raw.githubusercontent.com/tgmtproxy/telegram-mtproto-proxy-list/main/proxies.txt |
| surfboard-tgproto | mtproto_txt | 80 | بله | 60 | 🟢 | 280 | ok | MIT | github.com/Surfboardv2ray/TGProto | https://raw.githubusercontent.com/Surfboardv2ray/TGProto/main/proxies-tested.txt |
| therealwh-verified | mtproto_txt | 80 | بله | 60 | 🟢 | 195 | ok | MIT | github.com/Therealwh/MTPproxyLIST | https://raw.githubusercontent.com/Therealwh/MTPproxyLIST/main/verified/proxy_all_verified.txt |
| hproxy-http | txt_ipport | 80 | بله | 30 | 🟢 | 2859 | ok | MIT | github.com/hproxy-com/free-proxy-list | https://raw.githubusercontent.com/hproxy-com/free-proxy-list/main/http.txt |
| hproxy-https | txt_ipport | 80 | بله | 30 | 🟢 | 2460 | ok | MIT | github.com/hproxy-com/free-proxy-list | https://raw.githubusercontent.com/hproxy-com/free-proxy-list/main/https.txt |
| hproxy-socks4 | txt_ipport | 80 | بله | 30 | 🟢 | 713 | ok | MIT | github.com/hproxy-com/free-proxy-list | https://raw.githubusercontent.com/hproxy-com/free-proxy-list/main/socks4.txt |
| hproxy-socks5 | txt_ipport | 80 | بله | 30 | 🟢 | 473 | ok | MIT | github.com/hproxy-com/free-proxy-list | https://raw.githubusercontent.com/hproxy-com/free-proxy-list/main/socks5.txt |
| iplocate-http | txt_ipport | 80 | بله | 30 | 🟢 | 3419 | ok | MIT | github.com/iplocate/free-proxy-list | https://raw.githubusercontent.com/iplocate/free-proxy-list/main/protocols/http.txt |
| iplocate-https | txt_ipport | 80 | بله | 30 | 🟢 | 86 | ok | MIT | github.com/iplocate/free-proxy-list | https://raw.githubusercontent.com/iplocate/free-proxy-list/main/protocols/https.txt |
| iplocate-socks4 | txt_ipport | 80 | بله | 30 | 🟢 | 95 | ok | MIT | github.com/iplocate/free-proxy-list | https://raw.githubusercontent.com/iplocate/free-proxy-list/main/protocols/socks4.txt |
| iplocate-socks5 | txt_ipport | 80 | بله | 30 | 🟢 | 663 | ok | MIT | github.com/iplocate/free-proxy-list | https://raw.githubusercontent.com/iplocate/free-proxy-list/main/protocols/socks5.txt |
| vpngate-mirror-us | vpngate_csv | 80 | بله | 60 | 🟢 | 293 | ok | not specified; VPNGate data | github.com/douyuyin123-bit/vpngate-us-mirror | https://raw.githubusercontent.com/douyuyin123-bit/vpngate-us-mirror/main/vpngate-us.csv |
| matinghanbari-v2ray | v2ray_txt | 80 | بله | 60 | 🟢 | 3950 | ok | MIT | github.com/MatinGhanbari/v2ray-configs | https://raw.githubusercontent.com/MatinGhanbari/v2ray-configs/main/subscriptions/v2ray/all_sub.txt |
| aliilapro-mtproto | mtproto_txt | 75 | خیر | 60 | 🟢 | 314 | ok | MIT | github.com/ALIILAPRO/MTProtoProxy | https://raw.githubusercontent.com/ALIILAPRO/MTProtoProxy/main/mtproto.txt |
| nikkhah-verified | json_links | 75 | بله | 30 | 🟢 | 74 | ok | not specified | github.com/Nikkhah1397/telegram-proxy-checker | https://raw.githubusercontent.com/Nikkhah1397/telegram-proxy-checker/main/verified.json |
| maximilian-http | txt_scheme | 75 | بله | 60 | 🟢 | 244 | ok | MIT | github.com/maximilianfeix/free-proxy-list | https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/http.txt |
| maximilian-https | txt_force | 75 | بله | 60 | 🟢 | 380 | ok | MIT | github.com/maximilianfeix/free-proxy-list | https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/https.txt |
| maximilian-socks4 | txt_scheme | 75 | بله | 60 | 🟢 | 367 | ok | MIT | github.com/maximilianfeix/free-proxy-list | https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/socks4.txt |
| maximilian-socks5 | txt_scheme | 75 | بله | 60 | 🟢 | 216 | ok | MIT | github.com/maximilianfeix/free-proxy-list | https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/socks5.txt |
| proxymonster-http | txt_ipport | 75 | بله | 15 | 🟢 | 1561 | ok | MIT | github.com/proxy-monster/free-proxy-list | https://raw.githubusercontent.com/proxy-monster/free-proxy-list/main/protocols/http.txt |
| proxymonster-https | txt_ipport | 75 | بله | 15 | 🟢 | 887 | ok | MIT | github.com/proxy-monster/free-proxy-list | https://raw.githubusercontent.com/proxy-monster/free-proxy-list/main/protocols/https.txt |
| proxymonster-socks4 | txt_ipport | 75 | بله | 15 | 🟢 | 171 | ok | MIT | github.com/proxy-monster/free-proxy-list | https://raw.githubusercontent.com/proxy-monster/free-proxy-list/main/protocols/socks4.txt |
| proxymonster-socks5 | txt_ipport | 75 | بله | 15 | 🟢 | 110 | ok | MIT | github.com/proxy-monster/free-proxy-list | https://raw.githubusercontent.com/proxy-monster/free-proxy-list/main/protocols/socks5.txt |
| stormsia-http | txt_scheme | 75 | بله | 30 | 🟢 | 297 | ok | MIT | github.com/stormsia/proxy-list | https://raw.githubusercontent.com/stormsia/proxy-list/main/http.txt |
| proxygenerator-tgsocks | txt_scheme | 75 | بله | 60 | 🟢 | 21 | ok | MIT | github.com/proxygenerator1/ProxyGenerator | https://raw.githubusercontent.com/proxygenerator1/ProxyGenerator/main/telegramProxys.txt |
| igareck-vless | v2ray_txt | 75 | بله | 60 | 🟢 | 230 | ok | GPL-3.0 | github.com/igareck/vpn-configs-for-russia | https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/Export/Base64/PROXIES_ONLY/BLACK_VLESS_RUS_base64.txt |
| suryadev-mtproto | mtproto_txt | 70 | بله | 30 | 🟢 | 27 | ok | not specified | github.com/suryadev-sm/free-mtproto-proxy-list | https://raw.githubusercontent.com/suryadev-sm/free-mtproto-proxy-list/main/proxies.txt |
| misterorange-mtproto | mtproto_txt | 70 | بله | 60 | 🟢 | 40 | ok | not specified | github.com/MisterOrangeGreen/proxy-list | https://raw.githubusercontent.com/MisterOrangeGreen/proxy-list/main/all_proxies.txt |
| novix-web | json_webproxy | 70 | بله | 60 | 🟢 | 4 | ok | not specified | github.com/NovixProxy/Free-Telegram-Proxy-List | https://raw.githubusercontent.com/NovixProxy/Free-Telegram-Proxy-List/main/proxies.json |
| roosterkid-https | txt_ipport | 70 | بله | 60 | 🟢 | 132 | ok | not specified | github.com/roosterkid/openproxylist | https://raw.githubusercontent.com/roosterkid/openproxylist/main/HTTPS_RAW.txt |
| roosterkid-socks4 | txt_ipport | 70 | بله | 60 | 🟢 | 150 | ok | not specified | github.com/roosterkid/openproxylist | https://raw.githubusercontent.com/roosterkid/openproxylist/main/SOCKS4_RAW.txt |
| roosterkid-socks5 | txt_ipport | 70 | بله | 60 | 🟢 | 9 | ok | not specified | github.com/roosterkid/openproxylist | https://raw.githubusercontent.com/roosterkid/openproxylist/main/SOCKS5_RAW.txt |
| mahan-v2ray | v2ray_txt | 70 | خیر | 120 | 🟢 | 1778 | ok | MIT | github.com/MahanKenway/Freedom-V2Ray | https://raw.githubusercontent.com/MahanKenway/Freedom-V2Ray/main/configs/mix.txt |
| mohammadaz-v2ray | v2ray_txt | 70 | بله | 60 | 🟢 | 407 | ok | MIT | github.com/mohammadaz2/v2rayConfigsForYou | https://raw.githubusercontent.com/mohammadaz2/v2rayConfigsForYou/main/configs.txt |
| therealwh-web | webproxy_txt | 65 | خیر | 60 | 🟢 | 6 | ok | MIT | Therealwh/Web-MTProto-Proxy | https://raw.githubusercontent.com/Therealwh/Web-MTProto-Proxy/main/web-proxies.txt |
| iliya-web | webproxy_txt | 65 | خیر | 60 | 🟢 | 62 | ok | not specified | github.com/Iliya3ProX/good_proxies | https://raw.githubusercontent.com/Iliya3ProX/good_proxies/main/proxy_results/web_proxies.txt |
| therealwh-site-web | webproxy_txt | 65 | بله | 30 | 🟢 | 1 | ok | not specified | github.com/Therealwh/Therealwh.github.io | https://raw.githubusercontent.com/Therealwh/Therealwh.github.io/main/proxy.txt |
| argh94-mtproto | mtproto_txt | 60 | خیر | 60 | 🟢 | 364 | ok | not specified | github.com/Argh94/Proxy-List | https://raw.githubusercontent.com/Argh94/Proxy-List/main/MTProto.txt |
| argh94-http | txt_scheme | 60 | خیر | 60 | 🟢 | 3621 | ok | not specified | github.com/Argh94/Proxy-List | https://raw.githubusercontent.com/Argh94/Proxy-List/main/HTTP.txt |
| argh94-socks4 | txt_scheme | 60 | خیر | 60 | 🟢 | 1000 | ok | not specified | github.com/Argh94/Proxy-List | https://raw.githubusercontent.com/Argh94/Proxy-List/main/SOCKS4.txt |
| argh94-socks5 | txt_scheme | 60 | خیر | 60 | 🟢 | 1000 | ok | not specified | github.com/Argh94/Proxy-List | https://raw.githubusercontent.com/Argh94/Proxy-List/main/SOCKS5.txt |
| mmpx12-https | txt_ipport | 60 | خیر | 60 | 🟢 | 103 | ok | not specified | github.com/mmpx12/proxy-list | https://raw.githubusercontent.com/mmpx12/proxy-list/master/https.txt |
| gfpcom-wireguard | v2ray_txt | 55 | خیر | 60 | 🟢 | 772 | ok | MIT | github.com/gfpcom/free-proxy-list | https://raw.githubusercontent.com/wiki/gfpcom/free-proxy-list/lists/wireguard.txt |
| therealwh-mtproto | mtproto_txt | 75 | بله | 120 | 🔴 | 198 | ok | MIT | Therealwh/Web-MTProto-Proxy (TCP_OK) | https://raw.githubusercontent.com/Therealwh/Web-MTProto-Proxy/main/proxies.txt |
| maximilian-all | txt_scheme | 70 | بله | 60 | 🔴 | 733 | ok | MIT | maximilianfeix/free-proxy-list | https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/all.txt |
| hookzof-socks5 | txt_ipport | 55 | خیر | 180 | 🔴 | 7210 | ok | not specified | hookzof/socks5_list | https://raw.githubusercontent.com/hookzof/socks5_list/master/proxy.txt |
| thespeedx-http | txt_ipport | 40 | خیر | 360 | 🔴 | 2121 | ok | not specified | TheSpeedX/PROXY-List (untested fallback) | https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt |
| thespeedx-socks5 | txt_ipport | 40 | خیر | 360 | 🔴 | 1876 | ok | not specified | TheSpeedX/PROXY-List (untested fallback) | https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/socks5.txt |

## سیاست سلامت و به‌روزرسانی
- چک شرطی ETag/Last-Modified هر ۵ دقیقه؛ فقط فید تغییرکرده دانلود می‌شود (304).
- خطا: backoff نمایی تا ۴ ساعت؛ ۱۰ خطای پیاپی = غیرفعال‌سازی خودکار؛ اعتماد منبع با موفقیت/خطا تنظیم می‌شود.
- تحویل فقط سالم: هندشیک پروتکل/TCP-TLS از طریق relay محلی، یا تأیید تازه منبع برای UDP/MTProto ساده؛ بازبینی هنگام تحویل + failover؛ قرنطینه با گزارش کاربر.
- .ovpn قبل از تحویل از دستورات خطرناک پاک‌سازی می‌شود. پروکسی credentialed و آی‌پی خصوصی مسدودند.
