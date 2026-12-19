#!/usr/bin/env python3
"""Verify bot, delete webhook (polling mode), set README command list.
Reads token from ../.dev.vars; never prints it."""
import json, urllib.request
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
env = {}
for line in (ROOT / ".dev.vars").read_text().splitlines():
    if "=" in line and not line.startswith("#"):
        k, v = line.split("=", 1); env[k.strip()] = v.strip()
API = f"https://api.telegram.org/bot{env['BOT_TOKEN']}"
def api(method, payload=None):
    req = urllib.request.Request(f"{API}/{method}",
        data=json.dumps(payload or {}).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())
COMMANDS = [
 ("start","شروع و منوی اصلی"),("mtproto","پروکسی MTProto تلگرام"),
 ("webproxy","پروکسی WEB تلگرام"),("tgsocks","SOCKS5 تلگرام"),
 ("socks5","SOCKS5 عمومی"),("socks4","SOCKS4"),("http","HTTP"),("https","HTTPS"),
 ("faketls","FakeTLS"),("fastest","سریع‌ترین سالم‌ها"),("vpngate","VPN Gate"),
 ("sstp","SSTP"),("openvpn","OpenVPN"),("wireguard","WireGuard"),
 ("v2ray","V2Ray"),("vless","VLESS"),("vmess","VMess"),("trojan","Trojan"),
 ("ss","Shadowsocks"),("hysteria2","Hysteria2"),("l2tp","L2TP/IPsec"),
 ("softether","SoftEther"),("clash","اشتراک Clash"),("singbox","اشتراک sing-box"),
 ("sub64","اشتراک base64"),("newest","جدیدترین کانفیگ‌ها"),
 ("lowestping","کمترین پینگ"),("random","پروکسی تصادفی"),
 ("country","بر اساس کشور"),("countries","فهرست کشورها"),("find","جستجو"),
 ("favorites","علاقه‌مندی‌ها"),("history","تاریخچه"),("cooldown","زمان تحویل بعدی"),
 ("notify","اطلاع‌رسانی"),("device","دستگاه من"),("apps","برنامه و آموزش اتصال"),("guide","راهنمای اتصال"),("sources","منابع"),
 ("proxystats","آمار"),("safety","ایمنی"),("lang","زبان"),
 ("best","بهترین اتصال برای من"),("operator","اپراتور من"),
 ("invite","دعوت دوستان"),("mysub","اشتراک شخصی"),("alerts","هشدار کانفیگ جدید"),
 ("app","مینی‌اپ"),("delete_my_data","حذف داده‌های من"),("help","راهنما"),
]
if __name__ == "__main__":
    me = api("getMe")
    print("getMe ok:", me.get("ok"), me.get("result", {}).get("first_name"),
          "@" + str(me.get("result", {}).get("username")))
    print("setMyCommands ok:", api("setMyCommands",
          {"commands": [{"command": c, "description": d} for c, d in COMMANDS]}).get("ok"))
    info = api("getWebhookInfo").get("result", {})
    print("webhook url:", repr(info.get("url")), "pending:", info.get("pending_update_count"))
    cmds = api("getMyCommands").get("result", [])
    print("commands set:", len(cmds), [c["command"] for c in cmds])
