-- D1 free tier: 5M rows read/day. The pool outgrew full-table scans:
-- stats/health/geo/304-refresh were scanning proxies+configs every cron
-- cycle and exhausted the daily read budget by ~02:15 UTC on 2026-12-19.
-- These indexes let the hot paths read only the rows they return.
CREATE INDEX IF NOT EXISTS idx_proxies_health_rank
  ON proxies(active, health, score DESC, last_checked_at);
CREATE INDEX IF NOT EXISTS idx_configs_health_rank
  ON configs(active, health, score DESC, last_checked_at);
CREATE INDEX IF NOT EXISTS idx_proxies_host ON proxies(host);
CREATE INDEX IF NOT EXISTS idx_configs_host ON configs(host);
-- Single-source membership (304 freshness extension): source_ids='[12]'.
CREATE INDEX IF NOT EXISTS idx_proxies_source1
  ON proxies(active, (CAST(substr(source_ids,2,length(source_ids)-2) AS INTEGER)));
CREATE INDEX IF NOT EXISTS idx_configs_source1
  ON configs(active, (CAST(substr(source_ids,2,length(source_ids)-2) AS INTEGER)));
-- New-item alerts scan by first_seen_at.
CREATE INDEX IF NOT EXISTS idx_proxies_first_seen
  ON proxies(active, health, first_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_configs_first_seen
  ON configs(active, health, first_seen_at DESC);
