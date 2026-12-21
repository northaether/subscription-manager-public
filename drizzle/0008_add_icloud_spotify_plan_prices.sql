INSERT OR IGNORE INTO plan_services (name, checked_date, sort_order, created_at, updated_at) VALUES
  ('iCloud+', '2026-12-21', 3, 0, 0),
  ('Spotify', '2026-12-21', 4, 0, 0);
--> statement-breakpoint
INSERT INTO plan_service_sources (service_id, url, sort_order)
SELECT id, 'https://www.apple.com/jp/icloud/', 0 FROM plan_services WHERE name = 'iCloud+'
  AND NOT EXISTS (SELECT 1 FROM plan_service_sources WHERE service_id = plan_services.id);
--> statement-breakpoint
INSERT INTO plan_service_sources (service_id, url, sort_order)
SELECT id, 'https://emmus.jp/spotify-plans-price-comparison/', 0 FROM plan_services WHERE name = 'Spotify'
  AND NOT EXISTS (SELECT 1 FROM plan_service_sources WHERE service_id = plan_services.id);
--> statement-breakpoint
INSERT INTO plan_prices (service_id, plan_name, cycle, amount, currency, note, is_current, sort_order, created_at, updated_at)
SELECT s.id, p.plan_name, p.cycle, p.amount, 'JPY', p.note, p.is_current, p.sort_order, 0, 0
FROM plan_services s
JOIN (
  SELECT '50GB' AS plan_name, 'monthly' AS cycle, 180 AS amount, '日本・税込。年額プランなし' AS note, 0 AS is_current, 0 AS sort_order
  UNION ALL SELECT '200GB', 'monthly', 540, '日本・税込', 0, 1
  UNION ALL SELECT '2TB', 'monthly', 1800, '日本・税込', 0, 2
  UNION ALL SELECT '6TB', 'monthly', 5500, '日本・税込', 0, 3
  UNION ALL SELECT '12TB', 'monthly', 11000, '日本・税込', 0, 4
) p
WHERE s.name = 'iCloud+'
  AND NOT EXISTS (SELECT 1 FROM plan_prices WHERE service_id = s.id);
--> statement-breakpoint
INSERT INTO plan_prices (service_id, plan_name, cycle, amount, currency, note, is_current, sort_order, created_at, updated_at)
SELECT s.id, p.plan_name, p.cycle, p.amount, 'JPY', p.note, p.is_current, p.sort_order, 0, 0
FROM plan_services s
JOIN (
  SELECT 'Premium Student' AS plan_name, 'monthly' AS cycle, 580 AS amount, '日本・税込' AS note, 0 AS is_current, 0 AS sort_order
  UNION ALL SELECT 'Premium Standard', 'monthly', 1080, '日本・税込', 0, 1
  UNION ALL SELECT 'Premium Standard（年払い）', 'yearly', 10800, '公式料金ページに年払いの選択肢は現在なし', 1, 2
  UNION ALL SELECT 'Premium Duo', 'monthly', 1480, '日本・税込・2人', 0, 3
  UNION ALL SELECT 'Premium Family', 'monthly', 1880, '日本・税込・最大6人', 0, 4
) p
WHERE s.name = 'Spotify'
  AND NOT EXISTS (SELECT 1 FROM plan_prices WHERE service_id = s.id);
