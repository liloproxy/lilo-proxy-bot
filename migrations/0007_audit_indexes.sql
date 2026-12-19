CREATE INDEX IF NOT EXISTS idx_proxies_rank2 ON proxies(active,protocol,health,score DESC,last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_configs_rank2 ON configs(active,type,health,score DESC,last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_configs_expiry ON configs(active,expires_at);
CREATE INDEX IF NOT EXISTS idx_config_checks_cfg ON config_checks(config_id,checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_rate_window ON rate_limits(window_start);
CREATE INDEX IF NOT EXISTS idx_processed_time ON processed_updates(processed_at);
CREATE INDEX IF NOT EXISTS idx_cooldown_notify ON user_cooldown(notified,last_delivery_at);
CREATE INDEX IF NOT EXISTS idx_cdel_user_id ON config_deliveries(telegram_id,id DESC);
CREATE INDEX IF NOT EXISTS idx_pdel_user_id ON proxy_deliveries(telegram_id,id DESC);
