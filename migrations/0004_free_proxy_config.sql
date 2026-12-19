-- Free proxy/config-only product: expanded sources, VPN/config types,
-- conditional-fetch state, 30-min delivery cooldown. No monetization.
CREATE TABLE proxy_sources_new(
 id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE,url TEXT NOT NULL,
 format TEXT NOT NULL,default_protocol TEXT NOT NULL DEFAULT 'http',
 license TEXT NOT NULL DEFAULT 'not specified',attribution TEXT NOT NULL DEFAULT '',
 trust_tier INTEGER NOT NULL DEFAULT 50,verified INTEGER NOT NULL DEFAULT 0,
 refresh_interval_min INTEGER NOT NULL DEFAULT 30,enabled INTEGER NOT NULL DEFAULT 1,
 last_fetched_at INTEGER,last_status TEXT,last_count INTEGER NOT NULL DEFAULT 0,
 last_error TEXT,created_at INTEGER NOT NULL,
 etag TEXT,last_modified TEXT,consecutive_failures INTEGER NOT NULL DEFAULT 0,
 next_fetch_at INTEGER);
INSERT INTO proxy_sources_new(id,name,url,format,default_protocol,license,attribution,trust_tier,verified,refresh_interval_min,enabled,last_fetched_at,last_status,last_count,last_error,created_at)
 SELECT id,name,url,format,default_protocol,license,attribution,trust_tier,verified,refresh_interval_min,enabled,last_fetched_at,last_status,last_count,last_error,created_at FROM proxy_sources;
DROP TABLE proxy_sources;
ALTER TABLE proxy_sources_new RENAME TO proxy_sources;

