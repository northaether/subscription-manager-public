CREATE TABLE payment_routes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'other',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO payment_routes (name, kind, sort_order, created_at, updated_at) VALUES
  ('Apple経由', 'apple', 0, 0, 0),
  ('ダミーカードA', 'credit_card', 1, 0, 0),
  ('ダミーカードB', 'credit_card', 2, 0, 0);
--> statement-breakpoint
ALTER TABLE subscriptions ADD COLUMN payment_route_id INTEGER REFERENCES payment_routes(id);
--> statement-breakpoint
ALTER TABLE subscriptions ADD COLUMN contract_url TEXT;
--> statement-breakpoint
UPDATE subscriptions
SET payment_route_id = (SELECT id FROM payment_routes WHERE name = 'Apple経由')
WHERE name IN ('ダミー動画サービス', 'ダミークラウド');
