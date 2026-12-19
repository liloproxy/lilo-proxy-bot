-- Phases 1-3: quality feedback/operator/GeoIP/alerts, personal subscription,
-- Mini App/status, referral cooldown bonus, source discovery, uptime history.
ALTER TABLE users ADD COLUMN operator TEXT;
ALTER TABLE users ADD COLUMN referral_code TEXT;
ALTER TABLE users ADD COLUMN cooldown_bonus_min INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_refcode ON users(referral_code) WHERE referral_code IS NOT NULL;

ALTER TABLE proxies ADD COLUMN fb_ok INTEGER NOT NULL DEFAULT 0;
ALTER TABLE proxies ADD COLUMN fb_bad INTEGER NOT NULL DEFAULT 0;
ALTER TABLE configs ADD COLUMN fb_ok INTEGER NOT NULL DEFAULT 0;
ALTER TABLE configs ADD COLUMN fb_bad INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS delivery_feedback(
 telegram_id INTEGER NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('p','c')),
 delivery_id INTEGER NOT NULL,item_id INTEGER NOT NULL,operator TEXT,
 ok INTEGER NOT NULL,created_at INTEGER NOT NULL,
 PRIMARY KEY(telegram_id,kind,delivery_id));
CREATE TABLE IF NOT EXISTS operator_scores(
 kind TEXT NOT NULL,item_id INTEGER NOT NULL,operator TEXT NOT NULL,
 ok INTEGER NOT NULL DEFAULT 0,bad INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(kind,item_id,operator));

CREATE TABLE IF NOT EXISTS alert_subs(
 telegram_id INTEGER NOT NULL,country TEXT NOT NULL DEFAULT '',
 protocol TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL,
 last_sent_at INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(telegram_id,country,protocol));
CREATE INDEX IF NOT EXISTS idx_alert_subs_user ON alert_subs(telegram_id);

CREATE TABLE IF NOT EXISTS sub_tokens(
 telegram_id INTEGER PRIMARY KEY,token_hash TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL,last_fetch_at INTEGER NOT NULL DEFAULT 0,
 fetch_count INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_sub_tokens_hash ON sub_tokens(token_hash);

CREATE TABLE IF NOT EXISTS referrals(
 invitee_id INTEGER PRIMARY KEY,inviter_id INTEGER NOT NULL,
 created_at INTEGER NOT NULL,rewarded_at INTEGER,notified INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_referrals_inviter ON referrals(inviter_id,rewarded_at);

CREATE TABLE IF NOT EXISTS geo_cache(
 ip TEXT PRIMARY KEY,country TEXT,country_name TEXT,city TEXT,asn TEXT,
 checked_at INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS discovered_sources(
 id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,url TEXT NOT NULL UNIQUE,
 format TEXT NOT NULL,default_protocol TEXT NOT NULL,trust INTEGER NOT NULL DEFAULT 30,
 stars INTEGER NOT NULL DEFAULT 0,pushed_at INTEGER,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 created_at INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS uptime_snapshots(
 ts INTEGER PRIMARY KEY,deliverable INTEGER NOT NULL,healthy_configs INTEGER NOT NULL,
 total_proxies INTEGER NOT NULL,sources_enabled INTEGER NOT NULL);
