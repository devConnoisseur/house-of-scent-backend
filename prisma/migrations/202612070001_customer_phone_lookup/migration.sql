ALTER TABLE "customers"
ADD COLUMN "phone_normalized" TEXT;

WITH normalized AS (
  SELECT
    "id",
    regexp_replace(COALESCE("phone", ''), '[^0-9]', '', 'g') AS digits
  FROM "customers"
  WHERE "phone" IS NOT NULL
)
UPDATE "customers" AS customer
SET "phone_normalized" = CASE
  WHEN length(normalized.digits) = 11 AND left(normalized.digits, 1) = '0'
    THEN '234' || substring(normalized.digits FROM 2)
  WHEN length(normalized.digits) = 13 AND left(normalized.digits, 3) = '234'
    THEN normalized.digits
  WHEN length(normalized.digits) = 10
    THEN '234' || normalized.digits
  ELSE normalized.digits
END
FROM normalized
WHERE customer."id" = normalized."id"
  AND length(normalized.digits) BETWEEN 7 AND 15;

CREATE INDEX "customers_phone_normalized_idx"
ON "customers"("phone_normalized");
