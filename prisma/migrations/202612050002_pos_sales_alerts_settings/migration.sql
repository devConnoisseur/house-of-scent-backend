
ALTER TABLE orders ADD COLUMN receipt_brand JSONB, ADD COLUMN discount_reason TEXT, ADD COLUMN cancellation_reason TEXT;
ALTER TABLE order_items ADD COLUMN listed_unit_price DECIMAL(12,2) NOT NULL DEFAULT 0, ADD COLUMN discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0, ADD COLUMN price_adjustment_reason TEXT;
CREATE TABLE shop_settings (
 id TEXT PRIMARY KEY,
 shop_name TEXT NOT NULL DEFAULT 'House of Scent',
 address TEXT NOT NULL DEFAULT '12 Sample Avenue (DEMO), Lekki, Lagos, Nigeria',
 city TEXT NOT NULL DEFAULT 'Lagos',
 phone TEXT NOT NULL DEFAULT '+234 000 000 0000',
 logo_url TEXT NOT NULL DEFAULT '/assets/hos-placeholder.svg',
 footer_text TEXT NOT NULL DEFAULT 'Thank you for choosing House of Scent.',
 updated_at TIMESTAMP(3) NOT NULL
);
INSERT INTO shop_settings(id,shop_name,address,city,phone,logo_url,footer_text,updated_at)
VALUES('main','House of Scent','12 Sample Avenue (DEMO), Lekki, Lagos, Nigeria','Lagos','+234 000 000 0000','/assets/hos-placeholder.svg','Thank you for choosing House of Scent.',NOW());
CREATE TABLE low_stock_alerts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 is_active BOOLEAN NOT NULL DEFAULT TRUE,
 quantity_available INTEGER NOT NULL,
 reorder_level INTEGER NOT NULL,
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 resolved_at TIMESTAMP(3)
);
CREATE INDEX low_stock_alerts_is_active_branch_id_created_at_idx ON low_stock_alerts(is_active,branch_id,created_at);
CREATE INDEX low_stock_alerts_product_id_branch_id_created_at_idx ON low_stock_alerts(product_id,branch_id,created_at);
CREATE UNIQUE INDEX low_stock_alerts_active_unique ON low_stock_alerts(product_id,branch_id) WHERE is_active=TRUE;
