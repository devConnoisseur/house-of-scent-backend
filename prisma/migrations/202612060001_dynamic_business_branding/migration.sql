ALTER TABLE shop_settings
  ADD COLUMN primary_color TEXT NOT NULL DEFAULT '#0B2A1E',
  ADD COLUMN secondary_color TEXT NOT NULL DEFAULT '#0E3B2A',
  ADD COLUMN accent_color TEXT NOT NULL DEFAULT '#B8F35A';

ALTER TABLE shop_settings
  ALTER COLUMN shop_name SET DEFAULT 'Your Business',
  ALTER COLUMN address SET DEFAULT '',
  ALTER COLUMN city SET DEFAULT '',
  ALTER COLUMN phone SET DEFAULT '',
  ALTER COLUMN logo_url SET DEFAULT '/assets/business-placeholder.svg',
  ALTER COLUMN footer_text SET DEFAULT 'Thank you for your purchase.';

-- Replace only the untouched demo seed. Preserve any business that has already
-- customized one or more of its identity fields.
UPDATE shop_settings
SET shop_name = 'Your Business',
    address = '',
    city = '',
    phone = '',
    logo_url = '/assets/business-placeholder.svg',
    footer_text = 'Thank you for your purchase.'
WHERE id = 'main'
  AND shop_name = 'House of Scent'
  AND address = '12 Sample Avenue (DEMO), Lekki, Lagos, Nigeria'
  AND city = 'Lagos'
  AND phone = '+234 000 000 0000'
  AND logo_url = '/assets/hos-placeholder.svg'
  AND footer_text = 'Thank you for choosing House of Scent.';
