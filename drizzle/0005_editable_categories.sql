CREATE TABLE categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_fallback INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO categories (name, color, sort_order, is_fallback, created_at, updated_at) VALUES
  ('動画・音楽', '#c2410c', 0, 0, 0, 0),
  ('仕事・生産性', '#1d4ed8', 1, 0, 0, 0),
  ('クラウド・ストレージ', '#0e7490', 2, 0, 0, 0),
  ('AI・開発', '#7c3aed', 3, 0, 0, 0),
  ('ニュース・読書', '#a16207', 4, 0, 0, 0),
  ('健康・フィットネス', '#15803d', 5, 0, 0, 0),
  ('生活・買い物', '#be185d', 6, 0, 0, 0),
  ('通信・インフラ', '#475569', 7, 0, 0, 0),
  ('クレジットカード', '#3730a3', 8, 0, 0, 0),
  ('その他', '#78716c', 9, 1, 0, 0);
--> statement-breakpoint
ALTER TABLE subscriptions ADD COLUMN category_id INTEGER REFERENCES categories(id);
--> statement-breakpoint
UPDATE subscriptions
SET category_id = (SELECT id FROM categories WHERE categories.name = subscriptions.category);
--> statement-breakpoint
UPDATE subscriptions
SET category_id = (SELECT id FROM categories WHERE name = 'その他')
WHERE category_id IS NULL;
--> statement-breakpoint
UPDATE subscriptions
SET category_id = (SELECT id FROM categories WHERE name = 'クレジットカード')
WHERE name IN ('ダミーカードA', 'ダミーカードB');
--> statement-breakpoint
CREATE TABLE subscriptions_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  cycle TEXT NOT NULL,
  amount INTEGER NOT NULL,
  renewal_date TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  auto_renew INTEGER NOT NULL DEFAULT 1,
  memo TEXT NOT NULL DEFAULT '',
  icon_blob_key TEXT,
  icon_domain TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO subscriptions_new (
  id, name, category_id, cycle, amount, renewal_date, status, auto_renew,
  memo, icon_blob_key, icon_domain, created_at, updated_at
)
SELECT
  id, name, category_id, cycle, amount, renewal_date, status, auto_renew,
  memo, icon_blob_key, icon_domain, created_at, updated_at
FROM subscriptions;
--> statement-breakpoint
DROP TABLE subscriptions;
--> statement-breakpoint
ALTER TABLE subscriptions_new RENAME TO subscriptions;
