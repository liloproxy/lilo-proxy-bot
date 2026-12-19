CREATE TABLE IF NOT EXISTS app_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notify_optin(
 telegram_id INTEGER NOT NULL,kind TEXT NOT NULL,country TEXT,created_at INTEGER NOT NULL,
 PRIMARY KEY(telegram_id,kind));
ALTER TABLE user_cooldown ADD COLUMN notified INTEGER NOT NULL DEFAULT 0;
-- Backfill L2TP/IPsec + SoftEther derived from VPNGate SSTP rows
INSERT OR IGNORE INTO configs(type,host,port,transport,uri,config_text,country,country_name,score,health,health_method,last_health_at,latency_ms,source_ids,dedupe_key,meta,first_seen_at,last_seen_at,expires_at,active)
 SELECT 'l2tp',host,1701,'udp',NULL,NULL,country,country_name,score,health,health_method,last_health_at,latency_ms,source_ids,'l2tp:'||dedupe_key,meta,first_seen_at,last_seen_at,expires_at,active FROM configs WHERE type='sstp';
INSERT OR IGNORE INTO configs(type,host,port,transport,uri,config_text,country,country_name,score,health,health_method,last_health_at,latency_ms,source_ids,dedupe_key,meta,first_seen_at,last_seen_at,expires_at,active)
 SELECT 'softether',host,443,'tcp',NULL,NULL,country,country_name,score,health,health_method,last_health_at,latency_ms,source_ids,'softether:'||dedupe_key,meta,first_seen_at,last_seen_at,expires_at,active FROM configs WHERE type='sstp';
