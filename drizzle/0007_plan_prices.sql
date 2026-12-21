CREATE TABLE plan_services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  checked_date TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE plan_service_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES plan_services(id),
  url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE plan_prices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES plan_services(id),
  plan_name TEXT NOT NULL,
  cycle TEXT NOT NULL DEFAULT 'monthly',
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'JPY',
  note TEXT NOT NULL DEFAULT '',
  is_current INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO plan_services (name, checked_date, sort_order, created_at, updated_at) VALUES
  ('ChatGPT', '2026-11-30', 0, 0, 0),
  ('Claude', '2026-12-21', 1, 0, 0);
--> statement-breakpoint
INSERT INTO plan_service_sources (service_id, url, sort_order) VALUES
  ((SELECT id FROM plan_services WHERE name = 'ChatGPT'), 'https://www.aquallc.jp/chatgpt-gpt5-complete-guide/', 0),
  ((SELECT id FROM plan_services WHERE name = 'Claude'), 'https://keigoyoshida.ai/column/claude-pricing', 0),
  ((SELECT id FROM plan_services WHERE name = 'Claude'), 'https://www.aitool-ryokin.com/tools/claude', 1);
--> statement-breakpoint
INSERT INTO plan_prices (service_id, plan_name, cycle, amount, currency, note, is_current, sort_order, created_at, updated_at) VALUES
  ((SELECT id FROM plan_services WHERE name = 'ChatGPT'), 'Go', 'monthly', 1400, 'JPY', '日本円・税込', 0, 0, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'ChatGPT'), 'Plus', 'monthly', 3000, 'JPY', '日本円・税込', 0, 1, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'ChatGPT'), 'Pro 100', 'monthly', 16800, 'JPY', '日本円・税込', 0, 2, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'ChatGPT'), 'Pro 200', 'monthly', 30000, 'JPY', '日本円・税込', 0, 3, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'ChatGPT'), 'Pro 500', 'monthly', 84000, 'JPY', '日本円・税込', 0, 4, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'Claude'), 'Pro（月払い）', 'monthly', 20, 'USD', '日本では消費税10%込み$22請求', 0, 0, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'Claude'), 'Pro（年払い）', 'yearly', 200, 'USD', '年一括払い', 0, 1, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'Claude'), 'Max（月払い）', 'monthly', 100, 'USD', '日本では消費税10%込み$110請求', 0, 2, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'Claude'), 'Ultra（月払い）', 'monthly', 200, 'USD', '日本では消費税10%込み$220請求', 0, 3, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'Claude'), 'Pro（App Store日本・月額）', 'monthly', 3000, 'JPY', 'App Store日本', 0, 4, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'Claude'), 'Pro（App Store日本・年額）', 'yearly', 35000, 'JPY', 'App Store日本', 0, 5, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'Claude'), 'Max（App Store日本・月額）', 'monthly', 20000, 'JPY', 'App Store日本', 0, 6, 0, 0),
  ((SELECT id FROM plan_services WHERE name = 'Claude'), 'Ultra（App Store日本・月額）', 'monthly', 40000, 'JPY', 'App Store日本', 0, 7, 0, 0);
