-- Expert-audit hardening: atomic cooldown claims, indexes, legacy cleanup.
ALTER TABLE user_cooldown ADD COLUMN claim_token TEXT;
ALTER TABLE user_cooldown ADD COLUMN claim_until INTEGER;
ALTER TABLE user_cooldown ADD COLUMN replacement_for TEXT;

CREATE INDEX IF NOT EXISTS idx_proxies_deliverable
  ON proxies(active, health, expires_at, score DESC);
CREATE INDEX IF NOT EXISTS idx_proxies_protocol_health
  ON proxies(active, protocol, health, expires_at, score DESC);
CREATE INDEX IF NOT EXISTS idx_proxies_country_health
  ON proxies(active, country, health, expires_at, score DESC);
CREATE INDEX IF NOT EXISTS idx_proxies_checked
  ON proxies(active, last_checked_at, score DESC);
CREATE INDEX IF NOT EXISTS idx_configs_deliverable
  ON configs(active, type, health, expires_at, score DESC);
CREATE INDEX IF NOT EXISTS idx_configs_country_health
  ON configs(active, country, health, expires_at, score DESC);
CREATE INDEX IF NOT EXISTS idx_configs_checked
  ON configs(active, last_checked_at, score DESC);
CREATE INDEX IF NOT EXISTS idx_proxy_checks_time ON proxy_checks(checked_at);
CREATE INDEX IF NOT EXISTS idx_config_checks_time ON config_checks(checked_at);
CREATE INDEX IF NOT EXISTS idx_pdel_user_proxy ON proxy_deliveries(telegram_id, proxy_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cdel_user_config ON config_deliveries(telegram_id, config_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sources_due ON proxy_sources(enabled, next_fetch_at, last_fetched_at);
CREATE INDEX IF NOT EXISTS idx_refresh_log_time ON proxy_refresh_log(created_at);

-- The product is free and proxy/config-only. Remove legacy commerce/tool
-- tables so stale personal/payment data cannot linger or be re-exposed.
DROP TABLE IF EXISTS webhook_deliveries;
DROP TABLE IF EXISTS webhook_subscriptions;
DROP TABLE IF EXISTS api_keys;
DROP TABLE IF EXISTS coupon_redemptions;
DROP TABLE IF EXISTS coupons;
DROP TABLE IF EXISTS daily_claims;
DROP TABLE IF EXISTS user_badges;
DROP TABLE IF EXISTS badges;
DROP TABLE IF EXISTS loyalty_ledger;
DROP TABLE IF EXISTS analytics_events;
DROP TABLE IF EXISTS team_members;
DROP TABLE IF EXISTS teams;
DROP TABLE IF EXISTS tool_pricing;
DROP TABLE IF EXISTS user_settings;
DROP TABLE IF EXISTS feature_flags;
DROP TABLE IF EXISTS monitors;
DROP TABLE IF EXISTS monitor_checks;
DROP TABLE IF EXISTS announcements;
DROP TABLE IF EXISTS backup_exports;
DROP TABLE IF EXISTS import_jobs;
DROP TABLE IF EXISTS tool_usage;
DROP TABLE IF EXISTS campaigns;
DROP TABLE IF EXISTS segment_definitions;
DROP TABLE IF EXISTS saved_replies;
DROP TABLE IF EXISTS faq_entries;
DROP TABLE IF EXISTS appointments;
DROP TABLE IF EXISTS appointment_slots;
DROP TABLE IF EXISTS invoices;
DROP TABLE IF EXISTS seller_ledger;
DROP TABLE IF EXISTS creator_profiles;
DROP TABLE IF EXISTS poll_votes;
DROP TABLE IF EXISTS poll_options;
DROP TABLE IF EXISTS polls;
DROP TABLE IF EXISTS content_plans;
DROP TABLE IF EXISTS broadcast_deliveries;
DROP TABLE IF EXISTS broadcasts;
DROP TABLE IF EXISTS seller_payouts;
DROP TABLE IF EXISTS deliveries;
DROP TABLE IF EXISTS reservations;
DROP TABLE IF EXISTS stock_items;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS support_messages;
DROP TABLE IF EXISTS support_tickets;
DROP TABLE IF EXISTS referrals;
DROP TABLE IF EXISTS promo_redemptions;
DROP TABLE IF EXISTS promo_codes;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS subscriptions;
DROP TABLE IF EXISTS plans;
DROP TABLE IF EXISTS credit_ledger;
DROP TABLE IF EXISTS jobs;
DELETE FROM settings WHERE key LIKE 'proxy_%_cost';
