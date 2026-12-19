PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  telegram_id INTEGER PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  last_name TEXT,
  language_code TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','seller','admin','owner')),
  credits INTEGER NOT NULL DEFAULT 0 CHECK(credits >= 0),
  unlimited INTEGER NOT NULL DEFAULT 0 CHECK(unlimited IN (0,1)),
  vip_until INTEGER,
  banned INTEGER NOT NULL DEFAULT 0 CHECK(banned IN (0,1)),
  referred_by INTEGER REFERENCES users(telegram_id),
  state TEXT,
  state_data TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_referred_by ON users(referred_by);

CREATE TABLE IF NOT EXISTS credit_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id INTEGER NOT NULL REFERENCES users(telegram_id),
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  reference_type TEXT,
  reference_id TEXT,
  actor_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ledger_user_time ON credit_ledger(telegram_id, created_at DESC);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('subscription','credit_pack')),
  title_fa TEXT NOT NULL,
  description_fa TEXT NOT NULL DEFAULT '',
  price_stars INTEGER NOT NULL CHECK(price_stars > 0),
  credits INTEGER NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL DEFAULT 0,
  daily_credit_bonus INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id INTEGER NOT NULL REFERENCES users(telegram_id),
  plan_id TEXT REFERENCES plans(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','expired','cancelled')),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'payment',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subs_user_status ON subscriptions(telegram_id,status,ends_at DESC);
CREATE INDEX IF NOT EXISTS idx_subs_expiry ON subscriptions(status,ends_at);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  telegram_id INTEGER NOT NULL REFERENCES users(telegram_id),
  plan_id TEXT REFERENCES plans(id),
  product_id INTEGER,
  kind TEXT NOT NULL CHECK(kind IN ('subscription','credit_pack','product')),
  amount_stars INTEGER NOT NULL DEFAULT 0,
  amount_credits INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','fulfilled','failed','refunded','cancelled')),
  invoice_payload TEXT NOT NULL UNIQUE,
  telegram_payment_charge_id TEXT UNIQUE,
  provider_payment_charge_id TEXT,
  promo_code TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  fulfilled_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_user_time ON orders(telegram_id,created_at DESC);

CREATE TABLE IF NOT EXISTS promo_codes (
  code TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('credit_bonus','percent_discount')),
  value INTEGER NOT NULL CHECK(value > 0),
  max_redemptions INTEGER,
  redeemed_count INTEGER NOT NULL DEFAULT 0,
  starts_at INTEGER,
  ends_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS promo_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL REFERENCES promo_codes(code),
  telegram_id INTEGER NOT NULL REFERENCES users(telegram_id),
  credits_granted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE(code,telegram_id)
);

CREATE TABLE IF NOT EXISTS referrals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referrer_id INTEGER NOT NULL REFERENCES users(telegram_id),
  referred_id INTEGER NOT NULL UNIQUE REFERENCES users(telegram_id),
  reward_credits INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'rewarded',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id INTEGER NOT NULL REFERENCES users(telegram_id),
  subject TEXT NOT NULL DEFAULT 'پشتیبانی',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','answered','closed')),
  priority TEXT NOT NULL DEFAULT 'normal',
  assigned_to INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER
);
CREATE TABLE IF NOT EXISTS support_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL REFERENCES support_tickets(id),
  sender_id INTEGER NOT NULL,
  sender_role TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON support_tickets(status,updated_at DESC);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL REFERENCES users(telegram_id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general',
  price_credits INTEGER NOT NULL CHECK(price_credits >= 0),
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK(stock_quantity >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 3,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_seller ON products(seller_id,active);
CREATE TABLE IF NOT EXISTS stock_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available','reserved','delivered','disabled')),
  reserved_by INTEGER,
  reserved_until INTEGER,
  delivered_to INTEGER,
  delivered_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stock_product_status ON stock_items(product_id,status);
CREATE TABLE IF NOT EXISTS reservations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  buyer_id INTEGER NOT NULL REFERENCES users(telegram_id),
  quantity INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','delivered','cancelled','expired')),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT REFERENCES orders(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  stock_item_id INTEGER REFERENCES stock_items(id),
  buyer_id INTEGER NOT NULL REFERENCES users(telegram_id),
  seller_id INTEGER NOT NULL REFERENCES users(telegram_id),
  payload_snapshot TEXT,
  status TEXT NOT NULL DEFAULT 'delivered',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS seller_payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL REFERENCES users(telegram_id),
  amount_credits INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  note TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER
);

CREATE TABLE IF NOT EXISTS broadcasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_by INTEGER NOT NULL,
  body TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'all',
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sending','done','failed','cancelled')),
  total_recipients INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  last_recipient_id INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER
);
CREATE TABLE IF NOT EXISTS broadcast_deliveries (
  broadcast_id INTEGER NOT NULL REFERENCES broadcasts(id),
  telegram_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(broadcast_id,telegram_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  details TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_logs(created_at DESC);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL DEFAULT '{}',
  run_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','done','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_due ON jobs(status,run_at);
CREATE TABLE IF NOT EXISTS processed_updates (
  update_id INTEGER PRIMARY KEY,
  processed_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (
  telegram_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(telegram_id,action,window_start)
);

INSERT OR IGNORE INTO plans(id,kind,title_fa,description_fa,price_stars,credits,duration_days,daily_credit_bonus,active,sort_order,created_at,updated_at) VALUES
('credits_50','credit_pack','بسته ۵۰ اعتبار','مناسب شروع و تست',50,50,0,0,1,10,unixepoch(),unixepoch()),
('credits_200','credit_pack','بسته ۲۰۰ اعتبار','پیشنهاد اقتصادی',150,200,0,0,1,20,unixepoch(),unixepoch()),
('credits_1000','credit_pack','بسته ۱۰۰۰ اعتبار','برای فروشنده‌ها و کاربران حرفه‌ای',500,1000,0,0,1,30,unixepoch(),unixepoch()),
('sub_month','subscription','اشتراک ماهانه','۳۰ روز + ۳۰۰ اعتبار',300,300,30,0,1,40,unixepoch(),unixepoch()),
('sub_pro_month','subscription','اشتراک حرفه‌ای ماهانه','۳۰ روز + ۱۰۰۰ اعتبار و اولویت پشتیبانی',750,1000,30,0,1,50,unixepoch(),unixepoch());
INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES
('maintenance_mode','0',unixepoch()),('free_credits','10',unixepoch()),('referral_reward','5',unixepoch());