CREATE TABLE IF NOT EXISTS configs(
 id INTEGER PRIMARY KEY AUTOINCREMENT,type TEXT NOT NULL,host TEXT NOT NULL,port INTEGER NOT NULL,
 transport TEXT,uri TEXT,config_text TEXT,country TEXT,country_name TEXT,
 score REAL NOT NULL DEFAULT 50,health TEXT NOT NULL DEFAULT 'untested',health_method TEXT,
 last_health_at INTEGER,last_checked_at INTEGER,latency_ms INTEGER,
 source_ids TEXT NOT NULL DEFAULT '[]',dedupe_key TEXT NOT NULL UNIQUE,meta TEXT,
 first_seen_at INTEGER NOT NULL,last_seen_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,
 active INTEGER NOT NULL DEFAULT 1,check_failures INTEGER NOT NULL DEFAULT 0,
 consecutive_success INTEGER NOT NULL DEFAULT 0,consecutive_failures INTEGER NOT NULL DEFAULT 0,
 report_count INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_configs_type_health ON configs(type,health,score DESC);
CREATE INDEX IF NOT EXISTS idx_configs_country ON configs(country,score DESC);
CREATE TABLE IF NOT EXISTS config_checks(
 id INTEGER PRIMARY KEY AUTOINCREMENT,config_id INTEGER NOT NULL,method TEXT NOT NULL,
 ok INTEGER NOT NULL,latency_ms INTEGER,reason TEXT,checked_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS config_deliveries(
 id INTEGER PRIMARY KEY AUTOINCREMENT,telegram_id INTEGER NOT NULL,config_id INTEGER NOT NULL,
 created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS config_favorites(
 telegram_id INTEGER NOT NULL,config_id INTEGER NOT NULL,created_at INTEGER NOT NULL,
 PRIMARY KEY(telegram_id,config_id));
CREATE TABLE IF NOT EXISTS config_reports(
 telegram_id INTEGER NOT NULL,config_id INTEGER NOT NULL,created_at INTEGER NOT NULL,
 PRIMARY KEY(telegram_id,config_id));
CREATE TABLE IF NOT EXISTS user_cooldown(
 telegram_id INTEGER PRIMARY KEY,last_delivery_at INTEGER,last_kind TEXT,
 last_ref_id INTEGER,replacement_until INTEGER);

-- Retire dead/huge/duplicate feeds; retune intervals.
UPDATE proxy_sources SET enabled=0 WHERE name IN
 ('thespeedx-http','thespeedx-socks5','hookzof-socks5','maximilian-all','therealwh-mtproto');
UPDATE proxy_sources SET refresh_interval_min=15 WHERE name LIKE 'radikal-%';
UPDATE proxy_sources SET refresh_interval_min=30 WHERE name IN
 ('solispirit-verified','monosans-json','proxmint-json');
UPDATE proxy_sources SET refresh_interval_min=60 WHERE name='therealwh-web';

-- MTProto (10 feeds) --
INSERT OR IGNORE INTO proxy_sources(name,url,format,default_protocol,license,attribution,trust_tier,verified,refresh_interval_min,created_at) VALUES
('tgmtproxy','https://raw.githubusercontent.com/tgmtproxy/telegram-mtproto-proxy-list/main/proxies.txt','mtproto_txt','mtproto','not specified','github.com/tgmtproxy/telegram-mtproto-proxy-list',80,1,30,strftime('%s','now')),
('suryadev-mtproto','https://raw.githubusercontent.com/suryadev-sm/free-mtproto-proxy-list/main/proxies.txt','mtproto_txt','mtproto','not specified','github.com/suryadev-sm/free-mtproto-proxy-list',70,1,30,strftime('%s','now')),
('argh94-mtproto','https://raw.githubusercontent.com/Argh94/Proxy-List/main/MTProto.txt','mtproto_txt','mtproto','not specified','github.com/Argh94/Proxy-List',60,0,60,strftime('%s','now')),
('aliilapro-mtproto','https://raw.githubusercontent.com/ALIILAPRO/MTProtoProxy/main/mtproto.txt','mtproto_txt','mtproto','MIT','github.com/ALIILAPRO/MTProtoProxy',75,0,60,strftime('%s','now')),
('surfboard-tgproto','https://raw.githubusercontent.com/Surfboardv2ray/TGProto/main/proxies-tested.txt','mtproto_txt','mtproto','MIT','github.com/Surfboardv2ray/TGProto',80,1,60,strftime('%s','now')),
('therealwh-verified','https://raw.githubusercontent.com/Therealwh/MTPproxyLIST/main/verified/proxy_all_verified.txt','mtproto_txt','mtproto','MIT','github.com/Therealwh/MTPproxyLIST',80,1,60,strftime('%s','now')),
('misterorange-mtproto','https://raw.githubusercontent.com/MisterOrangeGreen/proxy-list/main/all_proxies.txt','mtproto_txt','mtproto','not specified','github.com/MisterOrangeGreen/proxy-list',70,1,60,strftime('%s','now')),
-- WEB (total 5 feeds) --
('iliya-web','https://raw.githubusercontent.com/Iliya3ProX/good_proxies/main/proxy_results/web_proxies.txt','webproxy_txt','webproxy','not specified','github.com/Iliya3ProX/good_proxies',65,0,60,strftime('%s','now')),
('nikkhah-verified','https://raw.githubusercontent.com/Nikkhah1397/telegram-proxy-checker/main/verified.json','json_links','socks5','not specified','github.com/Nikkhah1397/telegram-proxy-checker',75,1,30,strftime('%s','now')),
('novix-web','https://raw.githubusercontent.com/NovixProxy/Free-Telegram-Proxy-List/main/proxies.json','json_webproxy','webproxy','not specified','github.com/NovixProxy/Free-Telegram-Proxy-List',70,1,60,strftime('%s','now')),
('therealwh-site-web','https://raw.githubusercontent.com/Therealwh/Therealwh.github.io/main/proxy.txt','webproxy_txt','webproxy','not specified','github.com/Therealwh/Therealwh.github.io',65,1,30,strftime('%s','now')),
-- General protocol feeds --
('maximilian-http','https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/http.txt','txt_scheme','http','MIT','github.com/maximilianfeix/free-proxy-list',75,1,60,strftime('%s','now')),
('maximilian-https','https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/https.txt','txt_force','https','MIT','github.com/maximilianfeix/free-proxy-list',75,1,60,strftime('%s','now')),
('maximilian-socks4','https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/socks4.txt','txt_scheme','socks4','MIT','github.com/maximilianfeix/free-proxy-list',75,1,60,strftime('%s','now')),
('maximilian-socks5','https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/socks5.txt','txt_scheme','socks5','MIT','github.com/maximilianfeix/free-proxy-list',75,1,60,strftime('%s','now')),
('hproxy-http','https://raw.githubusercontent.com/hproxy-com/free-proxy-list/main/http.txt','txt_ipport','http','MIT','github.com/hproxy-com/free-proxy-list',80,1,30,strftime('%s','now')),
('hproxy-https','https://raw.githubusercontent.com/hproxy-com/free-proxy-list/main/https.txt','txt_ipport','https','MIT','github.com/hproxy-com/free-proxy-list',80,1,30,strftime('%s','now')),
('hproxy-socks4','https://raw.githubusercontent.com/hproxy-com/free-proxy-list/main/socks4.txt','txt_ipport','socks4','MIT','github.com/hproxy-com/free-proxy-list',80,1,30,strftime('%s','now')),
('hproxy-socks5','https://raw.githubusercontent.com/hproxy-com/free-proxy-list/main/socks5.txt','txt_ipport','socks5','MIT','github.com/hproxy-com/free-proxy-list',80,1,30,strftime('%s','now')),
('iplocate-http','https://raw.githubusercontent.com/iplocate/free-proxy-list/main/protocols/http.txt','txt_ipport','http','MIT','github.com/iplocate/free-proxy-list',80,1,30,strftime('%s','now')),
('iplocate-https','https://raw.githubusercontent.com/iplocate/free-proxy-list/main/protocols/https.txt','txt_ipport','https','MIT','github.com/iplocate/free-proxy-list',80,1,30,strftime('%s','now')),
('iplocate-socks4','https://raw.githubusercontent.com/iplocate/free-proxy-list/main/protocols/socks4.txt','txt_ipport','socks4','MIT','github.com/iplocate/free-proxy-list',80,1,30,strftime('%s','now')),
('iplocate-socks5','https://raw.githubusercontent.com/iplocate/free-proxy-list/main/protocols/socks5.txt','txt_ipport','socks5','MIT','github.com/iplocate/free-proxy-list',80,1,30,strftime('%s','now')),
('roosterkid-https','https://raw.githubusercontent.com/roosterkid/openproxylist/main/HTTPS_RAW.txt','txt_ipport','https','not specified','github.com/roosterkid/openproxylist',70,1,60,strftime('%s','now')),
('roosterkid-socks4','https://raw.githubusercontent.com/roosterkid/openproxylist/main/SOCKS4_RAW.txt','txt_ipport','socks4','not specified','github.com/roosterkid/openproxylist',70,1,60,strftime('%s','now')),
('roosterkid-socks5','https://raw.githubusercontent.com/roosterkid/openproxylist/main/SOCKS5_RAW.txt','txt_ipport','socks5','not specified','github.com/roosterkid/openproxylist',70,1,60,strftime('%s','now')),
('proxymonster-http','https://raw.githubusercontent.com/proxy-monster/free-proxy-list/main/protocols/http.txt','txt_ipport','http','MIT','github.com/proxy-monster/free-proxy-list',75,1,15,strftime('%s','now')),
('proxymonster-https','https://raw.githubusercontent.com/proxy-monster/free-proxy-list/main/protocols/https.txt','txt_ipport','https','MIT','github.com/proxy-monster/free-proxy-list',75,1,15,strftime('%s','now')),
('proxymonster-socks4','https://raw.githubusercontent.com/proxy-monster/free-proxy-list/main/protocols/socks4.txt','txt_ipport','socks4','MIT','github.com/proxy-monster/free-proxy-list',75,1,15,strftime('%s','now')),
('proxymonster-socks5','https://raw.githubusercontent.com/proxy-monster/free-proxy-list/main/protocols/socks5.txt','txt_ipport','socks5','MIT','github.com/proxy-monster/free-proxy-list',75,1,15,strftime('%s','now')),
('argh94-http','https://raw.githubusercontent.com/Argh94/Proxy-List/main/HTTP.txt','txt_scheme','http','not specified','github.com/Argh94/Proxy-List',60,0,60,strftime('%s','now')),
('argh94-socks4','https://raw.githubusercontent.com/Argh94/Proxy-List/main/SOCKS4.txt','txt_scheme','socks4','not specified','github.com/Argh94/Proxy-List',60,0,60,strftime('%s','now')),
('argh94-socks5','https://raw.githubusercontent.com/Argh94/Proxy-List/main/SOCKS5.txt','txt_scheme','socks5','not specified','github.com/Argh94/Proxy-List',60,0,60,strftime('%s','now')),
('stormsia-http','https://raw.githubusercontent.com/stormsia/proxy-list/main/http.txt','txt_scheme','http','MIT','github.com/stormsia/proxy-list',75,1,30,strftime('%s','now')),
('mmpx12-https','https://raw.githubusercontent.com/mmpx12/proxy-list/master/https.txt','txt_ipport','https','not specified','github.com/mmpx12/proxy-list',60,0,60,strftime('%s','now')),
('proxygenerator-tgsocks','https://raw.githubusercontent.com/proxygenerator1/ProxyGenerator/main/telegramProxys.txt','txt_scheme','socks5','MIT','github.com/proxygenerator1/ProxyGenerator',75,1,60,strftime('%s','now')),
-- VPNGate / OpenVPN / SSTP --
('vpngate-official','https://www.vpngate.net/api/iphone/','vpngate_csv','openvpn','VPNGate public list','vpngate.net (Univ. of Tsukuba)',95,1,30,strftime('%s','now')),
('vpngate-mirror-georgexie','https://raw.githubusercontent.com/GeorgeXie2333/vpngate-list-mirror/main/data/vpngate.csv','vpngate_csv','openvpn','MIT (mirror); VPNGate data','github.com/GeorgeXie2333/vpngate-list-mirror',90,1,30,strftime('%s','now')),
('vpngate-mirror-jsdelivr','https://cdn.jsdelivr.net/gh/GeorgeXie2333/vpngate-list-mirror@main/data/vpngate.csv','vpngate_csv','openvpn','MIT (mirror); VPNGate data','jsDelivr mirror of GeorgeXie2333/vpngate-list-mirror',85,1,30,strftime('%s','now')),
('vpngate-mirror-us','https://raw.githubusercontent.com/douyuyin123-bit/vpngate-us-mirror/main/vpngate-us.csv','vpngate_csv','openvpn','not specified; VPNGate data','github.com/douyuyin123-bit/vpngate-us-mirror',80,1,60,strftime('%s','now')),
-- WireGuard --
('fastnodes-wireguard','https://raw.githubusercontent.com/rtwo2/FastNodes/outputs/sub/protocols/wireguard.txt','wireguard_yaml','wireguard','MIT','github.com/rtwo2/FastNodes',85,1,60,strftime('%s','now')),
('gfpcom-wireguard','https://raw.githubusercontent.com/wiki/gfpcom/free-proxy-list/lists/wireguard.txt','v2ray_txt','wireguard','MIT','github.com/gfpcom/free-proxy-list',55,0,60,strftime('%s','now')),
-- V2Ray/Xray --
('radikal-v2ray-top100','https://raw.githubusercontent.com/0xRadikal/Free-v2ray-Configs/main/top100.txt','v2ray_txt','vless','MIT','github.com/0xRadikal/Free-v2ray-Configs',90,1,15,strftime('%s','now')),
('radikal-v2ray-verified','https://raw.githubusercontent.com/0xRadikal/Free-v2ray-Configs/main/verified/configs_base64.txt','v2ray_txt','vless','MIT','github.com/0xRadikal/Free-v2ray-Configs',85,1,30,strftime('%s','now')),
('matinghanbari-v2ray','https://raw.githubusercontent.com/MatinGhanbari/v2ray-configs/main/subscriptions/v2ray/all_sub.txt','v2ray_txt','vless','MIT','github.com/MatinGhanbari/v2ray-configs',80,1,60,strftime('%s','now')),
('fastnodes-top','https://raw.githubusercontent.com/rtwo2/FastNodes/outputs/sub/top.txt','v2ray_txt','vless','MIT','github.com/rtwo2/FastNodes',90,1,60,strftime('%s','now')),
('igareck-vless','https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/Export/Base64/PROXIES_ONLY/BLACK_VLESS_RUS_base64.txt','v2ray_txt','vless','GPL-3.0','github.com/igareck/vpn-configs-for-russia',75,1,60,strftime('%s','now')),
('mahan-v2ray','https://raw.githubusercontent.com/MahanKenway/Freedom-V2Ray/main/configs/mix.txt','v2ray_txt','vless','MIT','github.com/MahanKenway/Freedom-V2Ray',70,0,120,strftime('%s','now')),
('mohammadaz-v2ray','https://raw.githubusercontent.com/mohammadaz2/v2rayConfigsForYou/main/configs.txt','v2ray_txt','vless','MIT','github.com/mohammadaz2/v2rayConfigsForYou',70,1,60,strftime('%s','now'));
