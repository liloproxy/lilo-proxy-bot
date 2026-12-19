-- Lilo Tools v2: utilities, creator tools, business, platform, monitoring, mini app
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS user_settings (
  telegram_id INTEGER PRIMARY KEY REFERENCES users(telegram_id),
  language TEXT NOT NULL DEFAULT 'fa' CHECK(language IN ('fa','en')),
  timezone TEXT NOT NULL DEFAULT 'Asia/Tehran',
  notifications INTEGER NOT NULL DEFAULT 1 CHECK(notifications IN (0,1)),
  theme TEXT NOT NULL DEFAULT 'auto',
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS feature_flags (
  name TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1, description TEXT NOT NULL DEFAULT '',
  updated_by INTEGER, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tool_pricing (
  tool TEXT PRIMARY KEY, cost INTEGER NOT NULL DEFAULT 1 CHECK(cost>=0), enabled INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT, telegram_id INTEGER NOT NULL REFERENCES users(telegram_id),
  name TEXT NOT NULL DEFAULT 'default', key_prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE,
  scopes TEXT NOT NULL DEFAULT 'tools,read', active INTEGER NOT NULL DEFAULT 1,
  last_used_at INTEGER, expires_at INTEGER, created_at INTEGER NOT NULL, revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_apikeys_user ON api_keys(telegram_id,active);
CREATE TABLE IF NOT EXISTS webhook_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, telegram_id INTEGER NOT NULL REFERENCES users(telegram_id),
  url TEXT NOT NULL, events TEXT NOT NULL DEFAULT '*', secret_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, last_status INTEGER
);
CREATE INDEX IF NOT EXISTS idx_webhooks_user ON webhook_subscriptions(telegram_id,active);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, subscription_id INTEGER NOT NULL REFERENCES webhook_subscriptions(id),
  event TEXT NOT NULL, payload TEXT NOT NULL, signature TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, next_attempt_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL, delivered_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_whdel_due ON webhook_deliveries(status,next_attempt_at);
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL REFERENCES users(telegram_id),
  name TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS team_members (
  team_id INTEGER NOT NULL REFERENCES teams(id), telegram_id INTEGER NOT NULL REFERENCES users(telegram_id),
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('owner','admin','member','viewer')),
  joined_at INTEGER NOT NULL, PRIMARY KEY(team_id,telegram_id)
);
CREATE TABLE IF NOT EXISTS analytics_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, telegram_id INTEGER, event TEXT NOT NULL,
  properties TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_analytics_event_time ON analytics_events(event,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_user_time ON analytics_events(telegram_id,created_at DESC);

-- Loyalty / gamification
CREATE TABLE IF NOT EXISTS loyalty_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, telegram_id INTEGER NOT NULL REFERENCES users(telegram_id),
  points INTEGER NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_loyalty_user ON loyalty_ledger(telegram_id,created_at DESC);
CREATE TABLE IF NOT EXISTS badges (
  id TEXT PRIMARY KEY, title_fa TEXT NOT NULL, description_fa TEXT NOT NULL DEFAULT '',
  threshold_points INTEGER NOT NULL DEFAULT 0, icon TEXT NOT NULL DEFAULT '🏅'
);
CREATE TABLE IF NOT EXISTS user_badges (
  telegram_id INTEGER NOT NULL REFERENCES users(telegram_id), badge_id TEXT NOT NULL REFERENCES badges(id),
  awarded_at INTEGER NOT NULL, PRIMARY KEY(telegram_id,badge_id)
);
CREATE TABLE IF NOT EXISTS daily_claims (
  telegram_id INTEGER NOT NULL REFERENCES users(telegram_id), claim_day TEXT NOT NULL,
  streak INTEGER NOT NULL, reward_credits INTEGER NOT NULL, reward_points INTEGER NOT NULL,
  created_at INTEGER NOT NULL, PRIMARY KEY(telegram_id,claim_day)
);

-- Business expansion
CREATE TABLE IF NOT EXISTS coupons (
  code TEXT PRIMARY KEY, seller_id INTEGER REFERENCES users(telegram_id),
  kind TEXT NOT NULL CHECK(kind IN ('percent','fixed_credits','points')),
  value INTEGER NOT NULL, max_redemptions INTEGER, redeemed_count INTEGER NOT NULL DEFAULT 0,
  min_purchase INTEGER NOT NULL DEFAULT 0, starts_at INTEGER, ends_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1, created_by INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL REFERENCES coupons(code),
  telegram_id INTEGER NOT NULL, order_ref TEXT, discount_credits INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, UNIQUE(code,telegram_id)
);
CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_by INTEGER NOT NULL, title TEXT NOT NULL,
  segment TEXT NOT NULL DEFAULT 'all', body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
  scheduled_at INTEGER, broadcast_id INTEGER, created_at INTEGER NOT NULL, sent_at INTEGER
);
CREATE TABLE IF NOT EXISTS segment_definitions (
  name TEXT PRIMARY KEY, description TEXT NOT NULL, sql_where TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS saved_replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL REFERENCES users(telegram_id),
  name TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  UNIQUE(owner_id,name)
);
CREATE TABLE IF NOT EXISTS faq_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, question TEXT NOT NULL, answer TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general', keywords TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1, created_by INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS appointment_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id INTEGER NOT NULL REFERENCES users(telegram_id),
  title TEXT NOT NULL, starts_at INTEGER NOT NULL, duration_min INTEGER NOT NULL DEFAULT 30,
  capacity INTEGER NOT NULL DEFAULT 1, booked_count INTEGER NOT NULL DEFAULT 0,
  price_credits INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_slots_time ON appointment_slots(active,starts_at);
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, slot_id INTEGER NOT NULL REFERENCES appointment_slots(id),
  buyer_id INTEGER NOT NULL REFERENCES users(telegram_id), status TEXT NOT NULL DEFAULT 'booked',
  created_at INTEGER NOT NULL, cancelled_at INTEGER, UNIQUE(slot_id,buyer_id)
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id INTEGER NOT NULL REFERENCES users(telegram_id),
  buyer_id INTEGER NOT NULL REFERENCES users(telegram_id), title TEXT NOT NULL,
  amount_credits INTEGER NOT NULL CHECK(amount_credits>0), status TEXT NOT NULL DEFAULT 'open',
  due_at INTEGER, created_at INTEGER NOT NULL, paid_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_invoices_buyer ON invoices(buyer_id,status);
CREATE INDEX IF NOT EXISTS idx_invoices_seller ON invoices(seller_id,status);
CREATE TABLE IF NOT EXISTS seller_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id INTEGER NOT NULL REFERENCES users(telegram_id),
  kind TEXT NOT NULL CHECK(kind IN ('income','expense')), amount_credits INTEGER NOT NULL,
  category TEXT NOT NULL DEFAULT 'general', note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_seller_ledger ON seller_ledger(seller_id,created_at DESC);

-- Creator tools
CREATE TABLE IF NOT EXISTS creator_profiles (
  telegram_id INTEGER PRIMARY KEY REFERENCES users(telegram_id), slug TEXT UNIQUE,
  display_name TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '',
  links_json TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS polls (
  id INTEGER PRIMARY KEY AUTOINCREMENT, creator_id INTEGER NOT NULL REFERENCES users(telegram_id),
  question TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'poll' CHECK(kind IN ('poll','quiz')),
  correct_option INTEGER, closed INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS poll_options (
  id INTEGER PRIMARY KEY AUTOINCREMENT, poll_id INTEGER NOT NULL REFERENCES polls(id),
  label TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS poll_votes (
  poll_id INTEGER NOT NULL REFERENCES polls(id), option_id INTEGER NOT NULL REFERENCES poll_options(id),
  telegram_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(poll_id,telegram_id)
);
CREATE TABLE IF NOT EXISTS content_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT, telegram_id INTEGER NOT NULL REFERENCES users(telegram_id),
  niche TEXT NOT NULL, plan_json TEXT NOT NULL, created_at INTEGER NOT NULL
);

-- Monitoring (user's own assets only)
CREATE TABLE IF NOT EXISTS monitors (
  id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL REFERENCES users(telegram_id),
  kind TEXT NOT NULL DEFAULT 'uptime' CHECK(kind IN ('uptime','price','stock','keyword')),
  url TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', keyword TEXT,
  interval_min INTEGER NOT NULL DEFAULT 60, active INTEGER NOT NULL DEFAULT 1,
  last_status TEXT, last_http_status INTEGER, last_value TEXT, last_checked_at INTEGER,
  next_check_at INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_monitors_due ON monitors(active,next_check_at);
CREATE TABLE IF NOT EXISTS monitor_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, monitor_id INTEGER NOT NULL REFERENCES monitors(id),
  ok INTEGER NOT NULL, http_status INTEGER, latency_ms INTEGER, value TEXT, error TEXT,
  checked_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_monitor_checks ON monitor_checks(monitor_id,checked_at DESC);

-- Platform ops
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_by INTEGER NOT NULL, body TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'all', scheduled_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled', broadcast_id INTEGER, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_announcements_due ON announcements(status,scheduled_at);
CREATE TABLE IF NOT EXISTS backup_exports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, requested_by INTEGER NOT NULL, kind TEXT NOT NULL,
  rows_count INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS import_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, requested_by INTEGER NOT NULL, kind TEXT NOT NULL,
  status TEXT NOT NULL, errors TEXT NOT NULL DEFAULT '[]', rows_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tool_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT, telegram_id INTEGER NOT NULL, tool TEXT NOT NULL,
  cost INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT 'bot', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tool_usage ON tool_usage(tool,created_at DESC);

-- Seeds
INSERT OR IGNORE INTO feature_flags(name,enabled,description,updated_at) VALUES
 ('tools',1,'Utility tools',unixepoch()),('creator',1,'Creator tools',unixepoch()),
 ('shop',1,'Shop',unixepoch()),('monitoring',1,'Monitoring',unixepoch()),
 ('api',1,'Public API',unixepoch()),('miniapp',1,'Mini App',unixepoch()),
 ('daily_bonus',1,'Daily bonus',unixepoch()),('maintenance',0,'Maintenance mode',unixepoch());
INSERT OR IGNORE INTO badges(id,title_fa,description_fa,threshold_points,icon) VALUES
 ('starter','شروع‌کننده','اولین امتیاز وفاداری',1,'🌱'),
 ('active','فعال','۱۰۰ امتیاز',100,'⚡'),
 ('pro','حرفه‌ای','۵۰۰ امتیاز',500,'🏆'),
 ('legend','افسانه','۲۰۰۰ امتیاز',2000,'👑'),
 ('streak7','هفت روز پیاپی','استریک روزانه ۷',0,'🔥'),
 ('referrer','دعوت‌کننده','دعوت موفق دوستان',0,'🎁');
INSERT OR IGNORE INTO segment_definitions(name,description,sql_where,created_at) VALUES
 ('all','همه کاربران فعال','banned=0',unixepoch()),
 ('vip','VIP و نامحدود','banned=0 AND (unlimited=1 OR vip_until>unixepoch())',unixepoch()),
 ('inactive','غیرفعال ۱۴ روز','banned=0 AND last_seen_at<unixepoch()-1209600',unixepoch()),
 ('new','تازه‌وارد ۷ روز','banned=0 AND created_at>unixepoch()-604800',unixepoch()),
 ('rich','موجودی بالا','banned=0 AND credits>=100',unixepoch()),
 ('sellers','فروشنده‌ها','banned=0 AND role IN (''seller'',''admin'',''owner'')',unixepoch());
INSERT OR IGNORE INTO faq_entries(question,answer,category,keywords,created_at) VALUES
 ('اعتبار رایگان چقدر است؟','کاربران جدید ۱۰ اعتبار رایگان می‌گیرند و هر روز با /daily جایزه روزانه دارند.','credits','اعتبار رایگان جایزه',unixepoch()),
 ('چطور اعتبار بخرم؟','از بخش پلن‌ها با Telegram Stars بسته اعتبار یا اشتراک تهیه کن.','credits','خرید stars پلن',unixepoch()),
 ('ابزارها چقدر هزینه دارند؟','بیشتر ابزارها ۱ اعتبار؛ مالک، ادمین و VIP نامحدودند.','tools','ابزار هزینه قیمت',unixepoch()),
 ('چطور فروشنده شوم؟','از پشتیبانی درخواست نقش فروشنده بده؛ بعد پنل فروشنده فعال می‌شود.','seller','فروشنده فروشگاه',unixepoch()),
 ('API چطور کار می‌کند؟','با /apikey کلید بساز و در هدر Authorization: Bearer قرار بده.','api','api کلید',unixepoch());
INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES
 ('maintenance_message','🛠 ربات موقتاً در حال تعمیر است. به‌زودی برمی‌گردیم.',unixepoch()),
 ('daily_base_credits','2',unixepoch()),
 ('tool_default_cost','1',unixepoch());
