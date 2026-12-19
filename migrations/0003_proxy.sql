-- Healthy-proxy core: public GitHub proxy lists, normalized/deduped/ranked.
CREATE TABLE IF NOT EXISTS proxy_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  url TEXT NOT NULL,
  format TEXT NOT NULL CHECK(format IN ('mtproto_txt','webproxy_txt','json_monosans','json_proxmint','txt_scheme','txt_ipport','json_generic')),
  default_protocol TEXT NOT NULL DEFAULT 'http',
  license TEXT NOT NULL DEFAULT 'not specified',
  attribution TEXT NOT NULL DEFAULT '',
  trust_tier INTEGER NOT NULL DEFAULT 50 CHECK(trust_tier BETWEEN 0 AND 100),
  verified INTEGER NOT NULL DEFAULT 0,           -- source itself checks proxies
  refresh_interval_min INTEGER NOT NULL DEFAULT 60,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_fetched_at INTEGER, last_status TEXT, last_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS proxies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  protocol TEXT NOT NULL CHECK(protocol IN ('mtproto','webproxy','http','https','socks4','socks5')),
  host TEXT NOT NULL, port INTEGER NOT NULL,
  secret TEXT,                                   -- MTProto secret (public list data)
  secret_kind TEXT,                              -- plain | dd | ee (FakeTLS)
  dedupe_key TEXT NOT NULL UNIQUE,               -- protocol|host|port|sha256(secret)
  country TEXT, country_name TEXT, city TEXT, asn TEXT, anonymity TEXT,
  latency_ms INTEGER, uptime_pct REAL,
  health TEXT NOT NULL DEFAULT 'untested' CHECK(health IN ('verified','source_verified','tcp_reachable','untested','quarantine','dead')),
  score REAL NOT NULL DEFAULT 0,
  source_ids TEXT NOT NULL DEFAULT '[]',
  first_seen_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL,
  last_checked_at INTEGER, check_failures INTEGER NOT NULL DEFAULT 0,
  health_method TEXT, last_health_at INTEGER,
  consecutive_success INTEGER NOT NULL DEFAULT 0,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  uptime_score REAL NOT NULL DEFAULT 50,
  report_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_proxies_rank ON proxies(active,protocol,score DESC);
CREATE INDEX IF NOT EXISTS idx_proxies_country ON proxies(active,country,score DESC);
CREATE INDEX IF NOT EXISTS idx_proxies_expiry ON proxies(active,expires_at);
CREATE TABLE IF NOT EXISTS proxy_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proxy_id INTEGER NOT NULL REFERENCES proxies(id),
  method TEXT NOT NULL, ok INTEGER NOT NULL, latency_ms INTEGER, reason TEXT,
  checked_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_proxy_checks ON proxy_checks(proxy_id,checked_at DESC);
CREATE TABLE IF NOT EXISTS proxy_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, telegram_id INTEGER NOT NULL,
  proxy_id INTEGER NOT NULL REFERENCES proxies(id), cost INTEGER NOT NULL DEFAULT 0,
  format TEXT NOT NULL DEFAULT 'link', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pdel_user ON proxy_deliveries(telegram_id,created_at DESC);
CREATE TABLE IF NOT EXISTS proxy_favorites (
  telegram_id INTEGER NOT NULL, proxy_id INTEGER NOT NULL REFERENCES proxies(id),
  created_at INTEGER NOT NULL, PRIMARY KEY(telegram_id,proxy_id)
);
CREATE TABLE IF NOT EXISTS proxy_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, telegram_id INTEGER NOT NULL,
  proxy_id INTEGER NOT NULL REFERENCES proxies(id), reason TEXT NOT NULL DEFAULT 'dead',
  created_at INTEGER NOT NULL, UNIQUE(telegram_id,proxy_id)
);
CREATE TABLE IF NOT EXISTS proxy_alerts (
  telegram_id INTEGER PRIMARY KEY, protocol TEXT NOT NULL DEFAULT 'mtproto',
  min_score REAL NOT NULL DEFAULT 70, enabled INTEGER NOT NULL DEFAULT 1,
  last_sent_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS proxy_refresh_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, source_id INTEGER, fetched INTEGER NOT NULL DEFAULT 0,
  inserted INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL DEFAULT 0,
  invalid INTEGER NOT NULL DEFAULT 0, error TEXT, created_at INTEGER NOT NULL
);
-- Verified live 2026-12-18 (see SOURCES.md)
INSERT OR IGNORE INTO proxy_sources(name,url,format,default_protocol,license,attribution,trust_tier,verified,refresh_interval_min,created_at) VALUES
 ('radikal-top100','https://raw.githubusercontent.com/0xRadikal/Free-Telegram-Proxy/main/top100.txt','mtproto_txt','mtproto','MIT','0xRadikal/Free-Telegram-Proxy',90,1,60,unixepoch()),
 ('radikal-resilient','https://raw.githubusercontent.com/0xRadikal/Free-Telegram-Proxy/main/resilient/tme.txt','mtproto_txt','mtproto','MIT','0xRadikal/Free-Telegram-Proxy',85,1,60,unixepoch()),
 ('solispirit-verified','https://raw.githubusercontent.com/SoliSpirit/mtproto/master/verified.txt','mtproto_txt','mtproto','not specified','SoliSpirit/mtproto',80,1,120,unixepoch()),
 ('monosans-json','https://raw.githubusercontent.com/monosans/proxy-list/main/proxies.json','json_monosans','http','MIT','monosans/proxy-list',90,1,60,unixepoch()),
 ('proxmint-json','https://raw.githubusercontent.com/proxmint/free-proxy-list/main/proxies/all.json','json_proxmint','http','CC BY 4.0','proxmint/free-proxy-list (proxmint.com)',85,1,30,unixepoch()),
 ('maximilian-all','https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/all.txt','txt_scheme','http','MIT','maximilianfeix/free-proxy-list',70,1,60,unixepoch()),
 ('thespeedx-http','https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt','txt_ipport','http','not specified','TheSpeedX/PROXY-List (untested fallback)',40,0,360,unixepoch()),
 ('therealwh-web','https://raw.githubusercontent.com/Therealwh/Web-MTProto-Proxy/main/web-proxies.txt','webproxy_txt','webproxy','MIT','Therealwh/Web-MTProto-Proxy',65,0,720,unixepoch()),
 ('therealwh-mtproto','https://raw.githubusercontent.com/Therealwh/Web-MTProto-Proxy/main/proxies.txt','mtproto_txt','mtproto','MIT','Therealwh/Web-MTProto-Proxy (TCP_OK)',75,1,120,unixepoch()),
 ('hookzof-socks5','https://raw.githubusercontent.com/hookzof/socks5_list/master/proxy.txt','txt_ipport','socks5','not specified','hookzof/socks5_list',55,0,180,unixepoch()),
 ('thespeedx-socks5','https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/socks5.txt','txt_ipport','socks5','not specified','TheSpeedX/PROXY-List (untested fallback)',40,0,360,unixepoch());
INSERT OR IGNORE INTO feature_flags(name,enabled,description,updated_at) VALUES
 ('proxies',1,'Healthy proxy delivery',unixepoch()),
 ('proxy_alerts',1,'New top proxy alerts',unixepoch());
INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES
 ('proxy_delivery_cost','1',unixepoch()),
 ('proxy_pack_cost','3',unixepoch()),
 ('proxy_export_cost','5',unixepoch());
